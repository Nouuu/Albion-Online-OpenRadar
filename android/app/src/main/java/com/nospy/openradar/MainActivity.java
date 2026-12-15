package com.nospy.openradar;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Rect;
import android.net.ConnectivityManager;
import android.net.VpnService;
import android.os.Build;
import android.app.PictureInPictureParams;
import android.content.res.Configuration;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.util.Rational;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import mobilecore.Core;

/**
 * Single-activity shell: a thin control bar (DNS-mode picker + Go core/VPN
 * status) above a full-screen WebView running the unchanged OpenRadar web
 * UI served by the embedded Go server at http://127.0.0.1:5001.
 *
 * The VPN starts automatically: on launch (after the one-time system
 * permission dialog) TunService runs as a foreground service, so capture
 * keeps going while the app is in the background or in PiP. It stops only
 * when the activity finishes (app closed / task swiped from Recents).
 */
public class MainActivity extends Activity {

    private static final String TAG = "OpenRadarMain";
    private static final String RADAR_URL = "http://127.0.0.1:5001/";
    private static final int REQUEST_VPN_PREPARE = 1;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Core core;
    private WebView webView;
    private View controlBar;
    private TextView statusText;
    private Spinner dnsSpinner;
    /** True while the web headers PiP/Fullscreen buttons are bridged to native. */
    private boolean nativeFullscreen;
    private boolean polling;
    /** Set when the user denies the VPN permission; don't nag on every resume. */
    private boolean vpnPermissionDenied;
    /** True while the system VPN permission dialog is showing. */
    private boolean vpnPrepareRequested;

    private final Runnable statusPoll = new Runnable() {
        @Override
        public void run() {
            updateStatusUi();
            mainHandler.postDelayed(this, 2000);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        buildUi();
        enterImmersiveMode();

        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 2);
        }

