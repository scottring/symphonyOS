import CoreGraphics
import Foundation

/// The magic timeline on a phone (web `magicDay.ts` and `ribbons.ts`, their phone layout): every person is
/// a line running down the page, what they do together is one card their lines meet in, and anyone else's
/// line bends around it. Time is elastic: a busy hour stretches and an empty one folds. Pure: it only arranges.
struct LakeDay: Equatable {
    /// From here on nobody has anything on: it gets its own words.
    static let open = 90.0
    private static let edge: CGFloat = 12, lead: CGFloat = 94, tail: CGFloat = 34

    struct Moment: Identifiable, Equatable {
        let row: MagicDay.Row
        let title: String
        let start, end: Date
        /// Indexes into the people, in line order.
        let who: [Int]
        /// An everyday thing: a smaller card.
        let small: Bool
        var id: String { row.id }
        /// Lines under the title: minutes to earn, and what changed or what it stands for.
        var extras: Int {
            (row.parts.contains { $0.block.earns } || row.screen != nil ? 1 : 0) + ((row.card.tag != nil && row.card.tone != nil) || row.card.standsFor != nil ? 1 : 0)
        }
    }
    struct Tile: Identifiable, Equatable {
        let id: String
        /// Top and bottom, the middle across, and the width.
        let a, b, mid, size: CGFloat
        let lines: Int
        /// Where each person's line runs through it, from the middle.
        let off: [Int: CGFloat]
    }
    struct Bend: Equatable { let c1, c2, to: CGPoint }
    struct Line: Equatable { let from: CGPoint; let bends: [Bend] }
    struct Gap: Identifiable, Equatable { let from, to: Date; let a, b: CGFloat; var id: Date { from } }
    private struct Mark: Equatable { let t: TimeInterval; let p: CGFloat }

    var moments: [Moment] = []
    var tiles: [Tile] = []
    var width: CGFloat = 0
    var height: CGFloat = 0
    /// Where each person's line runs when nothing bends it.
    var lanes: [CGFloat] = []
    var lines: [Line] = []
    var gaps: [Gap] = []
    private var marks: [Mark] = []

    // MARK: The cards

    /// The day's rows as moments, in time order.
    static func moments(_ day: MagicDay, people: [DayPerson], me: String?) -> [Moment] {
        let at = Dictionary(people.enumerated().map { ($1.id, $0) }, uniquingKeysWith: { a, _ in a })
        return day.rows.map { r in
            let c = r.card
            var ids = r.mine ? Array(DaySort.who(c.title, event: c.id.hasPrefix("gcal-"), named: c.people, people, me: me)) : []
            ids += r.parts.map(\.kidId)
            let who = Set(ids.compactMap { at[$0] }).sorted()
            // A part of a child's day runs until their next one: an hour of it is enough to draw.
            let end = !r.mine && r.screen == nil ? min(c.end, c.start.addingTimeInterval(3600)) : c.end
            return Moment(row: r, title: DaySort.short(c.title), start: c.start, end: max(end, c.start), who: who.isEmpty ? [me.flatMap { at[$0] } ?? 0] : who,
                          small: c.small || (!r.mine && c.tone == nil && r.screen == nil))
        }
        .enumerated().sorted { ($0.element.start, $0.offset) < ($1.element.start, $1.offset) }.map(\.element)
    }

    private static func lineCount(_ title: String, per: Int, max: Int) -> Int {
        var lines = 1, used = 0
        for w in title.split(whereSeparator: \.isWhitespace) {
            if used > 0 && used + 1 + w.count > per { lines += 1; used = 0 }
            used += (used > 0 ? 1 : 0) + w.count
        }
        return min(max, lines)
    }
    /// A card's own size: as wide as its words need, never cut short of three lines.
    static func size(_ m: Moment, width: CGFloat) -> (along: CGFloat, across: CGFloat, lines: Int) {
        let across = (m.who.count > 2 ? min(230, width * 0.66) : min(m.small ? 150 : 172, width * 0.46)).rounded()
        let lines = lineCount(m.title, per: Int((across - (m.small ? 44 : 58)) / 7.7), max: 3)
        return (max(58, 36 + CGFloat(lines) * 20 + CGFloat(m.extras) * 18), across, lines)
    }

    // MARK: The drawing

