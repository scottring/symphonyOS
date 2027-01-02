import Foundation

/// A change to a kid's day, deal or note on the parent's draft (web `kidWords.ts`, `liveKids.ts`). The
/// server wrote every word of it; the phone shows them, then saves exactly those.
struct LiveKid: Codable, Equatable, Sendable {
    struct Part: Codable, Equatable, Sendable {
        var id, start, what, goal: String
        var earns: Bool
        /// Minutes for doing it on their own, when not the usual 20; with help is half.
        var worth: Int? = nil
        /// Something that isn't screen time, earned with it.
        var prize: String? = nil
        var full: Int { worth ?? 20 }
        /// What it earns beyond the usual, said after its words.
        var reward: String { !earns ? "" : (worth.map { " Worth \($0) minutes." } ?? "") + (prize.map { " Also: \($0)" } ?? "") }
    }
    struct Plan: Codable, Equatable, Sendable {
        var blocks: [Part]
        var tomorrow: String
        var earnsFor: String
        var marks: [String: Int] = [:]
        /// The same words; minutes aside.
        func says(_ o: Plan?) -> Bool { o.map { tomorrow == $0.tomorrow && earnsFor == $0.earnsFor && blocks.sorted { $0.id < $1.id } == $0.blocks.sorted { $0.id < $1.id } } ?? false }
    }
    struct Deal: Codable, Equatable, Sendable { var id, day, title: String; var promises: [String]; var alwaysOk: String; var worth: Int; var earnsFor: String }

    /// "day", "deal", "outcome" or "note".
    var kind: String
    var kidId, kidName, owner, day: String
    var plan: Plan?
    /// What was saved when this was drawn; nil = nothing was.
    var planWas: Plan?
    var deal: Deal?
    var dealWas: Deal?
    var outcome: String?
    var outcomeWas: String?
    var note: String?
    var noteWas: String?

    static let kinds: Set<String> = ["day", "deal", "outcome", "note"]

    struct Change: Equatable { let part: Part; let until: String?; let tag: String }

    /// "5:00", and "Noon" for 12:00, as on the kid's tablet.
    static func clock(_ hm: String) -> String {
        if hm == "12:00" { return "Noon" }
        let p = hm.split(separator: ":").compactMap { Int($0) }
        return p.count == 2 ? "\((p[0] + 11) % 12 + 1):\(String(format: "%02d", p[1]))" : hm
    }

    /// The parts that are new or different, in time order.
    var changes: [Change] {
        guard let plan else { return [] }
        return plan.blocks.enumerated().compactMap { i, b in
            let was = planWas?.blocks.first { $0.id == b.id }, mark = plan.marks[b.id]
            let marked = mark.flatMap { $0 == planWas?.marks[b.id] ? nil : $0 == 0 ? "A hard hour" : "\($0) minutes earned" }
            guard was != b || marked != nil else { return nil }
            let words: String? = if let was {
                was == b ? nil : was.start != b.start ? "Was \(Self.clock(was.start))" : was.what != b.what ? "Was \(was.what)" : was.goal != b.goal ? "New words"
                    : was.earns != b.earns ? (b.earns ? "Can earn minutes now" : "Earns no minutes now")
                    : was.full != b.full ? "Worth \(b.full) now" : b.prize != nil ? "New prize" : "No prize now"
            } else { "New" }
            return Change(part: b, until: i + 1 < plan.blocks.count ? plan.blocks[i + 1].start : nil, tag: [words, marked].compactMap { $0 }.joined(separator: " · "))
        }
    }

    /// What a day's change says besides its parts.
    private var dayLines: [String] {
        guard let plan else { return [] }
        let ids = Set(plan.blocks.map(\.id))
        var out = (planWas?.blocks ?? []).filter { !ids.contains($0.id) }.map { "Off the day: \($0.what), \(Self.clock($0.start))" }
        if plan.tomorrow != planWas?.tomorrow ?? "" { out.append(plan.tomorrow.isEmpty ? "Nothing about the day after" : "The day after: \(plan.tomorrow)") }
        if plan.earnsFor != planWas?.earnsFor ?? day { out.append(plan.earnsFor == day ? "Minutes are for the same day" : "Minutes are for the next day") }
        return out
    }

    /// Every word of it, a line each.
    var lines: [String] {
        switch kind {
        case "day": return changes.map { "\(Self.clock($0.part.start)) \($0.part.what)\($0.part.goal.isEmpty ? "" : ": \($0.part.goal)") \($0.part.reward) (\($0.tag))" } + dayLines
        case "deal": return deal.map { ($0.promises + [$0.alwaysOk, "Worth \($0.worth) minutes\($0.earnsFor == $0.day ? "" : ", for the next day")"]).filter { !$0.isEmpty } } ?? []
        case "outcome": return [["did": "Did it", "help": "With help", "not": "Not this time"][outcome ?? ""] ?? ""]
        default: return note.map { [$0] } ?? []
        }
    }

