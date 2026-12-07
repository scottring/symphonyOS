import SwiftUI
import SwiftData

// MARK: - Today as a picture (approved 2026-12-04, mockup BgVT67cSgVj5yNyr8A9RPc, board "iOS")
//
// The iPhone's Today becomes something to look at: the woodblock overlook
// under a sky, the day as the sun's path across it, then the day's stops in
// order with their context. Changes go through the + (AskSheet); the page keeps
// ticks and taps (each tap opens the item). The web picture Today and the kitchen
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
    let unfinished: [SymphonyTask]
    let userId: UUID
    var onTitle: () -> Void
    var onOpen: (TimelineItem) -> Void
    var onUnfinished: () -> Void
    /// Routines kept until done, above To do.
    @ViewBuilder var extra: () -> Extra

    @Environment(AppState.self) private var appState
    @AppStorage(TodayLook.key) private var look = ""
    @Query private var familyMembers: [FamilyMember]
    /// The paper card's content height: the card fits it, up to the screen.
    @State private var cardHeight: CGFloat = 0

    private func stops(_ now: Date) -> [DayStop] {
        DayStops.make(schedule, dinner: dinner, date: date, now: now, isToday: isToday) { FamilyMember.firstNames($0, in: familyMembers) }
    }

    /// Yesterday's unfinished tasks, shown in To do (nothing is moved).
    private var carried: [SymphonyTask] { isToday ? DayStops.carried(unfinished, today: date) : [] }

    /// To do: what's chosen for the day, timed tasks whose hour went by, then
    /// yesterday's, each with a quiet note saying so.
    private func toDoRows(_ now: Date) -> (items: [TimelineItem], notes: [String: String]) {
        let slipped = schedule.filter { DayStops.slipped($0, now: now, isToday: isToday) }
        let late = carried.map { t in
            TimelineItem(id: "task-\(t.id.uuidString)", type: .task, title: t.title, startTime: nil, isAllDay: true, completed: t.completed,
                         context: t.context, entityId: t.id, assignedTo: t.assignedToAll ?? (t.assignedTo.map { [$0] } ?? []),
                         location: t.location, notes: t.notes, links: t.links ?? [], phoneNumber: t.phoneNumber)
        }
        let here = Set((toDo + slipped).map(\.id))
        var notes: [String: String] = [:]
        for item in slipped { notes[item.id] = "Was at \(DayStops.clock(item.startTime!))" }
        for item in late where !here.contains(item.id) { notes[item.id] = "From yesterday" }
        return (late.filter { !here.contains($0.id) } + slipped + toDo, notes)
    }

    #if os(iOS)
    /// How far the content stays in from the side controls; the picture runs behind them.
    private func sideInset(_ edge: DockEdge) -> CGFloat {
        let layout = appState.dockLayout
        return layout.edge == edge ? max(0, layout.contentInset - layout.safeInset) : 0
    }
    #endif
    private var allDay: [TimelineItem] { schedule.filter(\.isAllDay) }

    var body: some View {
        // Read the clock strip's height before the sky runs up under it.
        GeometryReader { outer in
            TimelineView(.periodic(from: .now, by: 60)) { context in
                page(now: context.date, topInset: outer.safeAreaInsets.top, size: outer.size)
            }
        }
        .safeAreaPadding(.bottom, appState.bottomInset)
        #if os(iOS)
        .safeAreaPadding(.leading, sideInset(.leading))
        .safeAreaPadding(.trailing, sideInset(.trailing))
        #endif
    }

    @ViewBuilder
    private func page(now: Date, topInset: CGFloat, size: CGSize) -> some View {
        switch shape {
        case .phone:
            ScrollView {
                VStack(spacing: 0) {
                    sky(now: now, topInset: topInset, height: 470, headline: 30, pathHeight: 120, bar: true)
                    sheet { lists(now: now, trail: true) }
                        .padding(.top, -28)
                }
            }
            .background(Color.bgBase)
            .ignoresSafeArea(edges: .top)
        case .outside:
            // The picture stays put behind the side controls; the day scrolls over it.
            ZStack {
                skyBackdrop(printHeight: size.height * 0.5).ignoresSafeArea()
                ScrollView {
                    VStack(spacing: 0) {
                        sky(now: now, topInset: 0, height: nil, headline: 26, pathHeight: 84, bar: false, backdrop: false)
                        fitted { lists(now: now, trail: true) }
                            .padding(.horizontal, 12)
                            .padding(.top, 44)
                            .padding(.bottom, 20)
                    }
                }
                .scrollIndicators(.hidden)
            }
        case .outsideWide:
            // The picture runs the whole width; the day sits on a paper card over it.
            ZStack {
                skyBackdrop(printHeight: size.height * 0.6).ignoresSafeArea()
                HStack(alignment: .top, spacing: 0) {
                    sky(now: now, topInset: 0, height: nil, headline: 24, pathHeight: 70, bar: false, backdrop: false)
                        .frame(width: min(300, size.width * 0.46))
                    scrollingCard { lists(now: now, trail: true) }
                        .padding([.vertical, .trailing], 12)
                }
            }
        case .inside:
            ScrollView {
                VStack(spacing: 0) {
                    sky(now: now, topInset: topInset, height: 520, headline: 36, pathHeight: 150, bar: true)
                    sheet {
                        HStack(alignment: .top, spacing: 24) {
                            PictureTrail(stops: stops(now), schedule: schedule, now: now, isToday: isToday, onOpen: onOpen, dinner: dinner)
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
            // The picture runs across both pages and behind the side controls
            // (approved 2026-12-07, version 2); the day sits on a paper card
            // no taller than it needs, with the days under it.
            ZStack {
                skyBackdrop(printHeight: (size.height + topInset) * 0.46).ignoresSafeArea()
                HStack(alignment: .top, spacing: 0) {
                    sky(now: now, topInset: 0, height: nil, headline: 38, pathHeight: 150, bar: true, backdrop: false, arrows: false)
                        .frame(width: size.width * 0.54)
                    VStack(spacing: 12) {
                        scrollingCard { lists(now: now, trail: true) }
                        Spacer(minLength: 0)
                        DayPicker(date: date)
                    }
                    .padding(.vertical, 16)
                    .padding(.trailing, 8)
                }
            }
        }
    }

    /// The paper the day sits on where the picture runs behind it: as tall as
    /// the day, rounded, lifted off the print.
    private func fitted<C: View>(@ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 20) { content() }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background { paper }
    }

    /// The same card where it can't grow past the screen: it fits its content
    /// until it reaches the height it's given, then scrolls inside.
    private func scrollingCard<C: View>(@ViewBuilder _ content: () -> C) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) { content() }
                .padding(20)
                .frame(maxWidth: .infinity, alignment: .leading)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { cardHeight = $0 }
        }
        .scrollBounceBehavior(.basedOnSize)
        .frame(maxHeight: cardHeight > 0 ? cardHeight : nil)
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .background { paper }
    }

    private var paper: some View {
        RoundedRectangle(cornerRadius: 24, style: .continuous).fill(Color.bgBase)
            .shadow(color: .black.opacity(0.14), radius: 18, y: 6)
    }

    // MARK: Sky

    /// The sky with the overlook print at its foot, the date, the day's
    /// sentence and the sun's path. `height` nil fills what it's given.
    private func sky(now: Date, topInset: CGFloat, height: CGFloat?, headline: CGFloat,
                     pathHeight: CGFloat, bar: Bool, backdrop: Bool = true, arrows: Bool = true) -> some View {
        let day = stops(now)
        return ZStack(alignment: .top) {
            if backdrop { skyBackdrop(printHeight: (height ?? 600) * 0.62) }
            VStack(alignment: .leading, spacing: 0) {
                if bar { skyBar(arrows: arrows).padding(.bottom, 14) }
                Text(date.formatted(.dateTime.weekday(.wide).day().month(.wide)))
                    .font(.custom("DMSans-SemiBold", size: 13))
                    .textCase(.uppercase)
                    .tracking(1.2)
                    .foregroundStyle(Color(hex: 0x2D4152))
                let sentences = DayStops.sentences(day, toDo: toDoRows(now).items.filter { !$0.completed }.count, isToday: isToday)
                if !sentences.isEmpty {
                    Text(sentences.joined(separator: shape == .spread ? "\n" : " "))
                        .font(.custom("CrimsonPro-Regular", size: headline))
                        .foregroundStyle(Color(hex: 0x16232B))
                        .lineLimit(3)
                        .minimumScaleFactor(0.75)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 4)
                }
                SunPathView(stops: day, now: now, isToday: isToday, onOpen: onOpen)
                    .frame(height: pathHeight)
                    .padding(.top, 38)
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

    private func skyBar(arrows: Bool) -> some View {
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
            if arrows {
                dayArrow("chevron.left", "Previous day") { appState.goToPreviousDay() }
                dayArrow("chevron.right", "Next day") { appState.goToNextDay() }
            }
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

    /// The trail (when asked), all-day things, routines kept until done, To do, the footer.
    @ViewBuilder
    private func lists(now: Date, trail: Bool) -> some View {
        if trail { PictureTrail(stops: stops(now), schedule: schedule, now: now, isToday: isToday, onOpen: onOpen, dinner: dinner) }
        if !allDay.isEmpty { allDayChips }
        extra()
        let rows = toDoRows(now)
        GlanceToDoList(items: rows.items, date: date, userId: userId, notes: rows.notes, onOpen: onOpen)
        // Older ones: the review has them all, yesterday's too.
        if unfinished.count > carried.count {
            CalmRow(text: "Review all \(unfinished.count) unfinished", action: onUnfinished)
                .padding(.horizontal, -20)
                .padding(.top, -14)
        }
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

}

/// Yesterday, the day shown and tomorrow, at the foot of the open Duo.
struct DayPicker: View {
    let date: Date
    @Environment(AppState.self) private var appState

    var body: some View {
        HStack(spacing: 4) {
            ForEach(-1...1, id: \.self) { offset in
                let day = PlanCalendar.addDays(date, offset)
                Button {
                    withAnimation(.easeInOut(duration: 0.2)) {
                        if offset < 0 { appState.goToPreviousDay() } else if offset > 0 { appState.goToNextDay() }
                    }
                } label: {
                    VStack(spacing: 0) {
                        Text(day.formatted(.dateTime.day())).font(.custom("CrimsonPro-SemiBold", size: 20))
                        Text(day.formatted(.dateTime.weekday(.abbreviated))).font(.custom("DMSans-SemiBold", size: 11)).textCase(.uppercase)
                    }
                    .foregroundStyle(offset == 0 ? Color.pictureAccent : Color.pictureInk)
                    .frame(width: 52, height: 46)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(day.formatted(.dateTime.weekday(.wide).day().month(.wide)))
                .accessibilityAddTraits(offset == 0 ? .isSelected : [])
            }
        }
        .padding(.horizontal, 8)
        .floatingGlass()
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
    }
}

extension View {
    /// The system's glass behind a floating capsule of controls.
    @ViewBuilder func floatingGlass() -> some View {
        #if os(iOS)
        if #available(iOS 26.0, *) {
            self.glassEffect(.regular.tint(.white.opacity(0.5)), in: Capsule())
        } else {
            self.background(.thinMaterial, in: Capsule())
        }
        #else
        self.background(.thinMaterial, in: Capsule())
        #endif
    }
}

/// The sun's path: what's still to come as named discs, what's over as small
/// dots, a day worth marking bigger and warm, and a now dot.
struct SunPathView: View {
    let stops: [DayStop]
    let now: Date
    let isToday: Bool
    var onOpen: (TimelineItem) -> Void

    static func radius(_ stop: DayStop) -> CGFloat { stop.special ? 23 : 18 }

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height
            let span = max(1, w * (SunPath.p2.x - SunPath.p0.x))
            let open = stops.filter { !$0.past }
            let nowT = isToday ? SunPath.fraction(now) : nil
            let ts = DayStops.along(open.map { (SunPath.fraction($0.at), Self.radius($0) / span, isToday && $0.at <= now) }, now: nowT, gap: 14 / span)
            let centers = ts.map { t in CGPoint(x: SunPath.point(t).x * w, y: SunPath.point(t).y * h) }
            let nowPoint = nowT.map { CGPoint(x: SunPath.point($0).x * w, y: SunPath.point($0).y * h) }
            let labels = PathLabels.place(zip(open, centers).map { (center: $1, radius: Self.radius($0), name: $0.short) },
                                          obstacles: nowPoint.map { [CGRect(x: $0.x - 9, y: $0.y - 9, width: 18, height: 18)] } ?? [],
                                          bounds: CGRect(x: -16, y: -40, width: w + 32, height: h + 84))
            ZStack(alignment: .topLeading) {
                Path { p in
                    p.move(to: CGPoint(x: SunPath.p0.x * w, y: SunPath.p0.y * h))
                    p.addQuadCurve(to: CGPoint(x: SunPath.p2.x * w, y: SunPath.p2.y * h),
                                   control: CGPoint(x: SunPath.p1.x * w, y: SunPath.p1.y * h))
                }
                .stroke(.white, style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [2, 7]))
                ForEach(stops.filter(\.past)) { stop in
                    let p = SunPath.point(SunPath.fraction(stop.at))
                    Circle().fill(Color(hex: 0xF4F7F9))
                        .overlay(Circle().stroke(Color(hex: 0x5F7585), lineWidth: 1.5))
                        .frame(width: 10, height: 10)
                        .position(x: p.x * w, y: p.y * h)
                        .accessibilityHidden(true)
                }
                if let nowPoint {
                    Circle().fill(Color(hex: 0xE9875C))
                        .frame(width: 14, height: 14)
                        .background(Circle().fill(Color(hex: 0xE9875C).opacity(0.3)).frame(width: 26, height: 26))
                        .position(nowPoint)
                        .accessibilityLabel("Now")
                }
                ForEach(Array(open.enumerated()), id: \.element.id) { index, stop in
                    disc(stop).position(centers[index])
                    if let label = labels[index] {
                        VStack(spacing: 0) {
                            Text(DayStops.clock(stop.at)).font(.custom("DMSans-SemiBold", fixedSize: 13))
                            if label.named { Text(stop.short).font(.custom("DMSans-Regular", fixedSize: 12)).lineLimit(1) }
                        }
                        .foregroundStyle(Color.pictureInk)
                        .frame(width: label.rect.width, height: label.rect.height)
                        .shadow(color: .white.opacity(0.9), radius: 3)
                        .position(x: label.rect.midX, y: label.rect.midY)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                    }
                }
            }
        }
    }

    private func disc(_ stop: DayStop) -> some View {
        let d = Self.radius(stop) * 2
        return Button { if let item = stop.item { onOpen(item) } } label: {
            Image(systemName: stop.symbol)
                .font(.system(size: d * 0.4, weight: .medium))
                .foregroundStyle(stop.special ? .white : Color(hex: 0x2D4152))
                .frame(width: d, height: d)
                .background(Circle().fill(stop.special ? Color.pictureAccent : Color(hex: 0xFFFAF0)))
                .overlay(Circle().stroke(stop.special ? Color.clear : Color(hex: 0x2D4152), lineWidth: 1.5))
                .shadow(color: Color(hex: 0x14283A).opacity(0.15), radius: 5, y: 3)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(stop.title), \(DayStops.clock(stop.at))")
    }
}

/// What's still to come, with what's over folded behind "2 earlier". On
/// another day, the whole day.
struct PictureTrail: View {
    let stops: [DayStop]
    let schedule: [TimelineItem]
    let now: Date
    let isToday: Bool
    var onOpen: (TimelineItem) -> Void

    @State private var showEarlier = false
    @State private var dinnerOpen = false
    var dinner: Dinner? = nil

    var body: some View {
        let earlier = isToday ? stops.filter(\.past) : []
        let open = isToday ? stops.filter { !$0.past } : stops
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text(isToday ? "Still to come" : "The day").eyebrowStyle().accessibilityAddTraits(.isHeader)
                Spacer()
                if !earlier.isEmpty {
                    Button { withAnimation(.easeInOut(duration: 0.2)) { showEarlier.toggle() } } label: {
                        HStack(spacing: 4) {
                            Text("\(earlier.count) earlier").font(.bodySmall)
                            Image(systemName: showEarlier ? "chevron.down" : "chevron.right").font(.system(size: 10, weight: .semibold))
                        }
                        .foregroundStyle(Color.textSecondary)
                        .padding(.vertical, 12).padding(.leading, 16)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .padding(.vertical, -12)
                }
            }
            if showEarlier { ForEach(earlier) { row($0, next: false).opacity(0.55) } }
            if open.isEmpty {
                Text(earlier.isEmpty ? "Nothing on the clock." : "Nothing else on the clock today.")
                    .font(.bodyMedium).foregroundStyle(Color.textSecondary)
            }
            let next = isToday ? open.first { $0.at > now }?.id : nil
            ForEach(open) { row($0, next: $0.id == next) }
        }
        .sheet(isPresented: $dinnerOpen) {
            if let dinner { ScrollView { DinnerCard(dinner: dinner).padding(16) }.presentationDetents([.medium]) }
        }
    }

    private func row(_ stop: DayStop, next: Bool) -> some View {
        StopRow(stop: stop, soon: next ? DayGlance.countdown(from: now, to: stop.at) : nil,
                overlap: stop.item.flatMap { PictureOverlap.of($0, in: schedule) }) {
            if let item = stop.item { onOpen(item) } else { dinnerOpen = true }
        }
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

/// The half-open display's one input: the + sheet, already listening.
struct TellSymphonyButton: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        Button {
            #if os(iOS)
            appState.askStart = .listening
            #endif
        } label: {
            Label("Tell Symphony", systemImage: "mic.fill")
                .font(.bodyMediumBold)
                .foregroundStyle(.white)
                .padding(.horizontal, 18).frame(height: 44)
                .background(Color.pictureAccent, in: Capsule())
        }
        .buttonStyle(.plain)
    }
}

