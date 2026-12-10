package kr.co.job24.baro;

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

/**
 * 앱 안 인쇄: 지금 웹뷰 화면을 안드로이드 인쇄창(PrintManager)으로 보낸다. 인쇄창에서 "PDF로 저장"을 고르면 PDF 파일이 된다.
 * 사이트의 "PDF로 저장"(src/features/app-ui/app-pdf.ts)이 인쇄 전용 사본을 깔아 둔 뒤 부른다. 인쇄 때는 사이트의 인쇄 규칙(@media print)이
 * 문서만 남긴다. 웹뷰가 window.print 를 받지 않아 만든 것이다. 이 플러그인이 없는 옛 빌드는 사이트가 휴대폰 브라우저로 인쇄 화면을 연다.
 * 등록은 MainActivity.onCreate.
 */
@CapacitorPlugin(name = "BaroPrint")
public class BaroPrintPlugin extends Plugin {

    /** { name: 인쇄 작업 이름(PDF 파일 이름으로 쓰인다) } → 인쇄창을 띄우면 끝난다 */
    @PluginMethod
    public void print(PluginCall call) {
        final String name = call.getString("name", "바로취업");
        getActivity().runOnUiThread(() -> {
            WebView webView = getBridge().getWebView();
            PrintManager printManager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
            if (webView == null || printManager == null) {
                call.reject("인쇄 화면을 열지 못했어요");
                return;
            }
            try {
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(name);
                PrintAttributes attributes = new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build();
                printManager.print(name, adapter, attributes);
                JSObject result = new JSObject();
                result.put("completed", true);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("인쇄 화면을 열지 못했어요", e);
            }
        });
    }
}
