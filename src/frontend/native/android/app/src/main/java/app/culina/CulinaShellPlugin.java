package app.culina;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Android counterpart to `CulinaShellPlugin.swift`: dynamic edge-to-edge system bar appearance,
 * launch cover release, and delivery of App Shortcut / ACTION_SEND share handoffs.
 */
@CapacitorPlugin(name = "CulinaShell")
public class CulinaShellPlugin extends Plugin {

    private static volatile CulinaShellPlugin activeInstance;
    private static volatile JSObject pendingAction;

    @Override
    public void load() {
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    public static void deliverAction(JSObject action) {
        CulinaShellPlugin plugin = activeInstance;
        if (plugin != null && plugin.hasListeners("action")) {
            plugin.notifyListeners("action", action);
        } else {
            pendingAction = action;
        }
    }

    @PluginMethod
    public void setAppearance(PluginCall call) {
        String mode = call.getString("mode", "system");
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity main) {
                main.applyAppearance(mode);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void ready(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity main) {
                main.releaseLaunchCover();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void endRefresh(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void setRefreshEnabled(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void consumePendingAction(PluginCall call) {
        JSObject result = new JSObject();
        JSObject action = pendingAction;
        pendingAction = null;
        result.put("action", action != null ? action : JSObject.NULL);
        call.resolve(result);
    }

    @PluginMethod
    public void scanBarcode(PluginCall call) {
        // Android WebView exposes Chromium's hardware-accelerated BarcodeDetector directly; fall back to inline viewfinder.
        call.reject("unavailable");
    }
}
