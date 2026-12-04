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

/// The sun's path, 6 AM at the left horizon to 10 PM at the right: a
/// quadratic curve in unit space (x 0…1 left→right, y 0…1 top→bottom).
enum SunPath {
    static let startMinute = 6.0 * 60
    static let endMinute = 22.0 * 60
    static let p0 = CGPoint(x: 0.02, y: 0.92)
    static let p1 = CGPoint(x: 0.5, y: -0.22)
    static let p2 = CGPoint(x: 0.98, y: 0.92)

    static func fraction(_ date: Date, calendar: Calendar = .current) -> Double {
        let c = calendar.dateComponents([.hour, .minute], from: date)
        let minutes = Double((c.hour ?? 0) * 60 + (c.minute ?? 0))
        return min(1, max(0, (minutes - startMinute) / (endMinute - startMinute)))
    }

    static func point(_ t: Double) -> CGPoint {
        let a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t
        return CGPoint(x: a * p0.x + b * p1.x + c * p2.x, y: a * p0.y + b * p1.y + c * p2.y)
    }

    struct Stop<T> {
        let item: T
        let t: Double
        var point: CGPoint { SunPath.point(t) }
    }

    /// Stops in time order, kept `minSep` apart along the path and inside the horizons.
    static func place<T>(_ items: [(item: T, at: Date)], minSep: Double = 0.11, calendar: Calendar = .current) -> [Stop<T>] {
        let sorted = items.sorted { $0.at < $1.at }
        var ts = sorted.map { fraction($0.at, calendar: calendar) }
        for i in ts.indices.dropFirst() { ts[i] = max(ts[i], ts[i - 1] + minSep) }
        if let last = ts.last, last > 1 {
            ts[ts.count - 1] = 1
            for i in stride(from: ts.count - 2, through: 0, by: -1) { ts[i] = min(ts[i], ts[i + 1] - minSep) }
            ts = ts.map { max(0, $0) }
        }
        return zip(sorted, ts).map { Stop(item: $0.0.item, t: $0.1) }
    }
}

