import Foundation
import SwiftData

/// Placement writes, mirroring the web's payloads (lib/placement/intentions.ts,
/// lib/planning/planActions.ts, components/schedule/InboxView.tsx). Every
/// write lands locally first and queues its push; database triggers keep the
/// `tasks` placement cache in step with `task_commitments`.
///
/// Rules carried over from the web:
/// • Moving DOWN (week → a day) keeps the higher commitments.
/// • Nothing moves an item from one list above the week onto another
///   (paper-style horizons, 2026-11-04): no bring-down, no copy.
/// • Someday from Inbox triage removes every open commitment; Someday in a
///   look back ends only that period's commitment.
/// • "Chosen for today" is my own `task_focus` row, never the shared column.
/// • A routine occurrence is chosen on its instance; the rule never changes.
struct PlanWriter {
    let context: ModelContext
    let userId: UUID

    // MARK: Undo

    /// What a move changed, so Undo can put it back exactly.
    struct Snapshot {
        struct TaskState {
            let id: UUID
            let bucket: String?
            let scheduledFor: Date?
            let isAllDay: Bool
            let isSomeday: Bool
            let weekStart: Date?
            let monthStart: Date?
            let seasonStart: Date?
            let weekendStart: Date?
            let deferCount: Int
            let context: String?
            let scope: String?
            var dismissedAt: Date? = nil
            var sortOrder: Int? = nil
            var endsOn: Date? = nil
        }
        var tasks: [TaskState] = []
        var createdCommitments: [UUID] = []
        /// (id, previous status, previous endedAt, previous carriedTo)
        var changedCommitments: [(UUID, String, Date?, Date?)] = []
        var createdFocus: [UUID] = []

        mutating func merge(_ other: Snapshot) {
            tasks += other.tasks
            createdCommitments += other.createdCommitments
            changedCommitments += other.changedCommitments
            createdFocus += other.createdFocus
        }
    }

    private func capture(_ t: SymphonyTask) -> Snapshot.TaskState {
        .init(id: t.id, bucket: t.bucket, scheduledFor: t.scheduledFor, isAllDay: t.isAllDay,
              isSomeday: t.isSomeday, weekStart: t.weekStart, monthStart: t.monthStart,
              seasonStart: t.seasonStart, weekendStart: t.weekendStart, deferCount: t.deferCount,
              context: t.context, scope: t.scope, dismissedAt: t.dismissedAt, sortOrder: t.sortOrder,
              endsOn: t.endsOn)
    }

    // MARK: Destinations

    enum Destination: Equatable {
        case today
        case day(Date, allDay: Bool)
        case thisWeek
        case someday

        /// Web `needsDomain`: every destination here places the task, so an
        /// unclassified task (not a step) must get a life area first.
        var needsLifeArea: Bool { true }
    }

    /// Does this task need a life area before it can be placed?
    static func needsLifeArea(_ task: SymphonyTask) -> Bool {
        task.context == nil && task.parentTaskId == nil
    }

    /// Move a task (Inbox triage, unfinished review). `lifeArea` rides in the
    /// same write. Returns what changed, for Undo.
    @discardableResult
    func move(_ task: SymphonyTask, to destination: Destination, lifeArea: String? = nil,
              members: [FamilyMember] = []) -> Snapshot {
        var snap = Snapshot(tasks: [capture(task)])
        if let lifeArea, task.context == nil {
            task.context = lifeArea
            TaskViewModel(modelContext: context).reconcileScope(task, members: members)
        }
        if destination != .someday { revive(task) }
        switch destination {
        case .today:
            let day = PlanCalendar.day(Date())
            placeOnDay(task, day: day, allDay: true)
            task.deferCount += 1
            snap.createdFocus += focus(task, on: day)
        case .day(let date, let allDay):
            let day = PlanCalendar.day(date)
            placeOnDay(task, day: allDay ? day : date, allDay: allDay)
            if PlanCalendar.calendar.isDateInToday(day) { snap.createdFocus += focus(task, on: day) }
        case .thisWeek:
            let ws = PlanCalendar.weekStart(Date())
            task.bucket = "week"
            task.scheduledFor = nil
            task.endsOn = nil
            task.isAllDay = false
            task.isSomeday = false
            task.weekStart = ws
            task.weekendStart = nil
            task.placementDirty = true
            task.deferCount += 1
            snap.merge(ensureCommitment(task, level: "week", periodStart: ws))
        case .someday:
            snap.merge(removeOpenCommitments(task))
            task.bucket = "someday"
            task.scheduledFor = nil
            task.endsOn = nil
            task.isAllDay = false
            task.isSomeday = true
        }
        touch(task)
        save()
        return snap
    }

