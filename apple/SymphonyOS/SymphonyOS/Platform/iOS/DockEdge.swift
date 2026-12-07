#if os(iOS)
import SwiftUI
import UIKit

/// Where the dock sits. On iPhone Duo the system puts its own bars in a side
/// column on the outside screen and on the inside screen held sideways, and
/// back along the bottom when the inside screen is upright. Our dock is
/// custom, so it follows the system's `verticalBarEdge` trait itself.
enum DockEdge: Equatable {
    case bottom, leading, trailing

    @available(iOS 27.1, *)
    init(_ edge: UIVerticalBarEdge) {
        switch edge {
        case .leading: self = .leading
        case .trailing: self = .trailing
        default: self = .bottom
        }
    }
}

/// The side dock's place in the window, as the system lays out a bar of the
/// dock's width on that edge: below the status bar and clear of the camera,
/// which on iPhone Duo means inside the status-bar column.
struct DockLayout: Equatable {
    var edge: DockEdge = .bottom
    /// The dock's frame in window coordinates (side edges only).
    var frame: CGRect = .zero
    /// How far the content stays in from the dock's window edge: the dock's
    /// inner side, never less than the safe area.
    var contentInset: CGFloat = 0
    /// The window's own safe-area inset on the dock's edge.
    var safeInset: CGFloat = 0
    /// The fold, in window coordinates, when the screen has one (iPhone Duo's
    /// inside screen): two-column layouts split along it.
    var fold: CGRect?
    /// The whole window's size.
    var window: CGSize = .zero

    /// A short window with the bars at its side — the iPhone Duo's outside
    /// screen, either way up — gets the dock as icons alone, without the +
    /// (its Today has the Tell bar's + instead).
    var iconsOnly: Bool {
        edge != .bottom && window.width > 0 && min(window.width, window.height) < TodayLayout.shortHeight
    }

    static let sideWidth: CGFloat = 72

    /// Debug builds only: `-DuoSide 890x626` draws the side controls where a
    /// Duo screen of that size has them, on any simulator (a 13-inch iPad fits them all; use it with a
    /// `-TodaySize` of the same size; a simulator can't be folded open).
    #if DEBUG
    static let pinned: DockLayout? = {
        let args = ProcessInfo.processInfo.arguments
        guard let i = args.firstIndex(of: "-DuoSide"), i + 1 < args.count else { return nil }
        let parts = args[i + 1].split(separator: "x").compactMap { Double($0) }
        guard parts.count == 2 else { return nil }
        let size = CGSize(width: parts[0], height: parts[1])
        return DockLayout(edge: .trailing, frame: CGRect(x: size.width - 84, y: 112, width: sideWidth, height: size.height - 124),
                          contentInset: 84, safeInset: 0, window: size)
    }()
    #else
    static let pinned: DockLayout? = nil
    #endif

    /// The bar region's insets → the dock's frame and the content inset.
    /// `onLeft` is the physical side (leading flips in right-to-left).
    static func side(_ edge: DockEdge, onLeft: Bool, window: CGSize, barInsets: UIEdgeInsets, safeInset: CGFloat) -> DockLayout {
        let frame = CGRect(x: barInsets.left, y: barInsets.top,
                           width: max(0, window.width - barInsets.left - barInsets.right),
                           height: max(0, window.height - barInsets.top - barInsets.bottom))
        let fromEdge = onLeft ? frame.maxX : window.width - frame.minX
        return DockLayout(edge: edge, frame: frame, contentInset: max(fromEdge, safeInset), safeInset: safeInset)
    }
}

/// An invisible view that reports the dock layout now and whenever it
/// changes (folding, unfolding, turning the phone). Before iOS 27.1, and on
/// every phone without vertical bars, it reports the bottom dock.
struct DockLayoutReader: UIViewRepresentable {
    let onChange: (DockLayout) -> Void

    func makeUIView(context: Context) -> ReaderView {
        let view = ReaderView()
        view.onChange = onChange
        view.isUserInteractionEnabled = false
        return view
    }

    func updateUIView(_ view: ReaderView, context: Context) {
        view.onChange = onChange
    }

    final class ReaderView: UIView {
        var onChange: ((DockLayout) -> Void)?
        private var last: DockLayout?

        override init(frame: CGRect) {
            super.init(frame: frame)
            if #available(iOS 27.1, *) {
                registerForTraitChanges(UITraitCollection.systemTraitsAffectingVerticalBarEdge) { (view: ReaderView, _) in
                    view.setNeedsLayout()
                }
            }
        }

        required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            report()
        }

        // A fold or turn resizes the window, and the reader with it.
        override func layoutSubviews() {
            super.layoutSubviews()
            report()
        }

        private func report() {
            guard let window else { return }
            var layout = DockLayout()
            if #available(iOS 27.1, *) {
                let edge = DockEdge(traitCollection.verticalBarEdge)
                if edge != .bottom {
                    let isRTL = window.effectiveUserInterfaceLayoutDirection == .rightToLeft
                    let onLeft = (edge == .leading) != isRTL
                    let insets = window.edgeInsets(for: .bar(onEdge: onLeft ? UIRectEdge.left : UIRectEdge.right,
                                                             extent: DockLayout.sideWidth))
                    let safe = onLeft ? window.safeAreaInsets.left : window.safeAreaInsets.right
                    layout = .side(edge, onLeft: onLeft, window: window.bounds.size, barInsets: insets, safeInset: safe)
                }
                layout.fold = window.reservedRegions(kind: .division, options: .includeInactive).first?.frame
            }
            layout.window = window.bounds.size
            guard layout != last else { return }
            last = layout
            let onChange = onChange
            // Report after this layout pass; SwiftUI state can't change mid-layout.
            DispatchQueue.main.async { onChange?(layout) }
        }
    }
}
#endif
