import Foundation
import Supabase

/// One turn with Symphony's own agent (the `symphony-agent` function), as the
/// signed-in person: what the + sends. The phone has no change card, so it
/// says `cards: false` and the agent saves what it is told with its ordinary
/// writers (supabase/functions/symphony-agent/directMode.ts).
enum SymphonyAgent {
    struct Message: Encodable, Equatable {
        let role: String
        let content: String
        /// Said to the agent with the words, not shown: how to treat them (`TownAsk.hint`).
        var hint: String?
        /// A JPEG (`AskPicture.prepared`).
        var picture: Data?

        private enum Key: String, CodingKey { case role, content }
        private struct Block: Encodable {
            struct Source: Encodable { let type = "base64"; let media_type = "image/jpeg"; let data: String }
            let type: String
            var text: String?
            var source: Source?
        }

        func encode(to encoder: Encoder) throws {
            var box = encoder.container(keyedBy: Key.self)
            try box.encode(role, forKey: .role)
            let words = [content.isEmpty ? "Sort out what's in this picture." : content, hint].compactMap { $0 }.joined(separator: "\n\n")
            if let picture {
                try box.encode([Block(type: "image", source: .init(data: picture.base64EncodedString())), Block(type: "text", text: words)], forKey: .content)
            } else { try box.encode(words, forKey: .content) }
        }
    }

    /// A long talk keeps only its last two pictures: each is sent again with every turn.
    static func light(_ messages: [Message]) -> [Message] {
        let old = Set(messages.indices.filter { messages[$0].picture != nil }.dropLast(2))
        return messages.enumerated().map { i, m in
            guard old.contains(i) else { return m }
            return Message(role: m.role, content: m.content.isEmpty ? "(an earlier picture)" : m.content, hint: m.hint)
        }
    }

    /// How a turn ended, in words to show and whether anything was written.
    struct Reply: Equatable {
        var text: String
        /// Rows were written (or may have been): Today reads again.
        var wrote = false
        /// Nothing was written and the words are still the person's to keep.
        var failed = false
    }

    /// The stream's events, every field optional: the server may add more.
    struct Event: Decodable {
        struct Outcome: Decodable { let state: String? }
        let type: String
        var reply: String?
        var message: String?
        var ok: Bool?
        var outcome: Outcome?
    }

    static func event(line: String) -> Event? {
        guard line.hasPrefix("data:") else { return nil }
        return try? JSONDecoder().decode(Event.self, from: Data(line.dropFirst(5).utf8))
    }

    /// The turn so far, read from its events. A stream that stops without
    /// `done` is never reported as finished.
    struct Turn {
        private(set) var reply: Reply?
        private var wrote = false
        private var proposed = false
        /// The server has the words: a break after this may still have saved them.
        var reached = false

        mutating func take(_ event: Event) {
            switch event.type {
            case "tool_result": if event.ok == true { wrote = true }
            // A server that has not learned `cards: false` yet: nothing on a card is saved.
            case "change_set", "proposal": proposed = true
            case "done":
                var text = event.reply?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                if proposed && !wrote { reply = Reply(text: "That isn't saved. Save it below, or try again.", failed: true); return }
                if text.isEmpty { text = wrote ? "Saved." : "Nothing was changed." }
                reply = Reply(text: text, wrote: wrote, failed: event.outcome?.state == "failed")
            case "error":
                reply = broken(event.message)
            default: break
            }
        }

        /// What to say when the turn broke off.
        func broken(_ message: String? = nil) -> Reply {
            if wrote { return Reply(text: "That was cut short. Some of it may be saved; check before saying it again.", wrote: true) }
            if let message { return Reply(text: message, failed: true) }
            // `wrote` here only means "read again": it may have landed.
            return reached ? Reply(text: "The connection dropped. It may or may not be saved; check before saying it again.", wrote: true, failed: true)
                           : Reply(text: "Couldn't reach Symphony. Nothing was saved.", failed: true)
        }
    }

    static func body(messages: [Message], memberId: UUID?, date: Date, turnId: UUID) throws -> Data {
        struct Page: Encodable { let page = "today"; let date: String }
        struct Body: Encodable {
            let messages: [Message]
            let cards = false
            let currentMemberId: String?
            let turnId: String
            let workspaceContext: Page
        }
        return try JSONEncoder().encode(Body(messages: light(messages), currentMemberId: memberId?.uuidString.lowercased(),
                                             turnId: turnId.uuidString.lowercased(),
                                             workspaceContext: Page(date: PlanCalendar.ymd(date))))
    }

    // MARK: Talking through a day

    /// What the agent is told about the draft on the page, every turn (web `changeCardNote`).
    struct DraftNote: Encodable, Equatable {
        struct Op: Encodable, Equatable {
            let op, title: String
            let `where`: String
            var taskId, date, time, question, eventId, routineId, toDate: String?
            var minutes: Int?
        }
        /// "pending", "approved" (saved) or "dismissed".
        let state: String
        let title: String
        let ops: [Op]
        let at: String
        /// The kids' changes still waiting, whole: the agent builds on them, it doesn't redraw them.
        let kids: [LiveKid]?

