import Foundation
import Observation

/// The conversation about one day, and its draft: what was said, each version of the draft, and what
/// became of it. The page draws it; nothing is saved until the person says so.
@Observable @MainActor
final class LiveDayTalk {
    /// What it needs from outside; tests and the demo give their own.
    struct Services {
        var talk: (_ messages: [SymphonyAgent.Message], _ note: SymphonyAgent.DraftNote?, _ day: Date, _ onDraft: @MainActor @Sendable (LiveDraft) -> Void) async -> SymphonyAgent.LiveReply
        var save: (LiveDraft) async -> LiveDaySave.Outcome
        var undo: (LiveDaySave.Receipt) async -> Bool
        /// What's only on this phone goes up first, so the server knows it.
        var push: () async -> Void
        /// The day is read again once something was saved or undone.
        var reload: () async -> Void
    }
    enum Saving: Equatable {
        case none, saving
        /// No answer came back: it may have saved.
        case unknown
        /// Part of it saved and stayed.
        case stuck
    }

    private(set) var messages: [SymphonyAgent.Message] = []
    /// Each version of the draft, so Undo steps back one at a time.
    private(set) var drafts: [LiveDraft] = []
    private(set) var busy = false
    private(set) var saving = Saving.none
    private(set) var receipt: LiveDaySave.Receipt?
    /// The last thing that went wrong, in words.
    private(set) var problem: String?
    /// The day the draft is about.
    private(set) var day: Date?
    /// The day as it was drawn when a save or an Undo began: held still until the day has been read again.
    private(set) var held: LiveDay?
    @ObservationIgnored private var settled: (LiveDraft, String)?
    /// The newest answer was read on the phone, with no AI (`PlainEntry`): the words, and the drafts as
    /// they were before them, so Symphony can be asked instead.
    private(set) var free: Free?
    struct Free: Equatable { let text: String; let drafts: [LiveDraft]; let count: Int }
    var readHere: Bool { !busy && saving == .none && free?.count == messages.count }
    @ObservationIgnored private var talkId = UUID()

    var draft: LiveDraft? { drafts.last }
    var before: [String: String] { drafts.dropLast().last?.addTimes ?? [:] }
    var beyondPhone: String? {
        guard let first = draft?.beyondPhone.first else { return nil }
        return "The phone can’t save “\(first.title)” yet. Take it out here, or change that one on the website."
    }
    var canSave: Bool { draft.map { !$0.ready.isEmpty && $0.beyondPhone.isEmpty } == true && !busy && (saving == .none || saving == .unknown) }
    var canUndo: Bool { !busy && saving == .none && (draft != nil || receipt != nil) }
    var canTalk: Bool { !busy && saving != .saving && saving != .unknown }
    var state: String {
        switch saving {
        case .saving: "Saving…"
        case .unknown: "Not sure it saved"
        case .stuck: "Partly saved"
        case .none: draft != nil ? "Not saved yet" : receipt != nil ? "Saved" : "As planned now"
        }
    }