    /// Plan a week task into a day from the chooser. No commitment changes:
    /// its week stays open (moving down keeps the higher commitments).
    /// `focusToday: false` (the walk) dates it today without choosing it.
    @discardableResult
    func planTask(_ task: SymphonyTask, on date: Date, focusToday: Bool = true) -> Snapshot {
        var snap = Snapshot(tasks: [capture(task)])
        revive(task)
        let day = PlanCalendar.day(date)
        placeOnDay(task, day: day, allDay: true)
        if focusToday, PlanCalendar.calendar.isDateInToday(day) { snap.createdFocus += focus(task, on: day) }
        touch(task)
        save()
        return snap
    }

    /// "No day" on the week's list (2026-11-07): the task loses its day and
    /// keeps its week, with an open week commitment for that week.
    @discardableResult
    func clearDay(_ task: SymphonyTask) -> Snapshot {
        clearDay(task, weekStart: PlanCalendar.weekStart(task.scheduledFor ?? Date()))
    }

    /// The same, onto the week starting `weekStart` (the light pages: the page's own week, read
    /// from their periods, never the wall clock). Like the one above, it counts no deferral.
    @discardableResult
    func clearDay(_ task: SymphonyTask, weekStart ws: Date) -> Snapshot {
        var snap = Snapshot(tasks: [capture(task)])
        task.bucket = "week"
        task.scheduledFor = nil
        task.endsOn = nil
        task.isAllDay = false
        task.isSomeday = false
        task.weekStart = ws
        task.placementDirty = true
        snap.merge(ensureCommitment(task, level: "week", periodStart: ws))
        touch(task)
        save()
        return snap
    }

    /// Order the Week's list (Scott, 2026-11-08): put `task` in the gap at
    /// `toIndex` of `ordered` (0 is above the first line, `count` below the
    /// last), as read before the move. The web's `reorderTasksToIndex`:
    /// usually one write, a midpoint between the new neighbours; the whole
    /// list laid out again only when a neighbour has no order or the gap is
    /// spent. Empty snapshot when nothing moves.
    @discardableResult
    func reorder(_ task: SymphonyTask, in ordered: [SymphonyTask], toIndex: Int) -> Snapshot {
        var snap = Snapshot()
        for (t, order) in Self.orderWrites(ordered.map { ($0.id, $0.sortOrder) }, moving: task.id, toIndex: toIndex) {
            guard let row = ordered.first(where: { $0.id == t }) else { continue }
            snap.tasks.append(capture(row))
            row.sortOrder = order
            row.sortOrderDirty = true
            touch(row)
        }
        save()
        return snap
    }

    static let sortOrderGap = 1000

