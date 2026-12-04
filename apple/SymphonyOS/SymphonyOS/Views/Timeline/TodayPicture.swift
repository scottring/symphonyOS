import SwiftUI
import SwiftData

// MARK: - Today as a picture (approved 2026-12-04, mockup BgVT67cSgVj5yNyr8A9RPc, board "iOS")
//
// The iPhone's Today becomes something to look at: the woodblock overlook
// under a sky, the day as the sun's path across it, then the day's stops in
// order with their context. Changes go through Claude; the page keeps ticks
// and taps (each tap opens the item). The web picture Today and the kitchen
// wall draw the same path (src/components/today-picture/sunPath.ts).

/// Which Today this device shows: the picture (default) or the classic page.
enum TodayLook {
    static let key = "today.look"
    static let classic = "classic"
}

extension ItemSymbol {
    static func name(for item: TimelineItem) -> String {
        if let s = name(for: item.title) { return s }
        switch item.type {
        case .event: return "calendar"
        case .routine: return "arrow.triangle.2.circlepath"
        case .task: return "circle"
        }
    }
}

/// "Overlaps Grampappa by 95 min": a timed thing that starts before an
/// earlier one ends (web `overlapsOf`).
enum PictureOverlap {
    static func of(_ item: TimelineItem, in day: [TimelineItem]) -> String? {
        guard let start = item.startTime else { return nil }
        let end = item.endTime ?? start.addingTimeInterval(30 * 60)
        let clashes = day.compactMap { other -> (String, Int)? in
            guard other.id != item.id, !other.isAllDay, let os = other.startTime, os <= start else { return nil }
            let oe = other.endTime ?? os.addingTimeInterval(30 * 60)
            guard oe > start, !(os == start && other.id > item.id) else { return nil }
            let minutes = Int((min(oe, end).timeIntervalSince(start) / 60).rounded())
            return minutes > 0 ? (other.title, minutes) : nil
        }
        guard let first = clashes.first else { return nil }
        return "Overlaps \(first.0) by \(first.1) min"
    }
}

// MARK: - The page

/// Opens Claude, the one way in for changes on the picture pages.
enum ClaudePortal {
    static let url = URL(string: "https://claude.ai/new")!
}

/// Where the picture Today is drawn: each shape gets its own arrangement of
/// the same parts (sky, path, trail, To do, dinner).
enum PictureShape {
    /// A regular iPhone, upright.
    case phone
    /// The Duo's outside screen, upright (the system's bars in a side column).
    case outside
    /// A short, wide window: the outside screen held sideways.
    case outsideWide
    /// The Duo's inside screen, upright: one tall day page.
    case inside
    /// The Duo's inside screen held sideways: the picture on the left page, the day on the right.
    case spread
}

struct TodayPicture<Extra: View>: View {
    let shape: PictureShape
    let date: Date
    let isToday: Bool
    let schedule: [TimelineItem]
    let toDo: [TimelineItem]
    let dinner: Dinner?
    let unfinished: Int
    let userId: UUID
    var onTitle: () -> Void
    var onOpen: (TimelineItem) -> Void
    var onUnfinished: () -> Void
    /// Routines kept until done, above To do.
    @ViewBuilder var extra: () -> Extra

    @Environment(AppState.self) private var appState
    @AppStorage(TodayLook.key) private var look = ""

    private var timed: [TimelineItem] {
        schedule.filter { !$0.isAllDay && $0.startTime != nil }.sorted { $0.startTime! < $1.startTime! }
    }
    private var allDay: [TimelineItem] { schedule.filter(\.isAllDay) }

    var body: some View {
        // Read the clock strip's height before the sky runs up under it.
        GeometryReader { outer in
            TimelineView(.periodic(from: .now, by: 60)) { context in
                page(now: context.date, topInset: outer.safeAreaInsets.top, size: outer.size)
            }
        }
        .safeAreaPadding(.bottom, appState.bottomInset)
    }

