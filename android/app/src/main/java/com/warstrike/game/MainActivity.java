package com.warstrike.game;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.graphics.Canvas;
import android.graphics.PixelFormat;
import android.util.Log;
import android.view.Display;
import android.view.InputDevice;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/** Full-screen shell around the game. Every file is served from the APK, so it runs offline. */
public class MainActivity extends Activity {
    // A name reserved for app assets. A real https origin is needed for JavaScript modules and saved settings.
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private WebView web;
    private int crashes = 0;
    private volatile int hz = 60;      // the mode in use
    private int best = 60;    // the fastest one this screen has
    private SurfaceHolder vote;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        fastestScreenMode();
        // adb shell am start -n com.warstrike.game/.MainActivity --ez debug true   writes frame rate and state to the log
        best = hz;
        open(START + "?hz=" + hz + (getIntent().getBooleanExtra("debug", false) ? "&debug=1" : ""));
    }

    /** Ask for the highest refresh rate at the current resolution (90, 120, 144 Hz...). The system may still say no, for example in battery saver. */
    private void fastestScreenMode() {
        Display d = Build.VERSION.SDK_INT >= 30 ? getDisplay() : getWindowManager().getDefaultDisplay();
        if (d == null) return;
        Display.Mode best = d.getMode();
        for (Display.Mode m : d.getSupportedModes())
            if (m.getPhysicalWidth() == best.getPhysicalWidth() && m.getPhysicalHeight() == best.getPhysicalHeight() && m.getRefreshRate() > best.getRefreshRate()) best = m;
        WindowManager.LayoutParams p = getWindow().getAttributes();
        p.preferredDisplayModeId = best.getModeId();
        p.preferredRefreshRate = best.getRefreshRate(); // some makers read only this one
        getWindow().setAttributes(p);
        if (Build.VERSION.SDK_INT >= 35) getWindow().setFrameRatePowerSavingsBalanced(false); // Android 15 otherwise draws ordinary windows at 60
        hz = Math.round(best.getRefreshRate());
        Log.i("WARSTRIKE", "screen mode " + hz + " Hz");
    }

    /** The settings screen calls this with the player's frame limit (0 = none). Picks the slowest screen mode the limit divides evenly, so 60 runs on a 60 Hz screen and 72 on a 144 Hz one,
     *  or the fastest mode if none fits, and returns its refresh rate. */
    private class Shell {
        /** How warm the tablet is: Android's own status (0 cool to 6 shutting down) times 1000, plus how near it is to slowing down, in percent. */
        @JavascriptInterface public int heat() {
            if (Build.VERSION.SDK_INT < 29) return 0;
            try {
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                float room = Build.VERSION.SDK_INT >= 30 ? pm.getThermalHeadroom(10) : 0;
                return pm.getCurrentThermalStatus() * 1000 + (Float.isNaN(room) ? 0 : Math.max(0, Math.min(999, Math.round(room * 100))));
            } catch (RuntimeException e) { return 0; }
        }

        @JavascriptInterface public int setCap(int cap) {
            Display d = Build.VERSION.SDK_INT >= 30 ? getDisplay() : getWindowManager().getDefaultDisplay();
            if (d == null) return hz;
            Display.Mode now = d.getMode(), pick = null, top = now;
            for (Display.Mode m : d.getSupportedModes()) {
                if (m.getPhysicalWidth() != now.getPhysicalWidth() || m.getPhysicalHeight() != now.getPhysicalHeight()) continue;
                if (m.getRefreshRate() > top.getRefreshRate()) top = m;
                if (cap <= 0) continue;
                float k = m.getRefreshRate() / cap;
                if (Math.round(k) >= 1 && Math.abs(k - Math.round(k)) < .02f * Math.round(k) && (pick == null || m.getRefreshRate() < pick.getRefreshRate())) pick = m;
            }
            final Display.Mode use = pick == null ? top : pick;
            hz = Math.round(use.getRefreshRate());
            runOnUiThread(() -> {
                WindowManager.LayoutParams p = getWindow().getAttributes();
                p.preferredDisplayModeId = use.getModeId();
                p.preferredRefreshRate = use.getRefreshRate();
                getWindow().setAttributes(p);
                if (Build.VERSION.SDK_INT >= 35 && web != null) web.setRequestedFrameRate(hz);
                if (vote != null) castVote(vote);
                Log.i("WARSTRIKE", "frame limit " + cap + ", screen mode " + hz + " Hz");
            });
            return hz;
        }
    }

    private void open(String url) {
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(5, 11, 18));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100); // the HUD must not grow with the system font size
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false); // the page's own process counts as much as the app's
        web.addJavascriptInterface(new Shell(), "Shell"); // only pages from this app are ever loaded here
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) { Log.i("WARSTRIKE", m.messageLevel() + " " + m.message() + " @" + m.sourceId() + ":" + m.lineNumber()); return true; }
        });
        FrameLayout box = new FrameLayout(this);
        box.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 30 && hz > 61) box.addView(rateVote(), new FrameLayout.LayoutParams(1, 1, Gravity.BOTTOM | Gravity.END));
        setContentView(box);
        if (Build.VERSION.SDK_INT >= 35) web.setRequestedFrameRate(hz);
        web.requestFocus();
        web.loadUrl(url);
        hideBars();
    }

    /** A web page cannot ask for a frame rate, only a Surface can. This one is a single black pixel in the corner that votes for the fast mode on the game's behalf. */
    private SurfaceView rateVote() {
        SurfaceView v = new SurfaceView(this);
        v.getHolder().setFormat(PixelFormat.OPAQUE);
        v.getHolder().addCallback(new SurfaceHolder.Callback() {
            @Override public void surfaceCreated(SurfaceHolder h) { vote = h; }
            @Override public void surfaceChanged(SurfaceHolder h, int f, int w, int hgt) {
                castVote(h);
            }
            @Override public void surfaceDestroyed(SurfaceHolder h) { vote = null; }
        });
        return v;
    }

    private void castVote(SurfaceHolder h) {
        try {
            if (Build.VERSION.SDK_INT >= 31) h.getSurface().setFrameRate(hz, Surface.FRAME_RATE_COMPATIBILITY_DEFAULT, Surface.CHANGE_FRAME_RATE_ALWAYS);
            else if (Build.VERSION.SDK_INT >= 30) h.getSurface().setFrameRate(hz, Surface.FRAME_RATE_COMPATIBILITY_DEFAULT);
            Canvas c = h.lockCanvas();
            if (c != null) { c.drawColor(Color.BLACK); h.unlockCanvasAndPost(c); }
        } catch (RuntimeException e) { Log.w("WARSTRIKE", "frame rate vote failed: " + e); }
    }

    private class Client extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String path = u.getPath() == null || u.getPath().equals("/") ? "/index.html" : u.getPath();
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-cache");
            try {
                String type = mime(path);
                boolean text = type.startsWith("text/") || type.endsWith("json");
                return new WebResourceResponse(type, text ? "utf-8" : null, 200, "OK", h, getAssets().open("www" + path));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
            }
        }

        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (HOST.equals(r.getUrl().getHost())) return false;
            try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException ignored) { }
            return true;
        }

        /** Android can kill the graphics process when memory runs out. Restart on LOW instead of closing the app. */
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            Log.w("WARSTRIKE", "renderer gone, crashed=" + d.didCrash());
            v.destroy();
            if (crashes++ < 2) open(START + "?q=low&hz=" + best); else finish();
            return true;
        }
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".glb")) return "model/gltf-binary";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".jpg")) return "image/jpeg";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".woff")) return "font/woff";
        return "application/octet-stream";
    }

    private void hideBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getDecorView().getWindowInsetsController();
            if (c != null) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has) hideBars(); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); hideBars(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    /** Some controllers turn Circle into Back. In the game Circle is flares, so drop that event. */
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        boolean pad = (e.getSource() & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD || (e.getSource() & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
        if (e.getKeyCode() == KeyEvent.KEYCODE_BACK && pad) return true;
        return super.dispatchKeyEvent(e);
    }

    /** Back pauses the fight, then returns to the hangar, then leaves the app. */
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.WARSTRIKE ? WARSTRIKE.back() : false", r -> { if (!"true".equals(r)) finish(); });
    }
}
