import Foundation
import CoreGraphics

/// One change on the draft, as Symphony's agent sends it (web `ChangeOp`). Only what the phone draws
/// or saves is read. Nothing here is saved until the person says so.
struct LiveChange: Codable, Equatable {
    var key: String
    var op: String
    var title: String
    var minutes: Int?
    var eventId: String?
    var calendarId: String?
    var seen: String?
    var seenEnd: String?
    var taskId: String?
    var date: String?
    var time: String?
    var school: String?
    var assignee: String?
    var assigneeName: String?
    var goalId: String?
    var fromTaskId: String?
    var fromTitle: String?
    var note: String?
    var routineId: String?
    var toDate: String?
    var context: String?
    var areaId: String?
    /// Symphony needs an answer before this one can be saved.
    var question: String?
    /// A kid's day, deal or note, in the exact words.
    var kid: LiveKid?

    /// The local moment it lands on; midnight when it has no time.
    static func moment(_ ymd: String?, _ time: String?) -> Date? {
        let d = (ymd ?? "").split(separator: "-").compactMap { Int($0) }
        guard d.count == 3 else { return nil }
        let t = (time ?? "").split(separator: ":").compactMap { Int($0) }
        return PlanCalendar.calendar.date(from: DateComponents(year: d[0], month: d[1], day: d[2], hour: t.first ?? 0, minute: t.count > 1 ? t[1] : 0))
    }
    var when: Date? { Self.moment(date, time) }
}

struct LiveDraft: Decodable, Equatable {
    var key: String
    var title: String
    var ops: [LiveChange]
    var weekStart: String?

    var ready: [LiveChange] { ops.filter { $0.question == nil } }

    /// What the phone knows how to save. Anything else is said plainly and the whole draft waits:
    /// half a day is never saved.
    static let saves: Set<String> = ["place", "add", "unplace", "someday", "assign", "done", "event_move", "routine_skip", "routine_move", "routine_who"]
    var beyondPhone: [LiveChange] { ready.filter { $0.kid.map { !LiveKid.kinds.contains($0.kind) } ?? !Self.saves.contains($0.op) } }

    /// Whose tablet it reaches: a note never does, a day or a deal does.
    var tablets: [String] {
        var out: [String] = []
        for k in ready.compactMap(\.kid) where k.kind != "note" && !out.contains(k.kidName) { out.append(k.kidName) }
        return out
    }

    /// Where its new things stand, for the next draft's "Moved from".
    var addTimes: [String: String] {
        Dictionary(ops.compactMap { o in o.op == "add" ? o.time.map { (LiveDay.addKey(o.title), $0) } : nil }, uniquingKeysWith: { a, _ in a })
    }
}

/// The day with the draft already on it (web `src/lib/today/liveDay.ts`). Pure: it only draws.
struct LiveDay: Equatable {
    enum Tone: Equatable { case changed, clash }

    struct Card: Identifiable, Equatable {
        /// The thing itself, so its card keeps its place while the draft changes.
        let id: String
        /// Opens its details; nil for something that is only in the draft.
        let itemId: String?
        let title: String
        let detail: String
        let start: Date
        let end: Date
        let hasEnd: Bool
        let room: String
        /// An ordinary routine: one quiet line, no picture.
        let small: Bool
        let done: Bool
        let tone: Tone?
        let tag: String?
        /// A kid's part of the day, not the person's own.
        var kid: String?
        /// Who an appointment is for, by id.
        var people: [String] = []
        /// The routine this is today's version of: one card for both.
        var standsFor: Pair?
        /// Overlaps a routine, and may be the same thing by a name we can't tell.
        var maybe: Pair?
    }
    /// A routine, and the thing that stands for it.
    struct Pair: Equatable { let routineId: UUID; let itemId, routine, title: String }
    struct Gap: Equatable { let id: String; let start: Date; let end: Date }
    enum Row: Identifiable, Equatable {
        case card(Card), open(Gap)
        var id: String { switch self { case .card(let c): c.id; case .open(let g): g.id } }
        var start: Date { switch self { case .card(let c): c.start; case .open(let g): g.start } }
        fileprivate var order: Int { if case .open = self { 0 } else { 1 } }
    }
    struct Loose: Identifiable, Equatable { let id: String; let itemId: String?; let title: String; let done: Bool; let tag: String? }
    struct Also: Identifiable, Equatable { let id: String; let title: String; let where_: String }

