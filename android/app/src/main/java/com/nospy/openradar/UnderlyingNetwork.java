package com.nospy.openradar;

import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;

import java.net.Inet4Address;
import java.net.InetAddress;

/**
 * Picks the physical network underneath the VPN — the Wi-Fi / cellular /
 * ethernet connection the tunnel actually rides on. Modeled on PCAPdroid's
 * UnderlyingNetworkTracker: when the active network is our VPN, its
 * capabilities carry the transports of the underlying network (since
 * Android P), which is the most reliable hint for matching the physical
 * network; otherwise mimic Android's own preference (validated networks,
 * Wi-Fi/ethernet over cellular).
 */
final class UnderlyingNetwork {

    private UnderlyingNetwork() {
    }

    /** Best non-VPN internet network, or null if there is none. */
    static Network best(ConnectivityManager cm) {
        if (cm == null) {
            return null;
        }

        Network active = cm.getActiveNetwork();
        NetworkCapabilities activeCap = active != null ? cm.getNetworkCapabilities(active) : null;
        boolean activeIsVpn = activeCap != null
                && activeCap.hasTransport(NetworkCapabilities.TRANSPORT_VPN);

        Network best = null;
        int bestScore = -1;
        for (Network net : cm.getAllNetworks()) {
            NetworkCapabilities cap = cm.getNetworkCapabilities(net);
            if (cap == null
                    || cap.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
                    || !cap.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) {
                continue;
            }

            int score = (cap.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) ? 2 : 0)
                    + (cap.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ? 0 : 1);
            if (activeIsVpn && sharesTransport(cap, activeCap)) {
                score += 4;
            } else if (!activeIsVpn && net.equals(active)) {
                // Pre-VPN, the active network is Android's own default choice.
                score += 4;
            }
            if (score > bestScore) {
                bestScore = score;
                best = net;
            }
        }
        return best;
    }

    /** First IPv4 DNS server of the given network, or null. */
    static InetAddress dns4(ConnectivityManager cm, Network net) {
        if (cm == null || net == null) {
            return null;
        }
        LinkProperties lp = cm.getLinkProperties(net);
        if (lp == null) {
            return null;
        }
        for (InetAddress dns : lp.getDnsServers()) {
            if (dns instanceof Inet4Address) {
                return dns;
            }
        }
        return null;
    }

    /** Human label for the underlying transport: "Wi-Fi", "Data seluler", … or "". */
    static String transportLabel(ConnectivityManager cm) {
        Network net = best(cm);
        if (net == null) {
            return "";
        }
        NetworkCapabilities cap = cm.getNetworkCapabilities(net);
        if (cap == null) {
            return "";
        }
        if (cap.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
            return "Wi-Fi";
        }
        if (cap.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) {
            return "Ethernet";
        }
        if (cap.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) {
            return "Data seluler";
        }
        if (cap.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH)) {
            return "Bluetooth";
        }
        return "";
    }

    private static boolean sharesTransport(NetworkCapabilities a, NetworkCapabilities b) {
        final int[] transports = {
                NetworkCapabilities.TRANSPORT_WIFI,
                NetworkCapabilities.TRANSPORT_CELLULAR,
                NetworkCapabilities.TRANSPORT_ETHERNET,
                NetworkCapabilities.TRANSPORT_BLUETOOTH,
        };
        for (int transport : transports) {
            if (a.hasTransport(transport) && b.hasTransport(transport)) {
                return true;
            }
        }
        return false;
    }
}
