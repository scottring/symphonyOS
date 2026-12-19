import Foundation
import SwiftData
import Supabase

/// The trip helper's state for one trip, behind the trip view (TripHelperViews.swift): what Symphony
/// found when it looked, the talk about it (kept here only), and what it remembers.
@MainActor @Observable
final class TripHelper {
    /// `stillRunning`: somebody else's look outlasted the polling.
    enum Look: Equatable { case idle, looking, limited(String?), failed, stillRunning }
    struct Turn: Identifiable { let id = UUID(); let role: String; let text: String }
    struct Receipt { let text: String; let undoable: Bool }

    var all: [PlanSuggestion] = []
    var look: Look = .idle
    var lookedAt: Date?
    var memory: [String] = []
    var turns: [Turn] = []
    /// A refusal's words, or a save that didn't go through, under the talk bar.
    var replyNote: String?
    var sending = false
    /// The idea whose "Not this" reasons are showing.
    var asking: UUID?
    /// What was settled on this visit, said back once.
    var receipts: [UUID: Receipt] = [:]
    /// Checklist items on their way off ("<id>|<text>").
    var gone: Set<String> = []
    var busy: Set<UUID> = []
    /// Bumped by Retry: the trip view's `.task` is keyed on it, so a retried look ends with the view.
    var attempt = 0
    private var retryAsked = false

    #if DEBUG
    /// Fixtures (the demo): nothing is read or written.
    var fixture = false
    #endif
    private var isFixture: Bool {
        #if DEBUG
        fixture
        #else
        false
        #endif
    }

    var needsYou: [PlanSuggestion] { PlanHelper.grouped(all).needsYou.filter { $0.status == "open" || receipts[$0.id] != nil } }
    var openNeeds: Int { all.filter { $0.kind == "needs_you" && $0.status == "open" }.count }

    /// What shows inside a part: open ideas, notes and checklists, a kept checklist, and this visit's drops.
    func shown(in part: Trips.Part) -> [PlanSuggestion] {
        all.filter { s in
            s.part == part.rawValue && s.kind != "needs_you" &&
                (s.status == "open" || (s.kind == "checklist" && s.status == "kept") || (s.status == "dropped" && receipts[s.id] != nil))
        }
    }
    func openCount(_ part: Trips.Part) -> Int { PlanHelper.grouped(all).byPart[part.rawValue]?.filter { $0.status == "open" }.count ?? 0 }
    func keptList(_ part: Trips.Part) -> Bool { all.contains { $0.part == part.rawValue && $0.kind == "checklist" && $0.status == "kept" } }

    func groups(_ s: PlanSuggestion) -> [PlanSuggestion.Group] {
        (s.payload.groups ?? []).map { g in
            PlanSuggestion.Group(name: g.name, isPrivate: g.isPrivate, items: g.items.filter { !gone.contains("\(s.id)|\($0.text)") })
        }.filter { !$0.items.isEmpty }
    }

    // MARK: Looking

    /// Run from the trip view's `.task`, so leaving the view cancels it (and any polling).
    func start(trip: Trip, userId: UUID) async {
        if isFixture { return }
        if retryAsked {
            retryAsked = false
            await runLook(trip.id)
            return
        }
        let last = await PlanHelper.lastRun(trip: trip.id)
        lookedAt = last?.date
        if PlanHelper.shouldLook(first: trip.first, last: trip.last, lastRun: last?.date, now: Date()) {
            await runLook(trip.id)
        } else {
            await reload(trip.id)
            look = Self.look(for: last?.status)
            if last?.status == "running" { await waitForOthers(trip.id) }
        }
        await loadMemory(userId: userId)
    }

    /// Retry: look again, through the trip view's `.task` (see `attempt`).
    func retry() {
        retryAsked = true
        attempt += 1
    }

    private func runLook(_ trip: UUID) async {
        look = .looking
        // Nil: the view went away before this trip's turn came.
        guard let result = await PlanHelper.lookInTurn(trip: trip, now: Date()) else { return }
        await reload(trip)
        switch result {
        case .ok:
            look = .idle
            lookedAt = Date()
            // Somebody else's look for this trip is still under way: wait for what it finds.
            if all.isEmpty, await PlanHelper.lastRun(trip: trip)?.status == "running" { look = .looking; await waitForOthers(trip) }
        case .limited(let words): look = .limited(words)
        case .failed: look = .failed
        }
    }

