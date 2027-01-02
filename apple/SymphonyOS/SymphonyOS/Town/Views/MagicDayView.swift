import SwiftUI

extension Color {
    static let liveJade = Color(hex: 0x096755)
    static let liveInk = Color(hex: 0x142F39)
    static let liveSoft = Color(hex: 0x49616A)
    static let liveRule = Color(hex: 0xE2E6E2)
    static let livePaper = Color(hex: 0xF9F7F1)
    /// What belongs to a kid (web `.is-kid`).
    static let liveKid = Color(hex: 0x343B78)
    static let liveKidPale = Color(hex: 0xE4E6F5)
    fileprivate static let liveGold = Color(hex: 0xD49932)
}
extension Font {
    static func dm(_ size: CGFloat) -> Font { .custom("DMSans-SemiBold", size: size) }
    static func serif(_ size: CGFloat) -> Font { .custom("CrimsonPro-SemiBold", size: size) }
}

/// Everyone's day down one clock (web `MagicTimeline.tsx`): a little drawing for each thing, each kid's goal
/// inside the event it belongs to, and screen time that grows as it is earned.
struct MagicDayView: View {
    let day: MagicDay
    let wide: Bool
    let isToday: Bool
    /// Which rows open their details.
    let opens: (String) -> Bool
    let onOpen: (String) -> Void
    /// Saves how one hour went; nil when this can't be done now.
    /// Says two that look alike are one thing, or two.
    var onPair: ((SameThing.Said, LiveDay.Pair) -> Void)?
    let onMark: ((MagicDay.Part, Int?) async -> Bool)?

    @Environment(\.accessibilityReduceMotion) private var calm
    @State private var asking: String?
    @State private var saving = false
    @State private var failed = false

    private var clockWidth: CGFloat { wide ? 62 : 46 }

    var body: some View {
        TimelineView(.periodic(from: .now, by: 30)) { at in
            let now = at.date
            let marker = isToday ? nowBefore(now) : nil
            VStack(alignment: .leading, spacing: 0) {
                ForEach(day.sections) { s in
                    heading(s.period)
                    ForEach(Array(s.items.enumerated()), id: \.element.id) { i, item in
                        if item.id == marker { nowLine(now) }
                        Group {
                            switch item {
                            case .row(let r): row(r, now: now, time: i == 0 || s.items[i - 1].start != item.start || !isRow(s.items[i - 1]))
                            case .open(let g): gap(g)
                            }
                        }
                        .id(item.id)
                        .transition(calm ? .opacity : .asymmetric(insertion: .opacity.combined(with: .scale(scale: 0.94)).combined(with: .offset(y: 18)), removal: .opacity))
                    }
                }
            }
            .padding(.top, 4).padding(.bottom, 12).padding(.trailing, wide ? 12 : 8)
            .background {
                RoundedRectangle(cornerRadius: 20)
                    .fill(LinearGradient(colors: [Color(hex: 0xFBFCF7), Color(hex: 0xEDF5F5), Color(hex: 0xFDF3E6), Color(hex: 0xEDE4EC)], startPoint: .top, endPoint: .bottom))
                    .overlay { RoundedRectangle(cornerRadius: 20).strokeBorder(Color.liveRule) }
            }
        }
    }

    private func isRow(_ i: MagicDay.Item) -> Bool { if case .row = i { true } else { false } }
    private func isNow(_ c: LiveDay.Card, _ now: Date) -> Bool { isToday && c.start <= now && now < c.end }
    /// Between things, a line says where the day is; during one, the thing itself does.
    private func nowBefore(_ now: Date) -> String? {
        let items = day.sections.flatMap(\.items)
        guard let first = items.first, first.start <= now, !day.rows.contains(where: { isNow($0.card, now) }) else { return nil }
        return items.first { $0.start > now }?.id
    }

    // MARK: The clock

    private func heading(_ p: MagicDay.Period) -> some View {
        let (icon, ink, fill): (String, UInt32, UInt32) = switch p {
        case .morning: ("sunrise", 0xB06A10, 0xFCE9C4)
        case .afternoon: ("sun.max", 0xB07A10, 0xFCEBB6)
        case .evening: ("moon.stars", 0x4B4795, 0xE4E0F6)
        }
        return HStack(spacing: 8) {
            Color.clear.frame(width: clockWidth - 9, height: 1)
            Image(systemName: icon).font(.system(size: 14, weight: .semibold)).foregroundStyle(Color(hex: ink)).frame(width: 30, height: 30).background(Color(hex: fill), in: Circle())
            Text(p.rawValue).font(.serif(22)).accessibilityAddTraits(.isHeader)
            Rectangle().fill(Color.liveInk.opacity(0.14)).frame(height: 1)
        }
        .padding(.top, 10).padding(.bottom, 6)
    }

