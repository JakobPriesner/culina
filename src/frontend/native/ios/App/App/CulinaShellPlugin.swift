// Native shell polish for the iOS app: status bar & WebView appearance sync, launch cover release,
// native UIRefreshControl pull-to-refresh, Home Screen quick actions, and AVFoundation barcode scanning.

import AVFoundation
import Capacitor
import UIKit

/// Culina's ground and accent colours matching `primitives.css` (Warm Paper light `#faf9f6` / Forest dark `#0d140d`).
enum CulinaTheme {
    static let lightSurface = UIColor(red: 250 / 255, green: 249 / 255, blue: 246 / 255, alpha: 1)
    static let darkSurface = UIColor(red: 13 / 255, green: 20 / 255, blue: 13 / 255, alpha: 1)
    static let lightAccent = UIColor(red: 83 / 255, green: 99 / 255, blue: 64 / 255, alpha: 1)
    static let darkAccent = UIColor(red: 127 / 255, green: 192 / 255, blue: 140 / 255, alpha: 1)

    static let surfaceColor = UIColor { traits in
        traits.userInterfaceStyle == .dark ? darkSurface : lightSurface
    }

    static let accentColor = UIColor { traits in
        traits.userInterfaceStyle == .dark ? darkAccent : lightAccent
    }
}

/// Holds an action tapped during cold launch (Quick Action or URL) until `nativeShell.ts` attaches its listener.
@MainActor
final class CulinaShellInbox {
    static let shared = CulinaShellInbox()

    private var pendingAction: [String: Any]?
    weak var plugin: CulinaShellPlugin?

    func deliverRoute(_ path: String) {
        deliver(["kind": "route", "path": path])
    }

    func deliver(_ action: [String: Any]) {
        if let plugin, plugin.hasActionListeners {
            plugin.emitAction(action)
        } else {
            pendingAction = action
        }
    }

    func consumePending() -> [String: Any]? {
        let action = pendingAction
        pendingAction = nil
        return action
    }

    static func route(for shortcutType: String) -> String? {
        switch shortcutType {
        case "app.culina.shopping": return "/week/shopping"
        case "app.culina.new-recipe": return "/recipes/new"
        case "app.culina.plan": return "/week/plan"
        case "app.culina.cookbooks": return "/cookbooks"
        default: return nil
        }
    }
}

@objc(CulinaShellPlugin)
public class CulinaShellPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CulinaShellPlugin"
    public let jsName = "CulinaShell"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setAppearance", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ready", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endRefresh", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setRefreshEnabled", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "consumePendingAction", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scanBarcode", returnType: CAPPluginReturnPromise)
    ]

    var hasActionListeners: Bool {
        hasListeners("action")
    }

    override public func load() {
        Task { @MainActor in
            CulinaShellInbox.shared.plugin = self
            if let controller = self.bridge?.viewController as? MainViewController {
                controller.onPullRefresh = { [weak self] in
                    self?.notifyListeners("pullRefresh", data: [:])
                }
            }
        }
    }

    @MainActor
    func emitAction(_ action: [String: Any]) {
        notifyListeners("action", data: action)
    }

    @objc func setAppearance(_ call: CAPPluginCall) {
        let mode = call.getString("mode") ?? "system"
        DispatchQueue.main.async { [weak self] in
            if let controller = self?.bridge?.viewController as? MainViewController {
                controller.applyAppearance(mode: mode)
            }
            call.resolve()
        }
    }

    @objc func ready(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            if let controller = self?.bridge?.viewController as? MainViewController {
                controller.releaseLaunchCover()
            }
            call.resolve()
        }
    }

    @objc func endRefresh(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            if let controller = self?.bridge?.viewController as? MainViewController {
                controller.endNativeRefresh()
            }
            call.resolve()
        }
    }

    @objc func setRefreshEnabled(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? true
        DispatchQueue.main.async { [weak self] in
            if let controller = self?.bridge?.viewController as? MainViewController {
                controller.setNativeRefreshEnabled(enabled)
            }
            call.resolve()
        }
    }

    @objc func consumePendingAction(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let action = CulinaShellInbox.shared.consumePending() {
                call.resolve(["action": action])
            } else {
                call.resolve(["action": NSNull()])
            }
        }
    }

    @objc func scanBarcode(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let presenter = self?.bridge?.viewController else {
                call.reject("unavailable")
                return
            }

            let status = AVCaptureDevice.authorizationStatus(for: .video)
            if status == .denied || status == .restricted {
                call.reject("denied")
                return
            }

            let presentScanner = {
                guard AVCaptureDevice.default(for: .video) != nil else {
                    call.reject("none")
                    return
                }

                let scanner = CulinaBarcodeScannerController { code in
                    if let code {
                        call.resolve(["code": code])
                    } else {
                        call.resolve(["code": NSNull()])
                    }
                }
                scanner.modalPresentationStyle = .pageSheet
                presenter.present(scanner, animated: true)
            }

            if status == .notDetermined {
                AVCaptureDevice.requestAccess(for: .video) { granted in
                    DispatchQueue.main.async {
                        if granted {
                            presentScanner()
                        } else {
                            call.reject("denied")
                        }
                    }
                }
            } else {
                presentScanner()
            }
        }
    }
}