    private func waitForOthers(_ trip: UUID) async {
        var status: String? = "running"
        for _ in 0..<6 {
            try? await Task.sleep(for: .seconds(5))
            if Task.isCancelled { return }
            await reload(trip)
            let run = await PlanHelper.lastRun(trip: trip)
            status = run?.status
            if let d = run?.date { lookedAt = d }
            if !all.isEmpty || status != "running" { break }
        }
        look = all.isEmpty && status == "running" ? .stillRunning : Self.look(for: status == "running" ? nil : status)
    }

    private static func look(for status: String?) -> Look {
        switch status { case "running": .looking; case "failed": .failed; case "limited": .limited(nil); default: .idle }
    }

    func reload(_ trip: UUID) async {
        if isFixture { return }
        do {
            all = try await PlanHelper.suggestions(trip: trip)
        } catch {
            // Leaving the view cancels this; that isn't worth a word.
            if !Task.isCancelled { replyNote = "Couldn't load what Symphony found. Try again." }
        }
    }

    /// Both memory notes as lines, newest first: the household's, then the person's own.
    func loadMemory(userId: UUID) async {
        struct Row: Decodable { let content: String? }
        let house: [Row] = (try? await supabase.from("notes").select("content")
            .eq("scope", value: "compound").eq("title", value: "What our household knows")
            .order("created_at", ascending: true).execute().value) ?? []
        let mine: [Row] = (try? await supabase.from("notes").select("content")
            .eq("user_id", value: userId.uuidString.lowercased()).eq("title", value: "What Symphony knows")
            .order("updated_at", ascending: false).limit(1).execute().value) ?? []
        memory = Self.lines(house.compactMap(\.content)).reversed() + Self.lines(mine.compactMap(\.content)).reversed()
    }

