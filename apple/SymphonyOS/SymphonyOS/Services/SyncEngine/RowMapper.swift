import Foundation
import SwiftData
import Supabase

/// Maps between Supabase JSON rows and SwiftData models.
enum RowMapper {

    // MARK: - Row → Model

    static func toModel<T: PersistentModel>(_ type: T.Type, from row: [String: AnyJSON]) -> T? {
        switch type {
        case is SymphonyTask.Type:
            return taskFromRow(row) as? T
        case is Project.Type:
            return projectFromRow(row) as? T
        case is Routine.Type:
            return routineFromRow(row) as? T
        case is Contact.Type:
            return contactFromRow(row) as? T
        case is FamilyMember.Type:
            return familyMemberFromRow(row) as? T
        case is ActionableInstance.Type:
            return actionableInstanceFromRow(row) as? T
        case is EventNote.Type:
            return eventNoteFromRow(row) as? T
        case is WeeklyTemplate.Type:
            return weeklyTemplateFromRow(row) as? T
        case is SymphonyList.Type:
            return listFromRow(row) as? T
        case is SymphonyListItem.Type:
            return listItemFromRow(row) as? T
        case is Household.Type:
            return householdFromRow(row) as? T
        case is UserProfile.Type:
            return userProfileFromRow(row) as? T
        case is TaskCommitment.Type:
            return commitmentFromRow(row) as? T
        case is TaskFocus.Type:
            return focusFromRow(row) as? T
        case is Goal.Type:
            return goalFromRow(row) as? T
        case is GoalArea.Type:
            return goalAreaFromRow(row) as? T
        default:
            return nil
        }
    }

    // MARK: - Individual Mappers

    private static func taskFromRow(_ row: [String: AnyJSON]) -> SymphonyTask? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id"),
              let title = row.string("title") else { return nil }