    @ViewBuilder
    private func page(now: Date, topInset: CGFloat, size: CGSize) -> some View {
        switch shape {
        case .phone:
            ScrollView {
                VStack(spacing: 0) {
                    sky(now: now, topInset: topInset, height: 470, headline: 30, pathHeight: 120, labels: false, bar: true)
                    sheet { lists(now: now, trail: true) }
                        .padding(.top, -28)
                }
            }
            .background(Color.bgBase)
            .ignoresSafeArea(edges: .top)
        case .outside:
            ScrollView {
                VStack(spacing: 0) {
                    sky(now: now, topInset: topInset, height: 300, headline: 26, pathHeight: 84, labels: false, bar: false)
                    sheet { glanceLists(now: now) }
                        .padding(.top, -24)
                }
            }
            .background(Color.bgBase)
            .ignoresSafeArea(edges: .top)
        case .outsideWide:
            // The picture runs the whole width; the glance sits on a paper card over it.
            ZStack {
                skyBackdrop(printHeight: size.height * 0.6).ignoresSafeArea()
                HStack(spacing: 0) {
                    sky(now: now, topInset: 0, height: nil, headline: 24, pathHeight: 70, labels: false, bar: false, backdrop: false)
                        .frame(width: min(300, size.width * 0.44))
                    paperCard { ScrollView { glanceLists(now: now).padding(20) } }
                        .padding([.vertical, .trailing], 12)
                }
            }
        case .inside:
            ScrollView {
                VStack(spacing: 0) {
                    sky(now: now, topInset: topInset, height: 520, headline: 36, pathHeight: 150, labels: true, bar: true)
                    sheet {
                        HStack(alignment: .top, spacing: 24) {
                            PictureTrail(timed: timed, now: now, isToday: isToday, onOpen: onOpen)
                                .frame(maxWidth: .infinity, alignment: .leading)
                            VStack(alignment: .leading, spacing: 22) { lists(now: now, trail: false) }
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                    .padding(.top, -30)
                }
            }
            .background(Color.bgBase)
            .ignoresSafeArea(edges: .top)
        case .spread:
            // The picture runs across both pages, under the status bar and down
            // to the dock; the day sits on a paper card over the right page,
            // as tall as the screen allows.
            ZStack {
                skyBackdrop(printHeight: (size.height + topInset) * 0.58).ignoresSafeArea()
                HStack(spacing: 0) {
                    sky(now: now, topInset: 0, height: nil, headline: 34, pathHeight: 150, labels: true, bar: true, backdrop: false)
                        .frame(width: size.width / 2)
                    paperCard {
                        ScrollView {
                            VStack(alignment: .leading, spacing: 24) {
                                PictureTrail(timed: timed, now: now, isToday: isToday, onOpen: onOpen)
                                lists(now: now, trail: false)
                            }
                            .padding(24)
                        }
                    }
                    .padding([.vertical, .trailing], 16)
                }
            }
        }
    }

    /// The paper the day sits on where the picture runs behind it: fills
    /// what it's given, rounded, lifted off the print.
    private func paperCard<C: View>(@ViewBuilder _ content: () -> C) -> some View {
        content()
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .background(Color.bgBase)
            .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            .shadow(color: .black.opacity(0.14), radius: 18, y: 6)
    }

    // MARK: Sky

    /// The sky with the overlook print at its foot, the date, the day's
    /// sentence and the sun's path. `height` nil fills what it's given.
    private func sky(now: Date, topInset: CGFloat, height: CGFloat?, headline: CGFloat,
                     pathHeight: CGFloat, labels: Bool, bar: Bool, backdrop: Bool = true) -> some View {
        ZStack(alignment: .top) {
            if backdrop { skyBackdrop(printHeight: (height ?? 600) * 0.62) }
            VStack(alignment: .leading, spacing: 0) {
                if bar { skyBar.padding(.bottom, 14) }
                Text(date.formatted(.dateTime.weekday(.wide).day().month(.wide)))
                    .font(.custom("DMSans-SemiBold", size: 13))
                    .textCase(.uppercase)
                    .tracking(1.2)
                    .foregroundStyle(Color(hex: 0x2D4152))
                if let sentence = DaySentence.make(schedule: schedule, toDo: toDo.filter { !$0.completed }.count,
                                                   now: now, isToday: isToday) {
                    Text(sentence)
                        .font(.custom("CrimsonPro-Regular", size: headline))
                        .foregroundStyle(Color(hex: 0x16232B))
                        .lineLimit(3)
                        .padding(.top, 4)
                }
                SunPathView(timed: timed, now: now, isToday: isToday, labels: labels, onOpen: onOpen)
                    .frame(height: pathHeight)
                    .padding(.top, labels ? 36 : 14)
                    .padding(.horizontal, labels ? 18 : 0)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 20)
            .padding(.top, topInset + (bar ? 8 : 14))
        }
        .frame(maxWidth: .infinity)
        .frame(height: height.map { $0 + topInset })
        .frame(maxHeight: height == nil ? .infinity : nil, alignment: .top)
        .simultaneousGesture(daySwipe)
    }

    /// The sky's gradient with the overlook print at its foot.
    private func skyBackdrop(printHeight: CGFloat) -> some View {
        ZStack {
            LinearGradient(colors: [Color(hex: 0x9FBDD3), Color(hex: 0xC9DBE6), Color(hex: 0xE9EEEE)],
                           startPoint: .top, endPoint: .bottom)
            // The web's woodblock overlook print (mountain-town-daytime.webp),
            // its pale sky faded into this one. Sized by a clear frame so the
            // picture never widens the page.
            Color.clear
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .overlay(alignment: .bottom) {
                    Image("OverlookPrint")
                        .resizable()
                        .aspectRatio(contentMode: .fill)
                        .frame(height: printHeight, alignment: .bottom)
                        .mask(LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.35)],
                                             startPoint: .top, endPoint: .bottom))
                }
                .clipped()
                .accessibilityHidden(true)
        }
    }

    private var skyBar: some View {
        HStack(spacing: 8) {
            Button(action: onTitle) {
                HStack(spacing: 4) {
                    Text("Today").font(.custom("CrimsonPro-SemiBold", size: 20))
                    Image(systemName: "chevron.down").font(.system(size: 11, weight: .semibold))
                }
                .foregroundStyle(Color(hex: 0x16232B))
                .padding(.horizontal, 14).frame(height: 36)
                .background(.white.opacity(0.72), in: Capsule())
            }
            .accessibilityHint("Switch to the week, month, season or year")
            if !isToday {
                Button("Back to today") { appState.goToToday() }
                    .font(.bodySmallBold)
                    .foregroundStyle(Color(hex: 0x16232B))
                    .padding(.horizontal, 12).frame(height: 36)
                    .background(.white.opacity(0.72), in: Capsule())
            }
            Spacer()
            dayArrow("chevron.left", "Previous day") { appState.goToPreviousDay() }
            dayArrow("chevron.right", "Next day") { appState.goToNextDay() }
            Menu {
                Button("Classic Today") { look = TodayLook.classic }
            } label: {
                Image(systemName: "ellipsis")
                    .frame(width: 36, height: 36)
                    .background(.white.opacity(0.72), in: Circle())
                    .foregroundStyle(Color(hex: 0x16232B))
            }
            .accessibilityLabel("More")
        }
    }

    private func dayArrow(_ symbol: String, _ label: String, _ go: @escaping () -> Void) -> some View {
        Button { withAnimation(.easeInOut(duration: 0.2)) { go() } } label: {
            Image(systemName: symbol)
                .font(.system(size: 14, weight: .semibold))
                .frame(width: 36, height: 36)
                .background(.white.opacity(0.72), in: Circle())
                .foregroundStyle(Color(hex: 0x16232B))
        }
        .accessibilityLabel(label)
    }

    private var daySwipe: some Gesture {
        DragGesture(minimumDistance: 30).onEnded { value in
            let dx = value.translation.width, dy = value.translation.height
            guard abs(dx) > 70, abs(dx) > abs(dy) * 2 else { return }
            withAnimation(.easeInOut(duration: 0.2)) {
                if dx < 0 { appState.goToNextDay() } else { appState.goToPreviousDay() }
            }
        }
    }

    // MARK: Sheet

    private func sheet<C: View>(@ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 26) { content() }
            .padding(.horizontal, 20)
            .padding(.top, 24)
            .padding(.bottom, 28)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.bgBase, in: UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28))
    }

    /// All-day things, the trail (when asked), routines kept until done, To do, dinner, the footer.
    @ViewBuilder
    private func lists(now: Date, trail: Bool) -> some View {
        if !allDay.isEmpty { allDayChips }
        if trail { PictureTrail(timed: timed, now: now, isToday: isToday, onOpen: onOpen) }
        extra()
        GlanceToDoList(items: toDo, date: date, userId: userId, onOpen: onOpen)
        if unfinished > 0 {
            CalmRow(text: "Review \(unfinished) unfinished \(unfinished == 1 ? "item" : "items")", action: onUnfinished)
                .padding(.horizontal, -20)
                .padding(.top, -14)
        }
        if let dinner { GlanceDinner(dinner: dinner).padding(.top, -14) }
        footer
    }

    /// The outside screen's glance: what's on next, routines kept until done, To do, dinner.
    @ViewBuilder
    private func glanceLists(now: Date) -> some View {
        PictureNowCard(items: schedule, isToday: isToday, onOpen: onOpen)
        extra()
        GlanceToDoList(items: toDo, date: date, userId: userId, onOpen: onOpen)
        if unfinished > 0 {
            CalmRow(text: "Review \(unfinished) unfinished \(unfinished == 1 ? "item" : "items")", action: onUnfinished)
                .padding(.horizontal, -20)
                .padding(.top, -14)
        }
        if let dinner { GlanceDinner(dinner: dinner).padding(.top, -14) }
    }

    private var allDayChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(allDay) { item in
                    Button { onOpen(item) } label: {
                        HStack(spacing: 6) {
                            Image(systemName: ItemSymbol.name(for: item)).font(.system(size: 12))
                            Text(item.title).font(.bodySmall).lineLimit(1)
                        }
                        .foregroundStyle(Color.textPrimary)
                        .padding(.horizontal, 12).frame(height: 32)
                        .background(Color(hex: 0xEAF1F6), in: Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    /// The dock's center button is the way in (it opens Claude here).
    private var footer: some View {
        Text("To change anything, tell Claude.")
            .font(.custom("CrimsonPro-Italic", size: 17))
            .foregroundStyle(Color.textSecondary)
            .padding(.top, 4)
    }
}

extension TodayPicture where Extra == EmptyView {
    init(shape: PictureShape = .phone, date: Date, isToday: Bool, schedule: [TimelineItem], toDo: [TimelineItem],
         dinner: Dinner?, unfinished: Int, userId: UUID, onTitle: @escaping () -> Void,
         onOpen: @escaping (TimelineItem) -> Void, onUnfinished: @escaping () -> Void) {
        self.init(shape: shape, date: date, isToday: isToday, schedule: schedule, toDo: toDo, dinner: dinner,
                  unfinished: unfinished, userId: userId, onTitle: onTitle, onOpen: onOpen,
                  onUnfinished: onUnfinished, extra: { EmptyView() })
    }
}

/// The sun's path with each timed thing as an icon disc (and, where there is
/// room, its time, name and who), and a now dot.
struct SunPathView: View {
    let timed: [TimelineItem]
    let now: Date
    let isToday: Bool
    var labels = false
    var onOpen: (TimelineItem) -> Void

    @Query private var familyMembers: [FamilyMember]

    /// A stop's time label is about this wide; a name needs about this much.
    static let timeWidth: CGFloat = 46
    static let nameWidth: CGFloat = 124

    var body: some View {
        let d: CGFloat = labels ? 38 : 32
        GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height
            // Stops sit at least a disc (and, labelled, a time) apart across
            // the page's real width: on a narrow page a fixed share of the arc
            // crowded them (Scott, 2026-12-04, Duo open sideways).
            let span = max(1, w * (SunPath.p2.x - SunPath.p0.x))
            let minSep = min(0.3, (labels ? max(d + 8, Self.timeWidth) : d + 6) / span)
            let stops = SunPath.place(timed.map { (item: $0, at: $0.startTime!) }, minSep: minSep)
            ZStack(alignment: .topLeading) {
                Path { p in
                    p.move(to: CGPoint(x: SunPath.p0.x * w, y: SunPath.p0.y * h))
                    p.addQuadCurve(to: CGPoint(x: SunPath.p2.x * w, y: SunPath.p2.y * h),
                                   control: CGPoint(x: SunPath.p1.x * w, y: SunPath.p1.y * h))
                }
                .stroke(.white, style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [2, 7]))
                if isToday {
                    let n = SunPath.point(SunPath.fraction(now))
                    Circle().fill(Color(hex: 0xE9875C))
                        .frame(width: 14, height: 14)
                        .background(Circle().fill(Color(hex: 0xE9875C).opacity(0.3)).frame(width: 28, height: 28))
                        .position(x: n.x * w, y: n.y * h)
                        .accessibilityLabel("Now")
                }
                ForEach(Array(stops.enumerated()), id: \.element.item.id) { index, stop in
                    let item = stop.item
                    let past = isToday && (item.endTime ?? item.startTime!) < now
                    // The name only where it has room beside its neighbours; the trail always has it.
                    let room = min(index > 0 ? stop.t - stops[index - 1].t : 1,
                                   index < stops.count - 1 ? stops[index + 1].t - stop.t : 1) * span
                    let named = room >= Self.nameWidth
                    Button { onOpen(item) } label: {
                        Image(systemName: ItemSymbol.name(for: item))
                            .font(.system(size: labels ? 15 : 13, weight: .medium))
                            .foregroundStyle(Color(hex: 0x2D4152))
                            .frame(width: d, height: d)
                            .background(Circle().fill(Color(hex: 0xFFFAF0)))
                            .overlay(Circle().stroke(Color(hex: 0x2D4152), lineWidth: 1.5))
                            .shadow(color: Color(hex: 0x14283A).opacity(0.15), radius: 5, y: 3)
                            .overlay(alignment: stop.labelAbove ? .bottom : .top) {
                                if labels { label(item, named: named).offset(y: stop.labelAbove ? -(d + 4) : d + 4) }
                            }
                            .opacity(past ? 0.5 : 1)
                    }
                    .buttonStyle(.plain)
                    .position(x: stop.point.x * w, y: stop.point.y * h)
                    .accessibilityLabel("\(item.title), \(item.startTime!.formatted(date: .omitted, time: .shortened))")
                }
            }
        }
    }

    private func label(_ item: TimelineItem, named: Bool) -> some View {
        let who = item.assignedTo.compactMap { id in familyMembers.first { $0.id == id }?.name.split(separator: " ").first.map(String.init) }
        return VStack(spacing: 1) {
            Text(item.startTime!.formatted(.dateTime.hour(.defaultDigits(amPM: .omitted)).minute()))
                .font(.custom("DMSans-SemiBold", size: 13))
            if named { Text(item.title).font(.custom("DMSans-Regular", size: 12)).lineLimit(1) }
            if named && !who.isEmpty {
                Text(ListFormatter.localizedString(byJoining: who)).font(.custom("DMSans-Regular", size: 11))
                    .foregroundStyle(Color(hex: 0x44525A))
            }
        }
        .foregroundStyle(Color(hex: 0x16232B))
        .frame(maxWidth: Self.nameWidth)
        .fixedSize()
        .shadow(color: .white.opacity(0.9), radius: 3)
    }
}

