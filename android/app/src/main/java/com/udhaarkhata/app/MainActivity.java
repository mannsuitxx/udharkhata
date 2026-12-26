package com.udhaarkhata.app;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.LayerDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LedgerPrinter.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        ColorDrawable topBg = new ColorDrawable(Color.parseColor("#0F766E"));
        ColorDrawable bottomBg = new ColorDrawable(Color.parseColor("#1C1917"));
        LayerDrawable bg = new LayerDrawable(new Drawable[] { topBg, bottomBg });
        bg.setLayerGravity(0, Gravity.TOP | Gravity.FILL_HORIZONTAL);
        bg.setLayerGravity(1, Gravity.BOTTOM | Gravity.FILL_HORIZONTAL);

        View content = findViewById(android.R.id.content);
        View decor = getWindow().getDecorView();
        decor.setBackground(bg);

        ViewCompat.setOnApplyWindowInsetsListener(content, (v, windowInsets) -> {
            Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                            | WindowInsetsCompat.Type.displayCutout()
                            | WindowInsetsCompat.Type.ime()
            );
            bg.setLayerHeight(0, Math.max(bars.top, 1));
            bg.setLayerHeight(1, Math.max(bars.bottom, 1));
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
    }
}