    /// The writes a move makes: (id, new order) pairs. Pure, for tests.
    static func orderWrites(_ list: [(UUID, Int?)], moving id: UUID, toIndex: Int) -> [(UUID, Int)] {
        guard let from = list.firstIndex(where: { $0.0 == id }) else { return [] }
        let to = max(0, min(toIndex, list.count))
        if to == from || to == from + 1 { return [] }
        var moved = list
        let item = moved.remove(at: from)
        moved.insert(item, at: to > from ? to - 1 : to)
        let pos = moved.firstIndex { $0.0 == id }!
        let before = pos > 0 ? moved[pos - 1] : nil
        let after = pos < moved.count - 1 ? moved[pos + 1] : nil
        let renormalise = moved.enumerated().map { ($0.element.0, $0.offset * sortOrderGap) }
        if (before != nil && before!.1 == nil) || (after != nil && after!.1 == nil) { return renormalise }
        switch (before?.1, after?.1) {
        case (nil, nil): return renormalise
        case (nil, let a?): return [(id, a - sortOrderGap)]
        case (let b?, nil): return [(id, b + sortOrderGap)]
        case let (b?, a?):
            if a - b <= 1 { return renormalise }
            return [(id, Int((Double(b + a) / 2).rounded(.down)))]
        }
    }

    /// The write line on a period's sheet ("Write a November goal", "Write a
    /// task for this week"): a plain item on this period only, in its own
    /// words, with one open commitment and tied to nothing (no goal_task_id,
    /// no source). Paper-style horizons, 2026-11-04: an item above the week
    /// belongs to one period, and nothing is copied or brought down from the
    /// sheet above. `lifeArea` is the page's lens (nil under All).
    @discardableResult
    func createPeriodTask(title: String, level: String, periodStart: Date, context lifeArea: String? = nil,
                          id: UUID = UUID()) -> SymphonyTask {
        let start = PlanCalendar.day(periodStart)
        let t = SymphonyTask(id: id, userId: userId, title: title, context: lifeArea)
        t.bucket = PlanSnapshot.bucket(for: level)
        switch level {
        case "week": t.weekStart = start
        case "month": t.monthStart = start
        default: t.seasonStart = start
        }
        // Everything rides the INSERT, stamps included.
        t.placementDirty = true
        // RLS shares on scope; derive it from the life area, as a goal's is.
        t.scope = ScopeRule.scopeForDomain(context: lifeArea, assignees: [], selfMemberId: nil)
        context.insert(t)
        context.queueSync(table: "tasks", recordId: t.id, type: "insert")
        _ = ensureCommitment(t, level: level, periodStart: start)
        save()
        return t
    }

    /// Any placement brings a task that was let go back (as the web): placing
    /// it is changing your mind. School papers keep their "Not ours"
    /// (`dismissed_at` means something else for them). The snapshot taken
    /// before it keeps the old value, so Undo lets it go again.
    private func revive(_ task: SymphonyTask) { task.bringBackIfLetGo() }

    private func placeOnDay(_ task: SymphonyTask, day: Date, allDay: Bool) {
        task.bucket = "timed"
        // A range keeps its length: a trip moved a day later ends a day later.
        let end = task.endsOn
        if let end, let was = task.scheduledFor {
            let shift = PlanCalendar.calendar.dateComponents([.day], from: PlanCalendar.day(was), to: PlanCalendar.day(day)).day ?? 0
            task.endsOn = PlanCalendar.addDays(PlanCalendar.day(end), shift)
        } else { task.endsOn = nil }
        if task.endsOn != end { task.endsOnDirty = true }
        task.scheduledFor = day
        task.isAllDay = allDay
        task.isSomeday = false
        // tasks_align_week_to_day sets this server-side too; set it locally so
        // the phone's own week views agree before the round trip.
        task.weekStart = PlanCalendar.weekStart(day)
    }

    // MARK: Undo

