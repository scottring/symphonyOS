import Foundation
import Supabase

/// One thing the helper holds for a trip (a row of `plan_suggestions`). Shown as "suggested"
/// until the person keeps it. Nothing else in the app reads this table.
struct PlanSuggestion: Decodable, Identifiable {
    let id: UUID
    let taskId: UUID
    let part: String
    let kind: String
    let key: String
    let scope: String
    var status: String
    let payload: Payload
    /// The list a kept checklist became.
    var keptRef: UUID?

    struct Payload: Decodable {
        let title: String
        let why: String?
        let fit: String?
        let link: String?
        let actions: [Action]?
        let groups: [Group]?
    }
    struct Action: Decodable {
        let kind: String
        /// Kept as text: one id that isn't a UUID must not fail the whole list (see `PlanHelper.decodeRows`).
        let taskId: String?
        let to: String?
        let label: String
    }
    struct Group: Decodable {
        let name: String
        let isPrivate: Bool?
        let items: [Item]
        private enum CodingKeys: String, CodingKey { case name, items, isPrivate = "private" }
    }
    struct Item: Decodable {
        let text: String
        let tag: String?
    }

    private enum CodingKeys: String, CodingKey {
        case id, part, kind, key, scope, status, payload
        case taskId = "task_id", keptRef = "kept_ref"
    }
}

enum LookResult: Equatable {
    case ok, limited(String), failed

    /// Reads the function's body: `{ ok: true, … }` is ok, an `ai_…` refusal is limited, anything else failed.
    static func from(data: Data) -> LookResult {
        struct Body: Decodable { let ok: Bool?; let code: String?; let error: String? }
        guard let r = try? JSONDecoder().decode(Body.self, from: data) else { return .failed }
        if r.ok == true { return .ok }
        if r.code?.hasPrefix("ai_") == true { return .limited(r.error ?? "Couldn't look into this yet") }
        return .failed
    }
}

struct TalkReply: Equatable {
    let text: String
    let changed: Bool
    let refused: Bool
    /// Nothing was said back (the function failed or couldn't be reached): the words go under the
    /// bar, never into the talk. `changed` still says whether something was saved before it failed.
    var failed = false

    static let unreachable = "Couldn't reach the helper. Try again."

    /// Reads the function's body: `{ ok, reply, changed }` or `{ ok: false, code, error, changed? }`.
    /// An allowance refusal (`ai_…`) is `refused`, with its own words as the text; any other failure is `failed`.
    static func from(data: Data) -> TalkReply {
        struct Body: Decodable { let ok: Bool?; let reply: String?; let changed: Bool?; let code: String?; let error: String? }
        guard let b = try? JSONDecoder().decode(Body.self, from: data) else {
            return TalkReply(text: unreachable, changed: false, refused: false, failed: true)
        }
        if b.ok == true { return TalkReply(text: b.reply ?? "", changed: b.changed ?? false, refused: false) }
        if b.code?.hasPrefix("ai_") == true { return TalkReply(text: b.error ?? unreachable, changed: b.changed ?? false, refused: true) }
        return TalkReply(text: b.error ?? unreachable, changed: b.changed ?? false, refused: false, failed: true)
    }
}

/// The helper for a dated trip: reads what it saved, asks it to look, talks to it, and
/// keeps or drops what it suggests. Everything runs as the signed-in person (RLS decides what they see).
enum PlanHelper {
    /// A trip with dates, not over, that the helper has not looked into since local midnight.
    static func shouldLook(first: Date?, last: Date?, lastRun: Date?, now: Date) -> Bool {
        guard let first else { return false }
        let cal = PlanCalendar.calendar
        let midnight = cal.startOfDay(for: now)
        if cal.startOfDay(for: last ?? first) < midnight { return false }
        guard let lastRun else { return true }
        return lastRun < midnight
    }

    /// What the trip view shows: the needs-you rows, then the rest by part. Dropped rows are left out;
    /// each list keeps the order it came in (oldest first).
    static func grouped(_ s: [PlanSuggestion]) -> (needsYou: [PlanSuggestion], byPart: [String: [PlanSuggestion]]) {
        let shown = s.filter { $0.status != "dropped" }
        return (shown.filter { $0.kind == "needs_you" },
                Dictionary(grouping: shown.filter { $0.kind != "needs_you" }, by: \.part))
    }

