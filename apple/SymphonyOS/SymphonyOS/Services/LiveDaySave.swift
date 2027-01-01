import Foundation
import CryptoKit
import Supabase

/// How the live day reaches the server. Tests give it one that remembers what it was asked.
protocol LiveDayWire: Sendable {
    /// Throws `LiveDaySave.Refused` when the server said no, anything else when no answer came back.
    func ask(_ method: String, _ path: String, query: [URLQueryItem], headers: [String: String], body: Data?) async throws -> Data
}

/// Saves a day's draft exactly as the website does (web `reviewedChange.ts`, `applyChangeSet.ts`,
/// `calendarMoves.ts`): through the server's journal, so all of it is saved or none is, and Undo puts
/// back exactly what was there, or refuses where somebody has changed it since. It writes as the
/// signed-in person, under the same rules as every other write.
///
/// Appointments live on the real calendar, outside that journal: they are moved first and put back by
/// hand if anything after them fails.
@MainActor
struct LiveDaySave {
    struct Refused: Error { let status: Int; var code: String?; var message: String? }
    struct Receipt: Equatable, Sendable {
        /// Nil when only appointments moved.
        var rows: Rows?
        var moves: [LiveChange] = []
        var kids: [LiveKid] = []
        struct Rows: Equatable, Sendable { let id: String; let attempt: String }
    }
    enum Outcome: Equatable {
        case saved(Receipt)
        /// Something changed since the draft was drawn; nothing was saved.
        case stale(String)
        /// Nothing was saved.
        case failed
        /// No answer came back: saving again first finds out what happened, and never adds a thing twice.
        case unknown
        /// Some of it is saved and could not be put back.
        case partial
    }

    let wire: LiveDayWire
    let userId: UUID
    var members: [FamilyMember] = []
    /// When an appointment starts as the calendar has it now; nil when it isn't loaded.
    var startOf: (String) -> Date? = { _ in nil }
    var now: () -> Date = { Date() }

    // MARK: Save

    func save(_ draft: LiveDraft) async -> Outcome {
        guard draft.beyondPhone.isEmpty else { return .failed }
        let kids = draft.ready.compactMap(\.kid)
        guard !kids.isEmpty else { return await saveOwn(draft.ready, draft) }
        do { for op in draft.ready { if let kid = op.kid, try await isStale(kid) { return .stale(op.title) } } } catch { return .failed }
        let own = await saveOwn(draft.ready.filter { $0.kid == nil }, draft)
        guard case .saved(var receipt) = own else { return own }
        // The kids' part goes last: what reaches a tablet shouldn't vanish again.
        var tried: [LiveKid] = []
        for kid in kids {
            tried.append(kid)        // counted before the answer, as above
            do { try await write(kid) } catch {
                let back = await putBack(kids: tried), ownBack = await undo(receipt)
                return back && ownBack ? .failed : .partial
            }
        }
        receipt.kids = kids
        return .saved(receipt)
    }

    private func putBack(kids: [LiveKid]) async -> Bool {
        var ok = true
        for kid in kids.reversed() { do { try await putBack(kid) } catch { ok = false } }
        return ok
    }

    private func saveOwn(_ ops: [LiveChange], _ draft: LiveDraft) async -> Outcome {
        let moves = ops.filter { $0.op == "event_move" }, rest = ops.filter { $0.op != "event_move" }
        for op in moves {
            guard let t = Self.times(op) else { return .failed }
            // Somebody moved it since the draft was drawn: refuse before writing anything.
            if let at = op.eventId.flatMap(startOf), abs(at.timeIntervalSince(t.from.start)) > 1, abs(at.timeIntervalSince(t.to.start)) > 1 { return .stale(op.title) }
        }
        var moved: [LiveChange] = []
        for op in moves {
            moved.append(op)        // counted before the answer: a lost one may still have moved it
            do { try await move(op, to: Self.times(op)!.to) } catch { return await putBack(moved) ? .failed : .partial }
        }
        guard !rest.isEmpty else { return .saved(Receipt(moves: moves)) }
        let result = await saveRows(rest, draft)
        switch result {
        case .saved(var receipt): receipt.moves = moves; return .saved(receipt)
        // Saving again sets the appointments to the same times, so they stay where the draft put them.
        case .unknown: return .unknown
        case .stale, .failed: return await putBack(moved) ? result : .partial
        case .partial: _ = await putBack(moved); return .partial
        }
    }