        let task = SymphonyTask(id: id, userId: userId, title: title, syncStatus: .synced)
        fill(task, from: row)
        return task
    }

    /// Writes a server row's values onto a task this device already holds, keeping the same object, so
    /// a details window that has it open keeps editing the real thing (a replaced object went on taking
    /// typing that was never saved or sent: a location typed after an earlier edit's echo was lost).
    static func fill(_ task: SymphonyTask, from row: [String: AnyJSON]) {
        if let title = row.string("title") { task.title = title }
        task.syncStatus = .synced
        task.completed = row.bool("completed") ?? false
        task.completedAt = row.date("completed_at")
        task.isWaiting = row.bool("is_waiting") ?? false
        task.waitingFor = row.string("waiting_for")
        task.waitingSince = row.date("waiting_since")
        task.scheduledFor = row.date("scheduled_for")
        task.deferredUntil = row.date("deferred_until")
        task.deferCount = row.int("defer_count") ?? 0
        task.isAllDay = row.bool("is_all_day") ?? false
        task.isSomeday = row.bool("is_someday") ?? false
        task.bucket = row.string("bucket")
        task.estimatedDuration = row.int("estimated_duration")
        task.context = row.string("context")
        task.category = row.string("category")
        task.notes = row.string("notes")
        task.links = row.codable("links")
        task.phoneNumber = row.string("phone_number")
        task.location = row.string("location")
        task.locationPlaceId = row.string("location_place_id")
        task.contactId = row.uuid("contact_id")
        task.assignedTo = row.uuid("assigned_to")
        task.assignedToAll = row.uuidArray("assigned_to_all")
        task.projectId = row.uuid("project_id")
        task.parentTaskId = row.uuid("parent_task_id")
        task.scope = row.string("scope")
        task.captureId = row.uuid("capture_id")
        task.weekStart = row.date("week_start")
        task.endsOn = row.date("ends_on")
        task.monthStart = row.date("month_start")
        task.seasonStart = row.date("season_start")
        task.weekendStart = row.date("weekend_start")
        task.isGoal = row.bool("is_goal") ?? false
        task.goalTaskId = row.uuid("goal_task_id")
        task.goalId = row.uuid("goal_id")
        task.sourceId = row.uuid("source_id")
        task.areaId = row.uuid("area_id")
        task.plannedOn = row.date("planned_on")
        task.sortOrder = row.int("sort_order")
        task.dismissedAt = row.date("dismissed_at")
        task.place = row.string("place")
        task.linkedTo = row.codable("linked_to")
        task.linkType = row.string("link_type")
        let captureMeta: CaptureMeta? = row.codable("capture_meta")
        task.captureStatus = captureMeta?.status
        task.captureStoragePath = captureMeta?.storage_path
        task.captureSuggestedTaskId = captureMeta?.suggested_task_id.flatMap(UUID.init(uuidString:))
        task.lastSyncedAt = Date()
        task.createdAt = row.date("created_at") ?? Date()
        task.updatedAt = row.date("updated_at") ?? Date()
    }

    private static func projectFromRow(_ row: [String: AnyJSON]) -> Project? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id"),
              let name = row.string("name") else { return nil }

        let project = Project(id: id, userId: userId, name: name, syncStatus: .synced)
        project.status = row.string("status") ?? "not_started"
        project.context = row.string("context")
        project.type = row.string("type")
        project.notes = row.string("notes")
        project.links = row.codable("links")
        project.phoneNumber = row.string("phone_number")
        project.parentId = row.uuid("parent_id")
        project.lastSyncedAt = Date()
        project.createdAt = row.date("created_at") ?? Date()
        project.updatedAt = row.date("updated_at") ?? Date()
        return project
    }

    private static func routineFromRow(_ row: [String: AnyJSON]) -> Routine? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id"),
              let name = row.string("name") else { return nil }

        let pattern: RecurrencePattern = row.codable("recurrence_pattern") ?? RecurrencePattern(type: "daily")
        let routine = Routine(id: id, userId: userId, name: name, recurrencePattern: pattern, syncStatus: .synced)
        routine.routineDescription = row.string("description")
        routine.visibility = row.string("visibility") ?? "active"
        routine.timeOfDay = row.string("time_of_day")
        routine.context = row.string("context")
        routine.assignedTo = row.uuid("assigned_to")
        routine.showOnTimeline = row.bool("show_on_timeline") ?? true
        routine.pinToTimeline = row.bool("pin_to_timeline") ?? false
        routine.showOnWeek = row.bool("show_on_week") ?? false
        routine.keepUntilDone = row.bool("keep_until_done") ?? false
        routine.parentRoutineId = row.uuid("parent_routine_id")
        routine.pausedUntil = row.date("paused_until")
        routine.assignedToAll = row.uuidArray("assigned_to_all")
        routine.scope = row.string("scope")
        routine.lastSyncedAt = Date()
        routine.createdAt = row.date("created_at") ?? Date()
        routine.updatedAt = row.date("updated_at") ?? Date()
        return routine
    }

    private static func listFromRow(_ row: [String: AnyJSON]) -> SymphonyList? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id"),
              let title = row.string("title") else { return nil }

        let list = SymphonyList(id: id, userId: userId, title: title, syncStatus: .synced)
        list.icon = row.string("icon")
        list.category = row.string("category") ?? "general"
        list.visibility = row.string("visibility") ?? "self"
        list.sortOrder = row.int("sort_order") ?? 0
        list.externalSource = row.string("external_source")
        list.externalId = row.string("external_id")
        list.lastSyncedAt = Date()
        list.createdAt = row.date("created_at") ?? Date()
        list.updatedAt = row.date("updated_at") ?? Date()
        return list
    }

    private static func listItemFromRow(_ row: [String: AnyJSON]) -> SymphonyListItem? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id"),
              let listId = row.uuid("list_id"),
              let text = row.string("text") else { return nil }

        // `completed`, not the legacy `is_checked` — both columns still exist,
        // but the web reads and writes `completed`/`completed_at`.
        let item = SymphonyListItem(id: id, userId: userId, listId: listId, text: text, syncStatus: .synced)
        item.note = row.string("note")
        item.completed = row.bool("completed") ?? false
        item.completedAt = row.date("completed_at")
        item.sortOrder = row.int("sort_order") ?? 0
        item.parentItemId = row.uuid("parent_item_id")
        item.externalSource = row.string("external_source")
        item.externalId = row.string("external_id")
        item.lastSyncedAt = Date()
        item.createdAt = row.date("created_at") ?? Date()
        item.updatedAt = row.date("updated_at") ?? Date()
        return item
    }

    private static func contactFromRow(_ row: [String: AnyJSON]) -> Contact? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id"),
              let name = row.string("name") else { return nil }

        let contact = Contact(id: id, userId: userId, name: name, syncStatus: .synced)
        contact.phone = row.string("phone")
        contact.email = row.string("email")
        contact.notes = row.string("notes")
        contact.category = row.string("category")
        contact.birthday = row.date("birthday")
        contact.relationship = row.string("relationship")
        contact.preferences = row.string("preferences")
        contact.lastSyncedAt = Date()
        contact.createdAt = row.date("created_at") ?? Date()
        contact.updatedAt = row.date("updated_at") ?? Date()
        return contact
    }

    private static func familyMemberFromRow(_ row: [String: AnyJSON]) -> FamilyMember? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id"),
              let name = row.string("name"),
              let initials = row.string("initials"),
              let color = row.string("color") else { return nil }

        let member = FamilyMember(id: id, userId: userId, name: name, initials: initials, color: color, syncStatus: .synced)
        member.avatarUrl = row.string("avatar_url")
        member.isFullUser = row.bool("is_full_user") ?? false
        member.displayOrder = row.int("display_order") ?? 0
        member.memberType = row.string("member_type") ?? "core"
        member.roleLabel = row.string("role_label")
        member.typicalInvolvement = row.string("typical_involvement")
        member.authUserId = row.uuid("auth_user_id")
        member.dateOfBirth = row.date("date_of_birth")
        member.lastSyncedAt = Date()
        member.createdAt = row.date("created_at") ?? Date()
        return member
    }

    private static func actionableInstanceFromRow(_ row: [String: AnyJSON]) -> ActionableInstance? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id"),
              let entityType = row.string("entity_type"),
              let entityId = row.string("entity_id"),
              let date = row.date("date") else { return nil }

        let instance = ActionableInstance(id: id, userId: userId, entityType: entityType, entityId: entityId, date: date, syncStatus: .synced)
        instance.status = row.string("status") ?? "pending"
        instance.assignee = row.uuid("assignee")
        instance.assignedToOverride = row.uuid("assigned_to_override")
        instance.deferredTo = row.date("deferred_to")
        instance.completedAt = row.date("completed_at")
        instance.skippedAt = row.date("skipped_at")
        instance.plannedOn = row.date("planned_on")
        instance.lastSyncedAt = Date()
        instance.createdAt = row.date("created_at") ?? Date()
        instance.updatedAt = row.date("updated_at") ?? Date()
        return instance
    }

    private static func eventNoteFromRow(_ row: [String: AnyJSON]) -> EventNote? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id"),
              let googleEventId = row.string("google_event_id") else { return nil }

        let note = EventNote(id: id, userId: userId, googleEventId: googleEventId, syncStatus: .synced)
        note.notes = row.string("notes")
        note.links = row.codable("links")
        note.eventTitle = row.string("event_title")
        note.eventStartTime = row.date("event_start_time")
        note.context = row.string("context")
        note.sharedWithFamily = row.bool("shared_with_family") ?? false
        note.shareNudgeDismissed = row.bool("share_nudge_dismissed") ?? false
        note.assignedTo = row.uuid("assigned_to")
        note.assignedToAll = row.uuidArray("assigned_to_all")
        note.recipeUrl = row.string("recipe_url")
        note.projectId = row.uuid("project_id")
        note.isFree = row.bool("is_free") ?? false
        note.lastSyncedAt = Date()
        note.createdAt = row.date("created_at") ?? Date()
        note.updatedAt = row.date("updated_at") ?? Date()
        return note
    }

    private static func weeklyTemplateFromRow(_ row: [String: AnyJSON]) -> WeeklyTemplate? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id"),
              let weekOf = row.date("week_of") else { return nil }

        let template = WeeklyTemplate(id: id, userId: userId, weekOf: weekOf, syncStatus: .synced)
        template.focusAreas = row.stringArray("focus_areas") ?? []
        template.reviewNotes = row.string("review_notes")
        template.lastSyncedAt = Date()
        template.createdAt = row.date("created_at") ?? Date()
        template.updatedAt = row.date("updated_at") ?? Date()
        return template
    }

    private static func householdFromRow(_ row: [String: AnyJSON]) -> Household? {
        guard let id = row.uuid("id"),
              let ownerId = row.uuid("owner_id") else { return nil }

        let model = Household(id: id, name: row.string("name") ?? "My Household", ownerId: ownerId, syncStatus: .synced)
        model.address = row.string("address")
        model.seasons = row.codable("seasons")
        model.weekStartsOn = row.int("week_starts_on")
        model.edition = row.string("edition")
        model.lastSyncedAt = Date()
        model.createdAt = row.date("created_at") ?? Date()
        model.updatedAt = row.date("updated_at") ?? Date()
        return model
    }

    static func commitmentFromRow(_ row: [String: AnyJSON]) -> TaskCommitment? {
        guard let id = row.uuid("id"),
              let taskId = row.uuid("task_id"),
              let level = row.string("level"),
              let periodStart = row.date("period_start") else { return nil }
        let c = TaskCommitment(id: id, taskId: taskId, level: level, periodStart: periodStart,
                               status: row.string("status") ?? "open",
                               createdBy: row.uuid("created_by"), syncStatus: .synced)
        c.carriedTo = row.date("carried_to")
        c.endedAt = row.date("ended_at")
        c.createdAt = row.date("created_at") ?? Date()
        c.lastSyncedAt = Date()
        return c
    }

    static func focusFromRow(_ row: [String: AnyJSON]) -> TaskFocus? {
        guard let taskId = row.uuid("task_id"),
              let userId = row.uuid("user_id"),
              let date = row.date("date") else { return nil }
        let f = TaskFocus(taskId: taskId, userId: userId, date: date, syncStatus: .synced)
        f.createdAt = row.date("created_at") ?? Date()
        f.lastSyncedAt = Date()
        return f
    }

    private static func goalFromRow(_ row: [String: AnyJSON]) -> Goal? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id"),
              let name = row.string("name"),
              let year = row.int("year") else { return nil }
        let g = Goal(id: id, userId: userId, name: name, year: year)
        g.status = row.string("status") ?? "active"
        g.notes = row.string("notes")
        g.context = row.string("context")
        g.sortOrder = row.int("sort_order") ?? 0
        g.scope = row.string("scope")
        g.areaId = row.uuid("area_id")
        g.lastSyncedAt = Date()
        g.createdAt = row.date("created_at") ?? Date()
        g.updatedAt = row.date("updated_at") ?? Date()
        return g
    }

    private static func goalAreaFromRow(_ row: [String: AnyJSON]) -> GoalArea? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id"),
              let name = row.string("name") else { return nil }
        let a = GoalArea(id: id, userId: userId, name: name, sortOrder: row.int("sort_order") ?? 0,
                         context: row.string("context"), syncStatus: .synced)
        a.createdAt = row.date("created_at") ?? Date()
        a.lastSyncedAt = Date()
        return a
    }

    private static func userProfileFromRow(_ row: [String: AnyJSON]) -> UserProfile? {
        guard let id = row.uuid("id"),
              let userId = row.uuid("user_id") else { return nil }

        let model = UserProfile(id: id, userId: userId, syncStatus: .synced)
        model.onboardingStep = row.string("onboarding_step")
        model.onboardingCompletedAt = row.date("onboarding_completed_at")
        model.homeLocation = row.string("home_location")
        model.homeTimezone = row.string("home_timezone")
        model.lastSyncedAt = Date()
        model.createdAt = row.date("created_at") ?? Date()
        model.updatedAt = row.date("updated_at") ?? Date()
        return model
    }
}