        init(_ draft: LiveDraft, state: String, now: Date = Date()) {
            self.state = state; title = draft.title; at = LiveDaySave.iso(now)
            let waiting = state == "pending" ? draft.ops.compactMap(\.kid) : []
            kids = waiting.isEmpty ? nil : waiting
            ops = draft.ops.map { Op(op: $0.op, title: $0.title, where: LiveDay.destination($0), taskId: $0.taskId, date: $0.date, time: $0.time, question: $0.question,
                                     eventId: $0.eventId, routineId: $0.routineId, toDate: $0.toDate, minutes: $0.minutes) }
        }
    }

    /// A day being talked through: no `cards: false`, so the agent only reads and drafts; it cannot save.
    static func liveBody(messages: [Message], memberId: UUID?, date: Date, note: DraftNote?, turnId: UUID) throws -> Data {
        struct Page: Encodable { let page = "today"; let date: String }
        struct Day: Encodable { let date: String; let kids = true; let rewards = true }
        struct Body: Encodable {
            let messages: [Message]
            let currentMemberId: String?
            let turnId: String
            let workspaceContext: Page
            let liveDay: Day
            let changeCard: DraftNote?
        }
        let ymd = PlanCalendar.ymd(date)
        return try JSONEncoder().encode(Body(messages: light(messages), currentMemberId: memberId?.uuidString.lowercased(), turnId: turnId.uuidString.lowercased(),
                                             workspaceContext: Page(date: ymd), liveDay: Day(date: ymd), changeCard: note))
    }

    static func draft(line: String) -> LiveDraft? {
        struct Drawn: Decodable { let type: String; let set: LiveDraft }
        guard line.hasPrefix("data:"), let d = try? JSONDecoder().decode(Drawn.self, from: Data(line.dropFirst(5).utf8)), d.type == "change_set" else { return nil }
        return d.set
    }

    /// One turn about the day. Each new draft is handed over as it arrives, before the words. Nil when the
    /// turn failed; nothing can have been saved either way.
    static func talk(_ messages: [Message], memberId: UUID?, date: Date, note: DraftNote?, onDraft: @MainActor @Sendable (LiveDraft) -> Void) async -> LiveReply {
        var words: String?
        do {
            var request = try await request(body: liveBody(messages: messages, memberId: memberId, date: date, note: note, turnId: UUID()))
            request.timeoutInterval = 120
            let (bytes, response) = try await URLSession.shared.bytes(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else {
                var data = Data()
                for try await byte in bytes { data.append(byte); if data.count > 4000 { break } }
                return .failed(refusal(data))
            }
            for try await line in bytes.lines {
                if let draft = draft(line: line) { await onDraft(draft); continue }
                guard let event = event(line: line) else { continue }
                if event.type == "error" { return .failed(event.message) }
                if event.type == "done" { words = event.reply?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "" }
            }
        } catch { if words == nil { return .failed(nil) } }
        return words.map(LiveReply.said) ?? .failed(nil)
    }
    enum LiveReply: Equatable { case said(String), failed(String?) }

    private static func request(body: Data) async throws -> URLRequest {
        let token = try await supabase.auth.session.accessToken
        var request = URLRequest(url: SupabaseConfig.url.appendingPathComponent("functions/v1/symphony-agent"))
        request.httpMethod = "POST"
        request.timeoutInterval = 60
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue(SupabaseConfig.anonKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = body
        return request
    }

    /// A refusal's own words, when it is the AI allowance saying so (web `describeRefusal`).
    static func refusal(_ data: Data) -> String? {
        struct Refusal: Decodable { let error: String?; let code: String? }
        guard let r = try? JSONDecoder().decode(Refusal.self, from: data), r.code?.hasPrefix("ai_") == true else { return nil }
        return r.error
    }

    static func send(_ messages: [Message], memberId: UUID?, date: Date, turnId: UUID) async -> Reply {
        var turn = Turn()
        do {
            let request = try await request(body: body(messages: messages, memberId: memberId, date: date, turnId: turnId))
            let (bytes, response) = try await URLSession.shared.bytes(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else {
                var data = Data()
                for try await byte in bytes { data.append(byte); if data.count > 4000 { break } }
                return turn.broken(refusal(data))
            }
            turn.reached = true
            for try await line in bytes.lines {
                if let event = event(line: line) { turn.take(event) }
            }
            return turn.reply ?? turn.broken()
        } catch {
            if let code = (error as? URLError)?.code, code == .timedOut || code == .networkConnectionLost { turn.reached = true }
            return turn.reply ?? turn.broken()
        }
    }
}
