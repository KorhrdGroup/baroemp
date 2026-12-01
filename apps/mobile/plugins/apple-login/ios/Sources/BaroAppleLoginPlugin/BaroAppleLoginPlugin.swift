import AuthenticationServices
import Capacitor
import Foundation

/**
 애플 로그인(아이폰). 웹 창(appleid.apple.com) 대신 아이폰 시스템 창(Face ID · 기기 암호)으로 로그인한다.
 돌려주는 것은 authorizationCode 뿐이다 — 서버(/api/auth/apple/native)가 우리 키로 애플에 바꿔 받아
 우리 앱(번들 ID)에게 발급된 것인지 확인하고 회원을 정한다. 웹 애플 로그인과 같게 이름 · 이메일은 요청하지 않는다.
 */
@objc(BaroAppleLoginPlugin)
public class BaroAppleLoginPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate,
    ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "BaroAppleLoginPlugin"
    public let jsName = "BaroAppleLogin"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "login", returnType: CAPPluginReturnPromise)
    ]

    private var pendingCall: CAPPluginCall?

    @objc func login(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            // 앞선 요청이 끝나지 않았으면 그건 취소로 돌려보낸다(두 번 누름).
            self.pendingCall?.reject("취소했어요.", "CANCELLED")
            self.pendingCall = call
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = []
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.webView?.window ?? ASPresentationAnchor()
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = pendingCall else { return }
        pendingCall = nil
        guard
            let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
            let codeData = credential.authorizationCode,
            let code = String(data: codeData, encoding: .utf8)
        else {
            call.reject("애플 로그인에 실패했어요.", "FAILED")
            return
        }
        call.resolve(["authorizationCode": code])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let call = pendingCall else { return }
        pendingCall = nil
        if let authError = error as? ASAuthorizationError, authError.code == .canceled {
            call.reject("취소했어요.", "CANCELLED")
        } else {
            call.reject("애플 로그인에 실패했어요.", "FAILED")
        }
    }
}
