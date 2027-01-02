import Foundation

/// Saving the kids' part of a draft (web `kidChanges.ts`), after everything else: what reaches a tablet
/// shouldn't vanish again because a task couldn't be moved. Minutes earned are never lowered, by Save or
/// by Undo. It writes as the signed-in parent; the server decides who may.
extension LiveDaySave {
    private struct DayRow: Decodable { let blocks: [LiveKid.Part]; let earns_for: String; let tomorrow: String? }
    private struct MarkRow: Decodable { let block_id: String; let minutes: Int }
    private struct DealRow: Decodable { let id, day, title: String; let promises: [String]; let always_ok: String?; let worth: Int; let earns_for: String; let outcome: String? }
    private struct NoteRow: Decodable { let note: String }

    /// The kid's plan for a day as saved; nil when there is none.
    func kidPlan(_ kid: String, _ day: String) async throws -> LiveKid.Plan? {
        let its = ["family_member_id": "eq.\(kid)", "day": "eq.\(day)"]
        async let days: [DayRow] = rows("kid_days", its, "blocks,earns_for,tomorrow")
        async let marks: [MarkRow] = rows("kid_day_marks", its, "block_id,minutes")
        let (d, m) = try await (days.first, marks)
        return d.map { LiveKid.Plan(blocks: $0.blocks.sorted { $0.start < $1.start }, tomorrow: $0.tomorrow ?? "", earnsFor: $0.earns_for, marks: Dictionary(m.map { ($0.block_id, $0.minutes) }, uniquingKeysWith: { a, _ in a })) }
    }
    private struct NearRow: Decodable { let day: String; let blocks: [LiveKid.Part]; let earns_for: String; let tomorrow: String? }
    private struct NearMark: Decodable { let day, block_id: String; let minutes: Int }
    private struct CreditRow: Decodable { let worth: Int; let earns_for: String; let outcome: String? }

    /// A kid's day with what else counts toward its screen time: the day before and after, and deals kept.
    /// (web `useLiveKids.ts`). Throws when any of it can't be read, so a number is never half of one.
    func read(_ kid: LiveKidDay, _ day: String) async throws -> LiveKidDay {
        guard let at = LiveChange.moment(day, nil) else { return kid }
        let days = [-1, 0, 1].map { PlanCalendar.ymd(PlanCalendar.addDays(at, $0)) }
        let its = ["family_member_id": "eq.\(kid.id)", "day": "in.(\(days.joined(separator: ",")))"]
        async let plans: [NearRow] = rows("kid_days", its, "day,blocks,earns_for,tomorrow")
        async let marks: [NearMark] = rows("kid_day_marks", its, "day,block_id,minutes")
        async let deals: [CreditRow] = rows("kid_deals", its, "worth,earns_for,outcome")
        let (p, m, d) = try await (plans, marks, deals)
        var out = kid
        out.near = Dictionary(p.map { row in
            (row.day, LiveKid.Plan(blocks: row.blocks.sorted { $0.start < $1.start }, tomorrow: row.tomorrow ?? "", earnsFor: row.earns_for,
                                   marks: Dictionary(m.filter { $0.day == row.day }.map { ($0.block_id, $0.minutes) }, uniquingKeysWith: { a, _ in a })))
        }, uniquingKeysWith: { a, _ in a })
        out.plan = out.near[day].flatMap { $0.blocks.isEmpty ? nil : $0 }
        out.credits = d.compactMap { d in d.outcome == "did" ? .init(earnsFor: d.earns_for, minutes: d.worth) : d.outcome == "help" ? .init(earnsFor: d.earns_for, minutes: d.worth / 2) : nil }
        return out
    }

    /// How one hour went, saved at once like a tick. Nil takes the answer back.
    func markHour(_ kid: LiveKidDay, _ day: String, _ block: String, _ minutes: Int?) async -> Bool {
        do {
            let its = ["family_member_id": "eq.\(kid.id)", "day": "eq.\(day)", "block_id": "eq.\(block)"]
            if let minutes { try await mark(LiveKid(kind: "day", kidId: kid.id, kidName: kid.name, owner: kid.owner, day: day), block, minutes) } else { try await remove("kid_day_marks", its) }
            return true
        } catch { return false }
    }

