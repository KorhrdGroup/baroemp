import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        let bridgeVC = BaroBridgeViewController()
        // 앱 링크(barojob://…)를 눌러 처음 켜졌으면, 첫 화면 대신 그 화면을 띄우도록 맡겨 둔다
        bridgeVC.pendingDeepLink = connectionOptions.urlContexts.map(\.url).first(where: BaroDeepLink.handles)
        window?.rootViewController = bridgeVC
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        // 켜져 있을 때 앱 링크를 누른 경우: 그 화면으로 바로 간다(카카오 로그인 복귀 같은 다른 주소는 아래 Capacitor 로 그대로 넘긴다)
        if let url = URLContexts.map(\.url).first(where: BaroDeepLink.handles) {
            (window?.rootViewController as? BaroBridgeViewController)?.openDeepLink(url)
        }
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
    /// 켜져 있을 때 받은 앱 링크를, 웹뷰가 하던 불러오기를 마칠 때까지 기다리는 감시
    private var loadingObservation: NSKeyValueObservation?
    /// 앱 링크로 처음 켜졌을 때 띄울 주소. 첫 화면을 불러오기 시작한 뒤(viewDidLoad) 이 주소로 바꿔 띄운다.
    var pendingDeepLink: URL?

    override func viewDidLoad() {
        super.viewDidLoad()
        // 처음 켜질 때는 첫 화면 불러오기가 막 시작된 참이라 바로 바꿔 띄운다(시뮬레이터에서 확인)
        if let url = pendingDeepLink {
            pendingDeepLink = nil
            loadDeepLink(url)
        }
    }

    /// 켜져 있을 때 받은 앱 링크. 웹뷰가 다른 화면을 불러오는 중이면 끝날 때까지 기다렸다 연다.
    /// 불러오는 중에 끊으면 Capacitor 가 "취소"도 연결 실패로 보고 오프라인 화면(offline.html)을 띄워 링크 화면을 덮을 수 있다.
    func openDeepLink(_ url: URL) {
        loadingObservation?.invalidate()
        loadingObservation = nil
        guard let webView = webView, webView.isLoading else {
            loadDeepLink(url)
            return
        }
        loadingObservation = webView.observe(\.isLoading, options: [.new]) { [weak self] webView, _ in
            guard !webView.isLoading else { return }
            DispatchQueue.main.async {
                self?.loadingObservation?.invalidate()
                self?.loadingObservation = nil
                self?.loadDeepLink(url)
            }
        }
    }

    /// barojob://jobs/123 → https://www.job24.co.kr/jobs/123 을 앱 안에서 띄운다. 사이트 안 경로가 아니면 무시한다.
    private func loadDeepLink(_ url: URL) {
        guard let site = bridge?.config.serverURL, let target = BaroDeepLink.siteURL(for: url, site: site) else { return }
        _ = webView?.load(URLRequest(url: target))
    }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        // 앱 안 인쇄(이력서 · 자기소개서 "PDF로 저장"). 아래 BaroPrintPlugin
        bridge?.registerPluginInstance(BaroPrintPlugin())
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
        loadingObservation?.invalidate()
    }
}

/// 알림톡 · 문자 버튼의 앱 링크(barojob://…)를 사이트 주소로 바꾼다.
/// barojob://jobs/123?a=1 → {사이트}/jobs/123?a=1, barojob://home → {사이트}/
/// 안드로이드 MainActivity.sitePath 와 같은 규칙이다.
enum BaroDeepLink {
    static let scheme = "barojob"

    static func handles(_ url: URL) -> Bool {
        url.scheme?.lowercased() == scheme
    }

    static func siteURL(for url: URL, site: URL) -> URL? {
        guard handles(url), let parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        let host = parts.host ?? ""
        let rest = parts.percentEncodedPath
        let path = (host.lowercased() == "home" && rest.isEmpty) ? "/" : "/" + host + rest
        let safePath = path.range(of: "^/[A-Za-z0-9/_\\-.%]*$", options: .regularExpression) != nil
        guard safePath, !path.contains(".."), !path.contains("//") else { return nil }
        guard var target = URLComponents(url: site, resolvingAgainstBaseURL: false) else { return nil }
        target.percentEncodedPath = path
        if let query = parts.percentEncodedQuery, !query.isEmpty,
           query.range(of: "^[A-Za-z0-9=&_\\-.%+]*$", options: .regularExpression) != nil {
            target.percentEncodedQuery = query
        } else {
            target.percentEncodedQuery = nil
        }
        target.fragment = nil
        return target.url
    }
}

/// 앱 안 인쇄: 지금 웹뷰 화면을 아이폰 인쇄창(UIPrintInteractionController)으로 보낸다. 인쇄창에서 PDF로 저장 · 공유(파일에 저장)가 된다.
/// 사이트의 "PDF로 저장"(src/features/app-ui/app-pdf.ts)이 인쇄 전용 사본을 깔아 둔 뒤 부른다. 인쇄 때는 사이트의 인쇄 규칙(@media print)이
/// 문서만 남긴다. 웹뷰가 window.print 를 받지 않아 만든 것이다. 이 플러그인이 없는 옛 빌드는 사이트가 휴대폰 브라우저로 인쇄 화면을 연다.
/// 새 파일로 두면 Xcode 프로젝트 목록에도 넣어야 해서 이 파일에 둔다. 등록은 BaroBridgeViewController.capacitorDidLoad.
@objc(BaroPrintPlugin)
public class BaroPrintPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BaroPrintPlugin"
    public let jsName = "BaroPrint"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "print", returnType: CAPPluginReturnPromise)
    ]

    /// { name: 인쇄 작업 이름(PDF 파일 이름으로 쓰인다) } → 인쇄창을 닫으면 { completed } 로 끝난다
    @objc func print(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? "바로취업"
        DispatchQueue.main.async { [weak self] in
            guard let webView = self?.bridge?.webView else {
                call.reject("화면을 찾지 못했어요")
                return
            }
            guard UIPrintInteractionController.isPrintingAvailable else {
                call.reject("이 기기에서는 인쇄를 쓸 수 없어요")
                return
            }
            let info = UIPrintInfo(dictionary: nil)
            info.outputType = .general
            info.jobName = name
            let controller = UIPrintInteractionController.shared
            controller.printInfo = info
            controller.printFormatter = webView.viewPrintFormatter()
            let done: UIPrintInteractionController.CompletionHandler = { _, completed, error in
                if let error = error {
                    call.reject(error.localizedDescription)
                } else {
                    call.resolve(["completed": completed])
                }
            }
            // 아이패드는 인쇄창을 띄울 자리가 필요하다(화면 가운데)
            if UIDevice.current.userInterfaceIdiom == .pad {
                let rect = CGRect(x: webView.bounds.midX, y: webView.bounds.midY, width: 1, height: 1)
                if !controller.present(from: rect, in: webView, animated: true, completionHandler: done) {
                    call.reject("인쇄창을 열지 못했어요")
                }
            } else if !controller.present(animated: true, completionHandler: done) {
                // 이미 떠 있거나(두 번 누름) 띄우지 못하면 끝 알림이 오지 않을 수 있다 — 바로 끝내서 사이트가 브라우저 길로 가게
                call.reject("인쇄창을 열지 못했어요")
            }
        }
    }
}