    private static func matches(_ text: String, _ pattern: String) -> Bool { text.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil }
    /// "Save it", "yes, go ahead": the draft is waiting, so this is the answer to it.
    static func approves(_ text: String) -> Bool {
        matches(text, #"^\s*(?:ok(?:ay)?[,.]?\s*)?(?:yes[,.]?\s*)?(?:approve(?:d| (?:it|all|them|everything|(?:these|the|all the) changes))?|save(?: (?:it|them|the day|(?:these|the) changes))?|go ahead|do it)[.!]*\s*$"#)
    }
    static func undoes(_ text: String) -> Bool { matches(text, #"^\s*undo(?: (?:that|it|the last change))?[.!]*\s*$"#) }

    /// False: it didn't go through, and the words are still the person's to send again.
    /// `plain`: what is on the day, so a plain entry can be read here instead of by the AI.
    func say(_ text: String, about date: Date, with s: Services, plain: PlainEntry.Day? = nil) async -> Bool {
        let words = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !words.isEmpty, canTalk else { return false }
        problem = nil
        free = nil
        if canSave, Self.approves(words) {
            messages.append(.init(role: "user", content: words))
            await save(with: s)
            if draft == nil && receipt != nil { messages.append(.init(role: "assistant", content: "Saved.")) }
            return true
        }
        if canUndo, Self.undoes(words) {
            messages.append(.init(role: "user", content: words))
            await undo(with: s)
            if problem == nil { messages.append(.init(role: "assistant", content: "Undone.")) }
            return true
        }
        if saving == .none, var here = plain {
            here.ops = draft?.ops ?? []
            if let read = PlainEntry.read(words, here) {
                let was = drafts
                messages.append(.init(role: "user", content: words))
                day = date
                if read.ops.isEmpty {
                    if let draft { settled = (draft, "dismissed") }
                    drafts = []
                } else {
                    take(LiveDraft(key: "plain-\(UUID().uuidString.lowercased())", title: draft?.title ?? "Changes to the day", ops: read.ops, weekStart: draft?.weekStart))
                }
                messages.append(.init(role: "assistant", content: read.say))
                free = Free(text: words, drafts: was, count: messages.count)
                return true
            }
        }
        let mine = talkId
        messages.append(.init(role: "user", content: words))
        busy = true
        day = date
        await s.push()
        let note = draft.map { SymphonyAgent.DraftNote($0, state: "pending") } ?? settled.map { SymphonyAgent.DraftNote($0.0, state: $0.1) }
        var sent = Array(messages.suffix(40))
        if let first = sent.firstIndex(where: { $0.role == "user" }) { sent.removeFirst(first) }
        var drew = false
        let reply = await s.talk(sent, note, date) { [weak self] draft in
            guard let self, self.talkId == mine else { return }
            drew = true
            self.take(draft)
        }
        guard talkId == mine else { return true }
        busy = false
        switch reply {
        case .said(let said):
            messages.append(.init(role: "assistant", content: said.isEmpty ? (drew ? "It’s on the day now." : "Say that another way?") : said))
            return true
        case .failed(let why):
            if drew { messages.append(.init(role: "assistant", content: "That was cut short, but the day shows what I had.")); return true }
            messages.removeLast()
            problem = why ?? "That didn’t go through. Your day is unchanged; try saying it again."
            return false
        }
    }

    /// The same words, to Symphony this time: what was read here comes back off first.
    func askInstead(about date: Date, with s: Services) async -> Bool {
        guard readHere, canTalk, let f = free, messages.count >= 2 else { return false }
        free = nil
        drafts = f.drafts
        messages.removeLast(2)
        return await say(f.text, about: date, with: s)
    }

    private func take(_ draft: LiveDraft) {
        saving = .none
        receipt = nil
        guard !draft.ops.isEmpty else { drafts = []; return }
        if drafts.last?.key == draft.key { drafts[drafts.count - 1] = draft } else { drafts.append(draft) }
    }

    func save(drawn: LiveDay? = nil, with s: Services) async {
        guard canSave, let draft else { return }
        free = nil
        held = drawn
        problem = nil
        saving = .saving
        await s.push()
        switch await s.save(draft) {
        case .saved(let r):
            await s.reload()
            receipt = r; settled = (draft, "approved"); drafts = []; saving = .none
        case .stale(let title):
            await s.reload()
            saving = .none; problem = "“\(title)” has changed since this was drawn, so nothing was saved. Ask again and Symphony will use the latest."
        case .failed: saving = .none; problem = "That didn’t save. Nothing was changed; try again."
        case .unknown: saving = .unknown; problem = "The connection dropped. Check whether it saved before going on."
        case .partial:
            await s.reload()
            saving = .stuck; problem = "Only part of this was saved, because something changed at the same time. Look over your day before going on."
        }
        held = nil
    }

    /// One version of the draft back; with no draft, the save itself.
    func undo(drawn: LiveDay? = nil, with s: Services) async {
        guard canUndo else { return }
        problem = nil
        free = nil
        if let last = drafts.last {
            drafts.removeLast()
            if drafts.isEmpty { settled = (last, "dismissed") }
            return
        }
        guard let receipt else { return }
        held = drawn
        saving = .saving
        if await s.undo(receipt) {
            self.receipt = nil
            if let was = settled?.0 { settled = (was, "dismissed") }
        } else { problem = "That couldn’t all be undone: something has changed since, or the connection dropped. Look over your day." }
        await s.reload()
        saving = .none
        held = nil
    }

    func startOver() {
        guard !busy, saving == .none || saving == .stuck else { return }
        if let draft { settled = (draft, "dismissed") }
        drafts = []; problem = nil; saving = .none; free = nil
    }

    func newTalk() {
        guard canTalk else { return }
        talkId = UUID()
        messages = []; problem = nil; free = nil
    }
}
