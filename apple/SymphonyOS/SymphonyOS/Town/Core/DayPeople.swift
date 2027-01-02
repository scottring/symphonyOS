import Foundation

/// Whose the day is, and what of it is in front of them (web `magicDay.ts`, `learned.ts`,
/// `timelineHidden.ts`, `putAway.ts`). Pure: nothing here changes or deletes anything.
struct DayPerson: Identifiable, Equatable {
    /// Lowercase, as the kids' days and the server write it.
    let id, name: String
    let kid: Bool
    let ink: UInt32
    var initial: String { name.first.map { String($0).uppercased() } ?? "?" }

    private static let inks: [(String, UInt32)] = [("purple", 0x7F51AB), ("blue", 0x2F6FB3), ("orange", 0xB9541F), ("teal", 0x0A7669), ("green", 0x37782F), ("pink", 0xA83B6D)]

    /// The other grown-ups, you, then the kids.
    static func of(_ members: [FamilyMember], kids: [LiveKidDay], me: String?) -> [DayPerson] {
        func id(_ m: FamilyMember) -> String { m.id.uuidString.lowercased() }
        let grown = members.filter { $0.memberType != "guest" && ($0.roleLabel == "parent" || $0.isFullUser) }
            .sorted { (id($0) == me ? 1 : 0, $0.displayOrder) < (id($1) == me ? 1 : 0, $1.displayOrder) }
        var free = inks
        func ink(_ color: String?) -> UInt32 { free.isEmpty ? inks[1].1 : free.remove(at: free.firstIndex { $0.0 == color } ?? 0).1 }
        return grown.map { DayPerson(id: id($0), name: $0.name.split(separator: " ").first.map(String.init) ?? $0.name, kid: false, ink: ink($0.color)) }
            + kids.map { k in DayPerson(id: k.id, name: k.name, kid: true, ink: ink(members.first { id($0) == k.id }?.color)) }
    }
}

enum DaySort {
    /// How many different days each routine was checked off in the last four weeks.
    enum Use: Equatable { case loading, unknown, known([String: Int]) }
    static let useDays = 28

    /// A routine is hidden every time; a to-do or an event on that day only, so a deadline is back tomorrow.
    struct Hidden: Hashable, Codable, Sendable { let item: String; let day: String? }
    struct Away: Identifiable, Equatable {
        enum Kind { case hidden, routine }
        let id, title: String
        let kind: Kind
        let note: String?
    }
    struct Sorted { var items: [TimelineItem] = []; var away: [Away] = [] }

    private static func low(_ id: UUID) -> String { id.uuidString.lowercased() }
    /// Written as the website writes it, so a thing hidden there is hidden here.
    static func hidden(_ i: TimelineItem, on ymd: String) -> Hidden {
        switch i.type {
        case .routine: Hidden(item: "routine:\(low(i.entityId))", day: nil)
        case .task: Hidden(item: "task-\(low(i.entityId))", day: ymd)
        case .event: Hidden(item: "event-\(i.eventKey ?? i.id)", day: ymd)
        }
    }

    static func countUse(_ rows: [(id: String, day: String)]) -> [String: Int] {
        var days: [String: Set<String>] = [:]
        for r in rows { days[(r.id.split(separator: "#").first.map(String.init) ?? r.id).lowercased(), default: []].insert(r.day) }
        return days.mapValues(\.count)
    }

    /// Does a routine still belong in front of them? One that is new, done, chosen or kept always does.
    static func inUse(_ i: TimelineItem, _ use: Use, kept: Set<String>, created: Date?, now: Date) -> Bool {
        let id = low(i.entityId)
        if i.type != .routine || i.startTime == nil || i.completed || i.isFocused || kept.contains(id) { return true }
        if let created, now.timeIntervalSince(created) < 14 * 86_400 { return true }
        return switch use { case .unknown: true; case .loading: false; case .known(let n): (n[id] ?? 0) >= 2 }
    }

    /// What is in front of them, and what is put away. What the draft touches always shows: they just talked about it.
    static func sort(_ items: [TimelineItem], on ymd: String, hidden all: Set<Hidden>, use: Use, kept: Set<String>, created: [UUID: Date], touched: (TimelineItem) -> Bool, now: Date = Date()) -> Sorted {
        var out = Sorted()
        for i in items {
            if touched(i) { out.items.append(i) }
            else if all.contains(hidden(i, on: ymd)) { out.away.append(Away(id: i.id, title: i.title, kind: .hidden, note: i.type == .routine ? "Every time" : "This day")) }
            else if !inUse(i, use, kept: kept, created: created[i.entityId], now: now) { out.away.append(Away(id: i.id, title: i.title, kind: .routine, note: i.startTime.map(TodayWords.clock))) }
            else { out.items.append(i) }
        }
        out.away.sort { ($0.kind == .hidden ? 0 : 1) < ($1.kind == .hidden ? 0 : 1) }
        return out
    }