/// "The day": each timed thing as a stop on a dotted trail, with its context.
struct PictureTrail: View {
    let timed: [TimelineItem]
    let now: Date
    let isToday: Bool
    var onOpen: (TimelineItem) -> Void

    @Query private var familyMembers: [FamilyMember]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("The day").eyebrowStyle().accessibilityAddTraits(.isHeader)
                .padding(.bottom, 10)
            if timed.isEmpty {
                Text("Nothing on the clock.")
                    .font(.bodyMedium).foregroundStyle(Color.textTertiary)
            }
            ForEach(Array(timed.enumerated()), id: \.element.id) { index, item in
                StopRow(item: item,
                        who: names(item.assignedTo),
                        overlap: PictureOverlap.of(item, in: timed),
                        past: isToday && (item.endTime ?? item.startTime!) < now,
                        last: index == timed.count - 1) { onOpen(item) }
            }
        }
    }

    private func names(_ ids: [UUID]) -> String? {
        let first = ids.compactMap { id in familyMembers.first { $0.id == id }?.name.split(separator: " ").first.map(String.init) }
        return first.isEmpty ? nil : ListFormatter.localizedString(byJoining: first)
    }
}

/// What's on now or next, as a card (the outside screen and the half-open display).
struct PictureNowCard: View {
    let items: [TimelineItem]
    let isToday: Bool
    var prominent = false
    var onOpen: (TimelineItem) -> Void

