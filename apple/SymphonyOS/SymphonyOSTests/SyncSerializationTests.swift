import Testing
import Foundation
import SwiftData
@testable import Symphony

/// Serialization tests for the push side of the sync engine. Column sets are
/// asserted against the production schema (fetched 2026-07-07): pushing a
/// column Postgres doesn't have rejects the entire row, which silently
/// dropped every iOS write for days once before ("phantom columns").
@MainActor
struct SyncSerializationTests {

    private func makeContext() throws -> ModelContext {
        let config = ModelConfiguration(isStoredInMemoryOnly: true)
        let container = try ModelContainer(
            for: SymphonyTask.self, Project.self, Routine.self, Contact.self,
            FamilyMember.self, ActionableInstance.self, EventNote.self, WeeklyTemplate.self,
            Household.self, UserProfile.self, PendingChange.self,
            configurations: config
        )
        return ModelContext(container)
    }

    @Test func instanceRowUsesDateOnlyLocalDay() throws {
        let context = try makeContext()
        let userId = UUID()
        // 23:30 local — an ISO/UTC serialization would land on the wrong day
        // for any timezone west of UTC.
        let lateEvening = Calendar.current.date(
            bySettingHour: 23, minute: 30, second: 0,
            of: Calendar.current.startOfDay(for: Date())
        )!
        let instance = ActionableInstance(
            userId: userId, entityType: "routine",
            entityId: UUID().uuidString, date: lateEvening
        )
        instance.status = "completed"
        instance.completedAt = lateEvening
        context.insert(instance)
        try context.save()

        let row = try #require(SyncEngine.serializeRow(table: "actionable_instances", id: instance.id, context: context))

        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        f.locale = Locale(identifier: "en_US_POSIX")
        #expect(row["date"]?.stringValue == f.string(from: lateEvening))
        #expect(row["status"]?.stringValue == "completed")
        #expect(row["entity_type"]?.stringValue == "routine")
    }

    @Test func instanceRowMatchesProdColumns() throws {
        let context = try makeContext()
        let instance = ActionableInstance(userId: UUID(), entityType: "routine", entityId: "x", date: Date())
        context.insert(instance)
        try context.save()

        let row = try #require(SyncEngine.serializeRow(table: "actionable_instances", id: instance.id, context: context))
        let prodColumns: Set<String> = [
            "id", "user_id", "entity_type", "entity_id", "date", "status",
            "assignee", "deferred_to", "completed_at", "skipped_at",
            "created_at", "updated_at", "assigned_to_override",
            "planned_on",   // verified against prod 2026-09-23
        ]
        #expect(Set(row.keys).isSubset(of: prodColumns))
    }

    @Test func routineRowMatchesProdColumns() throws {
        let context = try makeContext()
        let routine = Routine(userId: UUID(), name: "Water plants",
                              recurrencePattern: RecurrencePattern(type: "weekly", days: ["saturday"]))
        routine.timeOfDay = "09:00"
        context.insert(routine)
        try context.save()

        let row = try #require(SyncEngine.serializeRow(table: "routines", id: routine.id, context: context))
        let prodColumns: Set<String> = [
            "id", "user_id", "name", "description", "default_assignee", "visibility",
            "recurrence_pattern", "time_of_day", "created_at", "updated_at", "raw_input",
            "assigned_to", "show_on_timeline", "prep_task_templates", "followup_task_templates",
            "assigned_to_all", "context", "paused_until", "scope", "location",
            "location_place_id", "times_per_day", "image_url", "project_id",
            "pin_to_timeline", "parent_routine_id", "step_order",
        ]
        #expect(Set(row.keys).isSubset(of: prodColumns))
        #expect(row["name"]?.stringValue == "Water plants")
        // People and rest are only sent when this phone knows them.
        #expect(row["assigned_to_all"] == nil && row["paused_until"] == nil)
        let mia = UUID(), liam = UUID()
        routine.setPeople([mia, liam]); routine.visibility = "reference"
        try context.save()
        let after = try #require(SyncEngine.serializeRow(table: "routines", id: routine.id, context: context))
        #expect(after["assigned_to_all"]?.arrayValue?.count == 2 && after["assigned_to"]?.stringValue == mia.uuidString)
        #expect(after["paused_until"] == .null)
    }