    /// False: something was changed since, and the newer change was kept.
    func undo(_ receipt: Receipt) async -> Bool {
        let kids = await putBack(kids: receipt.kids)
        var ok = true
        if let rows = receipt.rows { ok = (try? await undoRows(rows)) ?? false }
        guard ok else { return false }
        return await putBack(receipt.moves) && kids
    }

    // MARK: The journal

    private struct Opened: Decodable { let id: String; let attempt: String; let status: String; let fresh: Bool }
    private struct Payload: Encodable { let ops: [LiveChange]; let weekStart: String; let defaultContext: String? = nil }

    private func saveRows(_ ops: [LiveChange], _ draft: LiveDraft) async -> Outcome {
        let week = PlanCalendar.weekStart(draft.weekStart.flatMap { LiveChange.moment($0, nil) } ?? now())
        let encoder = JSONEncoder(); encoder.outputFormatting = .sortedKeys
        guard let payload = try? encoder.encode(Payload(ops: ops, weekStart: PlanCalendar.ymd(week))),
              let object = try? JSONSerialization.jsonObject(with: payload) else { return .failed }
        // A revised draft is another save; the same draft again is the same one.
        let key = "\(draft.key):\(SHA256.hash(data: payload).map { String(format: "%02x", $0) }.joined())"
        func begin() async throws -> Opened {
            try JSONDecoder().decode(Opened.self, from: await rpc("begin_reviewed_change", ["p_key": key, "p_payload": object]))
        }
        var opened: Opened
        do {
            opened = try await begin()
            if opened.status == "saved" { return .saved(Receipt(rows: .init(id: opened.id, attempt: opened.attempt))) }
            if !opened.fresh {
                // An earlier try may have written some of it before its answer was lost: close it first.
                guard try await undoRows(.init(id: opened.id, attempt: opened.attempt)) else { return .partial }
                opened = try await begin()
            }
        } catch { return .unknown }
        let receipt = Receipt.Rows(id: opened.id, attempt: opened.attempt)
        var stale: String?
        do {
            let ids = try await write(ops, week: week, as: receipt)
            do {
                _ = try await rpc("finish_reviewed_change", ["p_id": receipt.id, "p_attempt": receipt.attempt, "p_ids": ids])
                return .saved(Receipt(rows: receipt))
            } catch is Refused { /* put it back below */ } catch { return .unknown }
        } catch let s as Stale { stale = s.title } catch { }
        do {
            guard try await undoRows(receipt) else { return .partial }
            return stale.map(Outcome.stale) ?? .failed
        } catch { return .unknown }
    }

    private struct Stale: Error { let title: String }