    /// One line of the clock: when, its dot on the thread, and what.
    private func line<V: View>(_ at: Date?, dot: Color?, @ViewBuilder _ what: () -> V) -> some View {
        HStack(alignment: .top, spacing: 0) {
            VStack(alignment: .trailing, spacing: -2) {
                if let at {
                    let t = TodayWords.clock(at).split(whereSeparator: \.isWhitespace)
                    Text(String(t[0])).font(.dm(15)).monospacedDigit()
                    if t.count > 1 { Text(String(t[1])).font(.dm(11)).foregroundStyle(Color.liveSoft) }
                }
            }
            .lineLimit(1).minimumScaleFactor(0.6).frame(width: clockWidth, alignment: .trailing).padding(.top, 15)
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .accessibilityHidden(true)
            ZStack(alignment: .top) {
                Rectangle().fill(Color.liveInk.opacity(0.18)).frame(width: 1)
                if let dot { Circle().fill(Color.white).overlay { Circle().strokeBorder(dot, lineWidth: 2) }.frame(width: 9, height: 9).padding(.top, 20) }
            }
            .frame(width: 24)
            what().frame(maxWidth: .infinity, alignment: .leading)
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private func nowLine(_ now: Date) -> some View {
        HStack(spacing: 6) {
            Text(TodayWords.clock(now)).font(.dm(13)).foregroundStyle(.white).padding(.horizontal, 8).padding(.vertical, 3).background(Color(hex: 0xA85A12), in: Capsule())
                .padding(.leading, 6)
            Rectangle().fill(Color(hex: 0xA85A12)).frame(height: 2)
        }
        .padding(.vertical, 4).accessibilityElement(children: .ignore).accessibilityLabel("Now, \(TodayWords.clock(now))").id("now")
    }

    private func gap(_ g: LiveDay.Gap) -> some View {
        line(nil, dot: nil) {
            Text("Open\(day.lanes.isEmpty ? "" : " for you") from \(TodayWords.clock(g.start)) to \(TodayWords.clock(g.end))")
                .font(.bodyMedium).foregroundStyle(Color.liveSoft).fixedSize(horizontal: false, vertical: true).padding(.vertical, 10)
        }
    }

    // MARK: The rows

    private func row(_ r: MagicDay.Row, now: Date, time: Bool) -> some View {
        let c = r.card, live = isNow(c, now), card = r.layered || live || c.tone != nil || r.screen != nil
        return line(time ? c.start : nil, dot: time ? (live ? .liveGold : Color(hex: 0x7C9A98)) : nil) {
            VStack(alignment: .leading, spacing: r.layered ? 8 : 4) {
                main(r, named: !named(r))
                pairing(c)
                if let s = r.screen, s.minutes > 0 { Bricks(of: MagicDay.cap / 10, filled: s.minutes / 10).accessibilityHidden(true) }
                if r.layered { ForEach(r.parts) { goal($0, in: r, now: now) } }
                else {
                    ForEach(r.parts.filter { $0.block.earns }) { p in
                        reward(p, name: p.name, now: now).padding(.leading, pictureSize + 11)
                        if asking == p.id { ask(p) }
                    }
                }
            }
            .padding(.horizontal, card ? 10 : 2).padding(.vertical, c.small ? 2 : 9)
            .background {
                if card {
                    RoundedRectangle(cornerRadius: 16).fill(r.screen != nil ? Color(hex: 0xEBEAF8) : live ? Color(hex: 0xFFFBEE) : .white)
                        .overlay { RoundedRectangle(cornerRadius: 16).strokeBorder(edge(c, live: live), lineWidth: c.tone == nil && !live ? 1 : 2) }
                }
            }
            .padding(.vertical, card ? 4 : 0)
            .overlay(alignment: .bottom) { if !card { Rectangle().fill(Color.liveInk.opacity(0.1)).frame(height: 1) } }
            .opacity(c.done ? 0.6 : 1)
            .accessibilityElement(children: .contain).accessibilityIdentifier("live.\(c.title)")
        }
    }

    /// Two that look alike: one card for both, or a way to make it one.
    @ViewBuilder private func pairing(_ c: LiveDay.Card) -> some View {
        if let p = c.standsFor {
            VStack(alignment: .leading, spacing: 0) {
                Text("Counts as “\(DaySort.short(p.routine))”").font(.bodyMedium).foregroundStyle(Color.liveSoft).fixedSize(horizontal: false, vertical: true)
                if let onPair { Button("Keep both") { onPair(.apart, p) }.font(.dm(15)).foregroundStyle(Color.liveJade).frame(minHeight: 44).accessibilityLabel("Keep both \(c.title) and \(DaySort.short(p.routine))") }
            }
            .buttonStyle(.plain).padding(.leading, pictureSize + 11)
        } else if let p = c.maybe, let onPair, c.id != p.itemId {
            Button("Same thing, show one") { onPair(.same, p) }.font(.dm(15)).foregroundStyle(Color.liveJade).frame(minHeight: 44).buttonStyle(.plain).padding(.leading, pictureSize + 11)
                .accessibilityLabel("\(DaySort.short(p.routine)) is the same thing as \(c.title), show one")
        }
    }

    private var pictureSize: CGFloat { wide ? 54 : 46 }
    /// Everyone on it is named beside their own minutes, so no line of names is needed.
    private func named(_ r: MagicDay.Row) -> Bool { !r.mine && !r.parts.isEmpty && r.parts.allSatisfy { $0.block.earns } }
    private func edge(_ c: LiveDay.Card, live: Bool) -> Color {
        c.tone == .clash ? Color(hex: 0xC8651B) : c.tone == .changed ? (c.kid == nil ? Color(hex: 0x2F927B) : Color(hex: 0x7D86C8)) : live ? .liveGold : .liveRule
    }

    @ViewBuilder private func main(_ r: MagicDay.Row, named: Bool) -> some View {
        let c = r.card
        let label = HStack(alignment: c.small ? .center : .top, spacing: 11) {
            if !c.small { ActivityPicture(title: c.title, size: pictureSize) }
            VStack(alignment: .leading, spacing: 3) {
                Text(c.title).font(c.small ? .bodyLarge : .serif(r.layered ? 23 : 21)).strikethrough(c.done).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                if !c.detail.isEmpty { Text(c.detail).font(.bodyMedium).foregroundStyle(Color.liveSoft).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true) }
                if let tag = c.tag { LiveTag(text: tag, clash: c.tone == .clash, kid: c.kid != nil) }
                if named && !day.lanes.isEmpty {
                    HStack(spacing: 6) {
                        Circle().fill(r.mine ? Color.liveJade : Color(hex: 0x7A70BE)).frame(width: 7, height: 7)
                        Text(r.who).font(.dm(14)).foregroundStyle(r.mine ? Color.liveSoft : .liveKid)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityLabel([TodayWords.clock(c.start), c.title, c.detail, c.tag, day.lanes.isEmpty ? nil : r.who, c.done ? "Done" : nil].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", "))
        if let id = c.itemId, opens(id) {
            Button { onOpen(id) } label: { label.contentShape(Rectangle()) }.buttonStyle(.plain)
        } else { label }
    }

    /// A kid's goal inside the event, with the stretch of it that is theirs.
    private func goal(_ p: MagicDay.Part, in r: MagicDay.Row, now: Date) -> some View {
        let whole = max(1, r.card.end.timeIntervalSince(r.card.start))
        let from = max(0, p.card.start.timeIntervalSince(r.card.start)) / whole
        let to = min(1, (p.card.hasEnd ? p.card.end : r.card.end).timeIntervalSince(r.card.start) / whole)
        return VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 10) {
                Text(TodayWords.clock(p.card.start) + (p.card.hasEnd ? " – \(TodayWords.clock(p.card.end))" : "")).font(.dm(13)).foregroundStyle(Color.liveSoft).fixedSize()
                if r.card.hasEnd {
                    GeometryReader { g in
                        Capsule().fill(Color.liveInk.opacity(0.12))
                        Capsule().fill(Color(hex: 0x1F8068)).frame(width: max(5, g.size.width * (to - from))).offset(x: g.size.width * from)
                    }
                    .frame(height: 4).accessibilityHidden(true)
                }
            }
            Text(p.card.title.lowercased() == r.card.title.lowercased() ? p.name : "\(p.name) · \(p.card.title)").font(.dm(16)).fixedSize(horizontal: false, vertical: true)
            if !p.card.detail.isEmpty { Text(p.card.detail).font(.bodyMedium).foregroundStyle(Color.liveSoft).fixedSize(horizontal: false, vertical: true) }
            if let prize = p.block.prize, p.block.earns { Text("Plus: \(prize)").font(.bodyMedium).foregroundStyle(Color.liveJade).fixedSize(horizontal: false, vertical: true) }
            if let tag = p.card.tag { LiveTag(text: tag, clash: false, kid: true) }
            if p.block.earns { reward(p, name: nil, now: now); if asking == p.id { ask(p) } }
        }
        .padding(.horizontal, 11).padding(.vertical, 9).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(hex: 0xF1F5F3), in: RoundedRectangle(cornerRadius: 12))
    }

    // MARK: How it went

    @ViewBuilder private func reward(_ p: MagicDay.Part, name: String?, now: Date) -> some View {
        let can = onMark != nil && p.canMark(now: now)
        let label = HStack(spacing: 8) {
            if let name { HStack(spacing: 6) { Circle().fill(Color(hex: 0x7A70BE)).frame(width: 7, height: 7); Text(name).font(.dm(14)).foregroundStyle(Color.liveKid) } }
            Bricks(of: p.block.full / 10, filled: p.bricks, from: PlanCalendar.calendar.component(.hour, from: p.card.start), brick: 17)
            Text(can && p.mark == nil ? "How did it go?" : p.label).font(.dm(14)).lineLimit(1).minimumScaleFactor(0.75).foregroundStyle(p.mark ?? 0 > 0 || can ? Color.liveJade : .liveSoft)
            if can { Image(systemName: asking == p.id ? "chevron.up" : "chevron.down").font(.system(size: 11, weight: .bold)).foregroundStyle(Color.liveJade) }
        }
        if can {
            Button { failed = false; withAnimation(calm ? nil : .spring(duration: 0.35)) { asking = asking == p.id ? nil : p.id } } label: { label.frame(minHeight: 44).contentShape(Rectangle()) }
                .buttonStyle(.plain).accessibilityLabel("How did \(p.name) do at \(TodayWords.clock(p.card.start))? \(p.label)").accessibilityIdentifier("live.reward.\(p.id)")
        } else { label.padding(.vertical, 4).accessibilityElement(children: .ignore).accessibilityLabel("\(p.name): \(p.label)") }
    }

    private func ask(_ p: MagicDay.Part) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            ForEach([(p.block.full, "On their own", "+\(p.block.full) min"), (p.block.full / 2, "With help", "+\(p.block.full / 2) min"), (0, "Hard hour", "Fresh start")], id: \.0) { n, name, worth in
                let on = p.mark == n
                Button {
                    guard !saving, let onMark else { return }
                    saving = true; failed = false
                    Task {
                        let ok = await onMark(p, on ? nil : n)
                        saving = false; failed = !ok
                        if ok { withAnimation(calm ? nil : .spring(duration: 0.35)) { asking = nil } }
                    }
                } label: {
                    HStack { Text(name).font(.dm(16)); Spacer(); Text(worth).font(.dm(14)).opacity(0.8); if on { Image(systemName: "checkmark").font(.system(size: 13, weight: .bold)) } }
                        .foregroundStyle(on ? .white : Color.liveJade).padding(.horizontal, 14).frame(minHeight: 48)
                        .background(on ? Color.liveJade : Color(hex: 0xE3F1EA), in: RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain).disabled(saving).accessibilityAddTraits(on ? .isSelected : [])
            }
            if failed { Text("That didn’t save. Check the connection and tap it again.").font(.bodyMediumBold).foregroundStyle(Color(hex: 0x8A2F1B)).fixedSize(horizontal: false, vertical: true) }
        }
        .opacity(saving ? 0.6 : 1)
    }
}

