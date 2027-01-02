import Foundation

/// "Family walk" on a Saturday that already has "Family outing: walk, bike ride or hike" is that Saturday's
/// outing, not a second one (web `sameThing.ts`). Either answer about a pair is remembered.
enum SameThing {
    enum Said: String, CaseIterable { case apart, same }

    private static let dull = Set("the and with for our your my his her their this that time day morning afternoon evening tonight today weekly daily from into some then".split(separator: " ").map(String.init))
    /// Something to get done about a thing isn't the thing: "Buy snacks for dinner".
    private static let errand = #"^\s*(buy|call|text|email|ask|tell|book|order|plan|prep|prepare|pack|pay|find|get|pick|drop|send|check|cancel|move|confirm|make|print|sign|return|clean|set)\b"#
    private static func words(_ s: String) -> Set<String> {
        let bare = s.lowercased().replacingOccurrences(of: #"[’']s\b"#, with: "", options: .regularExpression)
        return Set(bare.split { !$0.isLetter && !$0.isNumber }.map(String.init).filter { $0.count > 2 && !dull.contains($0) }
            .map { $0.replacingOccurrences(of: #"(?<=\p{L}{3})(?:ing|es|s)$"#, with: "", options: .regularExpression).replacingOccurrences(of: "e$", with: "", options: .regularExpression) })
    }

    /// Everything the shorter name says, the longer one says too. Two words in common reach further
    /// through the day than one.
    static func are(_ routine: String, _ at: Date, _ other: String, _ then: Date) -> Bool {
        func isErrand(_ s: String) -> Bool { s.range(of: errand, options: [.regularExpression, .caseInsensitive]) != nil }
        guard isErrand(routine) == isErrand(other) else { return false }
        let a = words(routine), b = words(other), few = a.count <= b.count ? a : b, many = a.count <= b.count ? b : a
        return !few.isEmpty && few.isSubset(of: many) && abs(at.timeIntervalSince(then)) <= (few.count > 1 ? 180 : 90) * 60
    }

    private static func plain(_ s: String) -> String {
        String(s.lowercased().replacingOccurrences(of: #"[^\p{L}\p{N}]+"#, with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces).prefix(200))
    }
    /// Kept beside what they hid, for every day, written as the website writes it.
    static func pair(_ said: Said, _ routine: UUID, _ title: String) -> DaySort.Hidden { .init(item: "\(said.rawValue):\(routine.uuidString.lowercased()):\(plain(title))", day: nil) }
    static func said(_ all: Set<DaySort.Hidden>, _ routine: UUID, _ title: String) -> Said? { Said.allCases.first { all.contains(pair($0, routine, title)) } }
}
