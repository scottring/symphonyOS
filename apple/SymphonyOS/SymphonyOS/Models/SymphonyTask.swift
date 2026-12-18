import Foundation
import SwiftData

// MARK: - Codable Types

struct TaskLink: Codable, Hashable {
    var url: String
    var title: String?
}

struct LinkedActivity: Codable, Hashable {
    var type: String // "task", "routine_instance", "calendar_event"
    var id: String
}

/// Mirrors the `tasks.capture_meta` jsonb column (photo-first capture).
/// status: "pending" (awaiting AI analysis) | "done" | "failed".
struct CaptureMeta: Codable, Hashable {
    var status: String?
    var storage_path: String?
    var suggested_task_id: String?
}

// MARK: - SymphonyTask

@Model
final class SymphonyTask {
    // Primary
    @Attribute(.unique) var id: UUID
    var userId: UUID
    var title: String
    var completed: Bool
    /// When it was done (web: "Done Tue"); nil while open. Set and cleared
    /// only through `setCompleted`, which flags `completedAtDirty` so the
    /// push sends it — an UPDATE otherwise leaves the column alone, so a row
    /// pulled before the phone read this column can't wipe the web's stamp.
    /// Inline defaults for SwiftData's lightweight migration.
    var completedAt: Date? = nil
    var completedAtDirty: Bool = false

    /// Waiting on someone (web #115): what the wait is on, and since when.
    /// The check-back day is the task's own date — dated then, it leaves
    /// Today and comes back. READ-ONLY on the phone: the push never sends
    /// these columns, so a wait set on the web can't be cleared from here by
    /// a stale row. Inline defaults for SwiftData's lightweight migration.
    var isWaiting: Bool = false
    var waitingFor: String? = nil
    var waitingSince: Date? = nil

    // Scheduling
    var scheduledFor: Date?
    var deferredUntil: Date?
    var deferCount: Int
    var isAllDay: Bool
    var isSomeday: Bool
    /// Triage bucket — mirrors the web: "inbox" | "week" | "month" | "quarter" |
    /// "someday" | "timed". The inbox is bucket == "inbox" (NOT "no date").
    var bucket: String?
    var estimatedDuration: Int? // minutes

    // Context
    var context: String? // "work", "family", "personal"
    var category: String? // "task", "chore", "errand", "event", "activity"

    // Rich content
    var notes: String?
    var links: [TaskLink]?
    var phoneNumber: String?
    var location: String?
    var locationPlaceId: String?