/// Each kid's screen time so far, a brick for every ten minutes, always in sight.
struct KidMinutesBar: View {
    let lanes: [MagicDay.Lane]
    /// Opens a kid's goals and prizes; nil when they can't be changed now.
    var onEdit: ((LiveKidDay) -> Void)?
    /// Asks for help with a hard moment; nil when it isn't now.
    let onHard: ((String) -> Void)?

    var body: some View {
        HStack(spacing: 14) {
            ForEach(lanes, id: \.kid.id) { l in
                let n = l.minutes, full = n >= MagicDay.cap
                let edit = onEdit.map { go in { go(l.kid) } }
                Button { edit?() } label: { VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 5) { (Text(l.kid.name).font(.dm(15)) + Text(" · \(n) min\(full ? ", the most" : "")\(l.forTomorrow ? " for tomorrow" : "")").font(.bodyMedium))
                        .lineLimit(1).minimumScaleFactor(0.75).contentTransition(.numericText())
                        if edit != nil { Image(systemName: "pencil").font(.system(size: 13, weight: .bold)) } }
                    Bricks(of: MagicDay.cap / 10, filled: n / 10)
                }
                .frame(maxWidth: 230, minHeight: 44, alignment: .leading).contentShape(Rectangle()) }
                .allowsHitTesting(edit != nil).accessibilityHint(edit == nil ? "" : "Change goals and prizes")
                .accessibilityElement(children: .ignore).accessibilityLabel("\(l.kid.name)’s screen time: \(n) minutes earned\(l.forTomorrow ? " for tomorrow" : "")")
                .accessibilityIdentifier("live.minutes.\(l.kid.name)")
            }
            if let onHard {
                Spacer(minLength: 0)
                if lanes.count == 1 { Button { onHard(lanes[0].kid.name) } label: { hard } }
                else { Menu { ForEach(lanes, id: \.kid.id) { l in Button(l.kid.name) { onHard(l.kid.name) } } } label: { hard } }
            }
        }
        .buttonStyle(.plain).foregroundStyle(Color.liveKid)
        .padding(.horizontal, 14).padding(.vertical, 7).frame(maxWidth: .infinity, alignment: .leading)
        .background(.white).overlay(alignment: .top) { Rectangle().fill(Color.liveRule).frame(height: 1) }
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .animation(.spring(duration: 0.6), value: lanes.map(\.minutes))
    }
    private var hard: some View {
        Text("Hard moment?").font(.dm(14)).multilineTextAlignment(.center).lineLimit(2).padding(.horizontal, 11).frame(minHeight: 44)
            .background(Color.liveKidPale, in: RoundedRectangle(cornerRadius: 13)).fixedSize()
    }
}

