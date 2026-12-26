package com.udhaarkhata.app;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "LedgerPrinter")
public class LedgerPrinter extends Plugin {
    @PluginMethod
    public void print(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                String title = "Udhaar Khata";
                manager.print(title, getBridge().getWebView().createPrintDocumentAdapter(title),
                    new PrintAttributes.Builder().build());
                call.resolve();
            } catch (RuntimeException error) {
                call.reject("Cannot print", error);
            }
        });
    }
}
