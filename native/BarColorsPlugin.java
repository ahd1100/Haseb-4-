package __PKG__;

import android.graphics.Color;
import android.view.View;
import android.view.Window;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BarColors")
public class BarColorsPlugin extends Plugin {

    @PluginMethod
    public void setColor(final PluginCall call) {
        final String color = call.getString("color");
        final boolean light = Boolean.TRUE.equals(call.getBoolean("light", false));
        if (color == null) {
            call.reject("color is required");
            return;
        }
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    int c = Color.parseColor(color);
                    Window w = getActivity().getWindow();
                    w.setStatusBarColor(c);
                    w.setNavigationBarColor(c);
                    View decor = w.getDecorView();
                    WindowInsetsControllerCompat ctl = WindowCompat.getInsetsController(w, decor);
                    ctl.setAppearanceLightStatusBars(light);
                    ctl.setAppearanceLightNavigationBars(light);
                    call.resolve();
                } catch (Exception e) {
                    call.reject("failed: " + e.getMessage());
                }
            }
        });
    }
}
