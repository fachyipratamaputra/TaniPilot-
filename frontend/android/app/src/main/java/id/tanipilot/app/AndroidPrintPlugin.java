package id.tanipilot.app;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AndroidPrint")
public class AndroidPrintPlugin extends Plugin {

    @PluginMethod
    public void print(PluginCall call) {
        String requestedName = call.getString("jobName");
        String jobName = requestedName == null || requestedName.trim().isEmpty()
            ? "AGROWANA - Laporan"
            : requestedName.trim();

        getActivity().runOnUiThread(() -> {
            try {
                PrintManager printManager =
                    (PrintManager) getContext().getSystemService(Context.PRINT_SERVICE);
                WebView webView = getBridge().getWebView();
                if (printManager == null || webView == null) {
                    call.reject("Layanan cetak Android tidak tersedia.");
                    return;
                }

                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(jobName);
                PrintAttributes attributes = new PrintAttributes.Builder()
                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                    .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                    .build();
                printManager.print(jobName, adapter, attributes);

                JSObject result = new JSObject();
                result.put("started", true);
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Gagal membuka layanan cetak Android.", error);
            }
        });
    }
}