    /// `look`, one trip at a time: the Station shows every upcoming trip at once, so their looks queue
    /// up instead of running side by side. A second ask for a trip already asked for waits for that
    /// look's result. Nil: the caller was cancelled (its view went away) before the look started, and
    /// nobody else was waiting for it, so it never ran. A look that has started runs to the end.
    static func lookInTurn(trip: UUID, now: Date) async -> LookResult? { await LookQueue.shared.look(trip: trip, now: now) }

    private actor LookQueue {
        static let shared = LookQueue()
        private var busy = false
        private var turns: [CheckedContinuation<Void, Never>] = []
        /// Callers waiting on a trip somebody else already asked for.
        private var followers: [UUID: [CheckedContinuation<LookResult?, Never>]] = [:]

        func look(trip: UUID, now: Date) async -> LookResult? {
            if followers[trip] != nil {
                return await withCheckedContinuation { followers[trip, default: []].append($0) }
            }
            followers[trip] = []
            await takeTurn()
            var result: LookResult?
            if !Task.isCancelled || !(followers[trip] ?? []).isEmpty {
                // Its own task, so cancelling the caller doesn't cut off a look half done.
                result = await Task { await PlanHelper.look(trip: trip, now: now) }.value
            }
            for f in followers.removeValue(forKey: trip) ?? [] { f.resume(returning: result) }
            passTurn()
            return result
        }

        private func takeTurn() async {
            if !busy { busy = true; return }
            await withCheckedContinuation { turns.append($0) }
        }

        private func passTurn() {
            if turns.isEmpty { busy = false } else { turns.removeFirst().resume() }
        }
    }

    /// The rows a kept checklist becomes. A shared (family) list never carries a private group.
    static func listItems(_ s: PlanSuggestion, shared: Bool) -> [PlanSuggestion.Item] {
        (s.payload.groups ?? []).filter { !shared || $0.isPrivate != true }.flatMap(\.items)
    }

    static func suggestions(trip: UUID) async throws -> [PlanSuggestion] {
        let response = try await supabase.from("plan_suggestions").select()
            .eq("task_id", value: trip.uuidString.lowercased())
            .order("created_at", ascending: true)
            .execute()
        return try decodeRows(response.data)
    }

    /// The rows one by one: a row that doesn't decode is left out instead of failing the list.
    /// Throws only when the body isn't a list at all.
    static func decodeRows(_ data: Data) throws -> [PlanSuggestion] {
        struct Maybe: Decodable {
            let row: PlanSuggestion?
            init(from decoder: Decoder) throws { row = try? PlanSuggestion(from: decoder) }
        }
        return try JSONDecoder().decode([Maybe].self, from: data).compactMap(\.row)
    }

    /// What the talk sends: its last `max` turns, starting on the person's.
    static func window(_ turns: [(role: String, text: String)], max: Int = 20) -> [(role: String, text: String)] {
        Array(turns.suffix(max).drop { $0.role != "user" })
    }

    /// A checklist's payload with one item (matched without case) taken off, and a group left empty
    /// dropped. Nil when the item isn't on it.
    static func removing(_ text: String, from payload: [String: AnyJSON]) -> [String: AnyJSON]? {
        guard case .array(let groups)? = payload["groups"] else { return nil }
        var removed = false
        let kept: [AnyJSON] = groups.compactMap { g in
            guard case .object(var group) = g, case .array(let items)? = group["items"] else { return g }
            let left = items.filter { item in
                guard case .object(let o) = item, case .string(let t)? = o["text"],
                      t.caseInsensitiveCompare(text) == .orderedSame else { return true }
                removed = true
                return false
            }
            if left.count == items.count { return g }
            if left.isEmpty { return nil }
            group["items"] = .array(left)
            return .object(group)
        }
        guard removed else { return nil }
        var out = payload
        out["groups"] = .array(kept)
        return out
    }

    enum Problem: Error { case gone, notThere }

    /// × on a checklist item: takes it off the stored row straight away, as the signed-in person
    /// (RLS: their own row, or a shared one in their household). Reads the row fresh first, so two
    /// quick taps can't undo each other, and checks the update reached it.
    static func removeItem(_ text: String, from id: UUID) async throws {
        struct Row: Decodable { let payload: [String: AnyJSON] }
        struct Saved: Decodable { let id: UUID }
        let key = id.uuidString.lowercased()
        let rows: [Row] = try await supabase.from("plan_suggestions").select("payload")
            .eq("id", value: key).eq("status", value: "open").execute().value
        guard let payload = rows.first?.payload else { throw Problem.gone }
        guard let next = removing(text, from: payload) else { throw Problem.notThere }
        let saved: [Saved] = try await supabase.from("plan_suggestions").update(["payload": AnyJSON.object(next)])
            .eq("id", value: key).eq("status", value: "open").select("id").execute().value
        if saved.isEmpty { throw Problem.gone }
    }