    static func make(_ moments: [Moment], people: Int, width: CGFloat, from: Date, to: Date) -> LakeDay {
        let count = max(1, people)
        let gap = count > 1 ? width * 0.8 / CGFloat(count - 1) : 0, first = count > 1 ? width * 0.1 : width / 2
        let lanes = (0..<count).map { first + CGFloat($0) * gap }
        let sizes = moments.map { size($0, width: width) }
        let mids = moments.enumerated().map { i, m -> CGFloat in
            let mean = m.who.reduce(0) { $0 + lanes[min($1, count - 1)] } / CGFloat(max(1, m.who.count)), half = sizes[i].across / 2 + 6
            return max(half, min(width - half, mean))
        }
        func clash(_ i: Int, _ j: Int) -> Bool {
            moments[i].who.contains { moments[j].who.contains($0) } || abs(mids[i] - mids[j]) < (sizes[i].across + sizes[j].across) / 2 + edge
        }
        func free(_ i: Int, _ j: Int) -> Double { max(0, moments[i].start.timeIntervalSince(moments[j].end) / 60) }
        func quiet(_ i: Int) -> Double { moments[..<i].map(\.end).max().map { max(0, moments[i].start.timeIntervalSince($0) / 60) } ?? 0 }

        var starts: [CGFloat] = []
        for (i, m) in moments.enumerated() {
            let wait = quiet(i)
            var at = lead + CGFloat(min(2, max(0, m.start.timeIntervalSince(from) / 3600))) * 6
            for j in 0..<i {
                let end = starts[j] + sizes[j].along
                if clash(i, j) { at = max(at, end + 18 + (wait >= open ? 46 : 0)) }
                else if m.start > moments[j].start { at = max(at, starts[j] + (free(i, j) > 0 ? sizes[j].along * 0.6 : 26)) }
                if wait >= open { at = max(at, end + 64) }
            }
            starts.append(at)
        }
        let reach = max(lead + 60, zip(starts, sizes).map { $0 + $1.along }.max() ?? 0) + tail
        let span = max(360, reach)

        var out = LakeDay(moments: moments, width: width, height: span, lanes: lanes)
        out.tiles = moments.enumerated().map { i, m in
            Tile(id: m.id, a: starts[i], b: starts[i] + sizes[i].along, mid: mids[i], size: sizes[i].across, lines: sizes[i].lines,
                 off: Dictionary(m.who.enumerated().map { n, w in (w, (CGFloat(n) - CGFloat(m.who.count - 1) / 2) * 8) }, uniquingKeysWith: { a, _ in a }))
        }

        // The clock, through the cards. Two things at once can't both bend it: the earlier mark wins, so
        // time never runs backwards.
        var wanted = [Mark(t: from.timeIntervalSinceReferenceDate, p: lead - 16)]
        for (i, m) in moments.enumerated() {
            wanted.append(Mark(t: m.start.timeIntervalSinceReferenceDate, p: starts[i] + 2))
            wanted.append(Mark(t: m.end.timeIntervalSinceReferenceDate, p: starts[i] + sizes[i].along))
        }
        wanted.append(Mark(t: to.timeIntervalSinceReferenceDate, p: span - 8))
        for w in wanted.sorted(by: { ($0.t, $0.p) < ($1.t, $1.p) }) {
            if let last = out.marks.last { if w.t > last.t && w.p > last.p { out.marks.append(w) } } else { out.marks.append(w) }
        }

        if var until = moments.first?.end, var edge = out.tiles.first?.b {
            for (i, m) in moments.enumerated() {
                if i > 0 && m.start.timeIntervalSince(until) >= open * 60 && out.tiles[i].a > edge { out.gaps.append(Gap(from: until, to: m.start, a: edge, b: out.tiles[i].a)) }
                until = max(until, m.end); edge = max(edge, out.tiles[i].b)
            }
        }
        out.lines = (0..<count).map { out.line($0) }
        return out
    }

    /// Where a time is, down the page.
    func pos(_ d: Date) -> CGFloat {
        let t = d.timeIntervalSinceReferenceDate
        guard let n = marks.firstIndex(where: { $0.t >= t }) else { return marks.last?.p ?? 0 }
        if n == 0 { return marks[0].p }
        let p = marks[n - 1], q = marks[n]
        return p.p + CGFloat((t - p.t) / (q.t - p.t)) * (q.p - p.p)
    }