    func undo(_ snap: Snapshot) {
        let tasks = (try? context.fetch(FetchDescriptor<SymphonyTask>())) ?? []
        for state in snap.tasks {
            guard let t = tasks.first(where: { $0.id == state.id }) else { continue }
            t.bucket = state.bucket
            t.scheduledFor = state.scheduledFor
            if t.endsOn != state.endsOn { t.endsOn = state.endsOn; t.endsOnDirty = true }
            t.isAllDay = state.isAllDay
            t.isSomeday = state.isSomeday
            t.weekStart = state.weekStart
            t.monthStart = state.monthStart
            t.seasonStart = state.seasonStart
            t.weekendStart = state.weekendStart
            t.deferCount = state.deferCount
            if t.dismissedAt != state.dismissedAt {
                t.dismissedAt = state.dismissedAt
                t.dismissedAtDirty = true
            }
            if t.sortOrder != state.sortOrder {
                t.sortOrder = state.sortOrder
                t.sortOrderDirty = true
            }
            if t.context != state.context {
                t.context = state.context
                t.scope = state.scope
                t.scopeDirty = true
            }
            t.placementDirty = true
            touch(t)
        }
        let commitments = (try? context.fetch(FetchDescriptor<TaskCommitment>())) ?? []
        let now = Date()
        let queued = (try? context.fetch(FetchDescriptor<PendingChange>())) ?? []
        for id in snap.createdCommitments {
            guard let c = commitments.first(where: { $0.id == id }) else { continue }
            if let insert = queued.first(where: { $0.tableName == "task_commitments" && $0.recordId == id && $0.changeType == "insert" }) {
                // Never reached the server: take it back entirely.
                context.delete(insert)
                context.delete(c)
            } else {
                c.status = "removed"
                c.endedAt = now
                queueCommitment(c)
            }
        }
        for (id, status, ended, carried) in snap.changedCommitments {
            guard let c = commitments.first(where: { $0.id == id }) else { continue }
            c.status = status
            c.endedAt = ended
            c.carriedTo = carried
            queueCommitment(c)
        }
        let focusRows = (try? context.fetch(FetchDescriptor<TaskFocus>())) ?? []
        for id in snap.createdFocus {
            guard let f = focusRows.first(where: { $0.id == id }) else { continue }
            unfocus(f)
        }
        save()
    }

    // MARK: Routines

    /// Choose a routine occurrence for `date` (web: `update {planned_on}` on
    /// the day's instance — chooseRoutine, the All Day choice). For a flexible
    /// weekly routine that `planned_on` alone is its home for the week
    /// (placedInWeek counts it); no time is invented. The phone used to write
    /// a noon `deferred_to` here, which the web drew as a 12:00 PM item. The
    /// repeating rule itself is never touched.
    func chooseRoutine(_ routine: Routine, on date: Date, flexible: Bool) {
        let day = PlanCalendar.day(date)
        let i = instance(for: routine, on: day)
        i.plannedOn = day
        if flexible { i.status = "pending" }
        i.updatedAt = Date()
        i.syncStatus = .pending
        queueInstance(i)
        save()
    }

    func unchooseRoutine(_ routine: Routine, on date: Date, flexible: Bool) {
        let day = PlanCalendar.day(date)
        let i = instance(for: routine, on: day)
        i.plannedOn = nil
        // Clears an older phone build's noon placement on this day, too.
        if flexible, PlanCalendar.sameDay(i.deferredTo, day) { i.deferredTo = nil }
        i.updatedAt = Date()
        i.syncStatus = .pending
        queueInstance(i)
        save()
    }

    /// Complete / skip / reopen one occurrence (routine or event) on `date` —
    /// the same write Today's cards make: find the (entity, day) instance,
    /// household-shared ones included, else create one. Routine keys compare
    /// case-insensitively (the web writes lowercase ids).
    func setOccurrence(entityType: String, entityId: String, on date: Date, status: String) {
        let day = PlanCalendar.day(date)
        let key = entityType == "routine" ? entityId.lowercased() : entityId
        let all = (try? context.fetch(FetchDescriptor<ActionableInstance>())) ?? []
        let existing = all.first {
            $0.entityType == entityType
                && (entityType == "routine" ? $0.entityId.lowercased() == key : $0.entityId == key)
                && PlanCalendar.sameDay($0.date, day)
        }
        let now = Date()
        if let i = existing {
            i.status = status
            i.completedAt = status == "completed" ? now : nil
            i.skippedAt = status == "skipped" ? now : nil
            i.updatedAt = now
            i.syncStatus = .pending
            queueInstance(i)
        } else if status != "pending" {
            let i = ActionableInstance(userId: userId, entityType: entityType, entityId: key, date: day)
            i.status = status
            i.completedAt = status == "completed" ? now : nil
            i.skippedAt = status == "skipped" ? now : nil
            context.insert(i)
            context.queueSync(table: "actionable_instances", recordId: i.id, type: "insert")
        }
        save()
    }

