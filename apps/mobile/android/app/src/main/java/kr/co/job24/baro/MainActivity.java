package kr.co.job24.baro;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.util.regex.Pattern;

/**
 * 바로취업 앱 화면.
 * 알림톡 · 문자의 앱 링크(barojob://jobs/123 같은 주소)로 열리면 사이트의 그 화면(/jobs/123)을 띄운다.
 * - barojob://home 은 홈(/).
 * - 처음 켜질 때도 BridgeActivity 가 onCreate 끝에서 onNewIntent 를 불러 주므로, 켜져 있을 때와 같은 길로 처리된다.
 * - 사이트 안 경로만 연다(바깥 주소 · ".." 같은 값은 무시하고 그냥 앱만 연다).
 */
public class MainActivity extends BridgeActivity {

    private static final String SCHEME = "barojob";
    private static final String DEFAULT_SITE = "https://www.job24.co.kr";
    private static final Pattern SAFE_PATH = Pattern.compile("^/[A-Za-z0-9/_\\-.%]*$");
    private static final Pattern SAFE_QUERY = Pattern.compile("^[A-Za-z0-9=&_\\-.%+]*$");

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 앱 안 인쇄(이력서 · 자기소개서 "PDF로 저장"). 플러그인은 super.onCreate 전에 등록해야 사이트가 본다
        registerPlugin(BaroPrintPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openDeepLink(intent);
    }

    private void openDeepLink(Intent intent) {
        if (intent == null || getBridge() == null) return;
        Uri data = intent.getData();
        if (data == null || !SCHEME.equalsIgnoreCase(data.getScheme())) return;
        // "최근 앱"에서 다시 연 경우: 시스템이 맨 처음 앱을 켠 링크를 또 넘겨준다. 예전 화면이 다시 열리지 않게 건너뛴다.
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        String path = sitePath(data);
        if (path == null) return;
        String site = getBridge().getServerUrl();
        if (site == null || site.isEmpty()) site = DEFAULT_SITE;
        if (site.endsWith("/")) site = site.substring(0, site.length() - 1);
        final String target = site + path;
        final WebView webView = getBridge().getWebView();
        if (webView != null) webView.post(() -> webView.loadUrl(target));
        // 화면이 다시 만들어질 때(글꼴 크기 변경 등) 같은 링크를 또 열지 않게 비운다.
        intent.setData(null);
    }

    /** barojob://jobs/123?a=1 → /jobs/123?a=1, barojob://home → /. 안전하지 않으면 null. */
    static String sitePath(Uri uri) {
        String host = uri.getHost() == null ? "" : uri.getHost();
        String rest = uri.getEncodedPath() == null ? "" : uri.getEncodedPath();
        String path = "home".equalsIgnoreCase(host) && rest.isEmpty() ? "/" : "/" + host + rest;
        if (path.contains("..") || path.contains("//") || !SAFE_PATH.matcher(path).matches()) return null;
        String query = uri.getEncodedQuery();
        if (query == null || query.isEmpty()) return path;
        return SAFE_QUERY.matcher(query).matches() ? path + "?" + query : path;
    }
}
