import Foundation

/// A trip: a dated thing hung in Trains or Flights, with what going away brings with it. Its own steps
/// are its legs (the ones with a time: "Train 176 to New York Moynihan, Thu 4:08pm") and the parts of
/// going (where to eat, people to see, packing). Pure, so the rules can be tested without a screen.
struct Trip: Identifiable {
    let task: SymphonyTask
    /// Steps with a time on a day: the journeys, in order.
    let legs: [SymphonyTask]
    /// Every other step, open or done.
    let steps: [SymphonyTask]
    let first: Date
    let last: Date
    var id: UUID { task.id }
    var flies: Bool { task.place == "fly" }
}

enum Trips {
    /// The rooms a trip hangs in.
    static let rooms: Set<String> = ["trains", "fly"]

    /// Trips not yet over, soonest first. `room` narrows them to Trains or Flights.
    static func build(_ all: [SymphonyTask], room: String? = nil, today: Date = Date()) -> [Trip] {
        let day = PlanCalendar.day(today)
        let kids = Dictionary(grouping: all.filter { $0.parentTaskId != nil && $0.dismissedAt == nil }, by: { $0.parentTaskId! })
        return all
            .filter { t in
                guard let p = t.place, rooms.contains(p), room == nil || p == room, TownNotes.isOpen(t),
                      let last = t.lastDay else { return false }
                return last >= day
            }
            .map { t in
                let mine = kids[t.id] ?? []
                let legs = mine.filter(isLeg).sorted { $0.scheduledFor! < $1.scheduledFor! }
                return Trip(task: t, legs: legs, steps: mine.filter { !isLeg($0) }.sorted { $0.createdAt < $1.createdAt },
                            first: PlanCalendar.day(t.scheduledFor!), last: t.lastDay!)
            }
            .sorted { $0.first < $1.first }
    }

    /// A journey: a step with an hour on its day.
    static func isLeg(_ t: SymphonyTask) -> Bool { t.scheduledFor != nil && !t.isAllDay }

    // MARK: The board

    struct Row: Identifiable, Equatable {
        let id: String
        /// "THU 24"
        let day: String
        /// "16:08", or blank when no time is known yet.
        let time: String
        /// "176", the train or flight, when the step names one.
        let number: String
        /// "NEW YORK MOYNIHAN"
        let to: String
        /// "IN 6 DAYS", "TOMORROW", "TODAY", "RETURN".
        let status: String
        let soon: Bool
    }

    /// One line a journey: each leg, or the going and the coming back when no legs are written down.
    static func board(_ trips: [Trip], now: Date = Date()) -> [Row] {
        trips.flatMap { trip -> [Row] in
            if !trip.legs.isEmpty {
                return trip.legs.filter { !$0.completed }.enumerated().map { i, leg in
                    let at = leg.scheduledFor!
                    let back = i > 0 && PlanCalendar.day(at) == trip.last && trip.last > trip.first
                    return Row(id: leg.id.uuidString, day: dayLabel(at), time: clock(at), number: number(in: leg.title) ?? "",
                               to: destination(leg.title).uppercased(), status: back ? "RETURN" : status(at, now: now),
                               soon: !back && PlanCalendar.day(at) <= PlanCalendar.addDays(PlanCalendar.day(now), 1))
                }
            }
            let start = trip.task.scheduledFor!
            var rows = [Row(id: trip.id.uuidString, day: dayLabel(start), time: trip.task.isAllDay ? "" : clock(start),
                            number: number(in: trip.task.title) ?? "", to: destination(trip.task.title).uppercased(),
                            status: trip.first <= PlanCalendar.day(now) ? "AWAY" : status(start, now: now),
                            soon: trip.first <= PlanCalendar.addDays(PlanCalendar.day(now), 1))]
            if trip.last > trip.first {
                rows.append(Row(id: trip.id.uuidString + "-back", day: dayLabel(trip.last), time: "", number: "",
                                to: "HOME", status: "RETURN", soon: false))
            }
            return rows
        }
    }

