import Foundation

/// What the town has to show one person: their open things to do, when each one matters, and which
/// rooms have their light on. Pure, so the rules can be tested without a screen.
struct TownNotes {
    enum When: Int, Comparable {
        case today, week, later, none
        static func < (a: When, b: When) -> Bool { a.rawValue < b.rawValue }
    }

    struct Note: Identifiable {
        let task: SymphonyTask
        let when: When
        let late: Bool
        var id: UUID { task.id }
        var place: String? { task.place }
    }

    /// Open things, most pressing first.
    let notes: [Note]
    let today: Date

    /// `me` is the signed-in person's own family member. A thing given to somebody else is theirs;
    /// one given to nobody is everyone's.
    /// `who` narrows it to one person's things, or to things nobody has been given.
    init(tasks: [SymphonyTask], me: UUID?, domain: String? = nil, who: TownWho = .usual, today: Date = Date()) {
        let day = PlanCalendar.day(today)
        self.today = day
        notes = tasks
            .filter { Self.isOpen($0) && who.shows(Self.doers($0), me: me) && (domain == nil || $0.context == domain) }
            .map { task in
                let when = Self.when(task, today: day)
                return Note(task: task, when: when, late: task.lastDay.map { $0 < day } ?? false)
            }
            .sorted(by: Self.before)
    }

    static func isOpen(_ t: SymphonyTask) -> Bool {
        !t.completed && t.dismissedAt == nil && t.parentTaskId == nil && t.category != "paper"
    }

    static func isMine(_ t: SymphonyTask, me: UUID?) -> Bool {
        guard let me else { return true }
        let who = doers(t)
        return who.isEmpty || who.contains(me)
    }

    /// Who it was given to; nobody means everyone who sees it.
    static func doers(_ t: SymphonyTask) -> [UUID] {
        t.assignedToAll?.isEmpty == false ? t.assignedToAll! : (t.assignedTo.map { [$0] } ?? [])
    }

    /// Open things somebody else is doing, by person, so what you hand over stays in sight.
    /// Narrowed to one person, there are no other people's things to show.
    static func withOthers(_ tasks: [SymphonyTask], me: UUID?, domain: String? = nil, who: TownWho = .usual, people: [FamilyMember]) -> [(person: FamilyMember, rows: [SymphonyTask])] {
        guard me != nil, who == .usual else { return [] }
        let theirs = tasks.filter { isOpen($0) && !isMine($0, me: me) && (domain == nil || $0.context == domain) }
            .sorted { ($0.scheduledFor ?? .distantFuture, $1.createdAt) < ($1.scheduledFor ?? .distantFuture, $0.createdAt) }
        return people.filter { $0.id != me }.compactMap { p in
            let rows = theirs.filter { doers($0).contains(p.id) }
            return rows.isEmpty ? nil : (p, rows)
        }
    }

    /// Today: due or planned by now. A slip of more than a week waits under This week, so old ones
    /// don't keep every light on (the same rule as the map on the Mac).
    static func when(_ t: SymphonyTask, today: Date) -> When {
        if let on = t.scheduledFor {
            if t.covers(today) { return .today }
            // Past: counted from its last day (a range still under way is today's, above).
            let from = PlanCalendar.day(on) > today ? PlanCalendar.day(on) : (t.lastDay ?? on)
            let days = PlanCalendar.calendar.dateComponents([.day], from: today, to: PlanCalendar.day(from)).day ?? 0
            if days <= 0 { return days >= -7 ? .today : .week }
            return days <= 7 ? .week : .later
        }
        if t.bucket == "week", isOnWeek(t, PlanCalendar.weekStart(today), current: true) { return .week }
        return .none
    }

    /// On that week's list. An old row with no week of its own is this week's, as the website reads it.
    static func isOnWeek(_ t: SymphonyTask, _ start: Date, current: Bool) -> Bool {
        guard let ws = t.weekStart else { return current }
        return PlanCalendar.weekStart(ws) == start
    }

    private static func before(_ a: Note, _ b: Note) -> Bool {
        if a.when != b.when { return a.when < b.when }
        if a.late != b.late { return !a.late }
        switch (a.task.scheduledFor, b.task.scheduledFor) {
        case let (x?, y?) where x != y: return x < y
        case (_?, nil): return true
        case (nil, _?): return false
        default: return a.task.createdAt < b.task.createdAt
        }
    }

    func hot(week: Bool) -> [Note] { notes.filter { $0.when == .today || (week && $0.when == .week) } }
    func litRooms(week: Bool) -> Set<String> { Set(hot(week: week).compactMap(\.place)) }
    func inside(_ building: String) -> [Note] { notes.filter { TownMap.building(of: $0.place)?.id == building } }
    func inside(room: String) -> [Note] { notes.filter { $0.place == room } }
    /// The same things, with each building's together: one trip, or one sitting, at a time.
    static func byTrip<T>(_ rows: [T], place: (T) -> String?) -> [T] {
        var order: [String] = []
        let keyed = rows.map { r -> (String, T) in
            let b = TownMap.building(of: place(r))?.id ?? ""
            if !order.contains(b) { order.append(b) }
            return (b, r)
        }
        return order.flatMap { b in keyed.filter { $0.0 == b }.map(\.1) }
    }

