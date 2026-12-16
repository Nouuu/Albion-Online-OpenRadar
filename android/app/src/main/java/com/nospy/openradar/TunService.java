package com.nospy.openradar;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.VpnService;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.util.Log;

import java.net.InetAddress;

import mobilecore.Core;

/**
 * Local VPN capture service.
 *
 * establish() creates the TUN interface that receives a copy of the device's
 * IP traffic. The fd is detached and handed to the native zdtun tunnel
 * ({@link TunNative}), which reads raw IP packets, forwards them through
 * protected sockets (see {@link #protectSocket}), and reports UDP/5056
 * payloads back here for the Go Photon parser. The native side owns the fd
 * from that point on and closes it when the tunnel stops.
 */
public class TunService extends VpnService implements TunNative.PacketSink {

    private static final String TAG = "OpenRadarTun";
    private static final int NOTIFICATION_ID = 1;
    private static final String CHANNEL_ID = "capture";

    /** SharedPreferences written by MainActivity's DNS-mode spinner. */
    static final String PREFS_NAME = "openradar";
    static final String PREF_DNS_MODE = "dns_mode";
    static final String DNS_MODE_AUTO = "auto"; // ISP/underlying resolver via virtual DNS + DNAT
    static final String DNS_MODE_PUBLIC = "public"; // 8.8.8.8 / 1.1.1.1

    /** Virtual DNS advertised to apps in AUTO mode (native DNATs it onward). */
    static final String VIRTUAL_DNS = "10.215.173.2";

    private ParcelFileDescriptor tunFd;

    /** Tracks underlying-network changes so AUTO-mode DNS stays current. */
    private ConnectivityManager.NetworkCallback dnsCallback;
    private InetAddress lastUpstreamDns;

    /** Called by the native tunnel (zdtun on_socket_open) for every outbound socket. */
    @Override
    public boolean protectSocket(int fd) {
        return protect(fd);
    }

    /** Called by the native tunnel for every observed Albion UDP payload. */
    @Override
    public void onAlbionPacket(byte[] payload) {
        Core core = peekCore();
        if (core != null) {
            core.handlePacket(payload);
        }
    }

    /** Called by the native tunnel for raw TUN packets while recording is armed. */
    @Override
    public void onRawPacket(byte[] packet) {
        Core core = peekCore();
        if (core != null) {
            core.handleRawPacket(packet);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startForegroundWithNotification();
        if (!establishTunnel()) {
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_NOT_STICKY;
    }

    private void startForegroundWithNotification() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.createNotificationChannel(new NotificationChannel(
                    CHANNEL_ID,
                    getString(R.string.capture_channel_name),
                    NotificationManager.IMPORTANCE_LOW));
        }
        Notification notification = new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_menu_compass)
                .setContentTitle("OpenRadar")
                .setContentText(getString(R.string.capture_running))
                .setOngoing(true)
                .build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIFICATION_ID, notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private boolean establishTunnel() {
        try {
            OpenRadarApp app = (OpenRadarApp) getApplication();
            Core core = app.core();
            Log.i(TAG, "Go core ready: " + core.status());
            if (TunNative.nativeIsRunning()) {
                Log.i(TAG, "TUN already running, ignoring duplicate start");
                return true;
            }

            // Builder modeled on PCAPdroid's CaptureService (the reference
            // zdtun-based VpnService): large MTU, split default routes so
            // local-network routes keep winning, and IPv6 unicast routes
            // only (2000::/3 + fc00::/7) instead of ::/0, which would also
            // capture link-local/multicast/RA traffic and break IPv6.
            VpnService.Builder builder = new VpnService.Builder()
                    .setSession("OpenRadar capture")
                    .setMtu(10000)
                    .addAddress("10.215.173.1", 30)
                    .addAddress("fd00::2", 128)
                    .addRoute("0.0.0.0", 1)
                    .addRoute("128.0.0.0", 1)
                    .addRoute("2000::", 3)
                    .addRoute("fc00::", 7);
            configureDns(builder);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                builder.setMetered(false);
            }
            // Belt and suspenders on top of protectSocket(): our own sockets
            // (native tunnel outbound + WebView loopback) bypass the tunnel
            // per-UID, so forwarding can never loop back into the TUN.
            builder.addDisallowedApplication(getPackageName());

            // Tell the system which physical network(s) the tunnel rides on,
            // so the connection is treated (and reported) as Wi-Fi/cellular
            // underneath the VPN instead of an anonymous tunnel.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                Network underlying = UnderlyingNetwork.best(getSystemService(ConnectivityManager.class));
                if (underlying != null) {
                    builder.setUnderlyingNetworks(new Network[]{underlying});
                    Log.i(TAG, "underlying network: " + underlying);
                }
            }

            tunFd = builder.establish();
            if (tunFd == null) {
                Log.e(TAG, "establish() returned null (another VPN active?)");
                return false;
            }

            // Ownership of the fd moves to the native tunnel. detachFd()
            // invalidates the ParcelFileDescriptor wrapper so we must not
            // close it later; on failure nativeStart closes the fd itself.
            int fd = tunFd.detachFd();
            tunFd = null;

