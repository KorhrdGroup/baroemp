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

/// 바로취업 앱 화면. Capacitor 기본 화면에 아이폰식 "왼쪽 끝에서 밀어 뒤로 가기"를 켠다.
/// iOS 웹뷰가 가진 기본 제스처(allowsBackForwardNavigationGestures)를 쓴다 — 미는 동안 이전 화면이 손가락을 따라 보이고,
/// 덜 밀면 제자리로 돌아온다(사파리와 같다). 사이트의 화면 이동(공고 → 상세 등)도 브라우저 기록이라 그대로 뒤로 간다.
/// 예전에는 직접 만든 밀기(손을 뗀 뒤에야 넘어감)였는데, 미는 동안 아무 반응이 없어 "안 된다"로 보였다.
/// 새 파일로 두면 Xcode 프로젝트 목록에도 넣어야 해서, 이미 들어 있는 이 파일에 함께 둔다.
class BaroBridgeViewController: CAPBridgeViewController {
    private var urlObservation: NSKeyValueObservation?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let webView = webView else { return }
        updateBackGesture(for: webView.url)
        // 일자리 지도는 손가락으로 끌어 움직이는 화면이라, 왼쪽 끝에서 끌어도 지도만 움직이게 끈다(뒤로는 "목록" 단추로).
        urlObservation = webView.observe(\.url, options: [.new]) { [weak self] webView, _ in
            self?.updateBackGesture(for: webView.url)
        }
    }

    private func updateBackGesture(for url: URL?) {
        webView?.allowsBackForwardNavigationGestures = url?.path.hasPrefix("/jobs/map") != true
    }

    deinit {
        urlObservation?.invalidate()
    }
}
