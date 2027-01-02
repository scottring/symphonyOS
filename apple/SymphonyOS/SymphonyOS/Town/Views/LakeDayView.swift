import SwiftUI

/// The colours of one sky (web `magic-day.css`: night is the base, `.is-lit` is daylight).
struct LakeInk: Equatable {
    let lit: Bool
    var paper: Color { Color(hex: lit ? 0xF9F8EF : 0x081729) }
    var night: Color { Color(hex: lit ? 0xFFFBF3 : 0x10243A) }
    var star: Color { Color(hex: lit ? 0x173442 : 0xFFF9E9) }
    var words: Color { Color(hex: lit ? 0x1C3E4B : 0xFFF5E8) }
    var faint: Color { Color(hex: lit ? 0x4E6973 : 0xB4CAD9) }
    var spark: Color { Color(hex: lit ? 0x8C471B : 0xFFDB93) }
    var halo: Color { lit ? Color(hex: 0xFFFFF6).opacity(0.8) : Color(hex: 0x061325).opacity(0.6) }

    /// A person's line: brighter on the dark skies.
    func threadHex(_ p: DayPerson) -> UInt32 {
        let pairs: [UInt32: (UInt32, UInt32)] = [0x7F51AB: (0xC6A0FF, 0x9062BD), 0x2F6FB3: (0x79BAFF, 0x357DC9), 0xB9541F: (0xFFA473, 0xD96A30),
                                                 0x0A7669: (0x62DCCC, 0x0B8979), 0x37782F: (0x9BE08A, 0x3F8A3A), 0xA83B6D: (0xFF9CCB, 0xC2477F)]
        guard let c = pairs[p.ink] else { return p.ink }
        return lit ? c.1 : c.0
    }
    func thread(_ p: DayPerson) -> Color { Color(hex: threadHex(p)) }
    /// One colour with some of another in it.
    static func mix(_ a: UInt32, _ b: UInt32, _ by: Double) -> Color {
        func part(_ shift: UInt32) -> UInt32 { UInt32((Double((a >> shift) & 0xFF) * (1 - by) + Double((b >> shift) & 0xFF) * by).rounded()) << shift }
        return Color(hex: part(16) | part(8) | part(0))
    }
}

/// The magic timeline (web `MagicDay.tsx`, its phone layout): a lake under the day's own light, a lantern
/// for each thing without a time, a line for each person, and a card where their lines meet.
struct LakeDayView: View {
    let date: Date
    let isToday: Bool
    let moments: [LakeDay.Moment]
    let lanes: [MagicDay.Lane]
    let people: [DayPerson]
    let me: String?
    @Binding var picked: [String]
    let lanterns: [LiveDay.Loose]
    let sky: LakeDay.Sky
    /// Room for the buttons that float over the sky.
    let top: CGFloat
    let width: CGFloat
    let onSky: (LakeDay.Sky) -> Void
    let onTap: (LakeDay.Moment) -> Void
    /// Opens a lantern's to-do; nil when it can't be opened.
    let onLantern: (LiveDay.Loose) -> (() -> Void)?

    @Environment(\.accessibilityReduceMotion) private var calm
    private var ink: LakeInk { LakeInk(lit: sky == .daylight) }
    private var strip: CGFloat { min(width, 560) }
    private static let scene: CGFloat = 336

    var body: some View {
        TimelineView(.periodic(from: .now, by: 30)) { at in
            let now = isToday ? at.date : nil
            let lake = LakeDay.make(moments, people: people.count, width: strip, from: edges.from, to: edges.to)
            VStack(spacing: 0) {
                header(now)
                    .frame(maxWidth: .infinity, minHeight: max(250, Self.scene - top), alignment: .topLeading)
                score(lake, now: now).padding(.top, -6)
            }
            .background(alignment: .top) { picture.offset(y: -top) }
        }
    }

    /// The hours the page covers: the whole of what has a time, and a waking day at least.
    private var edges: (from: Date, to: Date) {
        let cal = PlanCalendar.calendar, start = cal.startOfDay(for: date)
        let from = cal.date(byAdding: .hour, value: 7, to: start) ?? start, to = cal.date(byAdding: .hour, value: 21, to: start) ?? start
        return (min(from, moments.map(\.start).min() ?? from), max(to, moments.map(\.end).max() ?? to))
    }

