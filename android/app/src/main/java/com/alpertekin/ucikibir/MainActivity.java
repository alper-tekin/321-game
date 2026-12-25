package com.alpertekin.ucikibir;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Oyunun tek ekranı. Sayfa sitenin kendi adresiyle açılır ama dosyaları paketten okunur: uygulama çevrimdışı da,
 * sunucu uyurken de hemen açılır. Oyun verisi (/api) ve canlı bağlantı (/ws) her zaman sunucudan gelir.
 */
public class MainActivity extends ComponentActivity {
    private static final Uri SITE = Uri.parse(BuildConfig.SITE);
    private static final int OLDEST_CHROME = 108; // site.css'in kullandığı dvh, :has ve kapsayıcı sorguları

    private WebView web;
    private FrameLayout root;
    private SharedPreferences prefs;
    private volatile boolean fromSite; // paketteki ekranlar eskidi, siteninkiler açılıyor
    private volatile boolean ready;    // ilk sayfa çizildi, açılış ekranı kalkabilir

    @Override
    protected void onCreate(Bundle saved) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        super.onCreate(saved);
        long started = System.currentTimeMillis();
        splash.setKeepOnScreenCondition(() -> !ready && System.currentTimeMillis() - started < 4000);

        prefs = getSharedPreferences("uygulama", MODE_PRIVATE);
        fromSite = prefs.getInt("minApp", 0) > BuildConfig.EKRAN_SURUMU;

        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.zemin));
        setContentView(root);
        fitSystemBars();
        openWebView(startUrl(getIntent()));
        checkVersion();

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // Sayfa geri tuşunu kullanmadıysa (girişte) uygulama arka plana geçer
                web.evaluateJavascript("!!(window.geriTusu && window.geriTusu())", used -> {
                    if (!"true".equals(used)) moveTaskToBack(true);
                });
            }
        });
    }

    /** Sayfa durum çubuğunun, gezinme çubuğunun ve klavyenin altında kalmaz. */
    private void fitSystemBars() {
        if (Build.VERSION.SDK_INT < 30) return; // eski sürümlerde sistem kendisi ayırır
        getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openWebView(String url) {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.zemin));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100); // ekranlar yüksekliğe göre ölçeklenir, büyük yazı tahtayı taşırır
        Matcher chrome = Pattern.compile("Chrome/(\\d+)").matcher(s.getUserAgentString());
        if (chrome.find() && Integer.parseInt(chrome.group(1)) < OLDEST_CHROME) Toast.makeText(this, R.string.webview_eski, Toast.LENGTH_LONG).show();
        s.setUserAgentString(s.getUserAgentString() + " UcIkiBir/" + BuildConfig.VERSION_NAME);
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        web.addJavascriptInterface(new Phone(), "Telefon");
        web.setWebViewClient(new Client());
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.loadUrl(url);
    }

    /** Davet linkiyle açıldıysa oda kodu taşınır; linkin geri kalanı alınmaz. */
    private static String startUrl(Intent intent) {
        String room = room(intent);
        return BuildConfig.SITE + "/" + (room == null ? "" : "?oda=" + room);
    }

    private static String room(Intent intent) {
        Uri link = Intent.ACTION_VIEW.equals(intent.getAction()) ? intent.getData() : null;
        String code = link != null && link.isHierarchical() ? link.getQueryParameter("oda") : null;
        return code != null && code.matches("\\d{4}") ? code : null;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (room(intent) != null) web.loadUrl(startUrl(intent));
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush(); // oturum çerezi, telefon uygulamayı kapatsa da kalsın
    }

    @Override
    protected void onDestroy() {
        root.removeAllViews();
        web.destroy();
        super.onDestroy();
    }

    /** Sunucu paketteki ekranlardan yenisini istiyorsa siteninkilere geçilir; karar saklanır. */
    private void checkVersion() {
        Thread t = new Thread(() -> {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(BuildConfig.SITE + "/app.json").openConnection();
                c.setConnectTimeout(15_000);
                c.setReadTimeout(90_000); // uyuyan sunucu bir dakikada uyanır
                try (InputStream in = c.getInputStream()) {
                    int min = new JSONObject(new String(read(in), StandardCharsets.UTF_8)).getInt("minApp");
                    prefs.edit().putInt("minApp", min).apply();
                    if (min > BuildConfig.EKRAN_SURUMU && !fromSite) runOnUiThread(() -> {
                        if (isDestroyed()) return;
                        // Odadaki oyuncunun ekranı yenilenmez; geçiş sonraki açılışta olur
                        web.evaluateJavascript("localStorage.getItem('room')", room -> {
                            if (!"null".equals(room)) return;
                            fromSite = true;
                            web.reload();
                        });
                    });
                } finally {
                    c.disconnect();
                }
            } catch (Exception ignored) {
                // çevrimdışı ya da dosya yok: paketteki ekranlarla devam
            }
        });
        t.setDaemon(true);
        t.start();
    }

    private static byte[] read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16_384];
        for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
        return out.toByteArray();
    }

    /** Sayfadaki window.Telefon */
    private final class Phone {
        @JavascriptInterface
        public void hazir() {
            ready = true;
        }

        @JavascriptInterface
        public void paylas(String title, String text) {
            Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, text);
            runOnUiThread(() -> startActivity(Intent.createChooser(send, getString(R.string.paylas))));
        }
    }

    private final class Client extends WebViewClient {
        private boolean ours(Uri u) {
            return SITE.getScheme().equals(u.getScheme()) && SITE.getAuthority().equals(u.getAuthority());
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (fromSite || !ours(u) || !"GET".equals(request.getMethod())) return null;
            String path = u.getPath() == null || u.getPath().equals("/") || u.getPath().isEmpty() ? "/index.html" : u.getPath();
            if (path.startsWith("/api/") || path.equals("/ws") || path.contains("..")) return null;
            try (InputStream in = getAssets().open("oyun" + path)) {
                byte[] body = read(in);
                Map<String, String> headers = path.endsWith(".html")
                        ? Map.of("Cache-Control", "no-store", "Content-Security-Policy", policy(new String(body, StandardCharsets.UTF_8)))
                        : Map.of("Cache-Control", "no-store");
                return new WebResourceResponse(type(path), path.endsWith(".woff2") ? null : "utf-8", 200, "OK", headers, new java.io.ByteArrayInputStream(body));
            } catch (Exception notBundled) {
                return null; // pakette olmayan dosya sunucudan istenir
            }
        }

        /** site.js ile aynı güvenlik politikası: satır içi betiklerden yalnız paketteki çalışır. */
        private String policy(String html) throws Exception {
            StringBuilder inline = new StringBuilder();
            Matcher m = Pattern.compile("<script>([\\s\\S]*?)</script>").matcher(html);
            while (m.find()) {
                byte[] hash = MessageDigest.getInstance("SHA-256").digest(m.group(1).getBytes(StandardCharsets.UTF_8));
                inline.append(" 'sha256-").append(Base64.encodeToString(hash, Base64.NO_WRAP)).append('\'');
            }
            return "default-src 'self'; script-src 'self'" + inline + "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' "
                    + BuildConfig.SITE.replaceFirst("^http", "ws") + "; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
        }

        private String type(String path) {
            switch (path.substring(path.lastIndexOf('.') + 1)) {
                case "html": return "text/html";
                case "js": return "text/javascript"; // modüller başka türle çalışmaz
                case "css": return "text/css";
                case "svg": return "image/svg+xml";
                case "woff2": return "font/woff2";
                default: return "application/octet-stream";
            }
        }

        /** Site dışındaki adresler tarayıcıda açılır, uygulamanın içinde değil. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (ours(u)) return false;
            if ("https".equals(u.getScheme()) || "mailto".equals(u.getScheme())) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
            }
            return true;
        }

        /** Siteden açılırken ana sayfa gelmediyse (çevrimdışı) paketteki ekranlara dönülür. */
        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
            if (!request.isForMainFrame() || !fromSite) return;
            fromSite = false;
            view.post(() -> view.loadUrl(BuildConfig.SITE + "/"));
        }

        /** Telefon bellek için sayfayı kapattıysa yeniden açılır; oyuncu odasına döner. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            root.removeView(view);
            view.destroy();
            openWebView(BuildConfig.SITE + "/");
            return true;
        }
    }
}