/// One stop: time · disc · title and its context, "in 13 min" first on the next one.
private struct StopRow: View {
    let stop: DayStop
    let soon: String?
    let overlap: String?
    var onOpen: () -> Void

    var body: some View {
        Button(action: onOpen) {
            HStack(alignment: .top, spacing: 10) {
                Text(DayStops.clock(stop.at))
                    .font(.custom("DMSans-SemiBold", size: 15))
                    .monospacedDigit()
                    .foregroundStyle(Color.textPrimary)
                    .lineLimit(1)
                    .frame(minWidth: 42, alignment: .trailing)
                    .padding(.top, 9)
                Image(systemName: stop.symbol)
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(stop.special ? .white : Color(hex: 0x2D4152))
                    .frame(width: 36, height: 36)
                    .background(Circle().fill(stop.special ? Color.pictureAccent : Color(hex: 0xEAF1F6)))
                VStack(alignment: .leading, spacing: 1) {
                    Text(stop.title)
                        .font(.custom("CrimsonPro-SemiBold", size: 20))
                        .foregroundStyle(Color.textPrimary)
                        .multilineTextAlignment(.leading)
                    if soon != nil || stop.detail != nil {
                        (Text(soon ?? "").font(.bodySmallBold).foregroundStyle(Color.pictureAccent)
                         + Text(soon != nil && stop.detail != nil ? " \u{00B7} " : "").font(.bodySmall).foregroundStyle(Color.textSecondary)
                         + Text(stop.detail ?? "").font(.bodySmall).foregroundStyle(Color.textSecondary))
                            .multilineTextAlignment(.leading)
                            .lineLimit(2)
                    }
                    if let overlap {
                        Text(overlap).font(.bodySmall).foregroundStyle(Color(hex: 0x8A4A10))
                    }
                }
                .padding(.top, 3)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }
}

extension View {
    @ViewBuilder func statusBarScrim(if on: Bool) -> some View {
        if on { statusBarScrim() } else { self }
    }
}