    var body: some View {
        GlanceNow(items: items, isToday: isToday, prominent: prominent, onOpen: onOpen)
            .padding(.horizontal, 16).padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.bgElevated, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.cardBorder))
            .shadow(color: Color(hex: 0x14283A).opacity(0.08), radius: 9, y: 5)
    }
}

/// The half-open display's one input: Claude.
struct AskClaudeButton: View {
    @Environment(\.openURL) private var openURL

    var body: some View {
        Button { openURL(ClaudePortal.url) } label: {
            Label("Ask Claude", systemImage: "bubble.left.fill")
                .font(.bodyMediumBold)
                .foregroundStyle(.white)
                .padding(.horizontal, 18).frame(height: 44)
                .background(Color(hex: 0x2D4152), in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityHint("Opens Claude, which can read and change today through Symphony")
    }
}

/// One stop on the day's trail: time · disc on the dotted line · title and its context.
private struct StopRow: View {
    let item: TimelineItem
    let who: String?
    let overlap: String?
    let past: Bool
    let last: Bool
    var onOpen: () -> Void

    var body: some View {
        Button(action: onOpen) {
            HStack(alignment: .top, spacing: 12) {
                Text(item.startTime!.formatted(date: .omitted, time: .shortened))
                    .font(.custom("DMSans-SemiBold", size: 14))
                    .monospacedDigit()
                    .foregroundStyle(Color.textSecondary)
                    .frame(width: 64, alignment: .trailing)
                    .padding(.top, 9)
                VStack(spacing: 0) {
                    Image(systemName: ItemSymbol.name(for: item))
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(Color(hex: 0x2D4152))
                        .frame(width: 34, height: 34)
                        .background(Circle().fill(item.type == .event ? Color(hex: 0xEAF1F6)
                                                  : item.type == .routine ? Color(hex: 0xEBE9F2) : Color(hex: 0xF7F2E8)))
                        .overlay(Circle().stroke(Color(hex: 0x2D4152).opacity(0.7), lineWidth: 1.2))
                    if !last {
                        Rectangle()
                            .fill(.clear)
                            .frame(width: 2)
                            .frame(maxHeight: .infinity)
                            .overlay(Line().stroke(Color.textTertiary.opacity(0.6), style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [1, 6])))
                    }
                }
                VStack(alignment: .leading, spacing: 3) {
                    Text(item.title)
                        .font(.custom("CrimsonPro-SemiBold", size: 20))
                        .foregroundStyle(Color.textPrimary)
                        .multilineTextAlignment(.leading)
                    if let line = contextLine {
                        Text(line).font(.bodySmall).foregroundStyle(Color.textSecondary)
                    }
                    if let overlap {
                        Text(overlap)
                            .font(.bodySmallBold)
                            .foregroundStyle(Color(hex: 0x8A4A10))
                            .padding(.horizontal, 8).padding(.vertical, 3)
                            .background(Color(hex: 0xFBEFDC), in: Capsule())
                            .padding(.top, 2)
                    }
                }
                .padding(.top, 5)
                .padding(.bottom, last ? 0 : 18)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .opacity(past ? 0.5 : 1)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }

    /// Until when, where, and whose it is.
    private var contextLine: String? {
        var parts: [String] = []
        if let end = item.endTime { parts.append("Until \(end.formatted(date: .omitted, time: .shortened))") }
        if let location = item.location, !location.isEmpty { parts.append(location) }
        if let who { parts.append(who) }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}

extension View {
    @ViewBuilder func statusBarScrim(if on: Bool) -> some View {
        if on { statusBarScrim() } else { self }
    }
}

private struct Line: Shape {
    func path(in rect: CGRect) -> Path {
        Path { p in p.move(to: CGPoint(x: rect.midX, y: rect.minY)); p.addLine(to: CGPoint(x: rect.midX, y: rect.maxY)) }
    }
}