    // MARK: The sky

    private var picture: some View {
        let size = width <= 440 ? "" : width <= 800 ? "Mid" : "Wide", high: CGFloat = size.isEmpty ? 546 : 582
        return Image("Lake\(sky.rawValue)\(size)").resizable().scaledToFill()
            .frame(width: width, height: high, alignment: .top).clipped()
            .overlay(alignment: .bottom) { LinearGradient(colors: [ink.paper.opacity(0), ink.paper], startPoint: .top, endPoint: .bottom).frame(height: 70) }
            .accessibilityHidden(true)
    }

    private func header(_ now: Date?) -> some View {
        let mine = me.flatMap { id in people.firstIndex { $0.id == id } } ?? 0
        let says = LakeDay.says(moments, me: mine, now: now)
        return VStack(alignment: .leading, spacing: 0) {
            Text(date.formatted(.dateTime.month(.wide).day()) + (isToday ? " · Today" : "")).font(.dm(14)).foregroundStyle(ink.words)
            Text(date.formatted(.dateTime.weekday(.wide))).font(.serif(46)).tracking(-1.6).lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(ink.star)
                .padding(.top, -2).accessibilityAddTraits(.isHeader)
            (Text(says.text + " ").foregroundStyle(ink.words) + Text(says.strong ?? "").foregroundStyle(ink.spark)).font(.dm(16))
                .fixedSize(horizontal: false, vertical: true).accessibilityIdentifier("lake.says")
            HStack(spacing: 8) {
                skies
                if !picked.isEmpty {
                    Button("Show everyone") { picked = [] }.font(.dm(14)).foregroundStyle(ink.star).padding(.horizontal, 12).frame(minHeight: 38)
                        .background(ink.night.opacity(0.9), in: Capsule())
                }
            }
            .buttonStyle(.plain).padding(.top, 9)
            if !lanterns.isEmpty { hanging.padding(.top, 4) }
        }
        .shadow(color: ink.halo, radius: 5, y: 1)
        .padding(.top, 50).padding(.horizontal, 18).padding(.bottom, 44)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
    }

    private var skies: some View {
        HStack(spacing: 2) {
            ForEach(LakeDay.Sky.allCases, id: \.self) { s in
                let on = s == sky
                Button { onSky(s) } label: {
                    Image(systemName: s == .daylight ? "sun.max.fill" : s == .dawn ? "sunrise.fill" : "moon.stars.fill").font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(on ? Color(hex: 0x563518) : ink.lit ? Color(hex: 0x315661) : Color(hex: 0xD6E4EE))
                        .frame(width: 42, height: 34).background(on ? Color(hex: ink.lit ? 0xFFDF91 : 0xFFEBB9) : .clear, in: Capsule())
                        .contentShape(Rectangle().inset(by: -5))
                }
                .accessibilityLabel(s.rawValue).accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(3).background(ink.lit ? Color(hex: 0xFFFDF3).opacity(0.94) : Color(hex: 0x122941).opacity(0.9), in: Capsule())
        .overlay { Capsule().strokeBorder(ink.lit ? Color.white.opacity(0.8) : Color(hex: 0xC8E6FF).opacity(0.26)) }
        .accessibilityElement(children: .contain).accessibilityLabel("The light")
    }

    // MARK: The lanterns

    private var hanging: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(Array(lanterns.prefix(3).enumerated()), id: \.element.id) { n, l in
                let open = onLantern(l)
                let label = VStack(spacing: 2) {
                    Rectangle().fill(LinearGradient(colors: [Color(hex: ink.lit ? 0x925429 : 0xECB775).opacity(0.45), Color(hex: ink.lit ? 0x96632E : 0xFCD593)], startPoint: .top, endPoint: .bottom))
                        .frame(width: 1, height: n == 1 ? 14 : 6)
                    Lantern().frame(width: 35, height: 52)
                        .background { Ellipse().fill(RadialGradient(colors: [Color(hex: 0xFFB747).opacity(ink.lit ? 0.16 : 0.45), .clear], center: .center, startRadius: 2, endRadius: 46)).frame(width: 96, height: 92) }
                    Text(l.title).font(.dm(13)).foregroundStyle(ink.lit ? Color(hex: 0x183D46) : Color(hex: 0xFFEFD2)).strikethrough(l.done)
                        .multilineTextAlignment(.center).lineLimit(2).fixedSize(horizontal: false, vertical: true)
                    if let t = l.tag { Text(t).font(.dm(12)).foregroundStyle(ink.spark).lineLimit(1) }
                }
                .padding(.horizontal, 5).frame(maxWidth: .infinity).opacity(l.done ? 0.6 : 1).contentShape(Rectangle())
                .accessibilityElement(children: .ignore).accessibilityLabel([l.title, l.tag, "Any time", l.done ? "Done" : nil].compactMap { $0 }.joined(separator: ", "))
                .accessibilityIdentifier("lake.lantern.\(l.title)")
                if let open { Button(action: open) { label }.buttonStyle(.plain) } else { label }
            }
        }
        .shadow(color: ink.lit ? Color(hex: 0xFFF9E4) : Color(hex: 0x071732), radius: 3, y: 1)
    }