    var rows: [Row] = []
    var loose: [Loose] = []
    var also: [Also] = []
    /// What the draft says for a kid besides the cards, in full.
    var kids: [LiveKid.Note] = []

    var cards: [Card] { rows.compactMap { if case .card(let c) = $0 { c } else { nil } } }

    /// The first card this draft drew differently: what to bring into view.
    func changed(since was: LiveDay) -> String? {
        let before = Dictionary(was.cards.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let new = cards.filter { before[$0.id] != $0 }
        return (new.first { before[$0.id]?.start != $0.start } ?? new.first)?.id
    }

    static func addKey(_ title: String) -> String { "add-" + title.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }

    private struct Timed {
        let id: String, itemId: String?, title: String, type: TimelineItem.ItemType, start: Date, end: Date?
        let place: String?, location: String?, context: String?, who: [UUID], done: Bool, free: Bool, tag: String?
        var until: Date { end ?? start.addingTimeInterval(30 * 60) }
    }

    /// Where a change puts its thing: on this day (with or without a time), or off it. Nil: neither.
    private static func landing(_ op: LiveChange, _ ymd: String) -> (on: Bool, time: String?)? {
        switch op.op {
        case "place", "add", "event_move": (op.date == ymd, op.time)
        case "routine_move": (op.toDate == ymd, op.time)
        case "unplace", "someday", "talk", "routine_skip": (false, nil)
        default: nil
        }
    }

    private static func change(to item: TimelineItem, in ops: [LiveChange], _ ymd: String) -> LiveChange? {
        let id = item.entityId.uuidString.lowercased()
        switch item.type {
        case .task: return ops.first { $0.taskId?.lowercased() == id || $0.fromTaskId?.lowercased() == id }
        case .event: return item.eventKey.flatMap { key in ops.first { $0.op == "event_move" && $0.eventId == key } }
        case .routine: return ops.first { $0.routineId?.lowercased() == id && $0.op.hasPrefix("routine_") && $0.date == ymd }
        }
    }

    /// The draft says something about it.
    static func touches(_ item: TimelineItem, _ draft: LiveDraft?, on ymd: String) -> Bool { draft.map { change(to: item, in: $0.ops, ymd) != nil } ?? false }

    /// `places`: where each task hangs in the town, by its id. `before`: `addTimes` of the draft before this one.
    static func make(day: Date, items: [TimelineItem], draft: LiveDraft?, places: [UUID: String] = [:], before: [String: String] = [:],
                     kids: [LiveKidDay] = [], allKids: Bool = false, today: Date = Date(), said: (UUID, String) -> SameThing.Said? = { _, _ in nil }) -> LiveDay {
        let ymd = PlanCalendar.ymd(day)
        let all = draft?.ops ?? [], ops = all.filter { $0.kid == nil }
        var out = LiveDay()
        var timed: [Timed] = []
        var shown: Set<String> = []

        func put(_ item: TimelineItem, start: Date?, end: Date?, tag: String?, done: Bool) {
            if let start {
                timed.append(Timed(id: item.id, itemId: item.id, title: item.title, type: item.type, start: start, end: end.flatMap { $0 > start ? $0 : nil },
                                   place: places[item.entityId], location: item.location, context: item.context, who: item.assignedTo, done: done, free: item.isFree, tag: tag))
            } else { out.loose.append(Loose(id: item.id, itemId: item.id, title: item.title, done: done, tag: tag)) }
        }

        // What is on the day now, with the draft's change to it applied.
        var seen: Set<String> = []
        for item in items where seen.insert(item.id).inserted {
            let start = item.isAllDay ? nil : item.startTime
            let end = start == nil ? nil : item.endTime
            let op = change(to: item, in: ops, ymd).flatMap { $0.question == nil ? $0 : nil }
            if let op, let to = landing(op, ymd) {
                guard to.on else { continue }           // gone from the day: "also" says where
                shown.insert(op.key)
                let at = to.time.flatMap { LiveChange.moment(ymd, $0) }
                let length = op.minutes.map { TimeInterval($0 * 60) } ?? start.flatMap { s in end.map { $0.timeIntervalSince(s) } } ?? 0
                let tag = if let start, let at, start != at { "Moved from \(TodayWords.clock(start))" }
                    else if start == nil, at != nil { "Now has a time" } else if op.minutes != nil { "New length" } else { "Changed" }
                put(item, start: at, end: length > 0 ? at?.addingTimeInterval(length) : nil, tag: tag, done: item.completed)
                continue
            }
            var tag: String?, done = item.completed
            if let op {
                switch op.op {
                case "done": done = true; tag = "Done"; shown.insert(op.key)
                case "merge":
                    shown.insert(op.key)
                    if op.fromTaskId?.lowercased() == item.entityId.uuidString.lowercased() { continue }
                    tag = "Two joined into one"
                case "assign", "routine_who":
                    tag = op.assigneeName?.split(separator: " ").first.map { "Now \($0)" } ?? "Changed"; shown.insert(op.key)
                default: break
                }
            }
            put(item, start: start, end: end, tag: tag, done: done)
        }

        // What the draft brings onto the day.
        for op in ops where !shown.contains(op.key) && op.question == nil {
            guard let to = landing(op, ymd), to.on else { continue }
            shown.insert(op.key)
            let new = op.op == "add"
            let id = op.taskId.map { "task-\($0)" } ?? op.routineId.map { "routine-\($0)" } ?? op.eventId.map { "gcal-\($0)" } ?? addKey(op.title)
            let start = to.time.flatMap { LiveChange.moment(ymd, $0) }
            let was = new ? before[id] : nil
            let tag = if !new { "Moved to this day" }
                else if let was, let now = op.time, was != now, let at = LiveChange.moment(ymd, was) { "Moved from \(TodayWords.clock(at))" } else { "New" }
            if let start {
                let length = op.minutes.map { TimeInterval($0 * 60) } ?? (op.op == "event_move" ? LiveDaySave.length(op) : nil)
                timed.append(Timed(id: id, itemId: nil, title: op.title, type: op.routineId != nil ? .routine : op.eventId != nil ? .event : .task, start: start,
                                   end: length.map { start.addingTimeInterval($0) }, place: op.taskId.flatMap(UUID.init(uuidString:)).flatMap { places[$0] },
                                   location: nil, context: op.context, who: [], done: false, free: false, tag: tag))
            } else { out.loose.append(Loose(id: id, itemId: nil, title: op.title, done: false, tag: tag)) }
        }

        // That day's version of a routine stands for it. A routine the draft itself changes is left as they said.
        func pair(_ r: Timed, _ title: String) -> Pair? { r.itemId.flatMap { id in items.first { $0.id == id } }.map { Pair(routineId: $0.entityId, itemId: $0.id, routine: r.title, title: title) } }
        func family(_ t: Timed) -> Bool { t.title.range(of: #"\bfamily\b"#, options: [.regularExpression, .caseInsensitive]) != nil }
        var standsFor: [String: Pair] = [:]
        for r in timed where r.type == .routine && r.tag == nil {
            func apart(_ o: Timed) -> TimeInterval { abs(o.start.timeIntervalSince(r.start)) }
            let found = timed.filter { o in
                guard o.type != .routine, standsFor[o.id] == nil, let p = pair(r, o.title) else { return false }
                if let told = said(p.routineId, o.title) { return told == .same && apart(o) <= 180 * 60 }
                return (family(r) || family(o) || r.who.isEmpty || o.who.isEmpty || !Set(r.who).isDisjoint(with: o.who)) && SameThing.are(r.title, r.start, o.title, o.start)
            }.min { apart($0) < apart($1) }
            if let found { standsFor[found.id] = pair(r, found.title) }
        }
        let stoodFor = Set(standsFor.values.map(\.itemId))
        timed.removeAll { stoodFor.contains($0.id) }

        let clash = clashes(timed)
        let cards = timed.map { t in
            let with = t.done ? nil : clash[t.id]
            let tag = [t.tag, with.map { "Overlaps \($0)" }].compactMap { $0 }.joined(separator: " · ")
            let place = t.location?.split(whereSeparator: { $0 == "," || $0.isNewline }).first.map { $0.trimmingCharacters(in: .whitespaces) }
            let near = with.flatMap { w in timed.first { $0.id != t.id && $0.title == w } }
            let maybe = near.flatMap { n in t.tag?.hasPrefix("Moved") == true || (t.type == .routine) == (n.type == .routine) ? nil : t.type == .routine ? pair(t, n.title) : pair(n, t.title) }
            return Card(id: t.id, itemId: t.itemId, title: t.title,
                        detail: [t.end.map { "Until \(TodayWords.clock($0))" }, place].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "),
                        start: t.start, end: t.until, hasEnd: t.end != nil,
                        room: LiveRoom.of(title: t.title, place: t.place, context: t.context, type: t.type),
                        small: t.type == .routine && t.tag == nil && with == nil, done: t.done,
                        tone: with != nil ? .clash : t.tag != nil ? .changed : nil, tag: tag.isEmpty ? nil : tag,
                        people: t.who.map { $0.uuidString.lowercased() }, standsFor: standsFor[t.id], maybe: maybe)
        }

        // Open stretches between things that take real time. A quick routine inside one doesn't break it up.
        var gaps: [Row] = []
        var last: Card?
        for c in cards.filter({ !$0.small || $0.hasEnd }).sorted(by: { $0.start < $1.start }) {
            if let last, c.start.timeIntervalSince(last.end) >= 3600 { gaps.append(.open(Gap(id: "open-\(last.id)", start: last.end, end: c.start))) }
            if last == nil || c.end > last!.end { last = c }
        }
        out.rows = ((cards + LiveKid.cards(all, on: ymd, kids: kids, all: allKids)).map(Row.card) + gaps).enumerated()
            .sorted { ($0.element.start, $0.element.order, $0.offset) < ($1.element.start, $1.element.order, $1.offset) }.map(\.element)
        out.also = ops.filter { !shown.contains($0.key) }.map {
            Also(id: $0.key, title: $0.op == "merge" ? "\($0.fromTitle ?? "Another task") + \($0.title)" : $0.title, where_: $0.question ?? destination($0, on: ymd))
        }
        out.kids = all.compactMap { op in op.question == nil ? op.kid?.said(on: ymd, key: op.key, today: PlanCalendar.ymd(today)) : nil }
        return out
    }

    /// Who overlaps whom, judged on the day as drafted; both sides say so. Appointments and tasks with an
    /// end clash with each other; a routine clashes when it starts inside one, for somebody they share.
    private static func clashes(_ all: [Timed]) -> [String: String] {
        var out: [String: String] = [:]
        func pair(_ a: Timed, _ b: Timed) {
            if out[a.id] == nil { out[a.id] = b.title }
            if out[b.id] == nil { out[b.id] = a.title }
        }
        let real = all.filter { $0.end != nil && !$0.free && !$0.done && $0.type != .routine }.sorted { $0.start < $1.start }
        for (i, cur) in real.enumerated() {
            guard let prev = real[..<i].last(where: { $0.until > cur.start }) else { continue }
            if min(prev.until, cur.until).timeIntervalSince(cur.start) >= 5 * 60 { pair(cur, prev) }
        }
        for r in all where r.type == .routine && !r.done {
            if let b = real.first(where: { $0.start <= r.start && $0.until.timeIntervalSince(r.start) > 5 * 60 && !Set($0.who).isDisjoint(with: r.who) }) { pair(r, b) }
        }
        return out
    }

    /// "Thu, Jan 7 at 4:00 PM", "Someday": where a change goes when this day can't show it.
    static func destination(_ op: LiveChange, on ymd: String? = nil) -> String {
        func day(_ d: String?, _ t: String?) -> String {
            guard let at = LiveChange.moment(d, t) else { return "No day yet" }
            let said = at.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day())
            return t == nil ? said : "\(said) at \(TodayWords.clock(at))"
        }
        if let kid = op.kid { return kid.lines.joined(separator: " · ") }
        switch op.op {
        case "place", "event_move", "add": return day(op.date, op.time)
        case "routine_move": return day(op.toDate, op.time)
        case "routine_skip": return op.date == ymd ? "Skipped this day" : "Skipped \(day(op.date, nil))"
        case "unplace": return "Sometime this week"
        case "someday": return "Someday"
        case "assign", "routine_who": return op.assigneeName ?? "Someone else"
        case "done": return "Done"
        case "merge": return "Joined into one"
        case "talk": return "To talk about"
        default: return "Changed"
        }
    }
}

/// Which room of the town a thing on the day is pictured in (web `roomPicture.ts`): where it hangs, else
/// its words, else the space it's in. Only a picture: nothing is filed by it.
enum LiveRoom {
    private static let words: [(String, String)] = [
        (#"skat\w*|ice rink|hockey"#, "rink"),
        (#"boxing|gym|workout|work out|strength|exercis\w*|run|yoga|swim\w*|physical therapy|pt"#, "ex"),
        (#"dentist|doctor|dr|appointment|check-?up|clinic|therap\w*|physical|hospital|vet"#, "appt"),
        (#"medicine|meds|prescription|pharmacy|refill"#, "med"),
        (#"guitar|piano|keyboard|music|song\w*|sing\w*|band|rehears\w*|practice"#, "music"),
        (#"read|reading|book|books|library"#, "read"),
        (#"write|writing|draft|essay|journal"#, "write"),
        (#"flight|fly|airport"#, "fly"),
        (#"train|amtrak|station"#, "trains"),
        (#"pack|packing|suitcase"#, "pack"),
        (#"pick ?up|drop[ -]?off|school|teacher|class|homework|ffg|camp"#, "school"),
        (#"grocer\w*|supermarket"#, "food"),
        (#"restaurant|dinner out|lunch out|brunch|reservation"#, "eat"),
        (#"dinner|lunch|breakfast|cook\w*|soup|bake|meal|dishes|dishwasher|set the table|clear the table|kitchen"#, "kitchen"),
        (#"tax|taxes|accountant"#, "tax"),
        (#"lawyer|legal|attorney|contract"#, "law"),
        (#"insurance"#, "ins"),
        (#"bill|bills|pay|invoice"#, "bills"),
        (#"bath|bathroom|shower"#, "ubath"),
        (#"living room|tidy|clean\w*"#, "living"),
        (#"bed|bedtime|bedroom\w*|nap"#, "bed"),
        (#"car|prius|ioniq|charge"#, "ioniq"),
        (#"walk|hike|park|beach|zoo|playground"#, "out"),
        (#"party|birthday|friends?|visit|grampappa|grandma|grandpa|playdate"#, "pals"),
        (#"shop|shopping|store|buy"#, "supp"),
        (#"call|zoom|teams|meeting|email|report|client"#, "paper"),
    ]

    /// A room's close-up: the picture's name, and the room's box in it as fractions.
    struct Crop: Equatable { let image: String; let box: CGRect }

    /// As painted, whatever this person has renamed or turned off. The Creative building isn't on the
    /// phone's map yet; its picture is here.
    private static let crops: [String: Crop] = {
        var out: [String: Crop] = [:]
        for b in TownMap.painted { for r in b.rooms {
            out[r.id] = Crop(image: "TownIn-\(b.id)", box: CGRect(x: (r.inside.minX - b.closeUp.minX) / b.closeUp.width, y: (r.inside.minY - b.closeUp.minY) / b.closeUp.height,
                                                                  width: r.inside.width / b.closeUp.width, height: r.inside.height / b.closeUp.height))
        } }
        for (id, x, y, h) in [("music", 164.0, 173.0, 118.0), ("read", 385, 173, 118), ("write", 164, 299, 122), ("make", 385, 299, 122)] {
            out[id] = Crop(image: "TownIn-creative", box: CGRect(x: x / 760, y: y / (760 / 1.5), width: 212 / 760, height: h / (760 / 1.5)))
        }
        return out
    }()

    static func of(title: String, place: String?, context: String?, type: TimelineItem.ItemType) -> String {
        if let place, crops[place] != nil { return place }
        if let hit = words.first(where: { title.range(of: #"\b("# + $0.0 + #")\b"#, options: [.regularExpression, .caseInsensitive]) != nil && crops[$0.1] != nil }) { return hit.1 }
        if context == "work" { return "paper" }
        if context == "personal" { return "office" }
        return type == .event ? "host" : "living"
    }

    static func crop(_ room: String) -> Crop { crops[room] ?? crops["living"]! }
}