/// Native AVFoundation barcode scanner sheet: instant hardware autofocus, torch toggle, and Taptic lock-on.
final class CulinaBarcodeScannerController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    private let completion: (String?) -> Void
    private var completed = false
    private let session = AVCaptureSession()
    private var previewLayer: AVCaptureVideoPreviewLayer?
    private let torchButton = UIButton(type: .system)
    private var torchOn = false

    init(completion: @escaping (String?) -> Void) {
        self.completion = completion
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        configureCaptureSession()
        configureChrome()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        previewLayer?.frame = view.bounds
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        let captureSession = session
        DispatchQueue.global(qos: .userInitiated).async {
            if !captureSession.isRunning {
                captureSession.startRunning()
            }
        }
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        stopSession()
        finish(with: nil)
    }

    private func configureCaptureSession() {
        guard let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input) else {
            dismiss(animated: true) { [weak self] in self?.finish(with: nil) }
            return
        }

        session.addInput(input)

        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else {
            dismiss(animated: true) { [weak self] in self?.finish(with: nil) }
            return
        }

        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        let supported: [AVMetadataObject.ObjectType] = [.ean13, .ean8, .upce, .code128]
        output.metadataObjectTypes = supported.filter { output.availableMetadataObjectTypes.contains($0) }

        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        layer.frame = view.bounds
        view.layer.addSublayer(layer)
        previewLayer = layer
    }

    private func configureChrome() {
        let reticle = UIView()
        reticle.translatesAutoresizingMaskIntoConstraints = false
        reticle.layer.borderColor = UIColor.white.withAlphaComponent(0.75).cgColor
        reticle.layer.borderWidth = 2
        reticle.layer.cornerRadius = 16
        reticle.isUserInteractionEnabled = false
        view.addSubview(reticle)

        let closeButton = UIButton(type: .system)
        closeButton.translatesAutoresizingMaskIntoConstraints = false
        closeButton.setImage(UIImage(systemName: "xmark"), for: .normal)
        closeButton.tintColor = .white
        closeButton.backgroundColor = UIColor.black.withAlphaComponent(0.55)
        closeButton.layer.cornerRadius = 22
        closeButton.accessibilityLabel = "Close"
        closeButton.addTarget(self, action: #selector(cancelTapped), for: .touchUpInside)
        view.addSubview(closeButton)

        torchButton.translatesAutoresizingMaskIntoConstraints = false
        torchButton.setImage(UIImage(systemName: "flashlight.off.fill"), for: .normal)
        torchButton.tintColor = .white
        torchButton.backgroundColor = UIColor.black.withAlphaComponent(0.55)
        torchButton.layer.cornerRadius = 22
        torchButton.accessibilityLabel = "Torch"
        torchButton.addTarget(self, action: #selector(toggleTorch), for: .touchUpInside)
        torchButton.isHidden = AVCaptureDevice.default(for: .video)?.hasTorch != true
        view.addSubview(torchButton)

        NSLayoutConstraint.activate([
            reticle.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            reticle.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            reticle.widthAnchor.constraint(equalTo: view.widthAnchor, multiplier: 0.78),
            reticle.heightAnchor.constraint(equalTo: reticle.widthAnchor, multiplier: 0.45),

            closeButton.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 16),
            closeButton.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 16),
            closeButton.widthAnchor.constraint(equalToConstant: 44),
            closeButton.heightAnchor.constraint(equalToConstant: 44),

            torchButton.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 16),
            torchButton.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -16),
            torchButton.widthAnchor.constraint(equalToConstant: 44),
            torchButton.heightAnchor.constraint(equalToConstant: 44)
        ])
    }

    @objc private func cancelTapped() {
        stopSession()
        dismiss(animated: true) { [weak self] in
            self?.finish(with: nil)
        }
    }

    @objc private func toggleTorch() {
        guard let device = AVCaptureDevice.default(for: .video), device.hasTorch else { return }
        do {
            try device.lockForConfiguration()
            torchOn.toggle()
            device.torchMode = torchOn ? .on : .off
            device.unlockForConfiguration()
            torchButton.setImage(
                UIImage(systemName: torchOn ? "flashlight.on.fill" : "flashlight.off.fill"),
                for: .normal
            )
        } catch {
            // Torch is optional; continue scanning without it.
        }
    }

    func metadataOutput(
        _ output: AVCaptureMetadataOutput,
        didOutput metadataObjects: [AVMetadataObject],
        from connection: AVCaptureConnection
    ) {
        guard !completed,
              let readable = metadataObjects.first as? AVMetadataMachineReadableCodeObject,
              let code = readable.stringValue,
              !code.isEmpty else {
            return
        }

        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        stopSession()
        dismiss(animated: true) { [weak self] in
            self?.finish(with: code)
        }
    }

    private func stopSession() {
        let captureSession = session
        if captureSession.isRunning {
            DispatchQueue.global(qos: .userInitiated).async {
                captureSession.stopRunning()
            }
        }
    }

    private func finish(with code: String?) {
        guard !completed else { return }
        completed = true
        completion(code)
    }
}
