import Foundation

/// The day as one timeline for everyone (web `magicTimeline.ts`, its stacked view): what each person does
/// stands in time order, a kid's goal sits inside the family event it belongs to, and screen time grows
/// as minutes are earned. Pure: it only arranges.
struct MagicDay: Equatable {
    /// The most screen time in a day.
    static let cap = 120

    /// A kid's day as drafted, with what is already marked.
    struct Lane: Equatable {
        let kid: LiveKidDay
        let plan: LiveKid.Plan
        let day: String
        let cards: [LiveDay.Card]
        fileprivate func block(_ c: LiveDay.Card) -> LiveKid.Part? { plan.blocks.first { "kid-\(kid.id)-\($0.id)" == c.id } }

        /// Screen time so far, for the day this plan's minutes are for.
        var minutes: Int {
            let near = kid.near.filter { $0.key != day && $0.value.earnsFor == plan.earnsFor }.values.reduce(0) { $0 + $1.earned }
            return min(MagicDay.cap, plan.earned + near + kid.credits.filter { $0.earnsFor == plan.earnsFor }.reduce(0) { $0 + $1.minutes })
        }
        var forTomorrow: Bool { plan.earnsFor != day }
    }
    /// One kid's own part of a row: how it went is asked of each.
    struct Part: Identifiable, Equatable {
        let kidId, name: String
        let block: LiveKid.Part
        let card: LiveDay.Card
        let mark: Int?
        let tomorrow: Bool
        /// It is on the saved day, so there is something to mark.
        let saved: Bool
        var id: String { card.id }
        var bricks: Int { (mark ?? 0) / 10 }
        var label: String { (mark.map { $0 == 0 ? "Fresh start" : "\($0) min earned" } ?? "Up to \(block.full) min") + (tomorrow && mark != 0 ? " for tomorrow" : "") }
        func canMark(now: Date) -> Bool { block.earns && saved && card.start <= now }
    }
    struct Screen: Equatable { let minutes: Int; let until: String }
    struct Row: Identifiable, Equatable {
        let card: LiveDay.Card
        let mine: Bool
        let parts: [Part]
        /// The parts are goals inside this event, each at its own time.
        var layered: Bool { mine && !parts.isEmpty }
        var screen: Screen?
        var id: String { card.id }
        var who: String {
            var names = mine ? ["You"] : []
            for p in parts where !names.contains(p.name) { names.append(p.name) }
            return names.count > 2 ? names.dropLast().joined(separator: ", ") + " & " + names.last! : names.joined(separator: " & ")
        }
    }
    enum Item: Identifiable, Equatable {
        case row(Row), open(LiveDay.Gap)
        var id: String { switch self { case .row(let r): r.id; case .open(let g): g.id } }
        var start: Date { switch self { case .row(let r): r.card.start; case .open(let g): g.start } }
    }
    enum Period: String { case morning = "Morning", afternoon = "Afternoon", evening = "Evening"
        static func of(_ d: Date) -> Period { let h = PlanCalendar.calendar.component(.hour, from: d); return h < 12 ? .morning : h < 17 ? .afternoon : .evening }
    }
    struct Section: Identifiable, Equatable { let period: Period; var items: [Item]; var id: String { period.rawValue } }

    var sections: [Section] = []
    var lanes: [Lane] = []
    var rows: [Row] { sections.flatMap(\.items).compactMap { if case .row(let r) = $0 { r } else { nil } } }