            TunNative.nativeSetRecordingEnabled(core.isRecording());
            if (!TunNative.nativeStart(fd, this)) {
                Log.e(TAG, "native tunnel failed to start");
                core.setTunRunning(false);
                return false;
            }
            core.setTunRunning(true);
            startDnsTracking();
            Log.i(TAG, "TUN forwarding started (zdtun)");
            return true;
        } catch (Exception e) {
            Log.e(TAG, "failed to establish TUN", e);
            return false;
        }
    }

    /**
     * DNS selection (MainActivity spinner, persisted in SharedPreferences):
     * AUTO advertises the virtual DNS and lets the native tunnel DNAT to
     * the underlying network's real resolver — the ISP DNS, which keeps
     * working on networks that block public resolvers. PUBLIC advertises
     * 8.8.8.8/1.1.1.1 directly (previous behaviour, no DNAT).
     */
    private void configureDns(VpnService.Builder builder) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String mode = prefs.getString(PREF_DNS_MODE, DNS_MODE_AUTO);

        if (!DNS_MODE_PUBLIC.equals(mode)) {
            InetAddress upstream = findUnderlyingDns4();
            if (upstream != null) {
                builder.addDnsServer(VIRTUAL_DNS);
                TunNative.nativeSetUpstreamDns(upstream.getAddress());
                lastUpstreamDns = upstream;
                Log.i(TAG, "DNS mode AUTO: virtual " + VIRTUAL_DNS
                        + " -> upstream " + upstream.getHostAddress());
                return;
            }
            Log.w(TAG, "DNS mode AUTO: no underlying IPv4 resolver found, falling back to public DNS");
        }

        TunNative.nativeSetUpstreamDns(null);
        lastUpstreamDns = null;
        builder.addDnsServer("8.8.8.8").addDnsServer("1.1.1.1");
        Log.i(TAG, "DNS mode PUBLIC: 8.8.8.8, 1.1.1.1");
    }

    /** IPv4 DNS server of the best underlying (non-VPN) network, or null. */
    private InetAddress findUnderlyingDns4() {
        ConnectivityManager cm = getSystemService(ConnectivityManager.class);
        Network net = UnderlyingNetwork.best(cm);
        return UnderlyingNetwork.dns4(cm, net);
    }

    /**
     * While the tunnel runs in AUTO mode, watch the underlying network and
     * re-point the native DNAT when its resolver changes (Wi-Fi ↔ cellular
     * switch, AP change, …) — no tunnel restart needed.
     */
    private void startDnsTracking() {
        if (dnsCallback != null) {
            return;
        }
        ConnectivityManager cm = getSystemService(ConnectivityManager.class);
        if (cm == null) {
            return;
        }
        dnsCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                refreshUpstreamDns();
            }

            @Override
            public void onLost(Network network) {
                refreshUpstreamDns();
            }

            @Override
            public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) {
                refreshUpstreamDns();
            }

            @Override
            public void onLinkPropertiesChanged(Network network, LinkProperties lp) {
                refreshUpstreamDns();
            }
        };
        try {
            // NOT_VPN removed so VPN events also reach us; the underlying
            // network itself is picked by UnderlyingNetwork.best().
            cm.registerNetworkCallback(
                    new android.net.NetworkRequest.Builder()
                            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                            .removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
                            .build(),
                    dnsCallback);
        } catch (RuntimeException e) {
            // SecurityException on some Android 11 builds (issuetracker 175055271).
            Log.w(TAG, "registerNetworkCallback failed, DNS tracking off", e);
            dnsCallback = null;
        }
    }

    private void refreshUpstreamDns() {
        String mode = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .getString(PREF_DNS_MODE, DNS_MODE_AUTO);
        if (DNS_MODE_PUBLIC.equals(mode)) {
            return;
        }
        InetAddress dns = findUnderlyingDns4();
        if (dns != null && !dns.equals(lastUpstreamDns)) {
            lastUpstreamDns = dns;
            TunNative.nativeSetUpstreamDns(dns.getAddress());
            Log.i(TAG, "underlying DNS changed -> " + dns.getHostAddress());
        }
    }

    private void stopDnsTracking() {
        if (dnsCallback == null) {
            return;
        }
        try {
            ConnectivityManager cm = getSystemService(ConnectivityManager.class);
            if (cm != null) {
                cm.unregisterNetworkCallback(dnsCallback);
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "unregisterNetworkCallback failed", e);
        }
        dnsCallback = null;
    }

    /**
     * The task was swiped away from Recents ("app deleted/cleared"): stop
     * the tunnel instead of lingering as an orphan foreground service.
     * Home/background/PiP do not reach this path, so capture continues.
     */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        Log.i(TAG, "task removed, stopping tunnel");
        stopNativeTun();
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onRevoke() {
        Log.i(TAG, "VPN revoked by system");
        stopNativeTun();
        closeTunFd();
        stopSelf();
        super.onRevoke();
    }

    @Override
    public void onDestroy() {
        stopNativeTun();
        closeTunFd();
        super.onDestroy();
    }

    private void stopNativeTun() {
        stopDnsTracking();
        try {
            TunNative.nativeStop();
        } catch (Exception e) {
            Log.w(TAG, "nativeStop failed", e);
        }
        Core core = peekCore();
        if (core != null) {
            core.setTunRunning(false);
        }
    }

    private Core peekCore() {
        try {
            return ((OpenRadarApp) getApplication()).core;
        } catch (Exception e) {
            return null;
        }
    }

    private void closeTunFd() {
        if (tunFd != null) {
            try {
                tunFd.close();
            } catch (Exception ignored) {
            }
            tunFd = null;
        }
    }
}
