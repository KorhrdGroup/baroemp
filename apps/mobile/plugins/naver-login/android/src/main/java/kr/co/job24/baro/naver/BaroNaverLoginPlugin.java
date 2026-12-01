package kr.co.job24.baro.naver;

import androidx.annotation.NonNull;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.navercorp.nid.NidOAuth;
import com.navercorp.nid.core.data.datastore.NidOAuthInitializingCallback;
import com.navercorp.nid.oauth.util.NidOAuthCallback;

/**
 * 네이버 로그인(안드로이드). 네이버 앱이 깔려 있으면 네이버 앱으로, 아니면 커스텀 탭(브라우저)으로 로그인한다.
 * 돌려주는 것은 네이버 액세스 토큰 · 리프레시 토큰뿐이다 — 회원 확인 · 세션 발급은 사이트 서버(/api/auth/naver/native)가 한다.
 * 설정은 capacitor.config.ts 의 plugins.BaroNaverLogin (clientId · clientSecret · appName).
 */
@CapacitorPlugin(name = "BaroNaverLogin")
public class BaroNaverLoginPlugin extends Plugin {

    private static final String USER_CANCEL = "user_cancel";
    // SDK 는 initialize 뒤 준비 작업을 따로 돌린다. 그 사이 requestLogin 을 부르면 콜백이 아예 오지 않아 단추가 잠기므로,
    // 준비가 끝났다는 콜백을 받은 뒤에만 true 로 둔다.
    private volatile boolean ready = false;

    @Override
    public void load() {
        String clientId = getConfig().getString("clientId");
        String clientSecret = getConfig().getString("clientSecret");
        String appName = getConfig().getString("appName", "한평생 바로취업");
        if (clientId == null || clientId.isEmpty() || clientSecret == null || clientSecret.isEmpty()) return;
        NidOAuth.INSTANCE.initialize(getContext(), clientId, clientSecret, appName, new NidOAuthInitializingCallback() {
            @Override
            public void onSuccess() {
                ready = true;
            }

            @Override
            public void onFailure(@NonNull Exception e) {
                ready = false;
            }
        });
    }

    @PluginMethod
    public void login(PluginCall call) {
        if (!ready || getActivity() == null) {
            call.reject("네이버 로그인 설정이 없습니다.", "NOT_CONFIGURED");
            return;
        }
        getActivity().runOnUiThread(() -> {
            // 전에 받아 둔 토큰이 남아 있으면 화면 없이 그 계정으로 끝나 버린다 — 지우고 시작한다(앱 안 토큰만 지움).
            NidOAuth.INSTANCE.logout(new NidOAuthCallback() {
                @Override
                public void onSuccess() {
                    startLogin(call);
                }

                @Override
                public void onFailure(@NonNull String errorCode, @NonNull String errorDesc) {
                    startLogin(call);
                }
            });
        });
    }

    private void startLogin(PluginCall call) {
        if (getActivity() == null) {
            call.reject("네이버 로그인에 실패했어요.", "FAILED");
            return;
        }
        // 앱이 막 켜졌거나 돌아온 직후 SDK 가 아직 준비 중이면 requestLogin 이 아무 결과도 주지 않는다 — 웹 로그인으로 넘긴다.
        // (NidOAuthLoginState 는 패키지 이름이 "enum" 이라 자바에서 이름으로 가져올 수 없어 값 이름으로 비교한다.)
        String state = NidOAuth.INSTANCE.getState().name();
        if ("NEED_INIT".equals(state) || "OAUTH_DATA_INITIALIZING".equals(state)) {
            call.reject("네이버 로그인을 준비하고 있어요.", "NOT_READY");
            return;
        }
        getActivity().runOnUiThread(() ->
            NidOAuth.INSTANCE.requestLogin(getActivity(), new NidOAuthCallback() {
                @Override
                public void onSuccess() {
                    String access = NidOAuth.INSTANCE.getAccessToken();
                    String refresh = NidOAuth.INSTANCE.getRefreshToken();
                    if (access == null || access.isEmpty() || refresh == null || refresh.isEmpty()) {
                        call.reject("네이버 로그인에 실패했어요.", "FAILED");
                        return;
                    }
                    JSObject result = new JSObject();
                    result.put("accessToken", access);
                    result.put("refreshToken", refresh);
                    // 토큰은 서버로 넘기고 기기에는 남기지 않는다(한 기기를 여러 사람이 쓸 때 다음 로그인이 이전 계정으로 이어지지 않게).
                    NidOAuth.INSTANCE.logout(new NidOAuthCallback() {
                        @Override
                        public void onSuccess() {}

                        @Override
                        public void onFailure(@NonNull String errorCode, @NonNull String errorDesc) {}
                    });
                    call.resolve(result);
                }

                @Override
                public void onFailure(@NonNull String errorCode, @NonNull String errorDesc) {
                    if (USER_CANCEL.equals(errorCode)) call.reject("취소했어요.", "CANCELLED");
                    else call.reject("네이버 로그인에 실패했어요.", "FAILED");
                }
            })
        );
    }
}