    @Test func projectAndContactRowsMatchProdColumns() throws {
        let context = try makeContext()
        let project = Project(userId: UUID(), name: "Kitchen reno")
        let contact = Contact(userId: UUID(), name: "Dr. Smith")
        context.insert(project); context.insert(contact)
        try context.save()

        let projectRow = try #require(SyncEngine.serializeRow(table: "projects", id: project.id, context: context))
        #expect(Set(projectRow.keys).isSubset(of: [
            "id", "user_id", "name", "status", "notes", "parent_id", "created_at",
            "updated_at", "type", "trip_metadata", "links", "phone_number", "context", "scope",
        ]))

        let contactRow = try #require(SyncEngine.serializeRow(table: "contacts", id: contact.id, context: context))
        #expect(Set(contactRow.keys).isSubset(of: [
            "id", "user_id", "name", "phone", "email", "notes", "created_at", "updated_at",
            "category", "birthday", "relationship", "preferences", "context", "scope", "place_id",
        ]))
    }

    @Test func taskRowHasNoPhantomColumns() throws {
        let context = try makeContext()
        let task = SymphonyTask(userId: UUID(), title: "Call plumber")
        context.insert(task)
        try context.save()

        let row = try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context))
        // Prod tasks columns (2026-07-07). Notably there is NO is_someday and
        // NO linked_to — someday is bucket="someday".
        let prodColumns: Set<String> = [
            "id", "user_id", "title", "completed", "scheduled_for", "notes", "phone_number",
            "created_at", "updated_at", "contact_id", "links", "project_id", "is_all_day",
            "deferred_until", "defer_count", "assigned_to", "parent_task_id", "linked_event_id",
            "context", "estimated_duration", "location", "location_place_id", "link_type",
            "linked_activity_type", "linked_activity_id", "category", "google_event_id",
            "assigned_to_all", "is_waiting", "waiting_since", "bucket", "needs_discussion",
            "discussion_note", "week_deferred_at", "group_members", "scope", "directions",
            "capture_meta", "week_start", "capture_id",
            // Planning stamps (verified against prod 2026-09-23).
            "month_start", "season_start", "weekend_start",
        ]
        #expect(Set(row.keys).isSubset(of: prodColumns))
        // Non-capture tasks must NOT send capture_meta — a null would wipe the
        // server-side capture state written by the analyze-capture edge function.
        #expect(row["capture_meta"] == nil)

        // Links the phone set go up too: the three live link columns, no more.
        task.linksDirty = true
        try context.save()
        let linkedProdColumns = prodColumns.union(["goal_id", "source_id", "area_id"])
        let linked = try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context))
        #expect(Set(linked.keys).isSubset(of: linkedProdColumns))
        #expect(linked["goal_id"] != nil && linked["source_id"] != nil && linked["area_id"] != nil)
    }

    @Test func captureTaskRowRoundTripsCaptureMeta() throws {
        let context = try makeContext()
        let task = SymphonyTask(userId: UUID(), title: "Analyzing photo…")
        task.captureStatus = "pending"
        task.captureStoragePath = "user/capture/abc.jpg"
        let suggested = UUID()
        task.captureSuggestedTaskId = suggested
        context.insert(task)
        try context.save()

        let row = try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context))
        let meta = try #require(row["capture_meta"]?.objectValue)
        #expect(meta["status"]?.stringValue == "pending")
        #expect(meta["storage_path"]?.stringValue == "user/capture/abc.jpg")
        #expect(meta["suggested_task_id"]?.stringValue == suggested.uuidString)
    }

    @Test func eventNoteRowMatchesProdColumns() throws {
        let context = try makeContext()
        let note = EventNote(userId: UUID(), googleEventId: "abc123googleid")
        note.notes = "Bring insurance card"
        note.links = [TaskLink(url: "https://portal.example.com", title: "Portal")]
        note.eventTitle = "Dentist"
        note.eventStartTime = Date()
        context.insert(note)
        try context.save()

        let row = try #require(SyncEngine.serializeRow(table: "event_notes", id: note.id, context: context))
        // Prod event_notes columns (fetched 2026-07-12).
        let prodColumns: Set<String> = [
            "id", "user_id", "google_event_id", "notes", "links", "event_title",
            "event_start_time", "context", "shared_with_family", "share_nudge_dismissed",
            "assigned_to", "assigned_to_all", "recipe_url", "project_id", "is_free",
            "created_at", "updated_at",
        ]
        #expect(Set(row.keys).isSubset(of: prodColumns))
        #expect(row["google_event_id"]?.stringValue == "abc123googleid")
        #expect(row["notes"]?.stringValue == "Bring insurance card")
        #expect(row["is_free"]?.boolValue == false)
    }

    @Test func eventNoteInsertUpsertsOnNaturalKey() throws {
        // event_notes pushes must upsert on (user_id, google_event_id) so a note
        // the web created first (different id) doesn't collide on insert.
        let context = try makeContext()
        let note = EventNote(userId: UUID(), googleEventId: "evt-1")
        context.insert(note)
        try context.save()
        let row = try #require(SyncEngine.serializeRow(table: "event_notes", id: note.id, context: context))
        #expect(row["user_id"] != nil)
        #expect(row["google_event_id"]?.stringValue == "evt-1")
    }

    @Test func queueSyncDedupesIdenticalChanges() throws {
        let context = try makeContext()
        let id = UUID()
        context.queueSync(table: "tasks", recordId: id, type: "update")
        context.queueSync(table: "tasks", recordId: id, type: "update")
        context.queueSync(table: "tasks", recordId: id, type: "delete")   // different type — kept
        try context.save()

        let queued = try context.fetch(FetchDescriptor<PendingChange>())
        #expect(queued.count == 2)
    }

    @Test func unsupportedTableSerializesToNil() throws {
        let context = try makeContext()
        #expect(SyncEngine.serializeRow(table: "weekly_templates", id: UUID(), context: context) == nil)
    }

    @Test func taskRowSendsWeekStartAsLocalDateOnlyWhenSet() throws {
        let context = try makeContext()
        let task = SymphonyTask(userId: UUID(), title: "Plan the week")
        task.bucket = "week"
        // 23:30 local — ISO/UTC would land on the wrong day west of Greenwich.
        task.weekStart = Calendar.current.date(
            bySettingHour: 23, minute: 30, second: 0,
            of: Calendar.current.startOfDay(for: Date())
        )!
        context.insert(task)
        try context.save()

        let row = try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context))
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        f.locale = Locale(identifier: "en_US_POSIX")
        #expect(row["week_start"]?.stringValue == f.string(from: task.weekStart!))
    }

    @Test func taskRowOmitsWeekStartScopeAndCaptureIdByDefault() throws {
        let context = try makeContext()
        let task = SymphonyTask(userId: UUID(), title: "Call plumber")
        task.scope = "compound"
        task.captureId = UUID()
        context.insert(task)
        try context.save()

        let row = try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context))
        // A blanket null would wipe a week placement made on the web; scope and
        // capture_id are server/web-owned and the phone never writes them on UPDATE.
        #expect(row["week_start"] == nil)
        #expect(row["scope"] == nil)
        #expect(row["capture_id"] == nil)
    }

    @Test func completingATaskStampsAndSendsCompletedAt() throws {
        // The web's "Done Tue" reads completed_at; the phone sent only
        // `completed`, so a phone tick had no date and a reopen kept the old one.
        let context = try makeContext()
        let task = SymphonyTask(userId: UUID(), title: "Call Fulton Bank")
        context.insert(task)
        try context.save()

        // A plain edit never sends completed_at (a stale nil can't wipe the web's stamp).
        let plain = try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context))
        #expect(plain["completed_at"] == nil)

        let when = Date(timeIntervalSince1970: 1_791_000_000)
        task.setCompleted(true, at: when)
        let done = try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context))
        #expect(done["completed"] == .bool(true))
        #expect(done["completed_at"]?.stringValue != nil)

        task.setCompleted(false)
        let reopened = try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context))
        #expect(task.completedAt == nil)
        #expect(reopened["completed_at"] == .null)
    }

    @Test func taskRowSendsScopeOnInsertOnlyNotOnUpdate() throws {
        // F1: a page item assigned to another household member must share as
        // "couple" — but only on the INSERT that creates the row. Sending scope
        // on every UPDATE too would echo a possibly-stale local value over a
        // web-side relabel, since scope is otherwise server/web-owned.
        let context = try makeContext()
        let task = SymphonyTask(userId: UUID(), title: "Buy cleats")
        task.scope = "couple"
        context.insert(task)
        try context.save()

        let insertRow = try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context, forInsert: true))
        #expect(insertRow["scope"]?.stringValue == "couple")

        let updateRow = try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context))
        #expect(updateRow["scope"] == nil)
    }

    @Test func taskRowSendsScopeOnUpdateWhenThePhoneChangedIt() throws {
        // A context/assignee edit on the phone recomputes scope (TaskViewModel.
        // reconcileScope) and flags scopeDirty — that recomputed value must
        // reach the server on the very next UPDATE, unlike the default (server-
        // owned) case above.
        let context = try makeContext()
        let task = SymphonyTask(userId: UUID(), title: "Assign to Iris")
        task.scope = "couple"
        task.scopeDirty = true
        context.insert(task)
        try context.save()

        let updateRow = try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context))
        #expect(updateRow["scope"]?.stringValue == "couple")
    }

    @Test func householdRowReadsEdition() throws {
        let id = UUID(), owner = UUID()
        let light = try #require(RowMapper.toModel(Household.self, from: [
            "id": .string(id.uuidString.lowercased()), "owner_id": .string(owner.uuidString.lowercased()),
            "edition": .string("light"),
        ]))
        #expect(light.edition == "light")
        let bare = try #require(RowMapper.toModel(Household.self, from: [
            "id": .string(id.uuidString.lowercased()), "owner_id": .string(owner.uuidString.lowercased()),
        ]))
        #expect(bare.edition == nil)
    }

    @Test func householdIsNeverPushedSoEditionStaysReadOnly() throws {
        let context = try makeContext()
        let owner = UUID()
        let household = Household(ownerId: owner)
        household.edition = "light"
        context.insert(household)
        try context.save()
        #expect(SyncEngine.serializeRow(table: "households", id: household.id, context: context) == nil)
    }

    /// A wait is set on the web (#115); the phone only reads it. A task push
    /// must never carry the waiting columns, or a row pulled before the wait
    /// was set would clear it.
    @Test func taskPushNeverCarriesTheWait() throws {
        let context = try makeContext()
        let task = SymphonyTask(userId: UUID(), title: "Call the bank")
        task.isWaiting = true
        task.waitingFor = "Jennifer's callback"
        context.insert(task)
        try context.save()

        for row in [try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context))] {
            #expect(row["is_waiting"] == nil)
            #expect(row["waiting_for"] == nil)
            #expect(row["waiting_since"] == nil)
        }
    }

    // MARK: - Links and life areas (the walk)
    //
    // A task's goal_id / source_id / area_id and a goal's area_id go up only
    // when the phone itself set them (linksDirty / areaDirty), like
    // placementDirty: a row pulled from the server never echoes its links
    // back, so an edit here can never overwrite or null a link made on the web.

    private func makeLinkContext() throws -> ModelContext {
        let container = try ModelContainer(
            for: SymphonyTask.self, Goal.self, GoalArea.self, PendingChange.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        return ModelContext(container)
    }

    private static let linkKeysNeverSentByDefault = [
        "goal_id", "source_id", "area_id", "goal_task_id", "supports_goal_task_id", "is_goal",
    ]
    private static let goalColumnsNeverSent = ["is_goal", "goal_task_id", "supports_goal_task_id"]

    /// A server echo fills the task this device already holds, keeping the very object an open
    /// details window edits: a replaced object took a typed location that was never saved or sent.
    @Test func aServerRowFillsTheSameTaskObject() throws {
        let context = try makeLinkContext()
        let id = UUID(), user = UUID()
        let task = try #require(RowMapper.toModel(SymphonyTask.self, from: [
            "id": .string(id.uuidString.lowercased()), "user_id": .string(user.uuidString.lowercased()), "title": .string("Lunch"),
        ]))
        context.insert(task); try context.save()
        RowMapper.fill(task, from: [
            "id": .string(id.uuidString.lowercased()), "user_id": .string(user.uuidString.lowercased()),
            "title": .string("Lunch with Mom"), "location": .string("Miss Shirley's"),
        ])
        try context.save()
        let held = try #require(try context.fetch(FetchDescriptor<SymphonyTask>()).first)
        #expect(held === task)
        #expect(held.title == "Lunch with Mom")
        #expect(held.location == "Miss Shirley's")
        #expect(held.syncStatus == .synced)
        task.location = "Somewhere else"
        #expect(try context.fetch(FetchDescriptor<SymphonyTask>()).first?.location == "Somewhere else")
    }

    @Test func aTaskPulledWithLinksSendsNoneOfThemBack() throws {
        let context = try makeLinkContext()
        let id = UUID(), user = UUID(), goal = UUID(), source = UUID(), area = UUID(), step = UUID()
        let task = try #require(RowMapper.toModel(SymphonyTask.self, from: [
            "id": .string(id.uuidString.lowercased()),
            "user_id": .string(user.uuidString.lowercased()),
            "title": .string("Book the cabin"),
            "goal_id": .string(goal.uuidString.lowercased()),
            "source_id": .string(source.uuidString.lowercased()),
            "area_id": .string(area.uuidString.lowercased()),
            "goal_task_id": .string(step.uuidString.lowercased()),
            "is_goal": .bool(true),
        ]))
        #expect(task.goalId == goal)
        #expect(task.sourceId == source)
        #expect(task.areaId == area)
        #expect(task.linksDirty == false)
        context.insert(task)
        try context.save()

        for forInsert in [false, true] {
            let row = try #require(SyncEngine.serializeRow(table: "tasks", id: id, context: context, forInsert: forInsert))
            for key in Self.linkKeysNeverSentByDefault {
                #expect(row[key] == nil, "\(key) sent with forInsert \(forInsert)")
            }
        }
    }

    @Test func aLinkedTaskSendsExactlyTheThreeLinkColumns() throws {
        let context = try makeLinkContext()
        let g = UUID(), a = UUID()
        let task = SymphonyTask(userId: UUID(), title: "Call the campsite")
        task.goalId = g
        task.sourceId = nil
        task.areaId = a
        task.linksDirty = true
        context.insert(task)
        try context.save()

        for forInsert in [false, true] {
            let row = try #require(SyncEngine.serializeRow(table: "tasks", id: task.id, context: context, forInsert: forInsert))
            #expect(row["goal_id"] == .string(g.uuidString))
            #expect(row["source_id"] == .null)
            #expect(row["area_id"] == .string(a.uuidString))
            for key in Self.goalColumnsNeverSent {
                #expect(row[key] == nil, "\(key) sent with forInsert \(forInsert)")
            }
        }
    }

    @Test func aGoalSendsItsAreaOnlyWhenThePhoneSetIt() throws {
        let context = try makeLinkContext()
        let id = UUID(), area = UUID()
        let goal = try #require(RowMapper.toModel(Goal.self, from: [
            "id": .string(id.uuidString.lowercased()),
            "user_id": .string(UUID().uuidString.lowercased()),
            "name": .string("A summer outdoors"),
            "year": .integer(2027),
            "area_id": .string(area.uuidString.lowercased()),
        ]))
        #expect(goal.areaId == area)
        #expect(goal.areaDirty == false)
        context.insert(goal)
        try context.save()

        for forInsert in [false, true] {
            let row = try #require(SyncEngine.serializeRow(table: "goals", id: id, context: context, forInsert: forInsert))
            #expect(row["area_id"] == nil, "area_id sent with forInsert \(forInsert)")
        }

        goal.areaDirty = true
        try context.save()
        for forInsert in [false, true] {
            let row = try #require(SyncEngine.serializeRow(table: "goals", id: id, context: context, forInsert: forInsert))
            #expect(row["area_id"] == .string(area.uuidString))
        }
    }

    @Test func aGoalAreaRowHasTheLiveColumns() throws {
        let context = try makeLinkContext()
        let area = GoalArea(userId: UUID(), name: "Health", sortOrder: 2, context: "personal")
        context.insert(area)
        try context.save()

        let row = try #require(SyncEngine.serializeRow(table: "goal_areas", id: area.id, context: context, forInsert: true))
        #expect(Set(row.keys) == ["id", "user_id", "name", "sort_order", "context", "created_at"])
        #expect(row["name"]?.stringValue == "Health")
        #expect(row["sort_order"] == .integer(2))
        #expect(row["context"]?.stringValue == "personal")
    }

    @Test func goalAreasMapFromRows() throws {
        let id = UUID(), user = UUID()
        let area = try #require(RowMapper.toModel(GoalArea.self, from: [
            "id": .string(id.uuidString.lowercased()),
            "user_id": .string(user.uuidString.lowercased()),
            "name": .string("Family"),
            "sort_order": .integer(3),
            "context": .string("family"),
            "created_at": .string("2026-11-01T09:30:00Z"),
        ]))
        #expect(area.id == id)
        #expect(area.userId == user)
        #expect(area.name == "Family")
        #expect(area.sortOrder == 3)
        #expect(area.context == "family")
        #expect(area.createdAt == Date.fromISO("2026-11-01T09:30:00Z"))
        #expect(area.syncStatus == .synced)
        #expect(area.lastSyncedAt != nil)

        // A legacy row with a null context, and one missing sort_order and created_at.
        let legacy = try #require(RowMapper.toModel(GoalArea.self, from: [
            "id": .string(UUID().uuidString.lowercased()),
            "user_id": .string(user.uuidString.lowercased()),
            "name": .string("Garden"),
            "sort_order": .integer(1),
            "context": .null,
            "created_at": .string("2026-11-01T09:30:00Z"),
        ]))
        #expect(legacy.context == nil)
        #expect(legacy.name == "Garden")
        let before = Date()
        let sparse = try #require(RowMapper.toModel(GoalArea.self, from: [
            "id": .string(UUID().uuidString.lowercased()),
            "user_id": .string(user.uuidString.lowercased()),
            "name": .string("Reading"),
        ]))
        #expect(sparse.sortOrder == 0)
        #expect(sparse.context == nil)
        #expect(sparse.createdAt >= before)

        let nameless = RowMapper.toModel(GoalArea.self, from: [
            "id": .string(UUID().uuidString.lowercased()),
            "user_id": .string(user.uuidString.lowercased()),
            "sort_order": .integer(0),
        ])
        #expect(nameless == nil)
    }
}