    /// Move ONE occurrence of a routine to another day — the rule is never
    /// touched (web `onMoveRoutineToDay` → `useActionableInstances.reschedule`,
    /// #115). Writes exactly what the web writes:
    /// • the occurrence is the instance dated `viewed`, else one already
    ///   deferred TO `viewed` (moved there earlier), else a new one;
    /// • a timed routine keeps its time on the new day: `deferred` with
    ///   `deferred_to` at that time (back on its own day: `pending` + time);
    /// • an untimed one is a day-only move: `deferred`, a midnight
    ///   `deferred_to` and `planned_on` (the marker no reader draws at 12 AM);
    ///   moved back onto its own day it is simply due again.
    func moveRoutine(_ routine: Routine, from viewed: Date, to day: Date) {
        let fromDay = PlanCalendar.day(viewed)
        let key = routine.id.uuidString.lowercased()
        let all = (try? context.fetch(FetchDescriptor<ActionableInstance>())) ?? []
        let mine = all.filter { $0.entityType == "routine" && $0.entityId.lowercased() == key }
        let i = mine.first { PlanCalendar.sameDay($0.date, fromDay) }
            ?? mine.first { $0.status == "deferred" && PlanCalendar.sameDay($0.deferredTo, fromDay) }
            ?? instance(for: routine, on: fromDay)

        let target = PlanWriter.moveTarget(for: routine, on: day)
        let backHome = PlanCalendar.sameDay(i.date, target.when)
        if target.dayOnly {
            i.status = backHome ? "pending" : "deferred"
            i.deferredTo = backHome ? nil : target.when
            i.plannedOn = backHome ? nil : PlanCalendar.day(target.when)
        } else {
            i.status = backHome ? "pending" : "deferred"
            i.deferredTo = target.when
        }
        i.updatedAt = Date()
        i.syncStatus = .pending
        queueInstance(i)
        save()
    }

    /// Where a moved occurrence lands: the routine's own time on that day, or
    /// the day alone (midnight) when the routine has no time.
    static func moveTarget(for routine: Routine, on day: Date) -> (when: Date, dayOnly: Bool) {
        let parts = (routine.timeOfDay ?? "").split(separator: ":").compactMap { Int($0) }
        let midnight = PlanCalendar.day(day)
        guard parts.count >= 2,
              let timed = PlanCalendar.calendar.date(bySettingHour: parts[0], minute: parts[1], second: 0, of: midnight)
        else { return (midnight, true) }
        return (timed, false)
    }

    private func instance(for routine: Routine, on day: Date) -> ActionableInstance {
        let key = routine.id.uuidString
        let all = (try? context.fetch(FetchDescriptor<ActionableInstance>())) ?? []
        if let existing = all.first(where: {
            $0.entityType == "routine" && $0.entityId.lowercased() == key.lowercased() && PlanCalendar.sameDay($0.date, day)
        }) { return existing }
        let created = ActionableInstance(userId: userId, entityType: "routine", entityId: key.lowercased(), date: day)
        context.insert(created)
        return created
    }

    private func queueInstance(_ i: ActionableInstance) {
        let queued = (try? context.fetch(FetchDescriptor<PendingChange>())) ?? []
        let hasInsert = queued.contains { $0.tableName == "actionable_instances" && $0.recordId == i.id && $0.changeType == "insert" }
        // A brand-new local row pushes as an insert (natural-key upsert);
        // one pulled from the server pushes as an update.
        let isNew = i.lastSyncedAt == nil && i.syncStatus == .pending
        context.queueSync(table: "actionable_instances", recordId: i.id, type: (isNew || hasInsert) ? "insert" : "update")
    }

    // MARK: Week review verdicts (web WeekPlanHost)

