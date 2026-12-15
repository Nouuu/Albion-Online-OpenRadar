/* ----------------------------------------------------------------------------
 * OpenRadar native TUN bridge (JNI).
 *
 * Runs the vendored zdtun engine (see zdtun/) on its own thread:
 *   - reads raw IP packets from the VpnService TUN fd,
 *   - forwards them through ordinary sockets (each protected via the Java
 *     PacketSink.protectSocket callback => VpnService.protect),
 *   - writes reply packets back to the TUN fd (send_client callback),
 *   - observes UDP payloads on port 5056 in both directions and reports
 *     them to PacketSink.onAlbionPacket,
 *   - optionally reports every raw packet read from the TUN to
 *     PacketSink.onRawPacket while recording is armed.
 *
 * The loop mirrors upstream's zdtun_gateway sample (select + purge), minus
 * routing/proxy handling, which Android's VpnService + protect() replace.
 *
 * Ownership: nativeStart takes ownership of the detached TUN fd and closes
 * it when the loop exits (normally or on error).
 * ----------------------------------------------------------------------------
 */

#include <jni.h>

#include <pthread.h>
#include <signal.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

#include <errno.h>
#include <fcntl.h>
#include <sys/select.h>

#include <android/log.h>

#include "zdtun.h"
#include "third_party/net_headers.h" /* struct tcphdr, TH_SYN/TH_ACK for zdtun_pkt_t */

#define TAG "OpenRadarTun"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, TAG, __VA_ARGS__)

#define PACKET_BUFSIZE 65535
#define PURGE_SECS 5
/* Same values PCAPdroid uses (CaptureService.VPN_MTU / SELECT_TIMEOUT_MS):
 * a large TUN MTU lets the kernel hand us big packets and zdtun segment
 * TCP itself; the final hop to the real interface re-fragments as needed. */
#define TUN_MTU 10000
#define SELECT_TIMEOUT_MS 250
#define ALBION_PORT 5056
#define IP_PROTO_TCP 6
#define IP_PROTO_UDP 17

/* Virtual DNS trick (same model as PCAPdroid): the Builder advertises
 * 10.215.173.2 as DNS server so queries enter the TUN; the tunnel DNATs
 * them to the underlying network's real resolver (ISP DNS), which also
 * works on networks that block public resolvers such as 8.8.8.8. */
#define VIRTUAL_DNS_PORT 53
static const unsigned char VIRTUAL_DNS4[4] = {10, 215, 173, 2};
static unsigned char g_upstream_dns4[4] = {0, 0, 0, 0};
static volatile int g_has_upstream_dns = 0;

static JavaVM *g_vm = NULL;
static jobject g_sink = NULL; /* global ref to TunService (PacketSink) */
static jmethodID g_mid_payload = NULL; /* onAlbionPacket([B)V */
static jmethodID g_mid_raw = NULL; /* onRawPacket([B)V */
static jmethodID g_mid_protect = NULL; /* protectSocket(I)Z */
static JNIEnv *g_env = NULL; /* loop-thread JNIEnv */

static pthread_t g_thread;
static volatile int g_running = 0;
static volatile int g_recording = 0;
static int g_tun_fd = -1;

/* ------------------------------------------------------------------ */
/* Java sink callbacks (loop thread only)                              */
/* ------------------------------------------------------------------ */

static void clear_java_exception(void) {
  if(g_env && (*g_env)->ExceptionCheck(g_env)) {
    LOGE("Java sink callback threw");
    (*g_env)->ExceptionDescribe(g_env);
    (*g_env)->ExceptionClear(g_env);
  }
}

static void call_bytes(jmethodID mid, const void *data, int len) {
  jbyteArray arr;

  if(!g_env || !g_sink || !mid || len <= 0)
    return;

  arr = (*g_env)->NewByteArray(g_env, len);
  if(!arr) {
    clear_java_exception();
    return;
  }
  (*g_env)->SetByteArrayRegion(g_env, arr, 0, len, (const jbyte*)data);
  (*g_env)->CallVoidMethod(g_env, g_sink, mid, arr);
  (*g_env)->DeleteLocalRef(g_env, arr);
  clear_java_exception();
}

/*
 * If buf/len is a UDP packet involving the Albion port (either side),
 * report its payload to the sink. Same rule as the former Go tunproxy:
 * source OR destination port matches.
 */
