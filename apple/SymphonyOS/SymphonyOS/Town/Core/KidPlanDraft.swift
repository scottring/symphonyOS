import Foundation

/// A kid's day while a parent changes it by hand (web `KidPlanEdit.tsx`, `kidDay.ts`). A part already
/// marked stays as it was: its minutes are the kid's.
struct KidPlanDraft: Equatable {
    static let worths = [20, 40, 60]
    let kid: LiveKidDay
    let day: String
    let was: LiveKid.Plan?
    var plan: LiveKid.Plan

    init(_ kid: LiveKidDay, day: String) {
        self.kid = kid; self.day = day; was = kid.plan
        plan = kid.plan ?? LiveKid.Plan(blocks: [], tomorrow: "", earnsFor: day)
    }

    var dirty: Bool { plan.blocks.sorted { $0.id < $1.id } != (was?.blocks ?? []).sorted { $0.id < $1.id } }
    func marked(_ id: String) -> Int? { was?.marks[id] }
    /// The newest day before this one that had a plan.
    var before: (day: String, plan: LiveKid.Plan)? { kid.near.filter { $0.key < day && !$0.value.blocks.isEmpty }.max { $0.key < $1.key }.map { ($0.key, $0.value) } }

    static func newId() -> String { "b" + UUID().uuidString.lowercased().filter { $0 != "-" }.prefix(14) }
    private static func next(_ ymd: String) -> String { LiveChange.moment(ymd, nil).map { PlanCalendar.ymd(PlanCalendar.addDays($0, 1)) } ?? ymd }

    enum Shape { case before, home, evening }
    /// `now` nil: the plan is for another day. Part-way through today it leaves out what is over.
    mutating func begin(_ shape: Shape, now: Date?) {
        func part(_ start: String, _ what: String, _ goal: String, _ earns: Bool = true) -> LiveKid.Part { .init(id: Self.newId(), start: start, what: what, goal: goal, earns: earns) }
        let clock = now.map { let c = PlanCalendar.calendar.dateComponents([.hour, .minute], from: $0); return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0) }
        switch shape {
        case .before:
            guard let last = before else { return }
            plan.blocks = last.plan.blocks.map { var b = $0; b.id = Self.newId(); return b }
            plan.earnsFor = last.plan.earnsFor == last.day ? day : Self.next(day)
        case .home:
            let all = [part("09:00", "Outside time", "I come in when it’s time."), part("10:00", "Make or build something", "I pick a project and put it away after."),
                       part("11:00", "My choice, no screens", "I find something to do."), part("12:00", "Lunch", "I use my regular voice and clear my place."),
                       part("13:00", "Reading", "I pick a book and read."), part("14:00", "Outside time", "I come in when it’s time."),
                       part("15:00", "My choice, no screens", "I find something to do."), part("16:00", "Help and tidy up", "I do my part."), part("17:00", "Screen time", "I use the minutes I earned.", false)]
            let left = clock.map { c in all.filter { String($0.start.prefix(2)) >= String(c.prefix(2)) } } ?? all
            plan.blocks = left.isEmpty ? all : left
            plan.earnsFor = day
        case .evening:
            let home = clock.map { max($0, "16:30") } ?? "16:30"
            plan.blocks = [part(home, "Snack and quiet time", "I can just be home.", false)]
                + [part("17:00", "Play outside", "When it’s time to stop, I finish and come in."), part("18:00", "Dinner", "I use my regular voice and clear my place."),
                   part("19:00", "Game or book, then pajamas", "I pick something calm and get ready for bed."), part("20:00", "Bed", "", false)].filter { $0.start > home }
            plan.earnsFor = Self.next(day)
        }
    }

    /// A new part an hour after the last; its id.
    mutating func add() -> String {
        let taken = Set(plan.blocks.map(\.start))
        var h = min(23, (Int(plan.blocks.map(\.start).max()?.prefix(2) ?? "08") ?? 8) + 1)
        func at(_ h: Int) -> String { String(format: "%02d:00", h) }
        while h > 0 && taken.contains(at(h)) { h -= 1 }
        let b = LiveKid.Part(id: Self.newId(), start: at(h), what: "", goal: "", earns: true)
        plan.blocks.append(b)
        return b.id
    }

    /// As it is kept: trimmed, and no reward on a part that can't earn one.
    var tidy: LiveKid.Plan {
        var p = plan
        p.blocks = plan.blocks.map { b in
            guard marked(b.id) == nil else { return b }
            var b = b
            b.what = b.what.trimmingCharacters(in: .whitespacesAndNewlines); b.goal = b.goal.trimmingCharacters(in: .whitespacesAndNewlines)
            let prize = b.prize?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            b.prize = b.earns && !prize.isEmpty ? prize : nil
            b.worth = b.earns && b.worth != 20 ? b.worth : nil
            return b
        }.sorted { $0.start < $1.start }
        return p
    }
    /// What is wrong, and where.
    var problem: (words: String, at: String?)? {
        let b = tidy.blocks
        if b.isEmpty { return ("Add at least one part to the day.", nil) }
        if let bad = b.first(where: { $0.what.isEmpty }) { return ("Say what happens in every part.", bad.id) }
        if let twice = zip(b, b.dropFirst()).first(where: { $0.start == $1.start }) { return ("Two parts start at the same time.", twice.1.id) }
        return nil
    }
}
