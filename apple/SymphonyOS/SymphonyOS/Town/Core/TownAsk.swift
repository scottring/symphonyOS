import Foundation

/// Which of the add box's two jobs the words are for: writing a thing down, or asking Symphony to
/// answer or change something. Only a first guess: the box says which it will do before it's sent,
/// and one tap changes it.
enum TownAsk {
    private static let questions: Set<String> = [
        "what", "what's", "whats", "when", "when's", "who", "who's", "whose", "where", "where's", "why", "how", "how's", "which",
        "is", "are", "am", "did", "does", "should",
    ]
    private static let openers = ["can you ", "could you ", "would you ", "will you ", "do i ", "do we ", "have i ", "have we ", "show me ", "tell me ", "help me "]
    /// Words that change something already there, when they name it.
    private static let moves: Set<String> = ["move", "reschedule", "postpone", "push", "shift", "change", "bump"]
    private static let ends: Set<String> = ["cancel", "delete", "remove", "skip", "rename", "complete", "mark", "untick", "undo"]
    private static let small: Set<String> = ["with", "from", "this", "that", "until", "till", "into", "next", "week", "today", "tomorrow", "tonight", "later", "done", "back", "over", "them", "their", "your", "everything",
                                             "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "morning", "afternoon", "evening"]

    enum Job { case question, change, details
        /// What the box says before it's sent.
        var says: String {
            switch self { case .question: "Symphony will answer"; case .change: "Symphony will do it"; case .details: "Symphony will sort this out" }
        }
    }

    /// Nil: a thing to write down. `known` is what's already there: open things and routines, by name.
    static func job(_ words: String, known: () -> [String]) -> Job? {
        if words.trimmingCharacters(in: .whitespacesAndNewlines).hasSuffix("?") { return .question }
        if teaches(words) { return .change }
        if hasDetails(words) { return .details }
        return request(words, known: known)
    }

    /// A standing fact for Symphony to keep ("remember that Gary is family", "from now on trips go
    /// in Travel"): the assistant saves it to "What Symphony knows". "Remember to buy milk" is a to-do.
    static func teaches(_ words: String) -> Bool {
        let t = words.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return ["remember that ", "remember:", "from now on", "fyi ", "note that "].contains { t.hasPrefix($0) }
    }

    /// Something pasted or packed with facts: a number, an address, a link, or more than a line. As
    /// a to-do's name it would be a paragraph nobody can read, and the number couldn't be tapped.
    static func hasDetails(_ words: String) -> Bool {
        let text = words.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.count > 110 || text.contains(where: \.isNewline) { return true }
        guard text.count >= 7, let find = try? NSDataDetector(types: NSTextCheckingResult.CheckingType([.phoneNumber, .address, .link]).rawValue) else { return false }
        return find.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil
    }

    /// Sent beside the words, so facts end up where they can be used.
    static func hint(_ words: String, picture: Bool) -> String? {
        guard picture || hasDetails(words) else { return nil }
        return """
        (How to handle the \(picture ? "picture" : "details") above, unless I said otherwise: pull out what matters. \
        For a person, practice or business, save or update a contact with the phone and email, and the address in its notes; \
        if an open task is already about them, put the phone, address and facts on that task instead of adding another. \
        For something to do, use a short title of a few words and keep the rest in the notes, with its day and time if it gives one. \
        Only use what is really there; if something can't be read, say which part. Then tell me in a sentence what you saved.)
        """
    }

    private static func request(_ words: String, known: () -> [String]) -> Job? {
        let text = words.trimmingCharacters(in: .whitespacesAndNewlines).lowercased().replacingOccurrences(of: "\u{2019}", with: "'")
        guard !text.isEmpty else { return nil }
        if openers.contains(where: text.hasPrefix) { return .question }
        let all = pieces(text)
        // One word is a thing ("Which", a magazine), not yet a question.
        guard let first = all.first, all.count > 1 else { return nil }
        if questions.contains(first) { return .question }
        let moving = moves.contains(first)
        guard moving || ends.contains(first) else { return nil }
        // "Move the dentist to Friday" changes something; "Move the couch" is a thing to do.
        if moving, !saysWhen(text, all) { return nil }
        let named = Set(all.dropFirst().filter { $0.count >= 4 && !small.contains($0) })
        guard !named.isEmpty else { return nil }
        let about = known().contains { title in
            let its = Set(pieces(title.lowercased()))
            return !its.contains(first) && !its.isDisjoint(with: named)
        }
        return about ? .change : nil
    }

    private static func pieces(_ s: String) -> [String] {
        s.split { !($0.isLetter || $0.isNumber || $0 == "'") }.map(String.init)
    }
    private static func saysWhen(_ text: String, _ all: [String]) -> Bool {
        all.contains { ["later", "week", "month", "today", "tomorrow", "tonight", "weekend"].contains($0) } || CaptureParser.parse(text).date != nil
    }
}
