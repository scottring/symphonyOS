#if os(iOS)
import SwiftUI
import WebKit
import Supabase

/// Kids' day: talk a kid's day through, hands-free, plus the plan, deals and history. It is
/// Symphony's own web page, so its rules live in one place; the phone does the listening
/// (a page inside an app has no speech recognition) and holds the sign-in.
struct KidsDayView: View {
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dismiss) private var dismiss
    @State private var page = KidsDayPage()

    var body: some View {
        KidsDayWeb(page: page)
            .ignoresSafeArea(.container, edges: .vertical)   // the picture reaches the top; the page keeps clear of the bars itself
            .background(Color.bgBase)
            .overlay {
                if let problem = page.problem {
                    VStack(spacing: 14) {
                        Text(problem).font(.bodyMedium).foregroundStyle(Color.textPrimary).multilineTextAlignment(.center)
                        Button("Try again") { Task { await page.open() } }
                            .font(.bodyMediumBold).frame(minHeight: 44)
                    }
                    .padding(24)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Color.bgBase)
                } else if !page.ready {
                    ProgressView("Opening Kids’ day…").frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.bgBase)
                }
            }
            // The app's own, so there is always a way back, whatever the page is doing.
            .overlay(alignment: .topLeading) {
                Button { dismiss() } label: {
                    Image(systemName: "chevron.left").font(.title3.weight(.semibold)).foregroundStyle(Color.textPrimary)
                        .frame(width: 44, height: 44).background(Color.bgElevated, in: .circle)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Back")
                .padding(.leading, 14).padding(.top, 17)
            }
            .navigationTitle("Kids’ day")
            .toolbar(.hidden, for: .navigationBar)
            .task { await page.open() }
            .task { await page.keepSignedIn() }
            .onChange(of: scenePhase) { _, phase in if phase == .active { Task { await page.renew() } } }
            .onDisappear { page.quiet() }
    }
}

private struct KidsDayWeb: UIViewRepresentable {
    let page: KidsDayPage
    func makeUIView(context: Context) -> WKWebView { page.web }
    func updateUIView(_ view: WKWebView, context: Context) {}
}