    /// "- a fact" lines, de-duplicated; a note edited on the web may be HTML, so its tags are taken out.
    static func lines(_ contents: [String]) -> [String] {
        var seen: Set<String> = []
        return contents.flatMap { c in
            c.replacingOccurrences(of: #"</(p|li|div)>|<br\s*/?>"#, with: "\n", options: .regularExpression)
                .replacingOccurrences(of: #"<[^>]+>"#, with: "", options: .regularExpression)
                .components(separatedBy: "\n")
        }
        .map { $0.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: #"^[-*•]\s*"#, with: "", options: .regularExpression) }
        .filter { !$0.isEmpty && seen.insert($0.lowercased()).inserted }
    }

    // MARK: Keeping, dropping, settling

    @discardableResult
    func set(_ s: PlanSuggestion, _ status: String, reason: String? = nil) async -> Bool {
        if !isFixture {
            busy.insert(s.id)
            defer { busy.remove(s.id) }
            do { try await PlanHelper.setStatus(s.id, status, reason: reason) } catch {
                replyNote = "Couldn't save that. Try again."
                return false
            }
        }
        if let i = all.firstIndex(where: { $0.id == s.id }) { all[i].status = status }
        return true
    }

    /// Keep an idea: it becomes one of the trip's own steps, private when the idea was. Marked kept
    /// first, so a failed save can't leave a task behind for a second tap to duplicate.
    func keep(_ s: PlanSuggestion, part: Trips.Part, trip: Trip, writer: TownWriter) async {
        guard await set(s, "kept") else { return }
        // The title is Symphony's words ("Museum · Sun 10:30"), not a date to read: it stays on the trip.
        guard let t = writer.add(s.payload.title, when: .later, place: part.room ?? trip.task.place,
                                 sharing: s.scope == "individual" ? "personal" : (trip.task.context ?? "family"), parse: false) else {
            await set(s, "open")
            replyNote = "Couldn't save that. Try again."
            return
        }
        t.parentTaskId = trip.task.id
        try? writer.context.save()
    }

    func drop(_ s: PlanSuggestion, reason: String) async {
        asking = nil
        if await set(s, "dropped", reason: reason) {
            receipts[s.id] = Receipt(text: "Dropped \(s.payload.title): “\(reason)”. I won't suggest it again for this trip.", undoable: true)
        }
    }

    func undo(_ s: PlanSuggestion) async {
        if await set(s, "open") { receipts[s.id] = nil }
    }

    func act(_ a: PlanSuggestion.Action, on s: PlanSuggestion, trip: Trip, writer: TownWriter, hotel: String = "") async {
        switch a.kind {
        case "move_task":
            guard let id = a.taskId.flatMap(UUID.init(uuidString:)), let to = a.to.flatMap(Self.day) else {
                replyNote = "Symphony didn't say what to move or where. Open it to move it yourself."
                return
            }
            let task = try? writer.context.fetch(FetchDescriptor<SymphonyTask>(predicate: #Predicate { $0.id == id })).first
            guard let task else { replyNote = "Couldn't find that on this device yet."; return }
            writer.put(task, on: to)
            if await set(s, "done") {
                receipts[s.id] = Receipt(text: "\(task.title) moved to \(to.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day())).", undoable: false)
            }
        case "set_hotel":
            let text = hotel.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty else { return }
            // Where you're staying is the trip's own address, as in TripUnfold's Where you're staying line.
            trip.task.location = text
            trip.task.updatedAt = Date()
            trip.task.syncStatus = .pending
            writer.context.queueSync(table: "tasks", recordId: trip.task.id, type: "update")
            try? writer.context.save()
            if await set(s, "done") { receipts[s.id] = Receipt(text: "Staying at \(text).", undoable: false) }
        default:
            if await set(s, "done") { receipts[s.id] = Receipt(text: "Settled: \(s.payload.title)", undoable: true) }
        }
    }

    /// "2027-02-10" or "2027-02-10T10:00…" → that day.
    static func day(_ s: String) -> Date? {
        let f = DateFormatter()
        f.calendar = PlanCalendar.calendar; f.timeZone = PlanCalendar.calendar.timeZone
        f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"
        return f.date(from: String(s.prefix(10)))
    }

    func keepChecklist(_ s: PlanSuggestion, trip: Trip, writer: TownWriter) async {
        if isFixture {
            if let i = all.firstIndex(where: { $0.id == s.id }) { all[i].status = "kept" }
            return
        }
        busy.insert(s.id)
        defer { busy.remove(s.id) }
        do {
            let list = try await PlanHelper.keepChecklist(s, tripTitle: trip.task.title, ownerId: writer.userId, shared: s.scope != "individual")
            if let i = all.firstIndex(where: { $0.id == s.id }) { all[i].status = "kept"; all[i].keptRef = list }
        } catch { replyNote = "Couldn't add the list. Try again." }
    }

    /// × on a checklist item: taken off the stored list directly, one at a time (the × waits while
    /// busy). No model call: talk is for real conversation.
    func leaveOff(_ item: String, from s: PlanSuggestion, trip: Trip) async {
        guard !busy.contains(s.id) else { return }
        let key = "\(s.id)|\(item)"
        gone.insert(key)
        if isFixture { return }
        busy.insert(s.id)
        defer { busy.remove(s.id) }
        do {
            try await PlanHelper.removeItem(item, from: s.id)
            await reload(trip.id)
            gone.remove(key)
        } catch {
            gone.remove(key)
            replyNote = "Couldn't take that off. Try again."
        }
    }

    // MARK: Talking

    /// Asked "just this trip, or always?": offer both as one tap.
    var asksScope: Bool { turns.last.map { $0.role == "assistant" && $0.text.lowercased().contains("just this trip") } ?? false }

    /// False when nothing was said back (a refusal): the words go back in the bar.
    @discardableResult
    func send(_ words: String, trip: Trip, userId: UUID) async -> Bool {
        let text = words.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !sending else { return true }
        turns.append(Turn(role: "user", text: text))
        replyNote = nil
        sending = true
        let reply = await talk(trip)
        sending = false
        if reply.refused || reply.failed {
            // Not a reply: the words go under the bar and back in it, never into the talk.
            turns.removeLast()
            replyNote = reply.text
            if reply.changed { await reload(trip.id) }
            return false
        }
        turns.append(Turn(role: "assistant", text: reply.text))
        if reply.changed { await reload(trip.id) }
        if !isFixture { await loadMemory(userId: userId) }
        return true
    }

    private func talk(_ trip: Trip) async -> TalkReply {
        #if DEBUG
        if fixture { return TalkReply(text: "In the demo nothing changes. Signed in, I'd change the trip.", changed: false, refused: false) }
        #endif
        return await PlanHelper.talk(trip: trip.id, messages: turns.map { ($0.role, $0.text) }, now: Date())
    }
}