    // MARK: The lines and the cards

    private func score(_ lake: LakeDay, now: Date?) -> some View {
        let chosen = Set(picked)
        func dim(_ who: [Int]) -> Bool { !chosen.isEmpty && !who.contains { people.indices.contains($0) && chosen.contains(people[$0].id) } }
        let next = now.flatMap { n in moments.first { $0.start > n && !$0.row.card.done } }?.id
        return ZStack(alignment: .topLeading) {
            Canvas { g, _ in
                for (i, l) in lake.lines.enumerated() where people.indices.contains(i) {
                    var path = Path()
                    path.move(to: l.from)
                    for b in l.bends { path.addCurve(to: b.to, control1: b.c1, control2: b.c2) }
                    let c = ink.thread(people[i]), faded = dim([i]) ? 0.22 : 1.0
                    g.stroke(path, with: .color(c.opacity(0.06 * faded)), style: StrokeStyle(lineWidth: 12, lineCap: .round))
                    g.stroke(path, with: .color(c.opacity(0.14 * faded)), style: StrokeStyle(lineWidth: 6, lineCap: .round))
                    g.stroke(path, with: .color(c.opacity(faded)), style: StrokeStyle(lineWidth: 2.6, lineCap: .round))
                }
                if let now, now >= edges.from, now <= edges.to {
                    var line = Path()
                    let y = lake.pos(now)
                    line.move(to: CGPoint(x: 0, y: y)); line.addLine(to: CGPoint(x: lake.width, y: y))
                    g.stroke(line, with: .color(ink.spark), style: StrokeStyle(lineWidth: 1.2, dash: [2, 5]))
                }
            }
            .frame(width: lake.width, height: lake.height).accessibilityHidden(true)
            .animation(nil, value: lake)

            ForEach(lake.gaps) { o in
                put(Label(LakeDay.openWords(o.from, o.to), systemImage: "leaf").font(.dm(13)).foregroundStyle(ink.lit ? Color(hex: 0x294852) : Color(hex: 0xE6EBEA))
                        .padding(.horizontal, 11).padding(.vertical, 4).background(ink.paper, in: Capsule()).fixedSize(),
                    x: lake.width / 2, y: (o.a + o.b) / 2, in: lake)
            }
            ForEach(Array(lake.tiles.enumerated()), id: \.element.id) { i, t in
                let m = lake.moments[i]
                card(m, t, now: now, next: m.id == next)
                    .frame(width: t.size, height: t.b - t.a)
                    .opacity(dim(m.who) ? 0.38 : 1)
                    .id(m.id)
                    .padding(.leading, max(0, t.mid - t.size / 2)).padding(.top, t.a)
                ForEach(m.who.filter { people.indices.contains($0) }, id: \.self) { w in
                    ForEach([t.a, t.b], id: \.self) { y in
                        put(Circle().fill(ink.thread(people[w])).overlay { Circle().strokeBorder(ink.night, lineWidth: 1.5) }.frame(width: 7, height: 7).opacity(dim(m.who) ? 0.3 : 1),
                            x: t.mid + (t.off[w] ?? 0), y: y, in: lake).accessibilityHidden(true)
                    }
                }
            }
            if let now, now >= edges.from, now <= edges.to {
                put(HStack(spacing: 5) {
                        Circle().fill(ink.spark).frame(width: 6, height: 6)
                        Text(TodayWords.clock(now)).font(.dm(12)).monospacedDigit()
                    }
                    .foregroundStyle(ink.lit ? Color(hex: 0x704007) : ink.spark).padding(.horizontal, 7).padding(.vertical, 4)
                    .background(ink.lit ? Color(hex: 0xFFF7DB) : ink.night, in: Capsule()).overlay { Capsule().strokeBorder(Color(hex: ink.lit ? 0xC98932 : 0xE8BA6B).opacity(0.5)) }
                    .fixedSize().accessibilityElement(children: .ignore).accessibilityLabel("Now, \(TodayWords.clock(now))").id("now"),
                    x: 42, y: lake.pos(now), in: lake)
            }
            names(lake)
        }
        .frame(width: lake.width, height: lake.height, alignment: .topLeading)
        .frame(maxWidth: .infinity)
        .dynamicTypeSize(...DynamicTypeSize.large)
        .animation(calm ? nil : .spring(duration: 0.8, bounce: 0.1), value: lake.tiles)
    }

