package app.culina;

import android.content.ContentResolver;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Parcelable;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import app.culina.timers.CulinaTimersPlugin;
import app.culina.timers.TimerLaunch;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends BridgeActivity {

    private static final int LIGHT_SURFACE = Color.rgb(250, 249, 246); // #faf9f6
    private static final int DARK_SURFACE = Color.rgb(13, 20, 13); // #0d140d
    private static final int MAX_SHARED_PHOTOS = 8;
    private static final int MAX_PHOTO_BYTES = 10 * 1024 * 1024;

    private final ExecutorService shareExecutor = Executors.newSingleThreadExecutor();
    private String preferredMode = "system";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Part of this app, not an npm package, so registered by hand (docs/native-app-design.md, 4.4).
        registerPlugin(CulinaTimersPlugin.class);
        registerPlugin(CulinaShellPlugin.class);
        super.onCreate(savedInstanceState);

        configureEdgeToEdge();
        applyAppearance(preferredMode);

        TimerLaunch.handle(this, getIntent());
        handleIncomingIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        TimerLaunch.handle(this, intent);
        handleIncomingIntent(intent);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if ("system".equals(preferredMode)) {
            applyAppearance("system");
        }
    }

    @Override
    public void onDestroy() {
        shareExecutor.shutdownNow();
        super.onDestroy();
    }

    public void applyAppearance(String mode) {
        preferredMode = mode != null ? mode : "system";
        boolean dark;
        if ("dark".equals(preferredMode)) {
            dark = true;
        } else if ("light".equals(preferredMode)) {
            dark = false;
        } else {
            int nightMask = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            dark = nightMask == Configuration.UI_MODE_NIGHT_YES;
        }

        int surface = dark ? DARK_SURFACE : LIGHT_SURFACE;
        Window window = getWindow();
        window.getDecorView().setBackgroundColor(surface);
        if (bridge != null && bridge.getWebView() != null) {
            WebView webView = bridge.getWebView();
            webView.setBackgroundColor(surface);
        }

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!dark);
            controller.setAppearanceLightNavigationBars(!dark);
        }
    }

    public void releaseLaunchCover() {
        // Android 12+ SplashScreen dismisses automatically; ensure decor background matches current appearance.
        applyAppearance(preferredMode);
    }

    private void configureEdgeToEdge() {
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setNavigationBarContrastEnforced(false);
        }

        if (bridge != null && bridge.getWebView() != null) {
            WebView webView = bridge.getWebView();
            webView.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);
            webView.setLongClickable(false);
        }
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) {
            return;
        }

        String action = intent.getAction();
        if (Intent.ACTION_VIEW.equals(action)) {
            Uri data = intent.getData();
            if (data != null && "culina".equalsIgnoreCase(data.getScheme())) {
                String route = routeFromCustomUri(data);
                if (route != null) {
                    JSObject payload = new JSObject();
                    payload.put("kind", "route");
                    payload.put("path", route);
                    CulinaShellPlugin.deliverAction(payload);
                }
            }
            return;
        }

        if (Intent.ACTION_SEND.equals(action) || Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            handleShareIntent(intent, action);
        }
    }

    private String routeFromCustomUri(Uri data) {
        String host = data.getHost() != null ? data.getHost().toLowerCase() : "";
        String path = data.getPath() != null ? data.getPath().replaceAll("^/+", "") : "";
        String combined = path.isEmpty() ? host : host + "/" + path;
        String base;
        switch (combined) {
            case "shopping":
                base = "/week/shopping";
                break;
            case "plan":
            case "today":
                base = "/week/plan";
                break;
            case "cookbooks":
                base = "/cookbooks";
                break;
            case "diary":
                base = "/diary";
                break;
            case "recipes/new":
                base = "/recipes/new";
                break;
            default:
                base = combined.isEmpty() ? "/" : "/" + combined;
                break;
        }
        String query = data.getEncodedQuery();
        return (query != null && !query.isEmpty()) ? base + "?" + query : base;
    }

    private void handleShareIntent(Intent intent, String action) {
        String title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        List<Uri> uris = new ArrayList<>();

        if (Intent.ACTION_SEND.equals(action)) {
            Uri stream = getParcelableExtraCompat(intent, Intent.EXTRA_STREAM, Uri.class);
            if (stream != null) {
                uris.add(stream);
            }
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> streams = getParcelableArrayListExtraCompat(intent, Intent.EXTRA_STREAM, Uri.class);
            if (streams != null) {
                for (int i = 0; i < Math.min(streams.size(), MAX_SHARED_PHOTOS); i++) {
                    Uri u = streams.get(i);
                    if (u != null) {
                        uris.add(u);
                    }
                }
            }
        }

        if (uris.isEmpty()) {
            JSObject payload = new JSObject();
            payload.put("kind", "share");
            if (title != null) payload.put("title", title);
            if (text != null) payload.put("text", text);
            CulinaShellPlugin.deliverAction(payload);
            return;
        }

        final ContentResolver resolver = getContentResolver();
        shareExecutor.execute(() -> {
            JSArray photos = new JSArray();
            int index = 0;
            for (Uri uri : uris) {
                String mime = resolver.getType(uri);
                if (mime == null || (!mime.equals("image/jpeg") && !mime.equals("image/png") && !mime.equals("image/webp"))) {
                    continue;
                }
                byte[] bytes = readBoundedBytes(resolver, uri, MAX_PHOTO_BYTES);
                if (bytes == null || bytes.length == 0) {
                    continue;
                }
                JSObject photo = new JSObject();
                String ext = mime.equals("image/png") ? "png" : mime.equals("image/webp") ? "webp" : "jpg";
                photo.put("name", "shared-" + (++index) + "." + ext);
                photo.put("mimeType", mime);
                photo.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                photos.put(photo);
            }

            JSObject payload = new JSObject();
            payload.put("kind", "share");
            if (title != null) payload.put("title", title);
            if (text != null) payload.put("text", text);
            if (photos.length() > 0) payload.put("photos", photos);
            runOnUiThread(() -> CulinaShellPlugin.deliverAction(payload));
        });
    }

    private static byte[] readBoundedBytes(ContentResolver resolver, Uri uri, int maxBytes) {
        try (InputStream in = resolver.openInputStream(uri)) {
            if (in == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16 * 1024];
            int total = 0;
            int n;
            while ((n = in.read(buf)) != -1) {
                total += n;
                if (total > maxBytes) return null;
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        } catch (Exception ignored) {
            return null;
        }
    }

    @SuppressWarnings("deprecation")
    private static <T extends Parcelable> T getParcelableExtraCompat(Intent intent, String key, Class<T> clazz) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return intent.getParcelableExtra(key, clazz);
        }
        return intent.getParcelableExtra(key);
    }

    @SuppressWarnings("deprecation")
    private static <T extends Parcelable> ArrayList<T> getParcelableArrayListExtraCompat(
        Intent intent,
        String key,
        Class<T> clazz
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return intent.getParcelableArrayListExtra(key, clazz);
        }
        return intent.getParcelableArrayListExtra(key);
    }
}