static void observe_packet(const char *buf, int len) {
  const unsigned char *l4;
  int l4_len, sport, dport, udp_len, payload_len;

  if(len < 28)
    return;

  switch((buf[0] >> 4) & 0x0f) {
    case 4: {
      int ihl = (buf[0] & 0x0f) * 4;
      if(ihl < 20 || len < ihl + 8 || (unsigned char)buf[9] != IP_PROTO_UDP)
        return;
      l4 = (const unsigned char*)buf + ihl;
      l4_len = len - ihl;
      break;
    }
    case 6:
      /* No extension-header walking: Albion traffic is IPv4 in practice;
         IPv6 UDP without extensions still works. */
      if(len < 40 + 8 || (unsigned char)buf[6] != IP_PROTO_UDP)
        return;
      l4 = (const unsigned char*)buf + 40;
      l4_len = len - 40;
      break;
    default:
      return;
  }

  sport = (l4[0] << 8) | l4[1];
  dport = (l4[2] << 8) | l4[3];
  if(sport != ALBION_PORT && dport != ALBION_PORT)
    return;

  udp_len = (l4[4] << 8) | l4[5];
  if(udp_len < 8)
    return;
  payload_len = udp_len - 8;
  if(payload_len > l4_len - 8)
    payload_len = l4_len - 8;
  if(payload_len <= 0)
    return;

  call_bytes(g_mid_payload, l4 + 8, payload_len);
}

/* ------------------------------------------------------------------ */
/* zdtun callbacks                                                     */
/* ------------------------------------------------------------------ */

/* zdtun -> client: write the generated IP packet back to the TUN fd. */
static int send_client_cb(zdtun_t *tun, zdtun_pkt_t *pkt, const zdtun_conn_t *conn_info) {
  int sent = 0;

  (void)tun; (void)conn_info;

  /* Inbound (server -> client) direction of the observation. */
  observe_packet(pkt->buf, pkt->len);

  while(sent < pkt->len) {
    int rv = (int)write(g_tun_fd, pkt->buf + sent, pkt->len - sent);
    if(rv < 0) {
      if(errno == EINTR)
        continue;
      LOGE("write(tun) failed: %s", strerror(errno));
      return -1;
    }
    sent += rv;
  }
  return 0;
}

/* Every socket zdtun opens must bypass the tunnel. */
static void on_socket_open_cb(zdtun_t *tun, socket_t sock) {
  (void)tun;

  if(!g_env || !g_sink || !g_mid_protect)
    return;

  if((*g_env)->CallBooleanMethod(g_env, g_sink, g_mid_protect, (jint)sock) == JNI_FALSE)
    LOGE("protect(%d) returned false", (int)sock);
  clear_java_exception();
}

static int on_connection_open_cb(zdtun_t *tun, zdtun_conn_t *conn_info) {
  (void)tun;

  /* Redirect virtual-DNS queries to the real upstream resolver. Replies
   * are synthesized by zdtun from the original tuple, so clients see the
   * answer as coming from the virtual DNS server they queried. */
  if(g_has_upstream_dns && conn_info) {
    const zdtun_5tuple_t *tuple = zdtun_conn_get_5tuple(conn_info);

    if(tuple && tuple->ipver == 4 &&
       (tuple->ipproto == IP_PROTO_UDP || tuple->ipproto == IP_PROTO_TCP) &&
       ntohs(tuple->dst_port) == VIRTUAL_DNS_PORT &&
       memcmp(&tuple->dst_ip.ip4, VIRTUAL_DNS4, sizeof(VIRTUAL_DNS4)) == 0) {
      zdtun_ip_t ip;
      memset(&ip, 0, sizeof(ip));
      memcpy(&ip.ip4, g_upstream_dns4, sizeof(g_upstream_dns4));
      zdtun_conn_dnat(conn_info, &ip, htons(VIRTUAL_DNS_PORT), 4);
    }
  }
  return 0; /* accept */
}

/* Client packet from the TUN fd -> zdtun (gateway data_out logic). */
static void data_out(zdtun_t *tun, const char *pkt_buf, int pkt_len) {
  zdtun_pkt_t pkt;
  zdtun_conn_t *conn;
  uint8_t is_tcp_established;

  if(zdtun_parse_pkt(tun, pkt_buf, (uint16_t)pkt_len, &pkt) != 0)
    return;

  if(pkt.flags & ZDTUN_PKT_IS_FRAGMENT)
    return; /* zdtun does not reassemble; drop fragments */

  is_tcp_established = ((pkt.tuple.ipproto == IPPROTO_TCP) &&
    (!(pkt.tcp->th_flags & TH_SYN) || (pkt.tcp->th_flags & TH_ACK)));

  conn = zdtun_lookup(tun, &pkt.tuple, !is_tcp_established);
  if(!conn)
    return; /* e.g. mid-flow TCP packet without state */

  if(zdtun_forward(tun, &pkt, conn) != 0)
    zdtun_conn_close(tun, conn, CONN_STATUS_ERROR);
}