    // Relationships (stored as UUIDs, resolved at query time)
    var contactId: UUID?
    var assignedTo: UUID? // single family member
    var assignedToAll: [UUID]? // multi-member assignment
    var projectId: UUID?
    var parentTaskId: UUID?
    /// Who can SEE it: "individual" | "couple" | "compound". Derived at
    /// creation (PageParse.taskFields) and recomputed on every context/
    /// assignee edit (TaskViewModel.reconcileScope), both mirroring
    /// ScopeRule.scopeForDomain. Pushed on INSERT, and on UPDATE only when
    /// `scopeDirty` — otherwise a web-side relabel is echoed back over.
    var scope: String?
    /// True when `scope` was recomputed locally by a context/assignee edit
    /// (TaskViewModel.reconcileScope) and hasn't pushed yet. Never sent to
    /// Supabase itself — SyncEngine reads it to decide whether an UPDATE
    /// should include `scope`, then clears it after a successful push.
    /// Inline default (not just in `init`) so SwiftData's lightweight
    /// migration can add this column to an existing on-device store without
    /// a value — an existing install losing its local store on this build
    /// bricks it, not just fails to compile.
    var scopeDirty: Bool = false
    /// Set when this task was extracted from a capture (school email, paper
    /// page). Read-only on the phone; drives the "From an email" source pill.
    var captureId: UUID?
    /// Which week a bucket=="week" row belongs to (placement cascade). Local
    /// midnight. Sent as a DATE column — see `SyncEngine.taskRow`.
    var weekStart: Date?
    /// Placement cache for month/season (bucket "month"/"quarter") and the
    /// weekend (a Saturday) — kept current by database triggers from
    /// `task_commitments`. Inline defaults so SwiftData's lightweight
    /// migration can add them to an existing on-device store.
    var monthStart: Date? = nil
    var seasonStart: Date? = nil
    var weekendStart: Date? = nil
    /// A month/season goal row (an outcome), not an action.
    var isGoal: Bool = false
    /// A step under a goal row.
    var goalTaskId: UUID? = nil
    /// The year goal (`goals` row) this serves.
    var goalId: UUID? = nil
    /// The row this was planned from (web `tasks.source_id`): a month goal
    /// names its season goal, a week task its month goal.
    var sourceId: UUID? = nil
    /// The life area (`goal_areas` row) this is filed under.
    var areaId: UUID? = nil
    /// True when the phone itself set `goalId` / `sourceId` / `areaId` and
    /// they haven't pushed yet. Like `placementDirty`: only then does a push
    /// carry the three link columns (nulls included), so a row pulled from
    /// the server never sends its links back over ones made on the web.
    /// Inline defaults for SwiftData's lightweight migration.
    var linksDirty: Bool = false
    /// Legacy shared "chosen for this day" date. Read-only: the web now keeps
    /// focus per person in `task_focus` and only reads this when a task has no
    /// focus rows at all.
    var plannedOn: Date? = nil
    /// True when a local placement change set the period stamps
    /// (week/month/season/weekend) and they haven't pushed yet. Like
    /// `scopeDirty`: an UPDATE otherwise leaves those columns alone, so an
    /// ordinary edit here never nulls a placement made on the web.
    var placementDirty: Bool = false
    /// The last day (local midnight, inclusive) of a task that runs over several days, such as a
    /// trip from Dec 24 to 27; `scheduledFor` is the first. Nil for a one-day or undated task.
    /// Sent as the DATE column `ends_on` when set here (endsOnDirty) or with a placement.
    var endsOn: Date? = nil
    /// True when `endsOn` changed here and hasn't pushed yet. Otherwise the column is left alone,
    /// and the server moves a range with its first day (tasks_keep_range).
    var endsOnDirty: Bool = false
    /// The shared manual order (web `tasks.sort_order`, gaps of 1000): the
    /// Week list's order, and a day's and Today's. nil = never ordered.
    /// Pushed only when `sortOrderDirty`, so an ordinary edit never sends a
    /// stale value over an order made on the web. Inline defaults for
    /// SwiftData's lightweight migration.
    var sortOrder: Int? = nil
    var sortOrderDirty: Bool = false
    /// Let go ("not ever", 2026-11-04): set, the task is off every planning
    /// list and out of Someday and the Inbox, kept in history. `dismissedAtDirty`
    /// marks a Let go (or its Undo) made here that hasn't pushed, so an
    /// ordinary edit never sends a stale value over the web's. Inline
    /// defaults for SwiftData's lightweight migration.
    var dismissedAt: Date? = nil
    var dismissedAtDirty: Bool = false
    /// The room of the town it hangs in (`TownMap`), the same for everyone who can see it; nil: no
    /// place yet. Pushed only when `placeDirty`, so an ordinary edit never sends a stale place over
    /// one set elsewhere. Inline defaults for SwiftData's lightweight migration.
    var place: String? = nil
    var placeDirty: Bool = false

    // Linked activity
    var linkedTo: LinkedActivity?
    var linkType: String? // "prep", "followup"

    // Photo-first capture (tasks.capture_meta jsonb, flattened for SwiftUI)
    var captureStatus: String? // "pending" | "done" | "failed"
    var captureStoragePath: String?
    var captureSuggestedTaskId: UUID?

    // Sync
    var syncStatus: SyncStatus
    var lastSyncedAt: Date?
    var createdAt: Date
    var updatedAt: Date

    init(
        id: UUID = UUID(),
        userId: UUID,
        title: String,
        completed: Bool = false,
        scheduledFor: Date? = nil,
        context: String? = nil,
        notes: String? = nil,
        syncStatus: SyncStatus = .pending
    ) {
        self.id = id
        self.userId = userId
        self.title = title
        self.completed = completed
        self.scheduledFor = scheduledFor
        self.deferredUntil = nil
        self.deferCount = 0
        self.isAllDay = false
        self.isSomeday = false
        self.estimatedDuration = nil
        self.context = context
        self.category = nil
        self.notes = notes
        self.links = nil
        self.phoneNumber = nil
        self.location = nil
        self.locationPlaceId = nil
        self.contactId = nil
        self.assignedTo = nil
        self.assignedToAll = nil
        self.projectId = nil
        self.parentTaskId = nil
        self.scope = nil
        self.scopeDirty = false
        self.captureId = nil
        self.weekStart = nil
        self.linkedTo = nil
        self.linkType = nil
        self.captureStatus = nil
        self.captureStoragePath = nil
        self.captureSuggestedTaskId = nil
        self.syncStatus = syncStatus
        self.lastSyncedAt = nil
        self.createdAt = Date()
        self.updatedAt = Date()
    }
}