// MARK: - Row Access Helpers

extension Dictionary where Key == String, Value == AnyJSON {
    func string(_ key: String) -> String? {
        guard let value = self[key] else { return nil }
        if case .string(let s) = value { return s }
        return nil
    }

    func bool(_ key: String) -> Bool? {
        guard let value = self[key] else { return nil }
        if case .bool(let b) = value { return b }
        return nil
    }

    func int(_ key: String) -> Int? {
        guard let value = self[key] else { return nil }
        if case .integer(let n) = value { return n }
        if case .double(let n) = value { return Int(n) }
        return nil
    }

    func uuid(_ key: String) -> UUID? {
        guard let s = string(key) else { return nil }
        return UUID(uuidString: s)
    }

    func date(_ key: String) -> Date? {
        guard let s = string(key) else { return nil }
        return Date.fromISO(s) ?? Date.fromDateString(s)
    }

    func stringArray(_ key: String) -> [String]? {
        guard let value = self[key] else { return nil }
        if case .array(let arr) = value {
            return arr.compactMap { item in
                if case .string(let s) = item { return s }
                return nil
            }
        }
        return nil
    }

    func uuidArray(_ key: String) -> [UUID]? {
        guard let arr = stringArray(key) else { return nil }
        return arr.compactMap { UUID(uuidString: $0) }
    }

    func codable<T: Decodable>(_ key: String) -> T? {
        guard let value = self[key] else { return nil }
        do {
            let data = try JSONEncoder().encode(value)
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            return nil
        }
    }
}
