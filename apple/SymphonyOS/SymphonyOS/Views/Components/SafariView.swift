#if os(iOS)
import SwiftUI
import SafariServices

/// Thin SwiftUI wrapper around SFSafariViewController. Shares the device's Safari
/// session (cookies), so a user already signed into the web app connects Google
/// Calendar without logging in again. Used for the calendar connect flow.
struct SafariView: UIViewControllerRepresentable {
    let url: URL

    func makeUIViewController(context: Context) -> SFSafariViewController {
        SFSafariViewController(url: url)
    }

    func updateUIViewController(_ controller: SFSafariViewController, context: Context) {}
}
#endif

#if os(macOS)
import SwiftUI
import AppKit

/// On the Mac a page opens in the person's own browser; the sheet that asked for it closes itself.
struct SafariView: View {
    let url: URL
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Color.clear.frame(width: 1, height: 1).onAppear { NSWorkspace.shared.open(url); dismiss() }
    }
}
#endif