    /// The newest look for this trip, whoever ran it.
    static func lastRun(trip: UUID) async -> (date: Date, status: String)? {
        struct Row: Decodable { let status: String; let startedAt: String?
            private enum CodingKeys: String, CodingKey { case status, startedAt = "started_at" } }
        let rows: [Row]? = try? await supabase.from("plan_runs").select("status, started_at")
            .eq("task_id", value: trip.uuidString.lowercased())
            .order("started_at", ascending: false).limit(1).execute().value
        guard let row = rows?.first, let s = row.startedAt, let d = parse(s) else { return nil }
        return (d, row.status)
    }

    static func parse(_ s: String) -> Date? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: s) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: s)
    }

    static func look(trip: UUID, now: Date) async -> LookResult {
        guard let data = await post(["action": "look", "taskId": trip.uuidString.lowercased(), "today": PlanCalendar.ymd(now)], timeout: 150) else { return .failed }
        return LookResult.from(data: data)
    }

    static func talk(trip: UUID, messages: [(role: String, text: String)], now: Date) async -> TalkReply {
        let body: [String: Any] = [
            "action": "talk", "taskId": trip.uuidString.lowercased(), "today": PlanCalendar.ymd(now),
            "messages": window(messages).map { ["role": $0.role, "content": $0.text] },
        ]
        guard let data = await post(body, timeout: 120) else {
            return TalkReply(text: TalkReply.unreachable, changed: false, refused: false, failed: true)
        }
        return TalkReply.from(data: data)
    }

    /// Same request shape as `SymphonyAgent.send`: the person's token plus the apikey header.
    private static func post(_ body: [String: Any], timeout: TimeInterval) async -> Data? {
        do {
            let token = try await supabase.auth.session.accessToken
            var request = URLRequest(url: SupabaseConfig.url.appendingPathComponent("functions/v1/plan-helper"))
            request.httpMethod = "POST"
            request.timeoutInterval = timeout
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            request.setValue(SupabaseConfig.anonKey, forHTTPHeaderField: "apikey")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
            let (data, _) = try await URLSession.shared.data(for: request)
            return data
        } catch { return nil }
    }

    static func setStatus(_ id: UUID, _ status: String, reason: String?) async throws {
        var row: [String: AnyJSON] = ["status": .string(status)]
        if let reason { row["reason"] = .string(reason) }
        try await supabase.from("plan_suggestions").update(row).eq("id", value: id.uuidString.lowercased()).execute()
    }

    /// Keeps a checklist as a real list: one `lists` row (family when shared, else self) with a row
    /// per item, then marks the suggestion kept and points `kept_ref` at the list.
    static func keepChecklist(_ s: PlanSuggestion, tripTitle: String, ownerId: UUID, shared: Bool) async throws -> UUID {
        let listId = UUID()
        let list: [String: AnyJSON] = [
            "id": .string(listId.uuidString.lowercased()),
            "user_id": .string(ownerId.uuidString.lowercased()),
            "title": .string("\(s.payload.title) – \(tripTitle)"),
            "category": .string("travel"),
            "visibility": .string(shared ? "family" : "self"),
        ]
        try await supabase.from("lists").insert(list).execute()
        do {
            let items = listItems(s, shared: shared)
            if !items.isEmpty {
                let rows: [[String: AnyJSON]] = items.enumerated().map { i, item in
                    ["user_id": .string(ownerId.uuidString.lowercased()),
                     "list_id": .string(listId.uuidString.lowercased()),
                     "text": .string(item.text),
                     "sort_order": .integer(i)]
                }
                try await supabase.from("list_items").insert(rows).execute()
            }
            try await supabase.from("plan_suggestions")
                .update(["status": AnyJSON.string("kept"), "kept_ref": .string(listId.uuidString.lowercased())])
                .eq("id", value: s.id.uuidString.lowercased()).execute()
        } catch {
            // A later step failed: take the new list back (its items go with it) so a retry doesn't duplicate it.
            _ = try? await supabase.from("lists").delete().eq("id", value: listId.uuidString.lowercased()).execute()
            throw error
        }
        return listId
    }
}
