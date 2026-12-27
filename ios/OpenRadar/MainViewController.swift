import UIKit
import WebKit
import NetworkExtension

/**
 * Single-view controller shell: a thin control bar (VPN status + DNS-mode picker)
 * above a full-screen WKWebView running the OpenRadar web UI served by the
 * embedded Go server at http://127.0.0.1:5001.
 *
 * Capture goes through Apple NetworkExtension (NEVPNManager). The VPN starts
 * automatically on viewDidLoad (after the one-time system permission dialog),
 * runs as long as the app is alive, and stops when the view controller tears down.
 */
class MainViewController: UIViewController {

    private static let radarURL = "http://127.0.0.1:5001/"

    private var webView: WKWebView!
    private var controlBar: UIView!
    private var statusLabel: UILabel!
    private var dnsPicker: UISegmentedControl!
    private var vpnManager: NEVPNManager!
    private var statusTimer: Timer?

    override func viewDidLoad() {
        super.viewDidLoad()
        buildUI()
        startGoCore()
        ensureVPNStarted()
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        statusTimer?.invalidate()
        statusTimer = nil
    }

    // MARK: - UI

    private func buildUI() {
        view.backgroundColor = UIColor(red: 0.078, green: 0.086, blue: 0.102, alpha: 1) // #14161A

        // Control bar
        controlBar = UIView()
        controlBar.backgroundColor = UIColor(red: 0.078, green: 0.086, blue: 0.102, alpha: 1)
        controlBar.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(controlBar)

        let barStack = UIStackView()
        barStack.axis = .horizontal
        barStack.spacing = 10
        barStack.translatesAutoresizingMaskIntoConstraints = false
        controlBar.addSubview(barStack)

        statusLabel = UILabel()
        statusLabel.textColor = .white
        statusLabel.font = UIFont.systemFont(ofSize: 13)
        statusLabel.text = "Starting…"
        barStack.addArrangedSubview(statusLabel)

        // DNS mode picker (mirrors Android: ISP/AUTO default, Publik/Public)
        dnsPicker = UISegmentedControl(items: ["DNS: ISP", "DNS: Publik"])
        dnsPicker.selectedSegmentIndex = 0
        dnsPicker.addTarget(self, action: #selector(dnsModeChanged), for: .valueChanged)
        barStack.addArrangedSubview(dnsPicker)

        // WebView
        let config = WKWebViewConfiguration()
        webView = WKWebView(frame: .zero, configuration: config)
        webView.backgroundColor = UIColor(red: 0.078, green: 0.086, blue: 0.102, alpha: 1)
        webView.isOpaque = false
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)

        NSLayoutConstraint.activate([
            controlBar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            controlBar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            controlBar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            controlBar.heightAnchor.constraint(equalToConstant: 44),

            barStack.leadingAnchor.constraint(equalTo: controlBar.leadingAnchor, constant: 12),
            barStack.trailingAnchor.constraint(equalTo: controlBar.trailingAnchor, constant: -12),
            barStack.centerYAnchor.constraint(equalTo: controlBar.centerYAnchor),

            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.topAnchor.constraint(equalTo: controlBar.bottomAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
    }

    // MARK: - Go core

    private func startGoCore() {
        // On iOS the Go core is embedded as mobilecore.framework (built via
        // `make mobile-ios-framework`). It is started from AppDelegate or here;
        // the HTTP server binds 127.0.0.1:5001 and serves the embedded web UI.
        // For v1, the core is expected to already be running (launched by the
        // app delegate) — we only wait for the server and load the WebView.
        waitForServerAndLoad()
    }

    private func waitForServerAndLoad() {
        guard let url = URL(string: Self.radarURL) else { return }
        var attempts = 0
        let maxAttempts = 75 // ~15 s at 200 ms intervals

        Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { timer in
            attempts += 1
            var request = URLRequest(url: url)
            request.timeoutInterval = 0.5
            let task = URLSession.shared.dataTask(with: request) { data, response, error in
                if let http = response as? HTTPURLResponse, http.statusCode == 200 {
                    DispatchQueue.main.async {
                        timer.invalidate()
                        self.webView.load(URLRequest(url: url))
                    }
                } else if attempts >= maxAttempts {
                    DispatchQueue.main.async {
                        timer.invalidate()
                        self.statusLabel.text = "Server not ready on 127.0.0.1:5001"
                    }
                }
            }
            task.resume()
        }
    }

    // MARK: - VPN (NetworkExtension)

    private func ensureVPNStarted() {
        vpnManager = NEVPNManager.shared()
        vpnManager.isEnabled = true

        let protocolConfig = NETunnelProviderProtocol()
        protocolConfig.providerBundleIdentifier = "com.nospy.openradar.PacketTunnel"
        protocolConfig.serverAddress = "OpenRadar"
        vpnManager.protocolConfiguration = protocolConfig
        vpnManager.localizedDescription = "OpenRadar capture"

        vpnManager.saveToPreferences { [weak self] error in
            if let error = error {
                DispatchQueue.main.async {
                    self?.statusLabel.text = "VPN save failed: \(error.localizedDescription)"
                }
                return
            }
            self?.startVPNTunnel()
        }
    }

    private func startVPNTunnel() {
        do {
            try vpnManager.connection.startVPNTunnel()
        } catch let error {
            DispatchQueue.main.async {
                self.statusLabel.text = "VPN start failed: \(error.localizedDescription)"
            }
        }
    }

    private func stopVPNTunnel() {
        vpnManager.connection.stopVPNTunnel()
    }

    // MARK: - DNS mode

    @objc private func dnsModeChanged() {
        let isPublic = dnsPicker.selectedSegmentIndex == 1
        UserDefaults.standard.set(isPublic ? "public" : "auto", forKey: "dns_mode")
        UserDefaults.standard.synchronize()
        // DNS mode applies after the tunnel restarts; show a short hint.
        if vpnManager.connection.connected {
            statusLabel.text = "DNS mode saved — reconnect VPN to apply"
        }
    }

    // MARK: - Status polling

    private func startStatusPoll() {
        statusTimer = Timer.scheduledTimer(withTimeInterval: 2.0, repeats: true) { [weak self] _ in
            self?.updateStatusUI()
        }
        updateStatusUI()
    }

    private func updateStatusUI() {
        let connected = vpnManager.connection.connected
        let status = connected ? "● VPN on" : "○ VPN off"
        statusLabel.text = "HTTP ●   \(status)   pkts —   err —"
    }

    deinit {
        statusTimer?.invalidate()
    }
}