struct ActivityPicture: View {
    let title: String
    let size: CGFloat
    var body: some View {
        let a = ActivityIcon.of(title)
        Text(a.icon).font(.system(size: size * 0.6)).frame(width: size, height: size)
            .background(Color(hex: a.tint), in: RoundedRectangle(cornerRadius: size * 0.3)).accessibilityHidden(true)
    }
}

/// One brick is ten minutes of screen time.
struct Bricks: View {
    let of: Int
    let filled: Int
    var from = 0
    /// How wide each one is; nil shares the room there is.
    var brick: CGFloat?
    private static let colors: [UInt32] = [0xD8392B, 0xF2B51D, 0x2673C4, 0x3B9A4A]

    var body: some View {
        HStack(spacing: 2) {
            ForEach(0..<of, id: \.self) { i in
                let on = i < filled, ink = on ? Color(hex: Self.colors[(from + i) % 4]) : Color(hex: 0xCDD0DF)
                VStack(spacing: 0) {
                    HStack(spacing: 3) { ForEach(0..<2, id: \.self) { _ in UnevenRoundedRectangle(topLeadingRadius: 1.5, topTrailingRadius: 1.5).fill(ink).frame(maxWidth: 5).frame(height: 3) } }
                    RoundedRectangle(cornerRadius: 2).fill(ink).frame(height: 9)
                }
                .frame(width: brick).frame(maxWidth: brick ?? 24)
                .scaleEffect(on ? 1 : 0.94)
            }
        }
        .accessibilityHidden(true)
    }
}

struct LiveTag: View {
    let text: String
    let clash: Bool
    var kid = false
    var body: some View {
        Text(text).font(.dm(14)).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            .foregroundStyle(clash ? Color(hex: 0x7D3A06) : kid ? .liveKid : Color(hex: 0x095844))
            .padding(.horizontal, 9).padding(.vertical, 4)
            .background(clash ? Color(hex: 0xFBE3CD) : kid ? .liveKidPale : Color(hex: 0xD9EEE4), in: RoundedRectangle(cornerRadius: 9))
    }
}