/// An SF Symbol for a thing by its title (web `itemIcon`), or nil for the kind's own.
enum ItemSymbol {
    private static let rules: [(String, String)] = [
        (#"\breturns?\b|\bamazon\b"#, "shippingbox"),
        (#"\b(deliver|delivery|arriv(es|ing)|package)\b"#, "truck.box"),
        (#"\b(pay|deposit|invoice|bill|tax(es)?)\b|\$\d"#, "banknote"),
        (#"\b(doctor|dentist|neuro\w*|appointment|clinic|therapy|physio|med(s|ication)?)\b"#, "stethoscope"),
        (#"\b(call|zoom|teams|meet|phone)\b"#, "phone"),
        (#"\b(pick ?up|drop[- ]?off|school|class|test|retest|homework|slip)\b"#, "graduationcap"),
        (#"\b(drive|carpool)\b"#, "car"),
        (#"\b(dinner|lunch|breakfast|meal|feed|cook)\b"#, "fork.knife"),
        (#"\b(grocer(y|ies)|shop(ping)?)\b"#, "basket"),
        (#"\b(bed ?time|sleep)\b"#, "moon.stars"),
        (#"\b(boxing|gym|workout|run|swim|yoga|strength|training)\b"#, "figure.run"),
        (#"\b(renovat\w*|contractor|repair|fix|project|bath(room)?|install)\b"#, "hammer"),
        (#"\b(birthday|party)\b"#, "birthday.cake"),
        (#"\b(flight|flies|trip|travel|airport)\b"#, "airplane"),
        (#"\b(application|apply|send|email|draft|report|proposal)\b"#, "doc.text"),
        (#"\b(grand(ma|pa|pappa|mother|father)|grampappa|visit|family)\b"#, "heart"),
        (#"\b(meeting|sync|standup|1:1)\b"#, "person.2"),
    ]

    static func name(for title: String) -> String? {
        for (pattern, symbol) in rules where title.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil {
            return symbol
        }
        return nil
    }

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

struct TodayPicture: View {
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

    @Environment(AppState.self) private var appState
    @Query private var familyMembers: [FamilyMember]
    @AppStorage(TodayLook.key) private var look = ""

    private var timed: [TimelineItem] {
        schedule.filter { !$0.isAllDay && $0.startTime != nil }.sorted { $0.startTime! < $1.startTime! }
    }
    private var allDay: [TimelineItem] { schedule.filter(\.isAllDay) }

    var body: some View {
        // Read the clock strip's height before the sky runs up under it.
        GeometryReader { outer in
            page(topInset: outer.safeAreaInsets.top)
        }
        .safeAreaPadding(.bottom, appState.bottomInset)
    }

    private func page(topInset: CGFloat) -> some View {
        TimelineView(.periodic(from: .now, by: 60)) { context in
            ScrollView {
                VStack(spacing: 0) {
                    sky(now: context.date, topInset: topInset)
                    sheet(now: context.date)
                        .padding(.top, -28)
                }
            }
            .background(Color.bgBase)
            .ignoresSafeArea(edges: .top)
        }
    }

    // MARK: Sky

    private func sky(now: Date, topInset: CGFloat) -> some View {
        ZStack(alignment: .top) {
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
                        .frame(height: 300, alignment: .bottom)
                        .mask(LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.35)],
                                             startPoint: .top, endPoint: .bottom))
                }
                .clipped()
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                skyBar
                Text(date.formatted(.dateTime.weekday(.wide).day().month(.wide)))
                    .font(.custom("DMSans-SemiBold", size: 13))
                    .textCase(.uppercase)
                    .tracking(1.2)
                    .foregroundStyle(Color(hex: 0x2D4152))
                    .padding(.top, 14)
                if let sentence = DaySentence.make(schedule: schedule, toDo: toDo.filter { !$0.completed }.count,
                                                   now: now, isToday: isToday) {
                    Text(sentence)
                        .font(.custom("CrimsonPro-Regular", size: 30))
                        .foregroundStyle(Color(hex: 0x16232B))
                        .lineLimit(3)
                        .padding(.top, 4)
                }
                path(now: now)
                    .frame(height: 120)
                    .padding(.top, 14)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 20)
            .padding(.top, topInset + 8)
        }
        .frame(maxWidth: .infinity)
        .frame(height: 470 + topInset)
        .simultaneousGesture(daySwipe)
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

    /// The sun's path with each timed thing as an icon disc, and a now dot.
    private func path(now: Date) -> some View {
        let stops = SunPath.place(timed.map { (item: $0, at: $0.startTime!) }, minSep: 0.09)
        return GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height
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
                ForEach(stops, id: \.item.id) { stop in
                    let past = isToday && (stop.item.endTime ?? stop.item.startTime!) < now
                    Button { onOpen(stop.item) } label: {
                        Image(systemName: ItemSymbol.name(for: stop.item))
                            .font(.system(size: 13, weight: .medium))
                            .foregroundStyle(Color(hex: 0x2D4152))
                            .frame(width: 32, height: 32)
                            .background(Circle().fill(Color(hex: 0xFFFAF0)))
                            .overlay(Circle().stroke(Color(hex: 0x2D4152), lineWidth: 1.5))
                            .opacity(past ? 0.5 : 1)
                    }
                    .buttonStyle(.plain)
                    .position(x: stop.point.x * w, y: stop.point.y * h)
                    .accessibilityLabel("\(stop.item.title), \(stop.item.startTime!.formatted(date: .omitted, time: .shortened))")
                }
            }
        }
    }

    // MARK: Sheet

    private func sheet(now: Date) -> some View {
        VStack(alignment: .leading, spacing: 26) {
            if !allDay.isEmpty { allDayChips }
            daySection(now: now)
            GlanceToDoList(items: toDo, date: date, userId: userId, onOpen: onOpen)
            if unfinished > 0 {
                CalmRow(text: "Review \(unfinished) unfinished \(unfinished == 1 ? "item" : "items")", action: onUnfinished)
                    .padding(.horizontal, -20)
                    .padding(.top, -14)
            }
            if let dinner { GlanceDinner(dinner: dinner).padding(.top, -14) }
            footer
        }
        .padding(.horizontal, 20)
        .padding(.top, 24)
        .padding(.bottom, 28)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.bgBase, in: UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28))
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

    @ViewBuilder
    private func daySection(now: Date) -> some View {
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

    /// The dock's center button is the way in (it opens Claude here).
    private var footer: some View {
        Text("To change anything, tell Claude.")
            .font(.custom("CrimsonPro-Italic", size: 17))
            .foregroundStyle(Color.textSecondary)
            .padding(.top, 4)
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