/* ------------------------------------------------------------------ */
/* Tunnel loop                                                         */
/* ------------------------------------------------------------------ */

static void *tun_loop(void *arg) {
  char *pkt_buf;
  zdtun_t *tun;
  zdtun_callbacks_t callbacks;
  time_t last_purge;
  JNIEnv *env = NULL;

  (void)arg;

  if((*g_vm)->AttachCurrentThread(g_vm, &env, NULL) != JNI_OK || !env) {
    LOGE("AttachCurrentThread failed");
    close(g_tun_fd);
    g_tun_fd = -1;
    g_running = 0;
    return NULL;
  }
  g_env = env;

  signal(SIGPIPE, SIG_IGN);

  /* PCAPdroid runs the TUN fd in blocking mode with select(); make that
     explicit instead of trusting the handed-over fd flags. */
  {
    int flags = fcntl(g_tun_fd, F_GETFL, 0);
    if(flags < 0 || fcntl(g_tun_fd, F_SETFL, flags & ~O_NONBLOCK) < 0)
      LOGE("fcntl ~O_NONBLOCK failed: %s", strerror(errno));
  }

  memset(&callbacks, 0, sizeof(callbacks));
  callbacks.send_client = send_client_cb;
  callbacks.on_socket_open = on_socket_open_cb;
  callbacks.on_connection_open = on_connection_open_cb;
  /* account_packet/on_socket_close/on_connection_close: unused */

  tun = zdtun_init(&callbacks, NULL);
  if(!tun) {
    LOGE("zdtun_init failed");
    close(g_tun_fd);
    g_tun_fd = -1;
    g_env = NULL;
    (*g_vm)->DetachCurrentThread(g_vm);
    g_running = 0;
    return NULL;
  }
  zdtun_set_mtu(tun, TUN_MTU);

  pkt_buf = (char*)malloc(PACKET_BUFSIZE);
  if(!pkt_buf) {
    LOGE("malloc(%d) failed", PACKET_BUFSIZE);
    zdtun_finalize(tun);
    close(g_tun_fd);
    g_tun_fd = -1;
    g_env = NULL;
    (*g_vm)->DetachCurrentThread(g_vm);
    g_running = 0;
    return NULL;
  }

  LOGI("zdtun tunnel running (tun fd %d)", g_tun_fd);
  last_purge = time(NULL);

  while(g_running) {
    fd_set rdfd, wrfd;
    struct timeval tv;
    int max_fd = 0;
    int ret;

    FD_ZERO(&rdfd);
    FD_ZERO(&wrfd);
    zdtun_fds(tun, &max_fd, &rdfd, &wrfd);
    FD_SET(g_tun_fd, &rdfd);
    if(g_tun_fd > max_fd)
      max_fd = g_tun_fd;

    tv.tv_sec = 0;
    tv.tv_usec = SELECT_TIMEOUT_MS * 1000;
    ret = select(max_fd + 1, &rdfd, &wrfd, NULL, &tv);

    if(!g_running)
      break;
    else if(ret < 0) {
      if(errno == EINTR)
        continue;
      LOGE("select failed: %s", strerror(errno));
      break;
    } else if(ret > 0) {
      if(FD_ISSET(g_tun_fd, &rdfd)) {
        int pkt_size = (int)read(g_tun_fd, pkt_buf, PACKET_BUFSIZE);

        if(pkt_size < 0) {
          if(errno == EINTR)
            continue;
          LOGE("read(tun) failed: %s", strerror(errno));
          break;
        } else if(pkt_size >= 20) {
          if(g_recording)
            call_bytes(g_mid_raw, pkt_buf, pkt_size);

          /* Outbound (client -> server) direction of the observation. */
          observe_packet(pkt_buf, pkt_size);
          data_out(tun, pkt_buf, pkt_size);
        }
      } else {
        zdtun_handle_fd(tun, &rdfd, &wrfd);
      }
    }

    if((time(NULL) - last_purge) >= PURGE_SECS) {
      zdtun_purge_expired(tun);
      last_purge = time(NULL);
    }
  }

  LOGI("zdtun tunnel stopped");
  zdtun_finalize(tun);
  free(pkt_buf);
  close(g_tun_fd);
  g_tun_fd = -1;
  g_env = NULL;
  (*g_vm)->DetachCurrentThread(g_vm);
  g_running = 0;
  return NULL;
}