        // Go core: creation + start does file IO, keep it off the UI thread.
        OpenRadarApp app = (OpenRadarApp) getApplication();
        new Thread(() -> {
            try {
                core = app.core();
                core.start();
                mainHandler.post(() -> {
                    if (!polling) {
                        polling = true;
                        mainHandler.post(statusPoll);
                    }
                    waitForServerAndLoad();
                    ensureVpnStarted();
                });
            } catch (Exception e) {
                Log.e(TAG, "failed to start Go core", e);
                mainHandler.post(() -> statusText.setText("Core start failed: " + e.getMessage()));
            }
        }, "openradar-core-start").start();
    }

    @Override
    protected void onResume() {
        super.onResume();
        enterImmersiveMode();
        // Auto-start the tunnel whenever the app comes to the foreground and
        // it isn't already running (e.g. service was killed while we were
        // away but the activity survived). The foreground service keeps it
        // running in the background until the task is removed.
        ensureVpnStarted();
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#14161A"));

        LinearLayout bar = new LinearLayout(this);
        controlBar = bar;
        bar.setOrientation(LinearLayout.HORIZONTAL);
        int pad = (int) (8 * getResources().getDisplayMetrics().density);
        bar.setPadding(pad, pad, pad, pad);

        statusText = new TextView(this);
        statusText.setTextColor(Color.WHITE);
        statusText.setTextSize(13);
        statusText.setText("Starting…");
        LinearLayout.LayoutParams statusParams = new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        bar.addView(statusText, statusParams);

        // DNS mode for the VPN tunnel: "DNS: ISP" (default) forwards queries
        // to the underlying network's resolver (works when the ISP blocks
        // public DNS); "DNS: Publik" uses 8.8.8.8/1.1.1.1. Read by
        // TunService whenever the tunnel (re)starts.
        dnsSpinner = new Spinner(this);
        ArrayAdapter<CharSequence> dnsAdapter = ArrayAdapter.createFromResource(
                this, R.array.dns_modes, android.R.layout.simple_spinner_item);
        dnsAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        dnsSpinner.setAdapter(dnsAdapter);
        SharedPreferences prefs = getSharedPreferences(TunService.PREFS_NAME, MODE_PRIVATE);
        boolean publicMode = TunService.DNS_MODE_PUBLIC.equals(
                prefs.getString(TunService.PREF_DNS_MODE, TunService.DNS_MODE_AUTO));
        dnsSpinner.setSelection(publicMode ? 1 : 0);
        dnsSpinner.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                String mode = position == 1 ? TunService.DNS_MODE_PUBLIC : TunService.DNS_MODE_AUTO;
                getSharedPreferences(TunService.PREFS_NAME, MODE_PRIVATE)
                        .edit().putString(TunService.PREF_DNS_MODE, mode).apply();
                if (core != null && core.tunRunning()) {
                    Toast.makeText(MainActivity.this,
                            "Mode DNS berlaku setelah aplikasi ditutup & dibuka lagi", Toast.LENGTH_SHORT).show();
                }
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {
            }
        });
        bar.addView(dnsSpinner);

        root.addView(bar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#14161A"));
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
        webView.getSettings().setLoadWithOverviewMode(true);
        webView.getSettings().setUseWideViewPort(true);
        // WebView lacks the Fullscreen/PiP web APIs Chrome has, so the web
        // header buttons delegate to these native actions instead.
        webView.addJavascriptInterface(new NativeBridge(), "OpenRadarNative");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        WebResourceError error) {
                if (request.isForMainFrame()) {
                    Log.w(TAG, "WebView load error: " + error.getDescription());
                }
            }
        });
        root.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        setContentView(root);
    }

    private void waitForServerAndLoad() {
        new Thread(() -> {
            boolean up = false;
            long deadline = System.currentTimeMillis() + 15_000;
            while (System.currentTimeMillis() < deadline) {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) new URL(RADAR_URL).openConnection();
                    conn.setConnectTimeout(500);
                    conn.setReadTimeout(500);
                    if (conn.getResponseCode() == 200) {
                        up = true;
                        break;
                    }
                } catch (Exception ignored) {
                } finally {
                    if (conn != null) {
                        conn.disconnect();
                    }
                }
                try {
                    Thread.sleep(200);
                } catch (InterruptedException e) {
                    return;
                }
            }
            final boolean ready = up;
            mainHandler.post(() -> {
                if (ready) {
                    webView.loadUrl(RADAR_URL);
                } else {
                    statusText.setText("Server not ready on 127.0.0.1:5001");
                }
            });
        }, "openradar-wait-server").start();
    }

    /**
     * Starts the VPN tunnel (via TunService) if it isn't running yet,
     * asking for the system VPN permission first when needed. Safe to call
     * repeatedly: no-ops while the tunnel is up or after a denial.
     */
    private void ensureVpnStarted() {
        if (vpnPermissionDenied || vpnPrepareRequested || TunNative.nativeIsRunning()) {
            return;
        }
        if (core != null && core.tunRunning()) {
            return;
        }
        Intent prepare = VpnService.prepare(this);
        if (prepare != null) {
            vpnPrepareRequested = true;
            startActivityForResult(prepare, REQUEST_VPN_PREPARE);
        } else {
            startVpnService();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_VPN_PREPARE) {
            vpnPrepareRequested = false;
            if (resultCode == RESULT_OK) {
                startVpnService();
            } else {
                vpnPermissionDenied = true;
                statusText.setText("VPN permission denied — reopen app to grant it");
            }
        }
    }

    private void startVpnService() {
        Intent intent = new Intent(this, TunService.class);
        if (Build.VERSION.SDK_INT >= 26) {
            startForegroundService(intent);
        } else {
            startService(intent);
        }
        mainHandler.postDelayed(this::updateStatusUi, 500);
    }

    /**
     * Bridge for the web header PiP/Fullscreen buttons. Android WebView
     * reports neither document.fullscreenEnabled nor
     * document.pictureInPictureEnabled, so the buttons would stay hidden;
     * with this bridge present the web UI shows them and forwards clicks
     * here. Desktop Chrome (no bridge) keeps using the web APIs.
     * JavascriptInterface calls arrive on a background thread, so each
     * action hops to the main thread and reports its resulting state.
     */
    private final class NativeBridge {
        @JavascriptInterface
        public boolean toggleFullscreen() {
            boolean[] result = {nativeFullscreen};
            runOnMainBlocking(() -> {
                setNativeFullscreen(!nativeFullscreen);
                result[0] = nativeFullscreen;
            });
            return result[0];
        }

        @JavascriptInterface
        public boolean togglePictureInPicture() {
            boolean[] result = {isInPictureInPictureMode()};
            runOnMainBlocking(() -> result[0] = togglePictureInPictureInternal());
            return result[0];
        }
    }

    private void runOnMainBlocking(Runnable action) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            action.run();
            return;
        }
        CountDownLatch done = new CountDownLatch(1);
        mainHandler.post(() -> {
            try {
                action.run();
            } finally {
                done.countDown();
            }
        });
        try {
            done.await(2, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private void setNativeFullscreen(boolean active) {
        nativeFullscreen = active;
        if (controlBar != null) {
            controlBar.setVisibility(active ? View.GONE : View.VISIBLE);
        }
        if (active) {
            enterImmersiveMode();
        }
        notifyFullscreenChanged(active);
    }

    private void notifyFullscreenChanged(boolean active) {
        if (webView == null) {
            return;
        }
        webView.evaluateJavascript(
                "document.dispatchEvent(new CustomEvent('openRadarFullscreenChange',"
                        + "{detail:{isActive:" + active + "}}))", null);
    }

    private boolean togglePictureInPictureInternal() {
        if (Build.VERSION.SDK_INT < 26) {
            return false;
        }
        if (isInPictureInPictureMode()) {
            // Input is not delivered while in PiP; the system expand/close
            // controls exit it and onPictureInPictureModeChanged re-syncs JS.
            return true;
        }
        if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) {
            return false;
        }
        // Square window like the radar canvas: browser PiP shows only that
        // composite canvas, so the map fills the whole PiP window instead
        // of being shrunk inside the full page (header/sidebar/lists).
        PictureInPictureParams.Builder builder = new PictureInPictureParams.Builder()
                .setAspectRatio(new Rational(1, 1));
        if (webView != null) {
            Rect rect = new Rect();
            if (webView.getGlobalVisibleRect(rect)) {
                builder.setSourceRectHint(rect);
            }
        }
        if (Build.VERSION.SDK_INT >= 31) {
            builder.setSeamlessResizeEnabled(true);
        }
        try {
            // Map-only layout before entering, so the transition already
            // shows the radar canvas the PiP window will contain.
            setNativePipMode(true);
            boolean entered = enterPictureInPictureMode(builder.build());
            if (!entered) {
                setNativePipMode(false);
            }
            return entered;
        } catch (Exception e) {
            Log.w(TAG, "enterPictureInPictureMode failed", e);
            setNativePipMode(false);
            return false;
        }
    }

    /**
     * Toggles the map-only CSS mode in the web UI (see radar.gohtml): while
     * active, everything but the radar canvas is hidden, mirroring what
     * browser PiP displays. Restored when PiP exits.
     */
    private void setNativePipMode(boolean active) {
        if (webView == null) {
            return;
        }
        webView.evaluateJavascript(
                "document.body && document.body.classList."
                        + (active ? "add" : "remove") + "('openradar-native-pip')", null);
    }

    private void notifyPipChanged(boolean active) {
        if (webView == null) {
            return;
        }
        webView.evaluateJavascript(
                "document.dispatchEvent(new CustomEvent('pipStatusChange',"
                        + "{detail:{status:'" + (active ? "started" : "stopped")
                        + "',isActive:" + active + "}}))", null);
    }

    private void enterImmersiveMode() {
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
        }
        android.view.View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(
                android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | android.view.View.SYSTEM_UI_FLAG_FULLSCREEN
                        | android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        enterImmersiveMode();
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        if (isInPictureInPictureMode) {
            // Compact layout: hide the control bar, keep only the WebView,
            // and make the web UI map-only like browser PiP.
            if (controlBar != null) {
                controlBar.setVisibility(View.GONE);
            }
            setNativePipMode(true);
        } else {
            if (controlBar != null && !nativeFullscreen) {
                controlBar.setVisibility(View.VISIBLE);
            }
            setNativePipMode(false);
            enterImmersiveMode();
        }
        // Keep the web PiP button label in sync (entered via button or
        // exited via the system PiP expand/close controls).
        notifyPipChanged(isInPictureInPictureMode);
    }

    private void updateStatusUi() {
        if (core == null) {
            return;
        }
        try {
            JSONObject st = new JSONObject(core.status());
            boolean http = st.optBoolean("httpRunning", false);
            boolean tun = st.optBoolean("tunRunning", false);
            long processed = st.optLong("packetsProcessed", 0);
            long errors = st.optLong("packetsErrors", 0);
            // Show the physical connection the tunnel rides on (Wi-Fi /
            // cellular / ethernet), like PCAPdroid reports it, e.g. "VPN on (Wi-Fi)".
            String via = tun ? UnderlyingNetwork.transportLabel(
                    getSystemService(ConnectivityManager.class)) : "";
            String vpn = "VPN " + (tun ? "on" : "off") + (via.isEmpty() ? "" : " (" + via + ")");
            statusText.setText("HTTP " + (http ? "●" : "○")
                    + "  " + vpn
                    + "  pkts " + processed + "  err " + errors);
        } catch (Exception e) {
            statusText.setText(core.status());
        }
    }

    @Override
    public void onBackPressed() {
        if (nativeFullscreen) {
            setNativeFullscreen(false);
        } else if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.destroy();
        }
        if (isFinishing()) {
            stopService(new Intent(this, TunService.class));
            if (core != null) {
                Core c = core;
                new Thread(c::stop, "openradar-core-stop").start();
            }
        }
        super.onDestroy();
    }
}