    /// Centres a thing on a point of the drawing.
    private func put<V: View>(_ v: V, x: CGFloat, y: CGFloat, in lake: LakeDay) -> some View {
        v.position(x: x, y: y).frame(width: lake.width, height: lake.height).allowsHitTesting(false)
    }

    private func names(_ lake: LakeDay) -> some View {
        let room = people.count > 1 ? max(44, lake.width * 0.8 / CGFloat(people.count - 1) - 2) : 120
        return ForEach(Array(people.enumerated()), id: \.element.id) { i, p in
            let on = picked.contains(p.id), c = ink.thread(p)
            let minutes = lanes.first { $0.kid.id == p.id }?.minutes
            Button { if on { picked.removeAll { $0 == p.id } } else { picked.append(p.id) } } label: {
                VStack(spacing: 2) {
                    Text(p.initial).font(.dm(15)).foregroundStyle(on ? ink.paper : ink.lit ? LakeInk.mix(ink.threadHex(p), 0x162838, 0.24) : c).frame(width: 30, height: 30)
                        .background(on ? c : LakeInk.mix(ink.threadHex(p), ink.lit ? 0xFFFDF7 : 0x10243A, ink.lit ? 0.89 : 0.84), in: Circle()).overlay { Circle().strokeBorder(c.opacity(0.6)) }
                    Text(p.name).font(.dm(13)).foregroundStyle(ink.star).lineLimit(1).minimumScaleFactor(0.7)
                    if let minutes { Label("\(minutes) min", systemImage: "star.fill").labelStyle(.titleAndIcon).font(.dm(11)).foregroundStyle(ink.lit ? Color(hex: 0x8F3C19) : c).lineLimit(1).minimumScaleFactor(0.7) }
                }
                .frame(width: min(room, 92), height: 68, alignment: .top).contentShape(Rectangle())
                .opacity(picked.isEmpty || on ? 1 : 0.6)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(p.name + (minutes.map { ", \($0) minutes of screen time" } ?? "")).accessibilityAddTraits(on ? .isSelected : []).accessibilityIdentifier("live.who.\(p.name)")
            .padding(.leading, max(0, min(lake.width - min(room, 92), (lake.lanes.indices.contains(i) ? lake.lanes[i] : 0) - min(room, 92) / 2)))
        }
        .shadow(color: ink.halo, radius: 4, y: 1)
    }

    private enum Hue { case plain, tidy, bed, walk
        static func of(_ title: String) -> Hue {
            func has(_ re: String) -> Bool { title.range(of: re, options: [.regularExpression, .caseInsensitive]) != nil }
            return has(#"\b(tidy|clean|straighten)\w*\b"#) ? .tidy : has(#"\b(bed|bedtime|lights out|sleep|upstairs)\b"#) ? .bed : has(#"\b(walk|hike|outing)\b"#) ? .walk : .plain
        }
    }

    private func card(_ m: LakeDay.Moment, _ t: LakeDay.Tile, now: Date?, next: Bool) -> some View {
        let c = m.row.card, live = now.map { c.start <= $0 && $0 < c.end && c.hasEnd } ?? false, past = now.map { m.end <= $0 } ?? false
        let changed = c.tone == .changed, hue = Hue.of(m.title)
        let fill: [UInt32] = changed ? (ink.lit ? [0xFFF3C6, 0xFFE3A4] : [0xFFF9E9, 0xFFE4AE])
            : next ? (ink.lit ? [0xFFF0BF, 0xFFE09D] : [0x6B5233, 0x3B4150])
            : ink.lit ? (hue == .tidy ? [0xFCFFFA, 0xE6F3E8] : hue == .bed ? [0xFAF8FF, 0xE9E6F8] : hue == .walk ? [0xFFFDF0, 0xFFF1CC] : [0xFFFFFE, 0xFFFAF1])
            : (hue == .tidy ? [0x254955, 0x1C394B] : hue == .bed ? [0x363D64, 0x242F50] : hue == .walk ? [0x315868, 0x1D3D50] : [0x28465D, 0x1C344E])
        let pale = changed || ink.lit
        let text = changed ? Color(hex: ink.lit ? 0x153A43 : 0x1B3041) : ink.star
        let shine: Color = changed ? Color(hex: 0x7D551F) : next ? Color(hex: ink.lit ? 0x85500F : 0xFFE3A3)
            : ink.lit ? Color(hex: hue == .tidy ? 0x226459 : hue == .bed ? 0x655495 : hue == .walk ? 0x815626 : 0x3B606E)
            : Color(hex: hue == .tidy ? 0x81E0D5 : hue == .bed ? 0xC7C1FF : hue == .walk ? 0xFFDA95 : 0xC7DDFF)
        let rim: Color = c.tone == .clash ? Color(hex: ink.lit ? 0xC4512C : 0xFF9A78) : live ? Color(hex: ink.lit ? 0x489786 : 0xFFE3A3)
            : changed ? Color(hex: ink.lit ? 0xD88732 : 0xFFEFC3).opacity(ink.lit ? 0.5 : 1) : next ? Color(hex: ink.lit ? 0xC98F32 : 0xFFD98A).opacity(0.55)
            : ink.lit ? Color(hex: 0x1B4243).opacity(0.13) : Color(hex: 0xC5E2FF).opacity(0.22)
        let credit = credit(m.row), art: CGFloat = m.small ? 26 : 36
        return Button { onTap(m) } label: {
            HStack(spacing: 6) {
                LakeArt(title: c.title, size: art)
                VStack(alignment: .leading, spacing: 1) {
                    Text(TodayWords.clock(c.start)).font(.dm(12)).foregroundStyle(shine).lineLimit(1)
                    Text(m.title).font(.serif(m.small ? 15.5 : 17)).foregroundStyle(text).strikethrough(c.done).multilineTextAlignment(.leading)
                        .lineLimit(t.lines).minimumScaleFactor(0.85).fixedSize(horizontal: false, vertical: true)
                    if let credit { Label(credit, systemImage: "star.fill").font(.dm(12)).foregroundStyle(changed ? Color(hex: 0x7D4A12) : ink.spark).lineLimit(1).minimumScaleFactor(0.8) }
                    if let tag = c.tag, c.tone != nil { Text(tag).font(.dm(12)).foregroundStyle(c.tone == .clash ? rim : shine).lineLimit(1).minimumScaleFactor(0.8) }
                    else if let p = c.standsFor { Text("Counts as \(DaySort.short(p.routine))").font(.dm(12)).foregroundStyle(text.opacity(0.85)).lineLimit(1).minimumScaleFactor(0.8) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 8).padding(.vertical, 6).frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(LinearGradient(colors: fill.map { Color(hex: $0) }, startPoint: .topLeading, endPoint: .bottomTrailing), in: RoundedRectangle(cornerRadius: 16))
            .overlay { RoundedRectangle(cornerRadius: 16).strokeBorder(rim, lineWidth: c.tone == .clash || live ? 2 : 1) }
            .shadow(color: pale ? Color(hex: 0x365451).opacity(0.14) : Color(hex: 0x041322).opacity(0.38), radius: pale ? 6 : 8, y: 4)
            .saturation(past && !changed ? 0.72 : 1).opacity(past && !changed && !ink.lit ? 0.88 : 1)
            .contentShape(RoundedRectangle(cornerRadius: 16))
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([TodayWords.clock(c.start), c.title, m.who.compactMap { people.indices.contains($0) ? people[$0].name : nil }.formatted(.list(type: .and)),
                             credit, c.tag, c.standsFor.map { "Counts as \(DaySort.short($0.routine))" }, c.done ? "Done" : nil].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", "))
        .accessibilityAddTraits(.isButton).accessibilityIdentifier("live.\(c.title)")
    }

    /// What a child can earn here, or has.
    private func credit(_ r: MagicDay.Row) -> String? {
        if let s = r.screen { return s.minutes > 0 ? "\(s.minutes) min" : "Earn it first" }
        let earning = r.parts.filter { $0.block.earns }
        guard !earning.isEmpty else { return nil }
        let full = earning.reduce(0) { $0 + $1.block.full }
        return earning.contains { $0.mark != nil } ? "\(earning.reduce(0) { $0 + ($1.mark ?? 0) }) of \(full) min" : "Up to \(full) min"
    }
}

/// The drawing on a card: one of the family's own five, or the everyday picture for what is being done.
struct LakeArt: View {
    let title: String
    let size: CGFloat
    private static let words: [(String, String)] = [
        (#"\b(camp|camping)\b"#, "camp"),
        (#"\bjax\b|\b(feed|dog|cat|puppy)\b.*\b(breakfast|dinner|food)\b|\bfeed the (dog|cat|puppy)\b"#, "jax"),
        (#"\b(tidy|clean|straighten)\w*\b"#, "tidy"),
        (#"\b(to bed|bed|bedtime|lights out|sleep|upstairs)\b"#, "bed"),
        (#"\b(walk|hike|outing)\b"#, "walk")]
    static func named(_ title: String) -> String? {
        words.first { title.range(of: $0.0, options: [.regularExpression, .caseInsensitive]) != nil }.map { "DayArt-\($0.1)" }
    }
    var body: some View {
        Group {
            if let name = Self.named(title) { Image(name).resizable().scaledToFit() }
            else { Text(ActivityIcon.of(title).icon).font(.system(size: size * 0.62)) }
        }
        .frame(width: size, height: size * 0.78).accessibilityHidden(true)
    }
}

/// A paper lantern, lit from inside.
struct Lantern: View {
    var body: some View {
        Canvas { g, size in
            let s = min(size.width / 50, size.height / 74)
            g.scaleBy(x: s, y: s)
            let wood = Color(hex: 0x6E432D)
            g.fill(Path(roundedRect: CGRect(x: 17, y: 4, width: 16, height: 6), cornerRadius: 2), with: .color(wood))
            let body = Path(roundedRect: CGRect(x: 3, y: 9, width: 44, height: 44), cornerRadius: 18)
            g.fill(body, with: .radialGradient(Gradient(stops: [.init(color: Color(hex: 0xFFFCD9), location: 0), .init(color: Color(hex: 0xFFE49A), location: 0.32),
                                                                 .init(color: Color(hex: 0xFFB350), location: 0.7), .init(color: Color(hex: 0xCF5B32), location: 1)]),
                                               center: CGPoint(x: 25, y: 30), startRadius: 1, endRadius: 27))
            for w in [CGFloat(9), 20, 32] {
                g.stroke(Path(ellipseIn: CGRect(x: 25 - w / 2, y: 10, width: w, height: 42)), with: .color(Color(hex: 0x9C4A22).opacity(0.34)), lineWidth: 0.8)
            }
            g.stroke(body, with: .color(Color(hex: 0x9C4A22).opacity(0.5)), lineWidth: 0.8)
            g.fill(Path(roundedRect: CGRect(x: 17, y: 52, width: 16, height: 6), cornerRadius: 2), with: .color(wood))
            var tassel = Path()
            tassel.move(to: CGPoint(x: 25, y: 58)); tassel.addLine(to: CGPoint(x: 25, y: 66))
            g.stroke(tassel, with: .color(Color(hex: 0xD98A45)), lineWidth: 1.2)
            g.fill(Path(roundedRect: CGRect(x: 22.5, y: 65, width: 5, height: 8), cornerRadius: 2), with: .color(Color(hex: 0xE39A4E)))
        }
        .accessibilityHidden(true)
    }
}
