package com.nospy.openradar;

/**
 * JNI bridge to the native zdtun tunnel ({@code libopenradar_tun.so}).
 *
 * The native side owns the TUN fd and the forwarding loop (built from the
 * vendored zdtun sources, see {@code android/app/src/main/cpp/zdtun/}).
 * It reports back through {@link PacketSink}:
 * <ul>
 *   <li>{@link PacketSink#onAlbionPacket} — UDP payloads on port 5056,
 *       both directions, for the Photon parser;</li>
 *   <li>{@link PacketSink#onRawPacket} — raw IP packets read from the TUN,
 *       only while recording is armed via {@link #nativeSetRecordingEnabled};</li>
 *   <li>{@link PacketSink#protectSocket} — every socket zdtun opens, so it
 *       can be marked with {@code VpnService.protect(fd)} instead of looping
 *       back into the tunnel.</li>
 * </ul>
 *
 * All callbacks arrive on the native tunnel thread. {@link #nativeStart}
 * takes ownership of the (detached) TUN fd: the native side closes it on
 * stop or on any failure to start.
 */
public final class TunNative {

    static {
        System.loadLibrary("openradar_tun");
    }

    private TunNative() {
    }

    /** implemented by TunService; invoked from the native tunnel thread. */
    public interface PacketSink {
        void onAlbionPacket(byte[] payload);

        void onRawPacket(byte[] packet);

        boolean protectSocket(int fd);
    }

    /** Starts the tunnel loop on its own thread. Takes ownership of {@code fd}. */
    public static native boolean nativeStart(int fd, PacketSink sink);

    /** Stops the tunnel loop (if running) and waits for it to finish. */
    public static native void nativeStop();

    public static native boolean nativeIsRunning();

    /** Arms/disarms raw-packet callbacks (pcap recording). */
    public static native void nativeSetRecordingEnabled(boolean enabled);

    /**
     * Sets the real upstream DNS resolver (4 bytes, network order) that
     * DNS queries addressed to the virtual DNS server are DNATed to, or
     * {@code null}/empty to disable the rewrite (public-DNS mode).
     * Must be called before {@link #nativeStart}.
     */
    public static native void nativeSetUpstreamDns(byte[] ipv4NetworkOrder);
}