    enum PlanSave: Equatable { case saved, changed, failed }
    /// A plan changed by hand. Refused when somebody changed or marked it since it was opened.
    func savePlan(_ kid: LiveKidDay, _ day: String, _ plan: LiveKid.Plan, was: LiveKid.Plan?) async -> PlanSave {
        do {
            let now = try await kidPlan(kid.id, day), saved = now.flatMap { $0.blocks.isEmpty ? nil : $0 }
            guard saved == nil ? was == nil : saved!.says(was) && saved!.marks == was!.marks else { return .changed }
            var next = plan
            if was == nil, let now { next.tomorrow = now.tomorrow }
            try await saveDay(LiveKid(kind: "day", kidId: kid.id, kidName: kid.name, owner: kid.owner, day: day), next)
            return .saved
        } catch { return .failed }
    }

    private struct UseRow: Decodable { let entity_id, date: String }
    private struct KeptRow: Decodable { let id: String }
    private struct HiddenRow: Decodable { let item: String; let day: String? }

    /// Which routines the family still does: the last four weeks of check-offs (web `useRoutineUse.ts`).
    func routineUse() async -> DaySort.Use {
        let today = now(), since = PlanCalendar.ymd(PlanCalendar.addDays(today, -DaySort.useDays)), page = 1000
        var all: [(id: String, day: String)] = []
        for n in 0..<6 {
            let q = [("select", "entity_id,date"), ("entity_type", "eq.routine"), ("status", "eq.completed"), ("date", "gte.\(since)"), ("date", "lte.\(PlanCalendar.ymd(today))"),
                     ("order", "date.desc,id"), ("limit", "\(page)"), ("offset", "\(n * page)")].map { URLQueryItem(name: $0.0, value: $0.1) }
            guard let data = try? await wire.ask("GET", "rest/v1/actionable_instances", query: q, headers: [:], body: nil),
                  let rows = try? JSONDecoder().decode([UseRow].self, from: data) else { return .unknown }
            all += rows.map { ($0.entity_id, $0.date) }
            if rows.count < page { break }
        }
        return .known(DaySort.countUse(all))
    }
    /// Routines kept on the timeline whatever was checked off; nil when it couldn't be read.
    func keptRoutines() async -> Set<String>? {
        let found: [KeptRow]? = try? await rows("routines", ["show_on_day_grid": "eq.true"], "id")
        return found.map { Set($0.map { $0.id.lowercased() }) }
    }
    /// For good, and for everyone.
    func keepRoutine(_ id: String) async -> Bool {
        do { try await patch("routines", ["id": "eq.\(id)"], ["show_on_timeline": true, "show_on_day_grid": true]); return true } catch { return false }
    }

    private var mine: [String: String] { ["user_id": "eq.\(userId.uuidString.lowercased())"] }
    /// What this person hid, for a day; nil when it couldn't be read.
    func hidden(on ymd: String) async -> Set<DaySort.Hidden>? {
        let found: [HiddenRow]? = try? await rows("timeline_hidden", mine.merging(["or": "(day.is.null,day.eq.\(ymd))"]) { a, _ in a }, "item,day")
        return found.map { Set($0.map { .init(item: $0.item, day: $0.day) }) }
    }
    func setHidden(_ h: DaySort.Hidden, _ hide: Bool) async -> Bool {
        do {
            if hide { try await post("timeline_hidden", ["user_id": userId.uuidString.lowercased(), "item": h.item, "day": h.day.map { $0 as Any } ?? NSNull()]) }
            else { try await remove("timeline_hidden", mine.merging(["item": "eq.\(h.item)", "day": h.day.map { "eq.\($0)" } ?? "is.null"]) { a, _ in a }) }
            return true
        } catch let e as Refused where e.code == "23505" { return true }        // already hidden
        catch { return false }
    }

