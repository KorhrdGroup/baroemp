package kr.co.job24.baro.kakao;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.kakao.sdk.auth.model.OAuthToken;
import com.kakao.sdk.common.model.AuthError;
import com.kakao.sdk.common.model.AuthErrorCause;
import com.kakao.sdk.common.KakaoSdk;
import com.kakao.sdk.common.model.ClientError;
import com.kakao.sdk.common.model.ClientErrorCause;
import com.kakao.sdk.user.UserApiClient;
import kotlin.Unit;
import kotlin.jvm.functions.Function2;

/**
 * 카카오 로그인(안드로이드). 카카오톡이 깔려 있으면 카카오톡으로, 아니면 카카오 계정 화면으로 로그인한다.
 * 돌려주는 것은 카카오 액세스 토큰 하나뿐이다 — 회원 확인 · 세션 발급은 사이트 서버(/api/auth/kakao/native)가 한다.
 * 앱 키는 capacitor.config.ts 의 plugins.BaroKakaoLogin.appKey (네이티브 앱 키, 공개용).
 */
@CapacitorPlugin(name = "BaroKakaoLogin")
public class BaroKakaoLoginPlugin extends Plugin {

    private boolean ready = false;

    @Override
    public void load() {
        String appKey = getConfig().getString("appKey");
        if (appKey == null || appKey.isEmpty()) return;
        KakaoSdk.init(getContext(), appKey);
        ready = true;
    }

    @PluginMethod
    public void login(PluginCall call) {
        if (!ready || getActivity() == null) {
            call.reject("카카오 앱 키가 없습니다.", "NOT_CONFIGURED");
            return;
        }
        getActivity().runOnUiThread(() -> {
            UserApiClient api = UserApiClient.getInstance();
            if (api.isKakaoTalkLoginAvailable(getContext())) {
                api.loginWithKakaoTalk(getActivity(), (token, error) -> {
                    if (error != null) {
                        // 카카오톡에서 취소했으면 끝낸다. 다른 오류(카카오톡에 로그인 안 됨 등)면 카카오 계정 화면으로 한 번 더.
                        if (isCancelled(error)) call.reject("취소했어요.", "CANCELLED");
                        else loginWithAccount(call);
                        return Unit.INSTANCE;
                    }
                    finish(call, token);
                    return Unit.INSTANCE;
                });
            } else {
                loginWithAccount(call);
            }
        });
    }

    private void loginWithAccount(PluginCall call) {
        Function2<OAuthToken, Throwable, Unit> callback = (token, error) -> {
            if (error != null) {
                if (isCancelled(error)) call.reject("취소했어요.", "CANCELLED");
                else call.reject("카카오 로그인에 실패했어요.", "FAILED");
                return Unit.INSTANCE;
            }
            finish(call, token);
            return Unit.INSTANCE;
        };
        UserApiClient.getInstance().loginWithKakaoAccount(getActivity(), callback);
    }

    private void finish(PluginCall call, OAuthToken token) {
        if (token == null) {
            call.reject("카카오 로그인에 실패했어요.", "FAILED");
            return;
        }
        JSObject result = new JSObject();
        result.put("accessToken", token.getAccessToken());
        call.resolve(result);
    }

    private static boolean isCancelled(Throwable error) {
        // 카카오톡 · 계정 화면을 닫음(Cancelled), 또는 동의 화면에서 "취소"(access_denied).
        if (error instanceof ClientError) return ((ClientError) error).getReason() == ClientErrorCause.Cancelled;
        if (error instanceof AuthError) return ((AuthError) error).getReason() == AuthErrorCause.AccessDenied;
        return false;
    }
}