    /// One part of a kid's day as a card.
    static func card(kid id: String, _ name: String, room: String, _ b: Part, until: String?, tag: String?, changed: Bool, on ymd: String) -> LiveDay.Card? {
        guard let start = LiveChange.moment(ymd, b.start) else { return nil }
        let end = until.flatMap { LiveChange.moment(ymd, $0) }
        return LiveDay.Card(id: "kid-\(id)-\(b.id)", itemId: nil, title: b.what, detail: b.goal, start: start, end: end ?? start.addingTimeInterval(30 * 60), hasEnd: end != nil,
                            room: LiveKidDay.room(for: b.what, own: room), small: !changed, done: false, tone: changed ? .changed : nil, tag: tag, kid: name)
    }

    /// The kids' cards for a day: what changes, and everything when `all`.
    static func cards(_ ops: [LiveChange], on ymd: String, kids: [LiveKidDay], all: Bool) -> [LiveDay.Card] {
        let drafts = ops.compactMap { $0.question == nil && $0.kid?.kind == "day" && $0.kid?.day == ymd ? $0.kid : nil }
        func card(_ id: String, _ name: String, _ room: String, _ b: Part, _ until: String?, _ tag: String?) -> LiveDay.Card? {
            Self.card(kid: id, name, room: room, b, until: until, tag: tag.map { "\(name) · \($0)" } ?? name, changed: tag != nil, on: ymd)
        }
        var out = drafts.flatMap { c in
            let room = kids.first { $0.id == c.kidId }?.room ?? "kroom"
            return c.changes.compactMap { card(c.kidId, c.kidName, room, $0.part, $0.until, $0.tag) }
        }
        guard all else { return together(out) }
        for k in kids {
            let draft = drafts.first { $0.kidId == k.id }
            let blocks = draft?.plan?.blocks ?? k.plan?.blocks.sorted { $0.start < $1.start } ?? []
            let shown = Set(draft?.changes.map(\.part.id) ?? [])
            for (i, b) in blocks.enumerated() where !shown.contains(b.id) {
                if let c = card(k.id, k.name, k.room, b, i + 1 < blocks.count ? blocks[i + 1].start : nil, nil) { out.append(c) }
            }
        }
        return together(out)
    }

    /// Two kids doing the same thing at the same time share one card (web `liveKids.ts`). Where their
    /// words or what changed differ, it says whose is whose.
    static func together(_ cards: [LiveDay.Card]) -> [LiveDay.Card] {
        func same(_ a: LiveDay.Card, _ b: LiveDay.Card) -> Bool {
            a.start == b.start && a.title.trimmingCharacters(in: .whitespaces).lowercased() == b.title.trimmingCharacters(in: .whitespaces).lowercased()
        }
        var groups: [[LiveDay.Card]] = []
        for c in cards {
            if let i = groups.firstIndex(where: { same($0[0], c) }) { groups[i].append(c) } else { groups.append([c]) }
        }
        return groups.map { g in
            guard g.count > 1, let last = g.last?.kid else { return g[0] }
            let who = g.dropLast().compactMap(\.kid).joined(separator: ", ") + " and " + last
            let changes = g.map { c in c.tag == c.kid ? "" : String((c.tag ?? "").dropFirst((c.kid ?? "").count + 3)) }
            let lead = g.first { !$0.small } ?? g[0]
            return LiveDay.Card(id: g[0].id, itemId: nil, title: lead.title,
                                detail: Set(g.map(\.detail)).count == 1 ? g[0].detail : g.filter { !$0.detail.isEmpty }.map { "\($0.kid ?? ""): \($0.detail)" }.joined(separator: " "),
                                start: lead.start, end: g.map(\.end).max() ?? lead.end, hasEnd: g.allSatisfy(\.hasEnd),
                                room: lead.room, small: lead.small, done: false, tone: lead.tone,
                                tag: Set(changes).count > 1 ? g.compactMap(\.tag).joined(separator: ", ") : changes[0].isEmpty ? who : "\(who) · \(changes[0])", kid: who)
        }
    }

    struct Note: Identifiable, Equatable { let id, title: String; let lines: [String]; /** The kid never sees it. */ let hidden: Bool }