    /// "Train 176 to New York Moynihan" → "New York Moynihan"; "Family trip to NYC" → "NYC".
    static func destination(_ title: String) -> String {
        let t = title.trimmingCharacters(in: .whitespaces)
        if let r = t.range(of: #"\b(to|for)\s+"#, options: [.regularExpression, .caseInsensitive, .backwards]) {
            let rest = t[r.upperBound...].trimmingCharacters(in: .whitespaces)
            // "... to New York on Thursday" keeps only the place.
            let place = rest.replacingOccurrences(of: #"\s+(on|at|from|,).*$"#, with: "", options: .regularExpression)
            if !place.isEmpty { return place }
        }
        return t
    }

    /// "Train 176", "Flight WN 1717", "Amtrak 87" → the number on the ticket.
    static func number(in title: String) -> String? {
        let pattern = #"\b(?:[Tt]rain|[Ff]light|[Aa]mtrak|[Aa]cela|[Bb]us)\s+(?:#\s*)?([A-Z0-9]{2}\s?\d{1,4}|\d{1,4})\b"#
        guard let re = try? NSRegularExpression(pattern: pattern),
              let m = re.firstMatch(in: title, range: NSRange(title.startIndex..., in: title)),
              let r = Range(m.range(at: 1), in: title) else { return nil }
        return String(title[r]).uppercased()
    }

    static func status(_ at: Date, now: Date) -> String {
        let days = PlanCalendar.calendar.dateComponents([.day], from: PlanCalendar.day(now), to: PlanCalendar.day(at)).day ?? 0
        switch days {
        case ..<0: return "GONE"
        case 0: return at > now ? "TODAY" : "DEPARTED"
        case 1: return "TOMORROW"
        default: return "IN \(days) DAYS"
        }
    }

    private static func dayLabel(_ d: Date) -> String {
        let f = DateFormatter(); f.calendar = PlanCalendar.calendar; f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "EEE d"
        return f.string(from: d).uppercased()
    }

    private static func clock(_ d: Date) -> String {
        let c = PlanCalendar.calendar.dateComponents([.hour, .minute], from: d)
        return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
    }

    // MARK: What going away brings with it

    /// The parts of any trip. Each has a room in the town, so a new step hangs where it belongs.
    enum Part: String, CaseIterable, Identifiable {
        case there, stay, eat, todo, people, before, away, packing
        var id: String { rawValue }

        var title: String {
            switch self {
            case .there: "Getting there"
            case .stay: "Where you're staying"
            case .eat: "Where to eat"
            case .todo: "What to do"
            case .people: "People to see"
            case .before: "Before you go"
            case .away: "While you're away"
            case .packing: "Packing"
            }
        }

        var icon: String {
            switch self {
            case .there: "tram"; case .stay: "bed.double"; case .eat: "fork.knife"; case .todo: "map"
            case .people: "person.2"; case .before: "checklist"; case .away: "house"; case .packing: "suitcase"
            }
        }

        /// What the add line says before anything is typed.
        var prompt: String {
            switch self {
            case .there: "Train 176 to New York, Thu 4:08pm"
            case .stay: "The hotel, or whose house"
            case .eat: "A place to eat"
            case .todo: "Something to do there"
            case .people: "Someone to see"
            case .before: "Something to do before you go"
            case .away: ""
            case .packing: "Something to pack"
            }
        }

        /// The room a new step of this part hangs in. Nil: the trip's own room.
        var room: String? {
            switch self {
            case .eat: "eat"; case .todo: "out"; case .people: "fam"; case .packing: "pack"
            case .there, .stay, .before, .away: nil
            }
        }
    }

    /// Which part a step belongs to: by its room, a leg by its hour, a stay by its words.
    static func part(of step: SymphonyTask) -> Part {
        if isLeg(step) { return .there }
        switch step.place {
        case "eat": return .eat
        case "out", "music": return .todo
        case "fam", "pals", "host": return .people
        case "pack": return .packing
        default: break
        }
        if step.title.range(of: #"(?i)\b(stay|staying|hotel|airbnb|inn|motel|check[ -]?in|check[ -]?out)\b"#, options: .regularExpression) != nil { return .stay }
        return .before
    }

    /// Everything else on the days you're away: a thing at home on the 26th can't be done from New York.
    /// Only what has a day of its own counts; the trip's own steps and other trips don't.
    static func whileAway(_ trip: Trip, among all: [SymphonyTask]) -> [SymphonyTask] {
        all.filter { t in
            guard TownNotes.isOpen(t), t.id != trip.id, !(t.place.map(rooms.contains) ?? false),
                  t.category != "event", let on = t.scheduledFor.map(PlanCalendar.day) else { return false }
            return on >= trip.first && on <= trip.last
        }
        .sorted { $0.scheduledFor! < $1.scheduledFor! }
    }

    /// The day before you leave: where a thing on a day you're away can go instead.
    static func dayBefore(_ trip: Trip) -> Date { PlanCalendar.addDays(trip.first, -1) }

    /// Settled: done, booked or written down. Planned: ideas for while you're there. Needs you: something
    /// to do before you go, or a clash at home.
    enum State: Equatable { case settled, planned, needsYou, empty }

    static func state(_ part: Part, _ trip: Trip, steps: [SymphonyTask], away: [SymphonyTask]) -> State {
        if part == .away { return away.isEmpty ? .settled : .needsYou }
        if part == .stay, let at = trip.task.location, !at.trimmingCharacters(in: .whitespaces).isEmpty, steps.allSatisfy(\.completed) { return .settled }
        if steps.isEmpty { return .empty }
        let open = steps.filter { !$0.completed }
        if open.isEmpty { return .settled }
        switch part {
        // A journey with its hour written down is booked.
        case .there: return open.allSatisfy(isLeg) ? .settled : .needsYou
        case .eat, .todo, .people, .stay: return .planned
        case .before, .packing, .away: return .needsYou
        }
    }

    /// The steps of one part, the legs included under Getting there.
    static func steps(_ part: Part, _ trip: Trip) -> [SymphonyTask] {
        part == .there ? trip.legs + trip.steps.filter { self.part(of: $0) == .there } : trip.steps.filter { self.part(of: $0) == part }
    }
}