    /// False: refused, because something was changed since. Throws when no answer came back.
    private func undoRows(_ r: Receipt.Rows) async throws -> Bool {
        do {
            let data = try await rpc("undo_reviewed_change", ["p_id": r.id, "p_attempt": r.attempt])
            guard String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines) == "true" else { throw Refused(status: 0) }
            return true
        } catch let e as Refused where e.code == "PT409" || e.code == "42501" { return false }
    }

    private func rpc(_ name: String, _ body: [String: Any]) async throws -> Data {
        try await wire.ask("POST", "rest/v1/rpc/\(name)", query: [], headers: [:], body: JSONSerialization.data(withJSONObject: body))
    }

    // MARK: The rows

    struct Row: Decodable {
        var id: String
        var user_id: String?
        var updated_at: String?
        var completed: Bool?
        var context: String?
        var category: String?
        var parent_task_id: String?
        var scheduled_for: String?
        var bucket: String?
        var week_start: String?
        var month_start: String?
        var season_start: String?
        var weekend_start: String?
        var planned_on: String?
        var dismissed_at: String?
        var is_waiting: Bool?
        var needs_discussion: Bool?
        var linked_activity_type: String?
        var linked_activity_id: String?
        static let columns = "id,user_id,updated_at,completed,context,category,parent_task_id,scheduled_for,bucket,week_start,month_start,season_start,weekend_start,planned_on,dismissed_at,is_waiting,needs_discussion,linked_activity_type,linked_activity_id"
    }
    private struct Commitment: Decodable { let level: String; let period_start: String; let status: String }
    private struct Focus: Decodable { let user_id: String; let date: String }
    private struct Occurrence: Decodable { let id: String; let date: String }
    private struct Id: Decodable { let id: String }

    private func write(_ ops: [LiveChange], week: Date, as receipt: Receipt.Rows) async throws -> [String] {
        // Everything named is read, and checked, before anything is written.
        var tasks: [String: Row] = [:]
        for op in ops {
            if let id = op.taskId, tasks[id] == nil {
                guard let row: Row = try await read("tasks", ["id": "eq.\(id)"], Row.columns).first else { throw Stale(title: op.title) }
                tasks[id] = row
            }
            if let id = op.taskId, let seen = op.seen.flatMap(Self.instant), let at = tasks[id]?.updated_at.flatMap(Self.instant),
               at.timeIntervalSince(seen) > 0.001 { throw Stale(title: op.title) }
            if op.op.hasPrefix("routine_") {
                guard let id = op.routineId, let _: Id = try await read("routines", ["id": "eq.\(id)"], "id").first else { throw Stale(title: op.title) }
            }
        }
        var ids: [String] = []
        for op in ops {
            if op.op == "add" { ids.append(try await add(op, week: week, receipt)); continue }
            if op.op.hasPrefix("routine_") { try await occurrence(op, receipt); ids.append(op.routineId!); continue }
            guard let id = op.taskId, let task = tasks[id] else { throw Stale(title: op.title) }
            switch op.op {
            case "place": try await place(op, task, receipt)
            case "unplace": try await unplace(task, receipt)
            case "someday": try await someday(task, receipt)
            case "assign": try await assign(op, task, receipt)
            case "done": if task.completed != true { try await finish(task, receipt) }
            default: throw Refused(status: 0)
            }
            ids.append(id)
        }
        return ids
    }

    private func add(_ op: LiveChange, week: Date, _ r: Receipt.Rows) async throws -> String {
        let when = op.when
        var row: [String: Any] = [
            "id": UUID().uuidString.lowercased(), "user_id": userId.uuidString.lowercased(), "title": op.title, "completed": false,
            "bucket": when == nil ? "week" : "timed", "category": "task",
            "scope": ScopeRule.scopeForDomain(context: op.context, assignees: [op.assignee.flatMap(UUID.init(uuidString:))], selfMemberId: owner(userId)),
        ]
        if let when {
            row["scheduled_for"] = Self.iso(when); row["is_all_day"] = op.time == nil
            if op.time != nil, let m = op.minutes { row["estimated_duration"] = m }
            if let school = op.school {
                if school != "bring" { row["category"] = school == "homework" ? "homework" : "paper" }
                row["needed_on"] = op.date
            }
        } else { row["week_start"] = PlanCalendar.ymd(week) }
        if let who = op.assignee { row["assigned_to"] = who; row["assigned_to_all"] = [who] }
        if let c = op.context { row["context"] = c }
        if let a = op.areaId { row["area_id"] = a }
        if let g = op.goalId { row["source_id"] = g }
        try await insert("tasks", row, r)
        return row["id"] as! String
    }

    /// A day, with or without a time. Its week and month records follow the day; the person's own
    /// "chosen for" day goes with it; its steps move with it.
    private func place(_ op: LiveChange, _ t: Row, _ r: Receipt.Rows) async throws {
        guard let when = op.when else { throw Refused(status: 0) }
        let day = PlanCalendar.day(when), ymd = PlanCalendar.ymd(day)
        var open = try await commitments(t)
        let weekend = t.weekend_start.flatMap { LiveChange.moment($0, nil) }
        let ownWeekend = weekend.map { day == $0 || day == PlanCalendar.addDays($0, 1) } ?? false
        var carry: [(Commitment, String)] = []
        for (level, period) in [("week", PlanCalendar.ymd(PlanCalendar.weekStart(day))), ("month", PlanCalendar.ymd(PlanCalendar.monthStart(day)))] where !(level == "week" && ownWeekend) {
            for c in open where c.level == level && c.period_start != period { carry.append((c, period)) }
        }
        open.removeAll { c in carry.contains { $0.0.level == c.level && $0.0.period_start == c.period_start } }
        var row: [String: Any] = [
            "scheduled_for": Self.iso(op.time == nil ? day : when), "is_all_day": op.time == nil, "bucket": "timed",
            "week_start": PlanCalendar.ymd(PlanCalendar.weekStart(day)), "month_start": latest(open, "month"), "season_start": latest(open, "season"),
        ]
        if op.time != nil, let m = op.minutes { row["estimated_duration"] = m }
        if weekend != nil && !ownWeekend { row["weekend_start"] = NSNull() }
        if t.dismissed_at != nil && t.category != "paper" { row["dismissed_at"] = NSNull() }

        let focus: [Focus] = try await read("task_focus", ["task_id": "eq.\(t.id)"], "user_id,date")
        let me = userId.uuidString.lowercased(), today = PlanCalendar.ymd(now())
        let mine = focus.filter { $0.user_id.lowercased() == me }.map(\.date)
        let shared = focus.isEmpty ? t.planned_on : nil          // the older, shared "chosen for"
        let old = mine.filter { $0 >= today && $0 != ymd }
        let follows = !old.isEmpty || (shared.map { $0 >= today && $0 != ymd } ?? false)
        if follows && shared != nil { row["planned_on"] = NSNull() }

        try await update("tasks", ["id": "eq.\(t.id)"], row, r)
        for (c, to) in carry { try await commitment(t, c, ["status": "carried", "carried_to": to, "ended_at": Self.iso(now())], r) }
        for d in old { try await change("DELETE", "task_focus", ["task_id": "eq.\(t.id)", "user_id": "eq.\(me)", "date": "eq.\(d)"], nil, r) }
        if follows && !mine.contains(ymd) { try await insert("task_focus", ["task_id": t.id, "user_id": me, "date": ymd], r) }
        try await steps(of: t, ["scheduled_for": row["scheduled_for"]!, "is_all_day": row["is_all_day"]!, "bucket": "timed"], r)
    }

    /// Off its day, still in its week (or its month, or the Inbox when nothing broader holds it).
    private func unplace(_ t: Row, _ r: Receipt.Rows) async throws {
        var open = try await commitments(t)
        let day = t.scheduled_for.flatMap(Self.instant).map(PlanCalendar.day)
        let anchor = day ?? LiveChange.moment(open.filter { $0.level == "week" }.map(\.period_start).max(), nil)
        var stale: (Commitment, String)?
        // A month already over would leave it on a list nobody reads: it goes to the month its day was in.
        if let anchor, let month = open.filter({ $0.level == "month" }).max(by: { $0.period_start < $1.period_start }) {
            let into = PlanCalendar.ymd(PlanCalendar.monthStart(anchor))
            if month.period_start < into {
                stale = (month, into)
                open.removeAll { $0.level == "month" && $0.period_start == month.period_start }
                open.append(Commitment(level: "month", period_start: into, status: "open"))
            }
        }
        let has = Set(open.map(\.level))
        let bucket = has.contains("week") ? "week" : has.contains("month") ? "month" : has.contains("season") ? "quarter"
            : ["inbox", "someday"].contains(t.bucket ?? "") ? t.bucket! : "inbox"
        var row: [String: Any] = ["scheduled_for": NSNull(), "is_all_day": NSNull(), "bucket": bucket,
                                  "week_start": latest(open, "week"), "month_start": latest(open, "month"), "season_start": latest(open, "season")]
        let ymd = day.map(PlanCalendar.ymd)
        if let ymd, t.planned_on == ymd { row["planned_on"] = NSNull() }
        try await update("tasks", ["id": "eq.\(t.id)"], row, r)
        if let (c, into) = stale {
            try await commitment(t, c, ["status": "carried", "carried_to": into, "ended_at": Self.iso(now())], r)
            try await insert("task_commitments", ["task_id": t.id, "level": "month", "period_start": into, "status": "open", "ended_at": NSNull(), "carried_to": NSNull(),
                                                  "created_by": userId.uuidString.lowercased()], r, onConflict: "task_id,level,period_start")
        }
        if let ymd { try await change("DELETE", "task_focus", ["task_id": "eq.\(t.id)", "user_id": "eq.\(userId.uuidString.lowercased())", "date": "eq.\(ymd)"], nil, r) }
        try await steps(of: t, ["scheduled_for": NSNull(), "is_all_day": NSNull()], r)
    }

    private func someday(_ t: Row, _ r: Receipt.Rows) async throws {
        let open = try await commitments(t)
        let stamps: [String: Any] = ["bucket": "someday", "week_start": NSNull(), "month_start": NSNull(), "season_start": NSNull(), "weekend_start": NSNull()]
        try await update("tasks", ["id": "eq.\(t.id)"], stamps.merging(["scheduled_for": NSNull(), "is_all_day": NSNull()]) { a, _ in a }, r)
        for c in open { try await commitment(t, c, ["status": "removed", "ended_at": Self.iso(now())], r) }
        // Each record let go re-files the row on the server; say Someday once more when they're all gone.
        if !open.isEmpty { try await update("tasks", ["id": "eq.\(t.id)"], stamps, r) }
        try await steps(of: t, ["scheduled_for": NSNull(), "is_all_day": NSNull(), "bucket": "someday"], r)
    }

    private func assign(_ op: LiveChange, _ t: Row, _ r: Receipt.Rows) async throws {
        var context = t.context
        // A step with no space of its own is seen by whoever sees what it's a step of.
        if context == nil, let parent = t.parent_task_id { let p: [Row] = try await read("tasks", ["id": "eq.\(parent)"], Row.columns); context = p.first?.context }
        let who = op.assignee.flatMap(UUID.init(uuidString:))
        try await update("tasks", ["id": "eq.\(t.id)"], [
            "assigned_to": op.assignee.map { $0 as Any } ?? NSNull(), "assigned_to_all": op.assignee.map { [$0] } ?? [],
            "scope": ScopeRule.scopeForDomain(context: context, assignees: [who], selfMemberId: owner(t.user_id.flatMap(UUID.init(uuidString:)))),
        ], r)
    }

    private func finish(_ t: Row, _ r: Receipt.Rows) async throws {
        var row: [String: Any] = ["completed": true, "completed_at": Self.iso(now())]
        if t.is_waiting == true { row["is_waiting"] = false; row["waiting_since"] = NSNull(); row["waiting_for"] = NSNull() }
        if t.needs_discussion == true { row["needs_discussion"] = false; row["discussion_note"] = NSNull() }
        try await update("tasks", ["id": "eq.\(t.id)"], row, r)
        try await change("PATCH", "tasks", ["parent_task_id": "eq.\(t.id)", "completed": "eq.false"], ["completed": true], r)
        // Bought from a list: its line is ticked too.
        if t.linked_activity_type == "list_item", let item = t.linked_activity_id {
            try await change("PATCH", "list_items", ["id": "eq.\(item)"], ["completed": true, "completed_at": Self.iso(now())], r)
        }
    }

    /// One day of a routine: skipped, moved or handed over. The routine itself isn't touched.
    private func occurrence(_ op: LiveChange, _ r: Receipt.Rows) async throws {
        guard let id = op.routineId?.lowercased(), let day = LiveChange.moment(op.date, nil), let ymd = op.date else { throw Refused(status: 0) }
        // The phone has written these ids in capitals, the web in small letters.
        let its = ["entity_type": "eq.routine", "entity_id": "ilike.\(id)"]
        var found: [Occurrence] = try await read("actionable_instances", its.merging(["date": "eq.\(ymd)"]) { a, _ in a }, "id,date")
        if found.isEmpty {
            // One moved to this day from another.
            var q = its.merging(["and": "(deferred_to.gte.\(Self.iso(day)),deferred_to.lt.\(Self.iso(PlanCalendar.addDays(day, 1))))"]) { a, _ in a }
            if op.op == "routine_move" { q["status"] = "eq.deferred" }
            found = try await read("actionable_instances", q, "id,date")
        }
        let row: Occurrence
        if let first = found.first { row = first } else {
            row = Occurrence(id: UUID().uuidString.lowercased(), date: ymd)
            try await insert("actionable_instances", ["id": row.id, "user_id": userId.uuidString.lowercased(), "entity_type": "routine", "entity_id": id, "date": ymd, "status": "pending"], r)
        }
        let set: [String: Any]
        switch op.op {
        case "routine_skip": set = ["status": "skipped", "skipped_at": Self.iso(now())]
        case "routine_who": set = ["assigned_to_override": op.assignee.map { $0 as Any } ?? NSNull()]
        case "routine_move":
            guard let to = op.toDate, let at = LiveChange.moment(to, op.time) else { throw Refused(status: 0) }
            let home = row.date == to
            if op.time != nil { set = ["status": home ? "pending" : "deferred", "deferred_to": Self.iso(at)] }
            else if home { set = ["status": "pending", "deferred_to": NSNull(), "planned_on": NSNull()] }
            else { set = ["status": "deferred", "deferred_to": Self.iso(at), "planned_on": to] }
        default: throw Refused(status: 0)
        }
        try await update("actionable_instances", ["id": "eq.\(row.id)"], set, r)
    }

    /// Its open week, month and season records; a row from before there were any is read by its own stamps.
    private func commitments(_ t: Row) async throws -> [Commitment] {
        let all: [Commitment] = try await read("task_commitments", ["task_id": "eq.\(t.id)"], "level,period_start,status")
        if !all.isEmpty { return all.filter { $0.status == "open" } }
        guard t.completed != true else { return [] }
        return [("season", t.season_start), ("month", t.month_start), ("week", t.week_start)].compactMap { l, s in s.map { Commitment(level: l, period_start: $0, status: "open") } }
    }
    private func latest(_ open: [Commitment], _ level: String) -> Any { open.filter { $0.level == level }.map(\.period_start).max() ?? NSNull() }
    private func commitment(_ t: Row, _ c: Commitment, _ set: [String: Any], _ r: Receipt.Rows) async throws {
        try await change("PATCH", "task_commitments", ["task_id": "eq.\(t.id)", "level": "eq.\(c.level)", "period_start": "eq.\(c.period_start)", "status": "eq.open"], set, r)
    }
    private func steps(of t: Row, _ set: [String: Any], _ r: Receipt.Rows) async throws {
        guard t.parent_task_id == nil else { return }
        try await change("PATCH", "tasks", ["parent_task_id": "eq.\(t.id)"], set, r)
    }
    private func owner(_ user: UUID?) -> UUID? { ScopeRule.memberForAuthUser(in: members, authUserId: user)?.id }

    // MARK: Asking

    private func read<T: Decodable>(_ table: String, _ filter: [String: String], _ columns: String) async throws -> [T] {
        let query = [URLQueryItem(name: "select", value: columns)] + filter.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
        return try JSONDecoder().decode([T].self, from: await wire.ask("GET", "rest/v1/\(table)", query: query, headers: [:], body: nil))
    }
    /// Every write carries the save it belongs to; that is what lets the server take it all back.
    @discardableResult
    private func change(_ method: String, _ table: String, _ filter: [String: String], _ set: [String: Any]?, _ r: Receipt.Rows, prefer: String = "return=representation", onConflict: String? = nil) async throws -> Data {
        let query = filter.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) } + (onConflict.map { [URLQueryItem(name: "on_conflict", value: $0)] } ?? [])
        return try await wire.ask(method, "rest/v1/\(table)", query: query,
                                  headers: ["x-symphony-command": r.id, "x-symphony-attempt": r.attempt, "Prefer": prefer],
                                  body: set.map { try JSONSerialization.data(withJSONObject: $0) })
    }
    private func insert(_ table: String, _ row: [String: Any], _ r: Receipt.Rows, onConflict: String? = nil) async throws {
        try await change("POST", table, [:], row, r, prefer: onConflict == nil ? "return=minimal" : "return=minimal,resolution=merge-duplicates", onConflict: onConflict)
    }
    /// The one row it names must change: none means this person may not change it, or it's gone.
    private func update(_ table: String, _ filter: [String: String], _ set: [String: Any], _ r: Receipt.Rows) async throws {
        let data = try await change("PATCH", table, filter, set, r)
        guard (try? JSONSerialization.jsonObject(with: data) as? [Any])?.isEmpty == false else { throw Refused(status: 404) }
    }

    // MARK: Appointments

    typealias Span = (start: Date, end: Date)
    nonisolated static func length(_ op: LiveChange) -> TimeInterval? {
        guard let a = op.seen.flatMap(instant), let b = op.seenEnd.flatMap(instant), b > a else { return nil }
        return b.timeIntervalSince(a)
    }
    nonisolated static func times(_ op: LiveChange) -> (from: Span, to: Span)? {
        guard op.eventId != nil, op.time != nil, let start = op.when, let was = op.seen.flatMap(instant), let length = length(op) else { return nil }
        return ((was, was.addingTimeInterval(length)), (start, start.addingTimeInterval(op.minutes.map { TimeInterval($0 * 60) } ?? length)))
    }
    private func move(_ op: LiveChange, to: Span) async throws {
        let body: [String: Any] = ["eventId": op.eventId!, "calendarId": op.calendarId ?? "primary", "startTime": Self.iso(to.start), "endTime": Self.iso(to.end), "timeZone": TimeZone.current.identifier]
        let data = try await wire.ask("POST", "functions/v1/google-calendar-create-event", query: [], headers: [:], body: JSONSerialization.data(withJSONObject: body))
        // Its refusals arrive as an ordinary answer with an error in it.
        guard let said = try JSONSerialization.jsonObject(with: data) as? [String: Any], said["error"] == nil || said["error"] is NSNull else { throw Refused(status: 200) }
    }
    private func putBack(_ moved: [LiveChange]) async -> Bool {
        var ok = true
        for op in moved.reversed() { do { try await move(op, to: Self.times(op)!.from) } catch { ok = false } }
        return ok
    }

    // MARK: Times

    nonisolated static func iso(_ d: Date) -> String { d.formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true)) }
    /// The database keeps six places after the second; Foundation reads three.
    nonisolated static func instant(_ s: String) -> Date? {
        let plain = s.replacingOccurrences(of: #"\.\d+"#, with: "", options: .regularExpression)
        guard let d = ISO8601DateFormatter().date(from: plain) else { return nil }
        let part = s.range(of: #"\.\d+"#, options: .regularExpression).flatMap { Double("0" + s[$0]) } ?? 0
        return d.addingTimeInterval(part)
    }
}

/// The real one: the signed-in person's own requests, never cached.
struct LiveDayServer: LiveDayWire {
    func ask(_ method: String, _ path: String, query: [URLQueryItem], headers: [String: String], body: Data?) async throws -> Data {
        let token = try await supabase.auth.session.accessToken
        var parts = URLComponents(url: SupabaseConfig.url.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty {
            parts.queryItems = query
            parts.percentEncodedQuery = parts.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        }
        var request = URLRequest(url: parts.url!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        request.httpMethod = method
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue(SupabaseConfig.anonKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        for (k, v) in headers { request.setValue(v, forHTTPHeaderField: k) }
        request.httpBody = body
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            struct Said: Decodable { let code: String?; let message: String? }
            let said = try? JSONDecoder().decode(Said.self, from: data)
            throw LiveDaySave.Refused(status: status, code: said?.code, message: said?.message)
        }
        return data
    }
}
