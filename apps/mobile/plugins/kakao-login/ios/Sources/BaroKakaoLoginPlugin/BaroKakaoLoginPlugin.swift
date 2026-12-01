import Capacitor
import Foundation
import KakaoSDKAuth
import KakaoSDKCommon
import KakaoSDKUser

/**
 카카오 로그인(아이폰). 카카오톡이 깔려 있으면 카카오톡을 열어 "동의" 한 번으로 돌아오고,
 없거나 카카오톡 로그인이 안 되면 카카오 계정 화면을 띄운다.
 돌려주는 것은 카카오 액세스 토큰 하나뿐이다 — 회원 확인 · 세션 발급은 사이트 서버(/api/auth/kakao/native)가 한다.
 앱 키는 capacitor.config.ts 의 plugins.BaroKakaoLogin.appKey (네이티브 앱 키, 공개용).
 */
@objc(BaroKakaoLoginPlugin)
public class BaroKakaoLoginPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BaroKakaoLoginPlugin"
    public let jsName = "BaroKakaoLogin"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "login", returnType: CAPPluginReturnPromise)
    ]

    private var ready = false

    override public func load() {
        guard let appKey = getConfig().getString("appKey"), !appKey.isEmpty else { return }
        KakaoSDK.initSDK(appKey: appKey)
        ready = true
        // 카카오톡에서 돌아올 때 여는 주소(kakao{앱키}://oauth?...)를 SDK 에 넘긴다.
        NotificationCenter.default.addObserver(self, selector: #selector(handleOpenUrl(_:)), name: .capacitorOpenURL, object: nil)
    }

    @objc private func handleOpenUrl(_ notification: Notification) {
        guard let object = notification.object as? [String: Any], let url = object["url"] as? URL else { return }
        Task { @MainActor in
            if AuthApi.isKakaoTalkLoginUrl(url) {
                _ = AuthController.handleOpenUrl(url: url)
            }
        }
    }

    @objc func login(_ call: CAPPluginCall) {
        guard ready else {
            call.reject("카카오 앱 키가 없습니다.", "NOT_CONFIGURED")
            return
        }
        DispatchQueue.main.async {
            if UserApi.isKakaoTalkLoginAvailable() {
                UserApi.shared.loginWithKakaoTalk { token, error in
                    if let error = error {
                        // 사용자가 카카오톡에서 취소했으면 그대로 끝낸다. 다른 오류면 카카오 계정 화면으로 한 번 더.
                        if Self.isCancelled(error) {
                            call.reject("취소했어요.", "CANCELLED")
                        } else {
                            self.loginWithAccount(call)
                        }
                        return
                    }
                    self.finish(call, token: token)
                }
            } else {
                self.loginWithAccount(call)
            }
        }
    }

    private func loginWithAccount(_ call: CAPPluginCall) {
        UserApi.shared.loginWithKakaoAccount { token, error in
            if let error = error {
                if Self.isCancelled(error) {
                    call.reject("취소했어요.", "CANCELLED")
                } else {
                    call.reject("카카오 로그인에 실패했어요.", "FAILED")
                }
                return
            }
            self.finish(call, token: token)
        }
    }

    private func finish(_ call: CAPPluginCall, token: OAuthToken?) {
        guard let token = token else {
            call.reject("카카오 로그인에 실패했어요.", "FAILED")
            return
        }
        call.resolve(["accessToken": token.accessToken])
    }

    private static func isCancelled(_ error: Error) -> Bool {
        guard let sdkError = error as? SdkError else { return false }
        // 카카오톡 · 계정 화면을 닫음(Cancelled), 또는 동의 화면에서 "취소"(access_denied).
        if case .ClientFailed(let reason, _) = sdkError, reason == .Cancelled { return true }
        if case .AuthFailed(let reason, _) = sdkError, reason == .AccessDenied { return true }
        return false
    }
}