    /// The first row a new draft drew differently: what to bring into view.
    func changed(since was: MagicDay) -> String? {
        let before = Dictionary(was.rows.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let new = rows.filter { before[$0.id] != $0 }
        return (new.first { before[$0.id]?.card.start != $0.card.start } ?? new.first { $0.screen == nil } ?? new.first)?.id
    }

    static func lanes(_ kids: [LiveKidDay], draft: LiveDraft?, on ymd: String) -> [Lane] {
        kids.compactMap { kid in
            let change = draft?.ready.compactMap(\.kid).first { $0.kind == "day" && $0.kidId == kid.id && $0.day == ymd }
            guard var plan = change?.plan ?? kid.plan, change?.plan != nil || !plan.blocks.isEmpty else { return nil }
            if let change, let saved = kid.plan {
                // An hour already marked stays, whatever the draft says, and a tap made while the draft is
                // open wins over its stale copy.
                let ids = Set(plan.blocks.map(\.id))
                let drafted = plan.marks
                plan.blocks += saved.blocks.filter { !ids.contains($0.id) && saved.marks[$0.id] != nil }
                plan.marks = saved.marks
                for (id, m) in drafted where m != change.planWas?.marks[id] && (plan.marks[id] ?? -1) < m { plan.marks[id] = m }
            }
            plan.blocks.sort { $0.start < $1.start }
            let tags = Dictionary((change?.changes ?? []).map { ($0.part.id, $0.tag) }, uniquingKeysWith: { a, _ in a })
            let cards = plan.blocks.enumerated().compactMap { i, b in
                // The minutes already stand beside the bricks.
                let words = tags[b.id]?.components(separatedBy: " · ").filter { !$0.hasSuffix(" minutes earned") }.joined(separator: " · ")
                return LiveKid.card(kid: kid.id, kid.name, room: kid.room, b, until: i + 1 < plan.blocks.count ? plan.blocks[i + 1].start : nil,
                                    tag: words?.isEmpty == false ? words : nil, changed: tags[b.id] != nil, on: ymd)
            }
            return Lane(kid: kid, plan: plan, day: ymd, cards: cards)
        }
    }

    static func make(_ day: LiveDay, kids: [LiveKidDay], draft: LiveDraft?, on ymd: String) -> MagicDay {
        let lanes = lanes(kids, draft: draft, on: ymd)
        let own = day.cards.filter { $0.kid == nil }
        typealias Mine = (lane: Lane, card: LiveDay.Card)
        func part(_ m: Mine) -> Part? {
            m.lane.block(m.card).map { Part(kidId: m.lane.kid.id, name: m.lane.kid.name, block: $0, card: m.card, mark: m.lane.plan.marks[$0.id], tomorrow: m.lane.forTomorrow,
                                            saved: m.lane.kid.plan?.blocks.contains { b in b.id == m.lane.block(m.card)?.id } == true) }
        }
        func ownScreen(_ m: Mine) -> Bool { !m.lane.forTomorrow && m.lane.block(m.card).map(isScreenTime) == true }
        var taken: Set<String> = [], inside: [String: [Mine]] = [:], rows: [Row] = []
        for l in lanes { for c in l.cards {
            guard let b = l.block(c), let event = event(for: c, b, of: l.kid.id, in: own) else { continue }
            taken.insert(c.id); inside[event.id, default: []].append((l, c))
        } }
        for card in own {
            let parts = (inside[card.id] ?? []).compactMap(part).sorted { $0.card.start < $1.card.start }
            rows.append(Row(card: parts.isEmpty ? card : card.with(small: false, tone: card.tone ?? parts.lazy.compactMap(\.card.tone).first), mine: true, parts: parts))
        }
        for (i, l) in lanes.enumerated() { for c in l.cards where !taken.contains(c.id) {
            if ownScreen((l, c)), let b = l.block(c) {
                let n = l.minutes, until = later(b.start, n)
                let words = n > 0 ? "\(LiveKid.clock(b.start)) to \(LiveKid.clock(until)), \(n) minutes earned" : "Opens up as minutes are earned."
                rows.append(Row(card: c.with(small: false, detail: words, tone: c.tone), mine: false, parts: [part((l, c))].compactMap { $0 }, screen: Screen(minutes: n, until: until)))
                continue
            }
            // What they do together is one card.
            var who: [Mine] = [(l, c)]
            for o in lanes.dropFirst(i + 1) { if let x = o.cards.first(where: { !taken.contains($0.id) && same(c, $0) && !ownScreen((o, $0)) }) { who.append((o, x)) } }
            who.forEach { taken.insert($0.card.id) }
            func said(_ of: (LiveDay.Card) -> String?, _ between: String) -> String? {
                let all = who.map { of($0.card) ?? "" }
                let out = Set(all).count == 1 ? all[0] : zip(who, all).filter { !$1.isEmpty }.map { "\($0.lane.kid.name): \($1)" }.joined(separator: between)
                return out.isEmpty ? nil : out
            }
            rows.append(Row(card: c.with(small: false, detail: said(\.detail, " ") ?? "", tone: who.lazy.compactMap(\.card.tone).first, tag: .some(said(\.tag, ", "))), mine: false, parts: who.compactMap(part)))
        } }

        var out = MagicDay(lanes: lanes)
        let gaps = day.rows.compactMap { r -> Item? in if case .open(let g) = r { .open(g) } else { nil } }
        for item in (rows.map(Item.row) + gaps).enumerated().sorted(by: { ($0.element.start, $0.offset) < ($1.element.start, $1.offset) }).map(\.element) {
            let p = Period.of(item.start)
            if out.sections.last?.period == p { out.sections[out.sections.count - 1].items.append(item) } else { out.sections.append(Section(period: p, items: [item])) }
        }
        return out
    }

    // MARK: What belongs together

    private static func words(_ s: String) -> String {
        String(s.lowercased().unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) || $0 == " " }).trimmingCharacters(in: .whitespaces)
    }
    /// "Dinner" and "Dinner together" at the same time are one thing.
    private static func same(_ a: LiveDay.Card, _ b: LiveDay.Card) -> Bool {
        let x = words(a.title), y = words(b.title)
        return a.start == b.start && (x == y || x.hasPrefix(y + " ") || y.hasPrefix(x + " "))
    }
    /// The longer event a kid's part sits inside: the same activity first, then one they are part of, then a
    /// family one. Never on coincidence alone.
    private static func event(for part: LiveDay.Card, _ block: LiveKid.Part, of kid: String, in own: [LiveDay.Card]) -> LiveDay.Card? {
        if isScreenTime(block) { return nil }
        var best: LiveDay.Card?, rank = 0
        func bare(_ s: String) -> String { let w = words(s); return w.hasPrefix("family ") ? String(w.dropFirst(7)) : w }
        for e in own where e.start < part.end && part.start < e.end {
            let start = e.start == part.start
            guard e.hasEnd || start else { continue }
            let matches = same(e, part) || bare(e.title) == bare(part.title)
            let inside = e.hasEnd && part.start >= e.start && (!part.hasEnd || part.end <= e.end)
            let n = matches ? (start ? 4 : 3) : !inside || !block.earns ? 0 : e.people.contains(kid) ? 2 : words(e.title).split(separator: " ").contains("family") ? 1 : 0
            if n > rank { best = e; rank = n }
        }
        return best
    }
    /// The part of the day where earned minutes are used.
    static func isScreenTime(_ b: LiveKid.Part) -> Bool {
        func has(_ s: String, _ re: String) -> Bool { s.range(of: re, options: [.regularExpression, .caseInsensitive]) != nil }
        return !b.earns && !has(b.what, #"\bno screens?\b"#) && (has(b.what, #"\bscreen time\b"#) || has(b.what, #"\bscreens?\b"#) && has(b.goal, #"\bearned\b"#))
    }
    private static func later(_ hm: String, _ n: Int) -> String {
        let p = hm.split(separator: ":").compactMap { Int($0) }
        guard p.count == 2 else { return hm }
        let t = min(24 * 60 - 1, p[0] * 60 + p[1] + n)
        return String(format: "%02d:%02d", t / 60, t % 60)
    }
}

extension LiveKid.Plan {
    /// Minutes marked on this day, whichever day they are for.
    var earned: Int { blocks.filter(\.earns).reduce(0) { $0 + (marks[$1.id] ?? 0) } }
}

private extension LiveDay.Card {
    /// `tag` absent leaves it as it is.
    func with(small: Bool, detail: String? = nil, tone: LiveDay.Tone?, tag: String?? = nil) -> LiveDay.Card {
        LiveDay.Card(id: id, itemId: itemId, title: title, detail: detail ?? self.detail, start: start, end: end, hasEnd: hasEnd, room: room, small: small, done: done,
                     tone: tone, tag: tag ?? self.tag, kid: kid, people: people)
    }
}