    private func kidDeal(_ id: String) async throws -> (LiveKid.Deal, outcome: String?)? {
        let found: [DealRow] = try await rows("kid_deals", ["id": "eq.\(id)"], "id,day,title,promises,always_ok,worth,earns_for,outcome")
        return found.first.map { (LiveKid.Deal(id: $0.id, day: $0.day, title: $0.title, promises: $0.promises, alwaysOk: $0.always_ok ?? "", worth: $0.worth, earnsFor: $0.earns_for), $0.outcome) }
    }
    private func kidNote(_ c: LiveKid) async throws -> String {
        let found: [NoteRow] = try await rows("kid_day_notes", ["family_member_id": "eq.\(c.kidId)", "day": "eq.\(c.day)"], "note")
        return found.first?.note ?? ""
    }

    /// Did someone change it since it was drawn? Already as drawn counts as no.
    func isStale(_ c: LiveKid) async throws -> Bool {
        switch c.kind {
        case "day":
            guard let plan = c.plan else { return true }
            let now = try await kidPlan(c.kidId, c.day)
            if plan.says(now) { return false }
            guard let now else { return c.planWas != nil }
            guard now.says(c.planWas) else { return true }
            // An hour marked since then stays as it was planned.
            return now.blocks.contains { b in now.marks[b.id] != nil && c.planWas?.marks[b.id] == nil && plan.blocks.first { $0.id == b.id } != b }
        case "note":
            let now = try await kidNote(c)
            return now != c.noteWas ?? "" && now != c.note
        default:
            guard let deal = c.deal else { return true }
            let now = try await kidDeal(deal.id)
            if c.kind == "outcome" { return now == nil || (now!.outcome != c.outcomeWas && now!.outcome != c.outcome) }
            return now?.0 != deal && (now?.0 != c.dealWas || now?.outcome != nil)
        }
    }

    func write(_ c: LiveKid) async throws {
        switch c.kind {
        case "day":
            guard let plan = c.plan else { throw Refused(status: 0) }
            let now = try await kidPlan(c.kidId, c.day)
            if !plan.says(now) { try await saveDay(c, plan) }
            for (id, minutes) in plan.marks.sorted(by: { $0.key < $1.key }) where c.planWas?.marks[id] != minutes && (now?.marks[id] ?? -1) < minutes { try await mark(c, id, minutes) }
        case "deal":
            guard let deal = c.deal else { throw Refused(status: 0) }
            if c.dealWas != nil { try await patch("kid_deals", ["id": "eq.\(deal.id)"], Self.words(deal)) }
            else if try await kidDeal(deal.id) == nil { try await post("kid_deals", Self.words(deal).merging(["id": deal.id, "user_id": c.owner, "family_member_id": c.kidId]) { a, _ in a }) }
        case "outcome": try await close(c, c.outcome)
        default: try await saveNote(c, c.note ?? "")
        }
    }

    /// Puts back what was there. Throws when it couldn't, or when a child has earned minutes on it since.
    func putBack(_ c: LiveKid) async throws {
        switch c.kind {
        case "day":
            guard let plan = c.plan, let now = try await kidPlan(c.kidId, c.day) else { return }
            let kept = Set(c.planWas?.blocks.map(\.id) ?? [])
            let mine = plan.marks.filter { c.planWas?.marks[$0.key] != $0.value && now.marks[$0.key] == $0.value }
            if now.marks.contains(where: { !kept.contains($0.key) && mine[$0.key] != $0.value }) { throw Refused(status: 409) }
            guard let was = c.planWas else { try await remove("kid_days", day(c)); return }
            if !was.says(now) { try await saveDay(c, was) }
            for id in mine.keys.sorted() {
                if let m = was.marks[id] { try await mark(c, id, m) } else { try await remove("kid_day_marks", day(c).merging(["block_id": "eq.\(id)"]) { a, _ in a }) }
            }
        case "deal":
            guard let deal = c.deal else { return }
            if let was = c.dealWas { try await patch("kid_deals", ["id": "eq.\(was.id)"], Self.words(was)) } else { try await remove("kid_deals", ["id": "eq.\(deal.id)"]) }
        case "outcome": try await close(c, c.outcomeWas)
        default: try await saveNote(c, c.noteWas ?? "")
        }
    }

