import Capacitor
import Foundation
import NidThirdPartyLogin

/**
 네이버 로그인(아이폰). 네이버 앱이 깔려 있으면 네이버 앱을 열어 "동의" 한 번으로 돌아오고, 없으면 앱 안 브라우저로 로그인한다.
 돌려주는 것은 네이버 액세스 토큰 · 리프레시 토큰뿐이다 — 회원 확인 · 세션 발급은 사이트 서버(/api/auth/naver/native)가 한다.
 서버는 리프레시 토큰을 우리 client_secret 으로 갱신해 보아 "우리 앱이 받은 토큰"인지 확인한다(남의 앱 토큰으로 들어오지 못하게).
 설정은 capacitor.config.ts 의 plugins.BaroNaverLogin (clientId · clientSecret · urlScheme · appName).
 */
@objc(BaroNaverLoginPlugin)
public class BaroNaverLoginPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BaroNaverLoginPlugin"
    public let jsName = "BaroNaverLogin"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "login", returnType: CAPPluginReturnPromise)
    ]

    private var ready = false

    override public func load() {
        let config = getConfig()
        guard
            let clientId = config.getString("clientId"), !clientId.isEmpty,
            let clientSecret = config.getString("clientSecret"), !clientSecret.isEmpty,
            let urlScheme = config.getString("urlScheme"), !urlScheme.isEmpty
        else { return }
        let appName = config.getString("appName") ?? "한평생 바로취업"
        NidOAuth.shared.initialize(appName: appName, clientId: clientId, clientSecret: clientSecret, urlScheme: urlScheme)
        NidOAuth.shared.setLoginBehavior(.appPreferredWithInAppBrowserFallback)
        ready = true
        // 네이버 앱에서 돌아올 때 여는 주소({urlScheme}://thirdPartyLoginResult?...)를 SDK 에 넘긴다(SDK 가 자기 주소인지 직접 가린다).
        NotificationCenter.default.addObserver(self, selector: #selector(handleOpenUrl(_:)), name: .capacitorOpenURL, object: nil)
    }

    @objc private func handleOpenUrl(_ notification: Notification) {
        guard let object = notification.object as? [String: Any], let url = object["url"] as? URL else { return }
        DispatchQueue.main.async {
            _ = NidOAuth.shared.handleURL(url)
        }
    }

    @objc func login(_ call: CAPPluginCall) {
        guard ready else {
            call.reject("네이버 로그인 설정이 없습니다.", "NOT_CONFIGURED")
            return
        }
        DispatchQueue.main.async {
            // 전에 받아 둔 토큰이 남아 있으면 화면 없이 그 계정으로 끝나 버린다 — 매번 새로 고르게 지우고 시작한다.
            NidOAuth.shared.logout()
            NidOAuth.shared.requestLogin { result in
                switch result {
                case .success(let login):
                    let access = login.accessToken.tokenString
                    let refresh = login.refreshToken.tokenString
                    // 토큰은 서버로 넘기고 앱에는 남기지 않는다.
                    NidOAuth.shared.logout()
                    call.resolve(["accessToken": access, "refreshToken": refresh])
                case .failure(let error):
                    if Self.isCancelled(error) {
                        call.reject("취소했어요.", "CANCELLED")
                    } else {
                        call.reject("네이버 로그인에 실패했어요.", "FAILED")
                    }
                }
            }
        }
    }

    /**
     앱 안 브라우저에서 닫음은 canceledByUser 로 온다. 네이버 앱에서 취소하고 돌아오면 SDK(5.2.1)가 알 수 없는 코드를
     authError("undefined") 로 바꿔 주므로 이것도 취소로 본다(실패로 보면 웹 로그인 화면이 열려 버린다).
     */
    private static func isCancelled(_ error: NidError) -> Bool {
        if case .clientError(.canceledByUser) = error { return true }
        if case .serverError(.authError(let code, _)) = error, code == "undefined" { return true }
        return false
    }
}