    private static func plain(_ s: String) -> String {
        s.lowercased().replacingOccurrences(of: #"[’']"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"[^\p{L}\p{N}]+"#, with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
    }
    /// What an answer talks about that the timeline doesn't show: by full name, or its first part.
    static func away(in words: String, _ away: [Away]) -> [Away] {
        let said = " \(plain(words)) "
        func named(_ s: String) -> Bool { s.contains(" ") && said.contains(" \(s) ") }
        return Array(away.filter { named(plain($0.title)) || named(plain(short($0.title))) }.prefix(2))
    }
    /// "Family outing: walk, bike ride or hike" is "Family outing" on a button.
    static func short(_ title: String) -> String { title.split(whereSeparator: { ":,(".contains($0) }).first.map { $0.trimmingCharacters(in: .whitespaces) } ?? title }

    // MARK: Whose it is

    private static func has(_ s: String, _ re: String) -> Bool { s.range(of: re, options: [.regularExpression, .caseInsensitive]) != nil }
    private static func named(_ words: String, _ people: [DayPerson]) -> [String] {
        people.filter { has(words, #"(^|[^\p{L}])\#(NSRegularExpression.escapedPattern(for: $0.name))($|[^\p{L}])"#) }.map(\.id)
    }
    private static func tail(_ s: String, _ re: String) -> String? { s.range(of: re, options: [.regularExpression, .caseInsensitive]).map { String(s[$0.upperBound...]) } }
    private static func kidsAlong(_ title: String, _ people: [DayPerson]) -> [String] {
        guard let along = tail(title, #"\b(with|take|bring)\b"#) else { return [] }
        let kids = people.filter(\.kid)
        return has(along, #"^\s+(the|both|both the|my|our)\s+(kids|twins|children)\b"#) ? kids.map(\.id) : named(along, kids)
    }

    /// Who is on a thing: the people put on it. With nobody there, or only you, its name says who else.
    static func who(_ title: String, event: Bool, named put: [String], _ people: [DayPerson], me: String?) -> Set<String> {
        let mine = me.map { [$0] } ?? []
        if !put.isEmpty && put != mine { return Set(put.count == 1 && !event ? put + kidsAlong(title, people) : put) }
        if has(title, #"\bfamily\b"#) { return Set(people.map(\.id)) }
        guard event else { return Set(mine + kidsAlong(title, people)) }
        let at = title.range(of: #"\bwith\b"#, options: [.regularExpression, .caseInsensitive])?.lowerBound ?? title.endIndex
        let theirs = named(String(title[..<at]), people)
        return Set(theirs.isEmpty ? mine + named(title, people) : theirs + named(String(title[at...]), people))
    }
    /// Everyone a to-do is for or about: put on it, or named in it.
    static func about(_ title: String, named put: [String], _ people: [DayPerson], me: String?) -> Set<String> {
        var out = who(title, event: false, named: put, people, me: me).union(named(title, people))
        if has(title, #"\b(kids|twins|children)\b"#) { out.formUnion(people.filter(\.kid).map(\.id)) }
        if has(title, #"\bfamily\b"#) { out.formUnion(people.map(\.id)) }
        return out
    }
}

extension MagicDay {
    /// Only what the picked people do. What the draft changed stays in sight, and the open stretches are yours.
    func only(_ picked: Set<String>, _ people: [DayPerson], me: String?) -> MagicDay {
        guard !picked.isEmpty else { return self }
        var out = self
        out.sections = sections.compactMap { s in
            let items = s.items.filter { item in
                switch item {
                case .open: return me.map(picked.contains) == true
                case .row(let r):
                    var who = Set(r.parts.map(\.kidId))
                    if r.mine { who.formUnion(DaySort.who(r.card.title, event: r.card.id.hasPrefix("gcal-"), named: r.card.people, people, me: me)) }
                    return r.card.tone != nil || !who.isDisjoint(with: picked)
                }
            }
            return items.isEmpty ? nil : Section(period: s.period, items: items)
        }
        return out
    }
}