    /// One person's line: through the cards they are on, round the ones they are not.
    private func line(_ p: Int) -> Line {
        let home = lanes[p], sway = 3 * [1, -0.5, -0.9, 0.85][p % 4]
        let run: CGFloat = 40, wave: CGFloat = 150, end = height - 4
        var u = Self.lead - 22, v = home, n = 0
        var bends: [Bend] = []
        func bend(_ x: CGFloat, _ y: CGFloat) {
            guard x - u >= 0.5 else { return }
            let k = (x - u) * 0.47
            bends.append(Bend(c1: CGPoint(x: v, y: u + k), c2: CGPoint(x: y, y: x - k), to: CGPoint(x: y, y: x)))
            u = x; v = y
        }
        // A long quiet stretch still drifts, like water.
        func drift(_ to: CGFloat) { while to - u > wave * 1.5 { bend(u + wave, home + sway * (n % 2 == 1 ? 1 : -0.8)); n += 1 } }
        var stops: [(a: CGFloat, b: CGFloat, y: CGFloat)] = []
        for (i, t) in tiles.enumerated() {
            if moments[i].who.contains(p) { stops.append((t.a, t.b, t.mid + (t.off[p] ?? 0))); continue }
            let top = t.mid - t.size / 2 - Self.edge, bottom = t.mid + t.size / 2 + Self.edge
            if home <= top || home >= bottom { continue }
            // Round the nearer side, and never off the page.
            let near = home - top < bottom - home ? top >= 6 : bottom > width - 6
            stops.append((t.a - 4, t.b + 4, near ? top : bottom))
        }
        for s in stops.sorted(by: { $0.a < $1.a }) {
            if s.a - u > run * 1.7 {
                if v != home { bend(min(u + run, s.a - run), home + sway * (n % 2 == 1 ? 1 : -0.6)); n += 1 }
                drift(s.a - run)
                bend(s.a - run, home - sway * (n % 2 == 1 ? 0.7 : -0.8))
            }
            bend(max(s.a, u + 1), s.y)
            bend(max(s.b, u + 1), s.y)
        }
        let last = tiles.enumerated().max { $0.element.b < $1.element.b }
        let together = last.map { moments[$0.offset].who.count == lanes.count && lanes.count > 1 && u >= $0.element.b - 1 } ?? false
        if !together && end - u > run { bend(u + run, home); drift(end) }
        bend(end, together ? (last!.element.mid + (last!.element.off[p] ?? 0) * 1.15) : home)
        return Line(from: CGPoint(x: home, y: Self.lead - 22), bends: bends)
    }

    // MARK: The words

    private static func length(_ seconds: TimeInterval) -> String {
        let m = Int((seconds / 60).rounded()), h = m / 60
        return h > 0 && m % 60 > 0 ? "\(h)h \(m % 60)m" : h > 0 ? "\(h) hour\(h == 1 ? "" : "s")" : "\(m) minute\(m == 1 ? "" : "s")"
    }
    static func openWords(_ from: Date, _ to: Date) -> String { "\(length(to.timeIntervalSince(from))) open" }

    /// The line under the day's name: what is now, or what is next, for this person.
    static func says(_ moments: [Moment], me: Int, now: Date?) -> (text: String, strong: String?) {
        let mine = moments.filter { $0.who.contains(me) && !$0.row.card.done }
        guard let now else {
            return mine.isEmpty ? ("The whole day is", "open.") : (mine.count == 1 ? "One thing has a time." : "\(mine.count) things have a time.", nil)
        }
        if let on = mine.last(where: { $0.row.card.hasEnd && $0.start <= now && now < $0.end }) { return (on.title, "until \(TodayWords.clock(on.end)).") }
        guard let next = mine.first(where: { $0.start > now }) else { return ("Nothing more", "has a time today.") }
        let wait = next.start.timeIntervalSince(now)
        return wait <= 90 * 60 ? (next.title, "in \(length(max(60, wait))).") : ("Open", "until \(TodayWords.clock(next.start)).")
    }

    enum Sky: String, CaseIterable { case daylight = "Daylight", dawn = "Dawn", moonlight = "Moonlight"
        /// The light outside.
        static func at(_ d: Date) -> Sky {
            let h = PlanCalendar.calendar.component(.hour, from: d)
            return h >= 8 && h < 17 ? .daylight : (h >= 5 && h < 8) || (h >= 17 && h < 20) ? .dawn : .moonlight
        }
    }
}