    /// Keep: carry last week's commitment into this week. Same task.
    @discardableResult
    func keep(_ task: SymphonyTask, from old: TaskCommitment, into week: Date) -> Snapshot {
        var snap = Snapshot(tasks: [capture(task)])
        revive(task)
        let ws = PlanCalendar.weekStart(week)
        snap.changedCommitments.append((old.id, old.status, old.endedAt, old.carriedTo))
        old.status = "carried"
        old.carriedTo = ws
        old.endedAt = Date()
        queueCommitment(old)
        snap.merge(ensureCommitment(task, level: "week", periodStart: ws))
        task.bucket = "week"
        task.scheduledFor = nil
        task.endsOn = nil
        task.isAllDay = false
        task.weekStart = ws
        task.weekendStart = nil
        task.placementDirty = true
        touch(task)
        save()
        return snap
    }

    /// Let go ("not ever", 2026-11-04, as the web): the task comes off every
    /// list. All its open commitments end, it goes to bucket 'someday' with
    /// `dismissed_at` set, and no planning list, Someday or the Inbox shows
    /// it again. It stays in history; Undo clears `dismissed_at` and reopens
    /// the commitments.
    @discardableResult
    func letGo(_ task: SymphonyTask) -> Snapshot {
        var snap = Snapshot(tasks: [capture(task)])
        snap.merge(removeOpenCommitments(task))
        task.bucket = "someday"
        task.scheduledFor = nil
        task.endsOn = nil
        task.isAllDay = false
        task.isSomeday = true
        task.weekStart = nil
        task.weekendStart = nil
        task.monthStart = nil
        task.seasonStart = nil
        task.placementDirty = true
        task.dismissedAt = Date()
        task.dismissedAtDirty = true
        touch(task)
        save()
        return snap
    }

    @discardableResult
    func someday(_ task: SymphonyTask) -> Snapshot { move(task, to: .someday) }

    /// Someday in a look back ("not now", 2026-11-04): ends this period's
    /// commitment only. The item goes to Someday only if no other list holds
    /// it; "Plan winter vacation" left over from last week stays on November.
    @discardableResult
    func someday(_ task: SymphonyTask, from commitment: TaskCommitment) -> Snapshot {
        var snap = Snapshot(tasks: [capture(task)])
        snap.changedCommitments.append((commitment.id, commitment.status, commitment.endedAt, commitment.carriedTo))
        commitment.status = "removed"
        commitment.endedAt = Date()
        queueCommitment(commitment)
        let all = (try? context.fetch(FetchDescriptor<TaskCommitment>())) ?? []
        let stillHeld = all.contains { $0.taskId == task.id && $0.id != commitment.id && $0.status == "open" }
        if !stillHeld {
            task.bucket = "someday"
            task.scheduledFor = nil
            task.endsOn = nil
            task.isAllDay = false
            task.isSomeday = true
            // Off every period: its stamps go with it, pushed nulls included.
            task.weekStart = nil
            task.weekendStart = nil
            task.monthStart = nil
            task.seasonStart = nil
            task.placementDirty = true
            touch(task)
        }
        save()
        return snap
    }

    func complete(_ task: SymphonyTask) {
        TaskViewModel(modelContext: context).toggleComplete(task)
    }

    // MARK: Year goals (web useGoals addGoal / updateGoal)

    @discardableResult
    func createGoal(name: String, notes: String?, context: String?, year: Int, id: UUID = UUID()) -> Goal {
        let all = (try? context_fetchGoals()) ?? []
        let g = Goal(id: id, userId: userId, name: name, year: year, syncStatus: .pending)
        g.notes = notes
        g.context = context
        g.sortOrder = all.filter { $0.year == year }.count
        // RLS shares goals on scope; derive it from the life area like the web.
        g.scope = ScopeRule.scopeForDomain(context: context, assignees: [], selfMemberId: nil)
        g.lastSyncedAt = nil
        self.context.insert(g)
        self.context.queueSync(table: "goals", recordId: g.id, type: "insert")
        save()
        return g
    }