    // MARK: The rows

    private func day(_ c: LiveKid) -> [String: String] { ["family_member_id": "eq.\(c.kidId)", "day": "eq.\(c.day)"] }
    private static func words(_ d: LiveKid.Deal) -> [String: Any] {
        ["day": d.day, "title": d.title, "promises": d.promises, "always_ok": d.alwaysOk, "worth": d.worth, "earns_for": d.earnsFor]
    }
    private func saveDay(_ c: LiveKid, _ p: LiveKid.Plan) async throws {
        let blocks: [[String: Any]] = p.blocks.map { b in
            var out: [String: Any] = ["id": b.id, "start": b.start, "what": b.what, "goal": b.goal, "earns": b.earns]
            if let worth = b.worth { out["worth"] = worth }
            if let prize = b.prize { out["prize"] = prize }
            return out
        }
        try await post("kid_days", ["user_id": c.owner, "family_member_id": c.kidId, "day": c.day, "blocks": blocks, "earns_for": p.earnsFor, "tomorrow": p.tomorrow, "updated_at": Self.iso(now())], over: "family_member_id,day")
    }
    private func mark(_ c: LiveKid, _ id: String, _ minutes: Int) async throws {
        try await post("kid_day_marks", ["user_id": c.owner, "family_member_id": c.kidId, "day": c.day, "block_id": id, "minutes": minutes, "marked_at": Self.iso(now())], over: "family_member_id,day,block_id")
    }
    private func close(_ c: LiveKid, _ outcome: String?) async throws {
        guard let id = c.deal?.id else { throw Refused(status: 0) }
        try await patch("kid_deals", ["id": "eq.\(id)"], ["outcome": outcome.map { $0 as Any } ?? NSNull(), "closed_at": outcome == nil ? NSNull() : Self.iso(now())])
    }
    private func saveNote(_ c: LiveKid, _ note: String) async throws {
        if note.isEmpty { try await remove("kid_day_notes", day(c)); return }
        try await post("kid_day_notes", ["user_id": c.owner, "family_member_id": c.kidId, "day": c.day, "note": note, "updated_at": Self.iso(now())], over: "family_member_id,day")
    }

    private func rows<T: Decodable>(_ table: String, _ filter: [String: String], _ columns: String) async throws -> [T] {
        try JSONDecoder().decode([T].self, from: await wire.ask("GET", "rest/v1/\(table)", query: Self.query(filter.merging(["select": columns]) { a, _ in a }), headers: [:], body: nil))
    }
    private static func query(_ q: [String: String]) -> [URLQueryItem] { q.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) } }
    private func post(_ table: String, _ row: [String: Any], over: String? = nil) async throws {
        _ = try await wire.ask("POST", "rest/v1/\(table)", query: over.map { Self.query(["on_conflict": $0]) } ?? [],
                               headers: ["Prefer": over == nil ? "return=minimal" : "return=minimal,resolution=merge-duplicates"], body: JSONSerialization.data(withJSONObject: row))
    }
    /// The one row it names must change: none means this person may not change it, or it's gone.
    private func patch(_ table: String, _ filter: [String: String], _ set: [String: Any]) async throws {
        let data = try await wire.ask("PATCH", "rest/v1/\(table)", query: Self.query(filter), headers: ["Prefer": "return=representation"], body: JSONSerialization.data(withJSONObject: set))
        guard (try? JSONSerialization.jsonObject(with: data) as? [Any])?.isEmpty == false else { throw Refused(status: 404) }
    }
    private func remove(_ table: String, _ filter: [String: String]) async throws {
        _ = try await wire.ask("DELETE", "rest/v1/\(table)", query: Self.query(filter), headers: ["Prefer": "return=minimal"], body: nil)
    }
}