/* ------------------------------------------------------------------ */
/* JNI entry points (com.nospy.openradar.TunNative)                    */
/* ------------------------------------------------------------------ */

JNIEXPORT jboolean JNICALL
Java_com_nospy_openradar_TunNative_nativeStart(JNIEnv *env, jclass clazz, jint fd, jobject sink) {
  jclass sink_class;

  (void)clazz;

  if(g_running) {
    LOGE("nativeStart: tunnel already running");
    close((int)fd);
    return JNI_FALSE;
  }
  if(fd <= 0 || !sink) {
    LOGE("nativeStart: bad args fd=%d sink=%p", (int)fd, (void*)sink);
    if(fd > 0)
      close((int)fd);
    return JNI_FALSE;
  }

  (*env)->GetJavaVM(env, &g_vm);

  g_sink = (*env)->NewGlobalRef(env, sink);
  sink_class = (*env)->GetObjectClass(env, sink);
  g_mid_payload = (*env)->GetMethodID(env, sink_class, "onAlbionPacket", "([B)V");
  g_mid_raw = (*env)->GetMethodID(env, sink_class, "onRawPacket", "([B)V");
  g_mid_protect = (*env)->GetMethodID(env, sink_class, "protectSocket", "(I)Z");
  (*env)->DeleteLocalRef(env, sink_class);

  if(!g_sink || !g_mid_payload || !g_mid_raw || !g_mid_protect) {
    LOGE("nativeStart: missing sink methods (payload=%p raw=%p protect=%p)",
         (void*)g_mid_payload, (void*)g_mid_raw, (void*)g_mid_protect);
    if((*env)->ExceptionCheck(env))
      (*env)->ExceptionClear(env);
    if(g_sink)
      (*env)->DeleteGlobalRef(env, g_sink);
    g_sink = NULL;
    g_mid_payload = g_mid_raw = g_mid_protect = NULL;
    close((int)fd);
    return JNI_FALSE;
  }

  g_tun_fd = (int)fd;
  g_running = 1;

  if(pthread_create(&g_thread, NULL, tun_loop, NULL) != 0) {
    LOGE("nativeStart: pthread_create failed: %s", strerror(errno));
    g_running = 0;
    (*env)->DeleteGlobalRef(env, g_sink);
    g_sink = NULL;
    g_mid_payload = g_mid_raw = g_mid_protect = NULL;
    close(g_tun_fd);
    g_tun_fd = -1;
    return JNI_FALSE;
  }

  return JNI_TRUE;
}

JNIEXPORT void JNICALL
Java_com_nospy_openradar_TunNative_nativeStop(JNIEnv *env, jclass clazz) {
  (void)clazz;

  if(!g_running && !g_sink)
    return;

  g_running = 0;
  pthread_join(g_thread, NULL);

  if(g_sink) {
    (*env)->DeleteGlobalRef(env, g_sink);
    g_sink = NULL;
  }
  g_mid_payload = g_mid_raw = g_mid_protect = NULL;
}

JNIEXPORT jboolean JNICALL
Java_com_nospy_openradar_TunNative_nativeIsRunning(JNIEnv *env, jclass clazz) {
  (void)env; (void)clazz;
  return g_running ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_com_nospy_openradar_TunNative_nativeSetRecordingEnabled(JNIEnv *env, jclass clazz, jboolean enabled) {
  (void)env; (void)clazz;
  g_recording = enabled ? 1 : 0;
}

JNIEXPORT void JNICALL
Java_com_nospy_openradar_TunNative_nativeSetUpstreamDns(JNIEnv *env, jclass clazz, jbyteArray ipv4) {
  jsize len;

  (void)clazz;

  if(!ipv4) {
    g_has_upstream_dns = 0;
    return;
  }

  len = (*env)->GetArrayLength(env, ipv4);
  if(len != 4) {
    LOGE("nativeSetUpstreamDns: expected 4 bytes, got %d", (int)len);
    if((*env)->ExceptionCheck(env))
      (*env)->ExceptionClear(env);
    g_has_upstream_dns = 0;
    return;
  }

  (*env)->GetByteArrayRegion(env, ipv4, 0, 4, (jbyte*)g_upstream_dns4);
  if((*env)->ExceptionCheck(env)) {
    (*env)->ExceptionClear(env);
    g_has_upstream_dns = 0;
    return;
  }
  g_has_upstream_dns = 1;
  LOGI("upstream DNS set for virtual-DNS DNAT");
}