    func updateGoal(_ g: Goal, name: String, notes: String?, context: String?, status: String) {
        g.name = name
        g.notes = notes
        g.context = context
        g.status = status
        g.updatedAt = Date()
        g.syncStatus = .pending
        let queued = (try? self.context.fetch(FetchDescriptor<PendingChange>())) ?? []
        // A goal made on the phone that hasn't pushed yet: its insert carries the edit.
        if !queued.contains(where: { $0.tableName == "goals" && $0.recordId == g.id && $0.changeType == "insert" }) {
            self.context.queueSync(table: "goals", recordId: g.id, type: "update")
        }
        save()
    }

    private func context_fetchGoals() throws -> [Goal] {
        try context.fetch(FetchDescriptor<Goal>())
    }

    // MARK: Commitments + focus

    private func ensureCommitment(_ task: SymphonyTask, level: String, periodStart: Date) -> Snapshot {
        var snap = Snapshot()
        let all = (try? context.fetch(FetchDescriptor<TaskCommitment>())) ?? []
        if let existing = all.first(where: {
            $0.taskId == task.id && $0.level == level && PlanCalendar.sameDay($0.periodStart, periodStart)
        }) {
            if existing.status != "open" {
                snap.changedCommitments.append((existing.id, existing.status, existing.endedAt, existing.carriedTo))
                existing.status = "open"
                existing.endedAt = nil
                queueCommitment(existing)
            }
            return snap
        }
        let c = TaskCommitment(taskId: task.id, level: level, periodStart: PlanCalendar.day(periodStart), createdBy: userId)
        context.insert(c)
        context.queueSync(table: "task_commitments", recordId: c.id, type: "insert")
        snap.createdCommitments.append(c.id)
        return snap
    }

    private func removeOpenCommitments(_ task: SymphonyTask) -> Snapshot {
        var snap = Snapshot()
        let all = (try? context.fetch(FetchDescriptor<TaskCommitment>())) ?? []
        let now = Date()
        for c in all where c.taskId == task.id && c.status == "open" {
            snap.changedCommitments.append((c.id, c.status, c.endedAt, c.carriedTo))
            c.status = "removed"
            c.endedAt = now
            queueCommitment(c)
        }
        return snap
    }

    /// Commitments push on their natural key, so an update and an insert are
    /// the same upsert-or-update; a still-queued insert already carries the
    /// latest values.
    private func queueCommitment(_ c: TaskCommitment) {
        c.syncStatus = .pending
        let queued = (try? context.fetch(FetchDescriptor<PendingChange>())) ?? []
        if queued.contains(where: { $0.tableName == "task_commitments" && $0.recordId == c.id && $0.changeType == "insert" }) { return }
        context.queueSync(table: "task_commitments", recordId: c.id, type: "update")
    }

    private func focus(_ task: SymphonyTask, on day: Date) -> [UUID] {
        let id = TaskFocus.key(taskId: task.id, userId: userId, date: day)
        let all = (try? context.fetch(FetchDescriptor<TaskFocus>())) ?? []
        guard !all.contains(where: { $0.id == id }) else { return [] }
        let f = TaskFocus(taskId: task.id, userId: userId, date: day)
        context.insert(f)
        context.queueSync(table: "task_focus", recordId: f.id, type: "insert")
        return [f.id]
    }

    private func unfocus(_ f: TaskFocus) {
        context.queueKeyedDelete(table: "task_focus", recordId: f.id, match: [
            "task_id": f.taskId.uuidString.lowercased(),
            "user_id": f.userId.uuidString.lowercased(),
            "date": PlanCalendar.ymd(f.date),
        ])
        context.delete(f)
    }

    // MARK: Plumbing

    private func touch(_ task: SymphonyTask) {
        task.updatedAt = Date()
        task.syncStatus = .pending
        context.queueSync(table: "tasks", recordId: task.id, type: "update")
    }

    private func save() { try? context.save() }
}