// MARK: - Supabase Column Mapping

extension SymphonyTask {
    static let tableName = "tasks"

    /// Maps Swift property names to Supabase column names
    static let columnMap: [String: String] = [
        "id": "id",
        "userId": "user_id",
        "title": "title",
        "completed": "completed",
        "scheduledFor": "scheduled_for",
        "deferredUntil": "deferred_until",
        "deferCount": "defer_count",
        "isAllDay": "is_all_day",
        "isSomeday": "is_someday",
        "estimatedDuration": "estimated_duration",
        "context": "context",
        "category": "category",
        "notes": "notes",
        "links": "links",
        "phoneNumber": "phone_number",
        "location": "location",
        "locationPlaceId": "location_place_id",
        "contactId": "contact_id",
        "assignedTo": "assigned_to",
        "assignedToAll": "assigned_to_all",
        "projectId": "project_id",
        "parentTaskId": "parent_task_id",
        "scope": "scope",
        "captureId": "capture_id",
        "weekStart": "week_start",
        "endsOn": "ends_on",
        "linkedTo": "linked_to",
        "linkType": "link_type",
        "createdAt": "created_at",
        "updatedAt": "updated_at",
    ]
}

extension SymphonyTask {
    /// Complete or reopen, stamping `completed_at` the way the web does
    /// (now on complete, cleared on reopen). Does not save or queue.
    func setCompleted(_ done: Bool, at now: Date = Date()) {
        completed = done
        completedAt = done ? now : nil
        completedAtDirty = true
    }
}

// MARK: - Let go, and back

extension SymphonyTask {
    /// Any placement brings a task that was let go back (as the web's
    /// planPlacement): a day, a bucket other than Someday or the Inbox, a
    /// period. The one rule every placement path calls (PlanWriter,
    /// TaskViewModel). A school paper keeps its "Not ours" (`dismissed_at`
    /// means something else there). Let go and its Undo set the field
    /// themselves.
    func bringBackIfLetGo() {
        guard dismissedAt != nil, category != "paper" else { return }
        dismissedAt = nil
        dismissedAtDirty = true
    }

    /// Does this bucket place a task on a list (not Someday, not the Inbox)?
    static func bucketPlaces(_ bucket: String?) -> Bool {
        guard let bucket else { return false }
        return bucket != "someday" && bucket != "inbox"
    }
}

extension SymphonyTask {
    /// Its last day: the end of a range, or its own day. Nil when it has no day.
    var lastDay: Date? {
        guard let first = scheduledFor.map(PlanCalendar.day) else { return nil }
        guard let end = endsOn.map(PlanCalendar.day), end > first else { return first }
        return end
    }
    /// True when it runs over more than one day.
    var isRange: Bool { lastDay != nil && lastDay != scheduledFor.map(PlanCalendar.day) }
    /// True on each of its days: its own day, or every day from the first through the last.
    func covers(_ day: Date) -> Bool {
        guard let first = scheduledFor.map(PlanCalendar.day), let last = lastDay else { return false }
        let d = PlanCalendar.day(day)
        return first <= d && d <= last
    }
    /// "Dec 24–27", or "Dec 30 – Jan 2" across a month. Nil for a one-day task.
    var rangeLabel: String? {
        guard isRange, let first = scheduledFor, let last = lastDay else { return nil }
        let cal = PlanCalendar.calendar
        let a = first.formatted(.dateTime.month(.abbreviated).day())
        if cal.isDate(first, equalTo: last, toGranularity: .month) { return "\(a)–\(last.formatted(.dateTime.day()))" }
        return "\(a) – \(last.formatted(.dateTime.month(.abbreviated).day()))"
    }
}