    /// What hangs in one place, under the same headings as everywhere else.
    static func grouped(_ here: [Note]) -> [(name: String, rows: [Note])] {
        let undated = here.filter { $0.when == .none }
        return [("Today", here.filter { $0.when == .today }), ("Next 7 days", here.filter { $0.when == .week }),
                ("On a date", here.filter { $0.when == .later }),
                (TownLater.undecidedName, undated.filter { !TownLater.isDecided($0.task) }),
                ("Later", undated.filter { TownLater.isDecided($0.task) })]
    }
    var homeless: [Note] { notes.filter { TownMap.room($0.place) == nil } }

    /// "Six places need you today".
    func headline(week: Bool) -> String {
        let n = Set(hot(week: week).compactMap { TownMap.building(of: $0.place)?.id }).count
        let span = week ? "in the next 7 days" : "today"
        let words = ["Nothing needs", "One place needs", "Two places need", "Three places need", "Four places need",
                     "Five places need", "Six places need", "Seven places need", "All eight places need"]
        return "\(words[min(n, 8)]) you \(span)"
    }
}

/// The one Later list: everything open with no day in the next week and not on this week's list.
/// What used to sit on Month, Season and Someday is all here.
enum TownLater {
    struct Sections {
        /// Nobody has said when: just written down, or left over from an old month, season or week.
        var undecided: [SymphonyTask] = []
        var dated: [SymphonyTask] = []
        /// Put in Later on purpose.
        var rest: [SymphonyTask] = []
        var count: Int { undecided.count + dated.count + rest.count }
    }

    static let undecidedName = "Not decided yet"

    /// The same list by where things are: each building that has any (Home first, then the fullest),
    /// room by room, and what has no place yet.
    struct Place: Identifiable {
        let building: TownMap.Building
        let rooms: [(room: TownMap.Room, rows: [SymphonyTask])]
        var id: String { building.id }
        var count: Int { rooms.reduce(0) { $0 + $1.rows.count } }
    }
    static func byPlace(_ list: Sections) -> (places: [Place], nowhere: [SymphonyTask]) {
        let all = list.dated + list.undecided + list.rest
        let by = Dictionary(grouping: all) { TownMap.room($0.place)?.id ?? "" }
        let places = TownMap.buildings.map { b in Place(building: b, rooms: b.rooms.compactMap { r in by[r.id].map { (r, $0) } }) }
            .filter { $0.count > 0 }
            .sorted { ($0.id == "home" ? 0 : 1, -$0.count, $0.building.name) < ($1.id == "home" ? 0 : 1, -$1.count, $1.building.name) }
        return (places, by[""] ?? [])
    }

    /// Of a thing with no day: was it put in Later, or has nobody said yet?
    static func isDecided(_ t: SymphonyTask) -> Bool { t.bucket == "someday" }

    static func build(_ tasks: [SymphonyTask], me: UUID?, domain: String? = nil, who: TownWho = .usual, search: String = "",
                      today: Date = Date()) -> Sections {
        var out = Sections()
        let needle = search.trimmingCharacters(in: .whitespaces)
        for n in TownNotes(tasks: tasks, me: me, domain: domain, who: who, today: today).notes where n.when == .later || n.when == .none {
            if !needle.isEmpty, !n.task.title.localizedCaseInsensitiveContains(needle) { continue }
            if n.when == .later { out.dated.append(n.task) }
            else if isDecided(n.task) { out.rest.append(n.task) }
            else { out.undecided.append(n.task) }
        }
        out.undecided.sort { $0.createdAt > $1.createdAt }
        return out
    }
}

/// Who sees a new thing. Shown beside the words before it is saved, so nothing is shared by surprise.
enum TownSharing {
    static func suggested(for place: String?) -> String {
        let b = TownMap.building(of: place)
        // A building with a new name could be about anything, so it starts out private.
        if let b, b.id != "stacks", TownMap.isRenamed(b) { return "personal" }
        switch b?.id {
        case "stacks": return "work"
        case "home" where place != "bed": return "family"
        case "school": return "family"
        default: return "personal"
        }
    }
    static func name(_ context: String?) -> String {
        switch context { case "family": "Family"; case "work": "Work"; default: "Just me" }
    }
    static func icon(_ context: String?) -> String {
        switch context { case "family": "house"; case "work": "briefcase"; default: "lock" }
    }
}

/// Whose things the lists show (the people filter of the old screens). Kept on this device as a
/// name, since one person can have two old records: "" is the usual, "nobody" is things nobody has.
enum TownWho: Equatable {
    /// Your things and everyone's, with what other people are doing set apart.
    case usual
    /// Only things given to this person (any of their records).
    case only(Set<UUID>)
    /// Only things nobody has been given.
    case nobody

    static let key = "town.whose"
    static let nobodyKey = "nobody"

    static func norm(_ name: String) -> String { name.trimmingCharacters(in: .whitespaces).lowercased() }

    static func from(_ kept: String, members: [FamilyMember]) -> TownWho {
        if kept.isEmpty { return .usual }
        if kept == nobodyKey { return .nobody }
        let ids = Set(members.filter { norm($0.name) == kept }.map(\.id))
        return ids.isEmpty ? .usual : .only(ids)
    }

    func shows(_ doers: [UUID], me: UUID?) -> Bool {
        switch self {
        case .usual:
            guard let me else { return true }
            return doers.isEmpty || doers.contains(me)
        case .only(let ids): return doers.contains { ids.contains($0) }
        case .nobody: return doers.isEmpty
        }
    }
}