@MainActor @Observable
final class KidsDayPage: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    private(set) var ready = false
    private(set) var problem: String?

    @ObservationIgnored let web: WKWebView
    @ObservationIgnored private let listener = Dictation()
    @ObservationIgnored private var heard = SpokenWords()
    @ObservationIgnored private var address: NSKeyValueObservation?

    private static let lastKid = "kidsDay.lastKid"

    /// Debug: `-KidsDayURL http://localhost:5199/…` opens a page being worked on.
    private static let home: URL = {
        #if DEBUG
        if let said = UserDefaults.standard.string(forKey: "KidsDayURL"), let url = URL(string: said) { return url }
        #endif
        return URL(string: "https://app.symphony-os.com/app/kids-day")!
    }()
    private static var host: String { home.host.map { h in home.port.map { "\(h):\($0)" } ?? h } ?? "" }

    override init() {
        let setup = WKWebViewConfiguration()
        setup.websiteDataStore = .nonPersistent()   // the sign-in is never written down by the page
        web = WKWebView(frame: .zero, configuration: setup)
        super.init()
        setup.userContentController.add(Heard(self), name: "speech")
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.keyboardDismissMode = .interactive
        // The kid picked on the page is the one it opens on next time.
        address = web.observe(\.url, options: .new) { web, _ in
            MainActor.assumeIsolated {
                guard let url = web.url, let kid = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "kid" })?.value else { return }
                UserDefaults.standard.set(kid, forKey: Self.lastKid)
            }
        }
        listener.onWords = { [weak self] in self?.hear($0) }
        listener.onEnd = { [weak self] in self?.ended() }
    }

    // MARK: Opening, signed in as whoever is signed in here

    func open() async {
        problem = nil
        ready = false
        guard let session = await signedIn() else {
            problem = "Couldn’t reach Symphony just now. Check the connection and try again."
            return
        }
        prepare(session)
        web.load(URLRequest(url: Self.home))
    }

    /// The app renews the sign-in; each new token goes to the page.
    func keepSignedIn() async {
        for await (event, _) in supabase.auth.authStateChanges where event == .tokenRefreshed { await renew() }
    }

    func renew() async {
        guard ready, let session = await signedIn() else { return }
        prepare(session)   // a reload starts with it too
        _ = try? await web.evaluateJavaScript(Self.only(session) + " true")
    }

    private func signedIn() async -> String? {
        #if DEBUG
        if DemoMode.isOn { return "" }   // a demo is never signed in, and its page needs nobody
        #endif
        guard let s = try? await supabase.auth.session else { return nil }
        return KidsDayScripts.literal(KidsDayScripts.session(token: s.accessToken, userId: s.user.id.uuidString.lowercased(), email: s.user.email, now: .now))
    }

    private static func only(_ session: String) -> String {
        guard !session.isEmpty else { return "" }
        return KidsDayScripts.only(on: host, KidsDayScripts.keep(KidsDayScripts.sessionKey(SupabaseConfig.url), session))
    }

    private func prepare(_ session: String) {
        var script = Self.only(session)
        if let kid = UserDefaults.standard.string(forKey: Self.lastKid) { script += KidsDayScripts.only(on: Self.host, KidsDayScripts.keep("kid-day-last", kid)) }
        let scripts = web.configuration.userContentController
        scripts.removeAllUserScripts()
        scripts.addUserScript(WKUserScript(source: script + "\n" + KidsDayScripts.speech, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    // MARK: Listening

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == Self.home.host, let what = message.body as? String else { return }
        switch what {
        case "start": Task { await listen() }
        case "next": heard.clear(); listener.nextTurn()
        case "shown": ready = true
        default: quiet()
        }
    }

    private func listen() async {
        #if DEBUG
        if let said = UserDefaults.standard.string(forKey: "KidsDayHear") { await pretend(said); return }
        #endif
        guard !listener.isListening else { return }
        heard.clear()
        await listener.start()
        if listener.isListening { UIApplication.shared.isIdleTimerDisabled = true; return }
        // `start()` also gives up quietly when it was stopped while asking.
        if let why = listener.problem { tell("error", why.hasPrefix("Allow") ? "not-allowed" : "audio-capture") }
    }

    private func hear(_ words: String) {
        let settled = heard.hear(words)
        guard !words.isEmpty else { return }
        tell("words", settled ?? "", heard.current)
    }

    private func ended() {
        UIApplication.shared.isIdleTimerDisabled = false
        heard.clear()
        tell("end")
    }

    /// The microphone off: the page asked, or it is no longer on screen.
    func quiet() {
        listener.stop()
        heard.clear()
        UIApplication.shared.isIdleTimerDisabled = false
    }

    private func tell(_ what: String, _ said: String...) {
        web.evaluateJavaScript("window.symphonySpeech && symphonySpeech.\(what)(\(said.map { KidsDayScripts.literal($0) }.joined(separator: ", ")))", completionHandler: nil)
    }

    #if DEBUG
    @ObservationIgnored private var pretended = 0
    /// Debug: `-KidsDayHear "first thing|second thing"` is heard, a turn each, where no microphone is.
    private func pretend(_ said: String) async {
        let turns = said.split(separator: "|").map(String.init)
        guard pretended < turns.count else { return }
        let words = turns[pretended].split(separator: " ")
        pretended += 1
        heard.clear()
        for n in words.indices { try? await Task.sleep(for: .milliseconds(120)); hear(words[...n].joined(separator: " ")) }
    }
    #endif

    // MARK: The page

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url, action.targetFrame?.isMainFrame ?? true else { return .allow }
        if url.host == Self.home.host { return .allow }
        if action.navigationType == .linkActivated { await UIApplication.shared.open(url) }
        return .cancel
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // Loaded is not yet drawn: the page says so itself ("shown"), and is never waited on for long.
        Task { try? await Task.sleep(for: .seconds(8)); ready = true }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { quiet(); Task { await open() } }

    private func failed(_ error: Error) {
        guard (error as? URLError)?.code != .cancelled else { return }
        problem = "Couldn’t open Kids’ day. Check the connection and try again."
    }
}

/// The web view keeps its message handler for good; this keeps it from keeping the page.
private final class Heard: NSObject, WKScriptMessageHandler {
    weak var page: KidsDayPage?
    init(_ page: KidsDayPage) { self.page = page }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        page?.userContentController(controller, didReceive: message)
    }
}
#endif
