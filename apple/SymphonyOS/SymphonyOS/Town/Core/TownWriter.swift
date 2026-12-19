import Foundation
import SwiftData

/// Where a thing can be put from any list: the only four answers there are.
enum TownWhen: String, CaseIterable, Identifiable {
    case today = "Today", tomorrow = "Tomorrow", week = "This week", later = "Later"
    var id: String { rawValue }
    var icon: String {
        switch self { case .today: "sun.max"; case .tomorrow: "sunrise"; case .week: "calendar"; case .later: "tray" }
    }

    /// Where a thing is now, if it's in one of the four.
    static func of(_ t: SymphonyTask, today: Date = Date()) -> TownWhen? {
        if let on = t.scheduledFor.map(PlanCalendar.day) {
            let day = PlanCalendar.day(today)
            return t.covers(day) ? .today : on == PlanCalendar.addDays(day, 1) ? .tomorrow : nil
        }
        if TownNotes.when(t, today: PlanCalendar.day(today)) == .week { return .week }
        return TownLater.isDecided(t) ? .later : nil
    }
    /// "Wednesday, Jan 6, 10:00 AM": the day and time Symphony understood, to check at a glance.
    static func said(_ date: Date, hasTime: Bool, until last: Date? = nil) -> String {
        let day = date.formatted(.dateTime.weekday(.wide).month(.abbreviated).day())
        if let last { return "\(day) to \(last.formatted(.dateTime.weekday(.wide).month(.abbreviated).day()))" }
        return hasTime ? "\(day), \(date.formatted(date: .omitted, time: .shortened))" : day
    }
    /// "“Put down sand” is already in Later."
    func already(_ title: String) -> String {
        let at = switch self { case .today: "on Today"; case .tomorrow: "on Tomorrow"; case .week: "on This week"; case .later: "in Later" }
        return "“\(title)” is already \(at)."
    }
}

/// The new screens' writes. They go through the app's own writers, so commitments, sharing and
/// syncing follow the same rules as everywhere else.
@MainActor
struct TownWriter {
    let context: ModelContext
    let userId: UUID
    var members: [FamilyMember] = []

    /// The signed-in person's own family member.
    var myself: UUID? { ScopeRule.memberForAuthUser(in: members, authUserId: userId)?.id }

    /// Everyone a thing can be given to, each once (a person who joined can have an older record too).
    var people: [FamilyMember] {
        var seen: Set<String> = []
        return members.sorted { ($0.authUserId == nil ? 1 : 0, $0.displayOrder) < ($1.authUserId == nil ? 1 : 0, $1.displayOrder) }
            .filter { seen.insert($0.name.trimmingCharacters(in: .whitespaces).lowercased()).inserted }
            .sorted { $0.displayOrder < $1.displayOrder }
    }
    /// There's somebody to share with.
    var together: Bool { people.count > 1 }

    /// Nil when nobody in particular is doing it. Undo gives it back to whoever had it.
    func give(_ t: SymphonyTask, to ids: [UUID]) {
        guard TownNotes.doers(t) != ids else { return }
        t.assignedTo = ids.first
        t.assignedToAll = ids.isEmpty ? nil : ids
        t.updatedAt = Date()
        t.syncStatus = .pending
        // Someone else doing it has to be able to see it.
        TaskViewModel(modelContext: context).reconcileScope(t, members: members)
        context.queueSync(table: "tasks", recordId: t.id, type: "update")
        try? context.save()
    }

    private var plan: PlanWriter { PlanWriter(context: context, userId: userId) }

    /// `parse: false` takes the words as they are: no date or time is read out of them (for words
    /// Symphony wrote, such as a kept idea's "Museum · Sun 10:30").
    @discardableResult
    func add(_ words: String, when fallback: TownWhen, place: String?, sharing: String, doer: UUID? = nil, parse: Bool = true, now: Date = Date()) -> SymphonyTask? {
        let text = words.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return nil }
        let said = parse ? CaptureParser.parse(text) : nil
        let t = SymphonyTask(userId: userId, title: said?.title ?? text, context: sharing)
        t.bucket = "inbox"
        t.scope = ScopeRule.scopeForDomain(context: sharing, assignees: [doer], selfMemberId: myself)
        if let doer { t.assignedTo = doer; t.assignedToAll = [doer] }
        if let place { t.place = place; t.placeDirty = true }
        context.insert(t)
        context.queueSync(table: "tasks", recordId: t.id, type: "insert")
        if let said, let date = said.date { plan.move(t, to: .day(date, allDay: !said.hasTime)); t.endsOn = said.endDate; t.endsOnDirty = said.endDate != nil }
        else { put(t, fallback, now: now, fresh: place != nil) }
        try? context.save()
        return t
    }

    @discardableResult
    func put(_ t: SymphonyTask, _ when: TownWhen, now: Date = Date(), fresh: Bool = false) -> PlanWriter.Snapshot? {
        switch when {
        case .today: return plan.move(t, to: .day(now, allDay: true))
        case .tomorrow: return plan.move(t, to: .day(PlanCalendar.addDays(now, 1), allDay: true))
        case .week: return plan.move(t, to: .thisWeek)
        // A new thing hung in a room without a word about when isn't decided yet.
        case .later: return fresh ? nil : plan.move(t, to: .someday)
        }
    }

    func put(_ t: SymphonyTask, on day: Date) { plan.move(t, to: .day(day, allDay: true)) }
    func undo(_ s: PlanWriter.Snapshot) { plan.undo(s) }
    func tick(_ t: SymphonyTask) { TaskViewModel(modelContext: context).toggleComplete(t) }
    func letGo(_ t: SymphonyTask) -> PlanWriter.Snapshot { plan.letGo(t) }

    func share(_ t: SymphonyTask, _ sharing: String) {
        TaskViewModel(modelContext: context).setContext(t, context: sharing, members: members)
    }

    func hang(_ t: SymphonyTask, in place: String?) {
        guard t.place != place else { return }
        t.place = place
        t.placeDirty = true
        t.updatedAt = Date()
        t.syncStatus = .pending
        context.queueSync(table: "tasks", recordId: t.id, type: "update")
        try? context.save()
    }
}
