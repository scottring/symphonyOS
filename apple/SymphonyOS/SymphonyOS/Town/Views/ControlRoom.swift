import SwiftUI
import WebKit

/// The control room, opened from the house: the page this person's own computer serves over their
/// private network. Nothing about it is kept in the app but its address, and that is on their own map.
struct ControlRoom: View {
    let url: URL
    let done: () -> Void
    @State private var trouble = false
    @State private var loading = true
    @State private var attempt = 0

    var body: some View {
        NavigationStack {
            ZStack {
                ControlRoomPage(url: url, loading: $loading, trouble: $trouble).id(attempt).opacity(loading || trouble ? 0 : 1)
                if trouble {
                    VStack(spacing: 12) {
                        Text("The control room isn’t answering").font(.displayMedium).foregroundStyle(Color.textPrimary)
                        Text("It runs on your Mac. Check that the Mac is awake and that Tailscale is on here.")
                            .font(.bodyMedium).foregroundStyle(Color.textSecondary).multilineTextAlignment(.center)
                        Button("Try again") { trouble = false; loading = true; attempt += 1 }.buttonStyle(.borderedProminent).tint(Color.townGreen)
                    }
                    .padding(32).frame(maxWidth: 420)
                } else if loading { ProgressView() }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.bgBase)
            .navigationTitle("Control room")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done", action: done) } }
        }
        #if os(macOS)
        .frame(minWidth: 1040, idealWidth: 1240, minHeight: 620, idealHeight: 820)
        #else
        .modifier(WideSheet())
        #endif
    }
}

#if os(iOS)
/// As wide a sheet as the screen allows, where the system can do it.
private struct WideSheet: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 18.0, *) { content.presentationSizing(.page) } else { content }
    }
}
#endif

@MainActor private struct ControlRoomPage {
    let url: URL
    @Binding var loading: Bool
    @Binding var trouble: Bool

    func makeCoordinator() -> Guide { Guide(self) }

    func page(_ guide: Guide) -> WKWebView {
        let w = WKWebView()
        w.navigationDelegate = guide
        w.load(URLRequest(url: url, timeoutInterval: 12))
        return w
    }

    /// Stays on the control room's own address, and says so when it can't be reached.
    @MainActor final class Guide: NSObject, WKNavigationDelegate {
        let of: ControlRoomPage
        init(_ of: ControlRoomPage) { self.of = of }
        func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            action.request.url?.host() == of.url.host() && action.request.url?.scheme == "https" ? .allow : .cancel
        }
        func webView(_ w: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
            if let r = response.response as? HTTPURLResponse, response.isForMainFrame, r.statusCode >= 400 { fail(); return .cancel }
            return .allow
        }
        func webView(_ w: WKWebView, didFinish _: WKNavigation!) { of.loading = false }
        func webView(_ w: WKWebView, didFail _: WKNavigation!, withError e: Error) { if (e as NSError).code != NSURLErrorCancelled { fail() } }
        func webView(_ w: WKWebView, didFailProvisionalNavigation _: WKNavigation!, withError e: Error) { if (e as NSError).code != NSURLErrorCancelled { fail() } }
        func webViewWebContentProcessDidTerminate(_ w: WKWebView) { fail() }
        private func fail() { of.loading = false; of.trouble = true }
    }
}

#if os(macOS)
extension ControlRoomPage: NSViewRepresentable {
    func makeNSView(context: Context) -> WKWebView { page(context.coordinator) }
    func updateNSView(_: WKWebView, context _: Context) {}
}
#else
extension ControlRoomPage: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView { page(context.coordinator) }
    func updateUIView(_: WKWebView, context _: Context) {}
}
#endif
