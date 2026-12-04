import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = BaroBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// 바로취업 앱 화면. Capacitor 기본 화면에 아이폰식 "왼쪽 끝에서 밀어 뒤로 가기"를 더한다.
/// 화면 왼쪽 가장자리(24pt 안)에서 오른쪽으로 밀면 이전 화면으로 간다(사이트의 브라우저 기록 한 칸 뒤로).
/// 가장자리에서 시작한 가로 밀기만 잡아서, 화면 가운데의 가로 스크롤(추천 카드 등)은 그대로 움직인다.
/// 새 파일로 두면 Xcode 프로젝트 목록에도 넣어야 해서, 이미 들어 있는 이 파일에 함께 둔다.
class BaroBridgeViewController: CAPBridgeViewController, UIGestureRecognizerDelegate {
    private let edgeWidth: CGFloat = 24

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let webView = webView else { return }
        let pan = UIPanGestureRecognizer(target: self, action: #selector(handleEdgeSwipe(_:)))
        pan.delegate = self
        webView.addGestureRecognizer(pan)
    }

    func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
        guard let pan = gestureRecognizer as? UIPanGestureRecognizer, let view = pan.view else { return false }
        // 일자리 지도는 손가락으로 끌어 움직이는 화면이라, 왼쪽 끝에서 끌어도 지도만 움직이게 한다(뒤로는 "목록" 단추로).
        if webView?.url?.path.hasPrefix("/jobs/map") == true { return false }
        let start = pan.location(in: view).x - pan.translation(in: view).x
        let v = pan.velocity(in: view)
        return start <= edgeWidth && v.x > 0 && abs(v.x) > abs(v.y)
    }

    // 웹뷰의 세로 스크롤과 함께 돌아도 되게(가장자리 가로 밀기만 이쪽이 쓴다).
    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                           shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
        return true
    }

    @objc private func handleEdgeSwipe(_ gesture: UIPanGestureRecognizer) {
        guard gesture.state == .ended, let webView = webView else { return }
        // 충분히 밀었을 때만(화면 폭의 1/4 이상, 또는 빠르게 튕김) 뒤로 간다.
        let moved = gesture.translation(in: webView).x
        let speed = gesture.velocity(in: webView).x
        guard moved > webView.bounds.width / 4 || speed > 600 else { return }
        if webView.canGoBack {
            webView.goBack()
        } else {
            webView.evaluateJavaScript("history.length > 1 && history.back()", completionHandler: nil)
        }
    }
}