    /// What no card on `ymd` shows; nil when the cards say it all.
    func said(on ymd: String, key: String, today: String = PlanCalendar.ymd(Date())) -> Note? {
        let when = day == today ? "today" : LiveChange.moment(today, nil).map { PlanCalendar.ymd(PlanCalendar.addDays($0, 1)) } == day ? "tomorrow" : day
        let (title, lines): (String, [String]) = switch kind {
        case "day": day == ymd ? ("\(kidName)’s day", dayLines) : ("\(kidName)’s day, \(when)", self.lines)
        case "deal": ("\(kidName)’s deal \(when): \(deal?.title ?? "")", self.lines)
        case "outcome": ("\(kidName)’s deal: \(deal?.title ?? "")", self.lines)
        default: ("A note about \(kidName)’s day", self.lines)
        }
        return lines.isEmpty ? nil : Note(id: key, title: title, lines: lines, hidden: kind == "note")
    }
}

/// A kid and their day on screen as saved, if there is one.
struct LiveKidDay: Equatable, Sendable {
    let id, name: String
    /// Their bedroom in the town.
    let room: String
    var plan: LiveKid.Plan?
    /// The days beside it, by date, and the deals kept: both can add to the same screen time.
    var near: [String: LiveKid.Plan] = [:]
    var credits: [Credit] = []
    /// The grown-up whose household the day is kept under.
    var owner = ""
    struct Credit: Equatable, Sendable { let earnsFor: String; let minutes: Int }

    /// The household's kids, each with the bedroom this family named after them, else the next one along.
    static func of(_ members: [FamilyMember], home: [TownMap.Room]) -> [LiveKidDay] {
        members.filter { $0.roleLabel != "parent" && !$0.isFullUser }.enumerated().map { i, m in
            let name = m.name.split(separator: " ").first.map(String.init) ?? m.name
            let own = home.first { $0.name.lowercased().split { !$0.isLetter }.contains(Substring(name.lowercased())) }?.id
            return LiveKidDay(id: m.id.uuidString.lowercased(), name: name, room: own ?? ["kroom", "eroom"][i % 2], owner: m.userId.uuidString.lowercased())
        }
    }

    private static let rooms: [(String, String)] = [
        (#"play (?:at|with)|go to \S+[’']s|\S+[’']s house|play ?dates?|friends?"#, "pals"),
        ("shower|bath|teeth|wash", "ubath"), (#"breakfast|lunch|dinner|snack|eat|cook\w*|bake|dishes|table|kitchen"#, "kitchen"),
        (#"ball|outside|outdoors|yard|bikes?|scooter|snow|sled\w*"#, "yard"), ("hike|park|playground|walk|zoo|museum|outing|arboretum", "out"),
        (#"build\w*|lego|craft\w*|draw\w*|paint\w*|make|project"#, "make"), ("screens?|screen time|tv|movie|show|minecraft|roblox|video games?|tablet|ipad", "tv"),
        ("read|reading|books?|story|library", "read"), ("piano|guitar|music|practice", "music"), ("math|homework|worksheet", "back"),
        ("my room|bed|bedtime|pajamas|sleep|dressed|nap|lights out", "mine"), (#"quiet|games?|cards|puzzles?|tidy|clean\w*|home|rest|free time"#, "living"),
    ]
    /// Where a part happens (web `kidPicture.ts`): the first thing it names wins.
    static func room(for what: String, own: String) -> String {
        let hits = rooms.compactMap { re, room in what.range(of: #"\b("# + re + #")\b"#, options: [.regularExpression, .caseInsensitive]).map { ($0.lowerBound, room) } }
        guard let first = hits.min(by: { $0.0 < $1.0 })?.1 else { return LiveRoom.of(title: what, place: nil, context: "family", type: .task) }
        return first == "mine" ? own : first
    }
}

/// "Say to NAME: …" on a line of its own: words for a hard minute, shown large.
struct SayTo: Equatable {
    let name, words: String
    init?(_ reply: String) {
        for line in reply.split(whereSeparator: \.isNewline) {
            let plain = line.trimmingCharacters(in: CharacterSet(charactersIn: " \t>*_"))
            guard plain.lowercased().hasPrefix("say to "), let colon = plain.firstIndex(of: ":") else { continue }
            let trim = CharacterSet(charactersIn: " \t*_\"“”")
            let who = plain[..<colon].dropFirst(7).trimmingCharacters(in: trim), said = plain[plain.index(after: colon)...].trimmingCharacters(in: trim)
            guard !who.isEmpty, who.count <= 40, !said.isEmpty else { continue }
            name = who; words = said
            return
        }
        return nil
    }
}
