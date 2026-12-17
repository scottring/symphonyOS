import SwiftUI

extension View {
    /// Conditionally apply a modifier
    @ViewBuilder
    func `if`<Content: View>(_ condition: Bool, transform: (Self) -> Content) -> some View {
        if condition {
            transform(self)
        } else {
            self
        }
    }

    /// Apply modifier only on iOS
    @ViewBuilder
    func iOS<Content: View>(_ transform: (Self) -> Content) -> some View {
        #if os(iOS)
        transform(self)
        #else
        self
        #endif
    }

    /// Apply modifier only on macOS
    @ViewBuilder
    func macOS<Content: View>(_ transform: (Self) -> Content) -> some View {
        #if os(macOS)
        transform(self)
        #else
        self
        #endif
    }

    /// A Mac sheet is only as big as it's told to be; on the phone the sheet's own sizes decide.
    func macBox(width: CGFloat = 480, height: CGFloat) -> some View {
        macOS { $0.frame(width: width, height: height) }
    }
}
