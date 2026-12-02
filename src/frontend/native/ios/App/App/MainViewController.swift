import Capacitor
import ObjectiveC.runtime
import UIKit
import WebKit

/// The app's web view controller: Capacitor's bridge plus Culina's native plugins and WKWebView polish
/// (swipe-back, no link preview callouts, no Safari form accessory bar, dynamic ground colours, launch cover,
/// and native UIRefreshControl pull-to-refresh).
class MainViewController: CAPBridgeViewController {
    var onPullRefresh: (() -> Void)?

    private var refreshControl: UIRefreshControl?
    private var refreshEnabled = true
    private var refreshTimeout: DispatchWorkItem?
    private var launchCover: UIView?
    private var preferredMode: String = "system"

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(CulinaTimersPlugin())
        bridge?.registerPluginInstance(CulinaDisplayPlugin())
        bridge?.registerPluginInstance(CulinaShellPlugin())
    }

    override func viewDidLoad() {
        super.viewDidLoad()

        applySurfaceColors()
        configureWebView()
        installLaunchCover()
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        switch preferredMode {
        case "dark":
            return .lightContent
        case "light":
            return .darkContent
        default:
            return traitCollection.userInterfaceStyle == .dark ? .lightContent : .darkContent
        }
    }

    func applyAppearance(mode: String) {
        preferredMode = mode
        let style: UIUserInterfaceStyle
        switch mode {
        case "dark":
            style = .dark
        case "light":
            style = .light
        default:
            style = .unspecified
        }

        overrideUserInterfaceStyle = style
        view.window?.overrideUserInterfaceStyle = style
        applySurfaceColors()
        setNeedsStatusBarAppearanceUpdate()
    }

    func releaseLaunchCover() {
        guard let cover = launchCover else { return }
        launchCover = nil
        UIView.animate(withDuration: 0.14, delay: 0, options: [.curveEaseOut]) {
            cover.alpha = 0
        } completion: { _ in
            cover.removeFromSuperview()
        }
    }

    func setNativeRefreshEnabled(_ enabled: Bool) {
        refreshEnabled = enabled
        guard let scrollView = webView?.scrollView else { return }

        if enabled {
            if scrollView.refreshControl == nil {
                scrollView.refreshControl = refreshControl
            }
        } else {
            refreshControl?.endRefreshing()
            scrollView.refreshControl = nil
        }
    }

    func endNativeRefresh() {
        refreshTimeout?.cancel()
        refreshTimeout = nil
        refreshControl?.endRefreshing()
    }

    private func applySurfaceColors() {
        let surface = CulinaTheme.surfaceColor
        view.backgroundColor = surface
        view.window?.backgroundColor = surface
        webView?.isOpaque = false
        webView?.backgroundColor = surface
        webView?.scrollView.backgroundColor = surface
        refreshControl?.tintColor = CulinaTheme.accentColor
    }

    private func configureWebView() {
        guard let webView else { return }

        // Native iOS edge-swipe back gesture and suppression of Safari URL long-press callouts.
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = false
        webView.scrollView.keyboardDismissMode = .interactive

        hideFormAccessoryBar(in: webView)

        let control = UIRefreshControl()
        control.tintColor = CulinaTheme.accentColor
        control.addTarget(self, action: #selector(handlePullRefresh), for: .valueChanged)
        refreshControl = control
        if refreshEnabled {
            webView.scrollView.refreshControl = control
        }
    }

    private func installLaunchCover() {
        let cover = UIView(frame: view.bounds)
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.backgroundColor = CulinaTheme.surfaceColor
        cover.isUserInteractionEnabled = false
        view.addSubview(cover)
        launchCover = cover

        // Safety fallback so a failed or slow script can never leave the cover up.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            self?.releaseLaunchCover()
        }
    }

    @objc private func handlePullRefresh() {
        refreshTimeout?.cancel()
        let timeout = DispatchWorkItem { [weak self] in
            self?.refreshControl?.endRefreshing()
        }
        refreshTimeout = timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + 5.0, execute: timeout)
        onPullRefresh?()
    }

    /// Removes Safari's `▲ ▼ Done` accessory bar above the iOS keyboard so inputs match native apps.
    private func hideFormAccessoryBar(in webView: WKWebView) {
        guard let targetView = webView.scrollView.subviews.first(where: {
            String(describing: type(of: $0)).hasPrefix("WKContent")
        }) else {
            return
        }

        let noAccessoryClassName = "\(type(of: targetView))_NoInputAccessory"
        var subclass: AnyClass? = NSClassFromString(noAccessoryClassName)

        if subclass == nil, let baseClass = object_getClass(targetView) {
            subclass = objc_allocateClassPair(baseClass, noAccessoryClassName, 0)
            if let subclass {
                let nilBlock: @convention(block) (AnyObject) -> AnyObject? = { _ in nil }
                let imp = imp_implementationWithBlock(nilBlock)
                class_addMethod(subclass, #selector(getter: UIResponder.inputAccessoryView), imp, "@@:")
                objc_registerClassPair(subclass)
            }
        }

        if let subclass {
            object_setClass(targetView, subclass)
        }
    }
}
