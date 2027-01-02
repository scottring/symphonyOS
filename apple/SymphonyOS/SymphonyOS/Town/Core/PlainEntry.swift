import Foundation

/// A plain entry on the day page, read on the phone instead of by the AI (web twin:
/// `src/lib/today/plainEntry.ts`). "Park walk 8am-930am", "push reading to 6pm", "skip reading": a new
/// thing, a new time, or something off the day. It writes the same draft rows the AI would, so Save and
/// Undo work as they always do.
///
/// Anything it is not sure of returns nil and goes to Symphony: a question, another day, a person by
/// name, two things at once, a kid's day that would have to follow. The phone also leaves to Symphony
/// what it can't save by itself: an appointment (it doesn't know which calendar), and something for
/// the whole household.
enum PlainEntry {
    struct Thing: Equatable {
        enum Kind { case task, routine, event }
        let kind: Kind
        /// Lowercase, as the draft writes it.
        let id: String
        let title: String
        var start: Date?
        /// Someone with an hour-by-hour day today is on it.
        var kid = false
    }
    struct Day {
        /// The day on the page, YYYY-MM-DD.
        var ymd: String
        var things: [Thing]
        /// What the draft already holds.
        var ops: [LiveChange] = []
        /// First names in the household.
        var names: [String] = []
        /// More than one person lives here: what everyone does is theirs too.
        var several = false
        /// A kid has an hour-by-hour day here.
        var kidPlan = false
        /// The time now, when the page shows today: "at 8" in the afternoon means tonight.
        var now: Date?
    }
    struct Read: Equatable {
        /// The whole draft after this entry. Empty when it took the last thing off.
        var ops: [LiveChange]
        var say: String
    }

    // MARK: Words

    private static func groups(_ pattern: String, _ s: String) -> [String?]? {
        guard let re = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]),
              let m = re.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) else { return nil }
        return (0..<m.numberOfRanges).map { Range(m.range(at: $0), in: s).map { String(s[$0]) } }
    }
    private static func has(_ pattern: String, _ s: String) -> Bool { s.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil }
    private static func sub(_ pattern: String, _ s: String, _ with: String) -> String {
        s.replacingOccurrences(of: pattern, with: with, options: [.regularExpression, .caseInsensitive])
    }
    static func norm(_ s: String) -> String {
        sub("[^a-z0-9]+", sub("[’']", s.lowercased(), ""), " ").trimmingCharacters(in: .whitespaces)
    }
    private static func words(_ s: String) -> [String] { norm(s).split(separator: " ").map(String.init) }
    private static func tidy(_ s: String) -> String {
        sub(#"^[\s,.\-–—:]+|[\s,.\-–—:!]+$"#, sub(#"\s+"#, s, " "), "").trimmingCharacters(in: .whitespaces)
    }
    private static func titled(_ s: String) -> String {
        let t = tidy(s)
        return t.isEmpty ? "" : t.prefix(1).uppercased() + t.dropFirst()
    }

    // MARK: Times

    /// "8", "8am", "8:30 pm", "930am", "18:00", "noon".
    private static let time = #"(?:noon|\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?|\d{3,4}\s*(?:a\.?m\.?|p\.?m\.?)?)"#
    /// "30 minutes", "an hour", "half an hour", "1.5 hours".
    private static let length = #"(?:half an hour|an hour and a half|an? hour|\d+(?:\.\d+)?\s*(?:hours?|hrs?|h)|\d+\s*(?:minutes?|mins?|m))"#

    private enum Half { case am, pm }
    private struct Clock { let h, m: Int; var half: Half? }

    private static func clock(_ raw: String) -> Clock? {
        let s = sub(#"[.\s]"#, raw.lowercased(), "")
        if s == "noon" { return Clock(h: 12, m: 0, half: .pm) }
        guard let g = groups(#"^(\d{1,2})(?::?(\d{2}))?(am|pm)?$"#, s), let h = g[1].flatMap({ Int($0) }) else { return nil }
        let min = g[2].flatMap { Int($0) } ?? 0
        guard min <= 59, h <= 23 else { return nil }
        // "18:00" says which half by itself.
        if h > 12 { return g[3] == nil ? Clock(h: h, m: min, half: .pm) : nil }
        if h == 0 { return g[3] == nil ? Clock(h: 0, m: min, half: .am) : nil }
        return Clock(h: h, m: min, half: g[3].map { $0 == "am" ? .am : .pm })
    }
    private static func inHalf(_ c: Clock, _ half: Half) -> Int { ((c.h % 12) + (half == .pm ? 12 : 0)) * 60 + c.m }
    /// Minutes after midnight. `lean`: the half the words around it point to. `near`: for a time that
    /// says neither, the half that lands closest to this.
    private static func minutes(_ c: Clock, lean: Half? = nil, near: Int? = nil) -> Int {
        if c.h > 12 || c.h == 0 { return c.h * 60 + c.m }
        if let half = c.half ?? lean { return inHalf(c, half) }
        if let near { return abs(inHalf(c, .am) - near) <= abs(inHalf(c, .pm) - near) ? inHalf(c, .am) : inHalf(c, .pm) }
        // With nothing said: seven to eleven is the morning, twelve to six the afternoon.
        return inHalf(c, c.h >= 7 && c.h <= 11 ? .am : .pm)
    }
    private static func hhmm(_ min: Int) -> String { String(format: "%02d:%02d", min / 60, min % 60) }
    private static func said(_ min: Int) -> String {
        let h = min / 60
        return "\(h % 12 == 0 ? 12 : h % 12):\(String(format: "%02d", min % 60)) \(h < 12 ? "AM" : "PM")"
    }
    private static func lengthOf(_ raw: String) -> Int? {
        let s = raw.lowercased().trimmingCharacters(in: .whitespaces)
        if s == "half an hour" { return 30 }
        if s == "an hour and a half" { return 90 }
        if has("^an? hour$", s) { return 60 }
        guard let g = groups(#"^(\d+(?:\.\d+)?)\s*(h|m)"#, s), let n = g[1].flatMap({ Double($0) }) else { return nil }
        let out = Int((n * (g[2] == "h" ? 60 : 1)).rounded())
        return out >= 5 && out <= 720 ? out : nil
    }
    private static func startMin(_ d: Date) -> Int {
        let c = PlanCalendar.calendar.dateComponents([.hour, .minute], from: d)
        return (c.hour ?? 0) * 60 + (c.minute ?? 0)
    }
    private static func timeOf(_ t: String) -> Int {
        let p = t.split(separator: ":").compactMap { Int($0) }
        return (p.first ?? 0) * 60 + (p.count > 1 ? p[1] : 0)
    }

    // MARK: What goes to Symphony

    private static let otherDay = #"\b(tomorrow|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|week|weekend|weekends|weekly|daily|every|each|always|next|month|january|february|march|april|june|july|august|september|october|november|december)\b|\b\d{1,2}/\d{1,2}\b"#
    private static let notPlain = #"\b(i|im|ive|id|ill|we|were|weve|me|my|our|us|he|she|they|him|her|them|his|their|you|your|it|its|that|these|those|what|whats|when|where|why|how|which|who|should|could|would|can|cant|may|might|must|please|because|since|if|unless|until|while|after|before|then|also|instead|maybe|or|but|so|idea|ideas|anything|something|everything|nothing|late|early|earlier|sick|tired|bored|rain|raining|let|lets)\b"#
    private static let sentence = #"\b(is|are|was|were|be|will|wont|has|have|had|need|needs|want|wants|coming|going|running|feeling|got|ended|finished|left|arrived|went)\b"#
    private static let asks = #"^(keep|give|make|help|plan|find|show|tell|fit|fix|look|check|search|suggest|try|clear|free|swap|switch|shorten|extend|lengthen|cut|remove|delete|stop|go|going|take|visit|drive|invite|ask|remind|sort|organize|organise|figure)\b"#
    private static let chat = #"\b(ok|okay|yes|yeah|yep|no|nope|not|thanks|thank|great|good|perfect|nice|cool|sure|fine|better|undo|save|approve|ahead|mind|nevermind|hello|right|correct|wrong|exactly|agreed|wait|hmm|again|more|less|too|very|really|just|only|test|testing)\b"#
    private static let together = #"\b(family|everyone|everybody|all of us|the whole family|dinner|lunch|breakfast|brunch|supper)\b"#
    /// An amount of something, not its name: "an hour of guitar" wants a place found for it.
    private static let amount = #"^(a|an)\b|\b(hour|hours|hr|hrs|minute|minutes|min|mins|half|while|bit|some)\b"#
    private static func nameLean(_ title: String) -> Half? {
        has(#"\b(dinner|supper|bedtime|bed|bath|evening|night|movie)\b"#, title) ? .pm : has(#"\b(breakfast|morning|wake)\b"#, title) ? .am : nil
    }

    // MARK: Finding the thing they mean

    /// One letter off in a long word is a slip of the finger: "reaeding".
    private static func near(_ x: String, _ y: String) -> Bool {
        if x == y { return true }
        let a = Array(x), b = Array(y)
        if min(a.count, b.count) < 5 || abs(a.count - b.count) > 2 { return false }
        var row = Array(0...b.count)
        for i in 1...a.count {
            var prev = row[0]
            row[0] = i
            for j in 1...b.count {
                let keep = row[j]
                row[j] = min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] == b[j - 1] ? 0 : 1))
                prev = keep
            }
        }
        return row[b.count] <= (max(a.count, b.count) >= 8 ? 2 : 1)
    }
    private static let small: Set<String> = ["the", "a", "an", "my", "our", "with", "for", "to", "at", "and", "of"]

    /// The one thing these words name, or nothing when it could be two. `at`: it starts then, said in passing.
    private static func pick<T>(_ among: [T], _ name: String, title: (T) -> String, start: (T) -> Date? = { _ in nil }, at: Int? = nil) -> T? {
        let want = words(name).filter { !small.contains($0) }
        guard !want.isEmpty else { return nil }
        let exact = among.filter { norm(title($0)) == norm(name) }
        if exact.count == 1 { return exact[0] }
        let fits = among.filter { t in
            let have = words(title(t))
            return want.allSatisfy { w in have.contains { near(w, $0) } }
        }
        if fits.count == 1 { return fits[0] }
        if fits.count > 1, let at {
            let then = fits.filter { start($0).map(startMin) == at }
            if then.count == 1 { return then[0] }
        }
        return nil
    }
    private static func thing(_ day: Day, _ name: String, at: Int? = nil) -> Thing? { pick(day.things, name, title: \.title, start: \.start, at: at) }
    /// Something new that is still only on the draft, by name: where it is in the draft.
    private static func draftAdd(_ day: Day, _ name: String) -> Int? {
        let adds = day.ops.indices.filter { day.ops[$0].op == "add" && day.ops[$0].date == day.ymd && day.ops[$0].question == nil && day.ops[$0].kid == nil }
        return pick(adds, name, title: { day.ops[$0].title })
    }

    // MARK: Reading

    private static func key(_ op: String, _ id: String) -> String { "plain-\(op)-\(id)" }

    /// The draft with this row on it, in place of any earlier row about the same thing.
    private static func with(_ ops: [LiveChange], _ op: LiveChange) -> [LiveChange] {
        func same(_ o: LiveChange) -> Bool {
            if let id = op.routineId, o.routineId == id, o.date == op.date, o.op.hasPrefix("routine_") { return true }
            if let id = op.taskId, o.taskId == id { return true }
            return op.op == "add" && o.op == "add" && norm(o.title) == norm(op.title) && o.date == op.date
        }
        return ops.filter { !same($0) } + [op]
    }

    /// A new time for something already on the day or the draft.
    private static func moved(_ day: Day, _ name: String, _ when: (Int?) -> Int, _ length: Int?, from: Int? = nil) -> Read? {
        if let i = draftAdd(day, name) {
            let add = day.ops[i]
            if day.kidPlan && add.assignee != nil { return nil }
            let to = when(add.time.map(timeOf))
            guard to >= 0, to < 24 * 60 else { return nil }
            var ops = day.ops
            ops[i].time = hhmm(to)
            if let length { ops[i].minutes = length }
            return Read(ops: ops, say: "“\(add.title)” is at \(said(to)) now.")
        }
        // An appointment needs its calendar, which the phone doesn't hold.
        guard let t = thing(day, name, at: from), !t.kid, t.kind != .event else { return nil }
        let now = t.start.map(startMin), to = when(now)
        guard to >= 0, to < 24 * 60, !(now == to && length == nil) else { return nil }
        let op = t.kind == .routine
            ? LiveChange(key: key("routine_move", t.id), op: "routine_move", title: t.title, date: day.ymd, time: hhmm(to), routineId: t.id, toDate: day.ymd)
            : LiveChange(key: key("place", t.id), op: "place", title: t.title, minutes: length, taskId: t.id, date: day.ymd, time: hhmm(to))
        let was = now.flatMap { $0 == to ? nil : ", moved from \(said($0))" } ?? ""
        return Read(ops: with(day.ops, op), say: "“\(t.title)” is at \(said(to)) now\(was).")
    }

    /// Something that isn't happening today.
    private static func off(_ day: Day, _ name: String) -> Read? {
        if let i = draftAdd(day, name) {
            var ops = day.ops
            let add = ops.remove(at: i)
            return Read(ops: ops, say: "Took “\(add.title)” back off the day.")
        }
        // A to-do that isn't happening could be done, put off or dropped, and an appointment comes
        // off a calendar: Symphony's.
        guard let t = thing(day, name), !t.kid, t.kind == .routine else { return nil }
        let op = LiveChange(key: key("routine_skip", t.id), op: "routine_skip", title: t.title, date: day.ymd, routineId: t.id)
        return Read(ops: with(day.ops, op), say: "“\(t.title)” is skipped today.")
    }

    /// Something new. With no time it hangs over the day.
    private static func added(_ day: Day, _ name: String, _ at: Int?, _ length: Int?) -> Read? {
        let title = titled(name)
        guard !title.isEmpty, title.count <= 80, words(title).count <= 9, !has(amount, norm(title)) else { return nil }
        // It is already here: a time for it is a move, and without one there is nothing to add.
        if day.things.contains(where: { norm($0.title) == norm(title) }) || draftAdd(day, title) != nil {
            return at.flatMap { at in moved(day, title, { _ in at }, length) }
        }
        // For everyone: the phone saves one person at a time, so Symphony draws it.
        if has(together, title) && day.several { return nil }
        let op = LiveChange(key: key("add", norm(title).replacingOccurrences(of: " ", with: "-")), op: "add", title: title,
                            minutes: at == nil ? nil : length, date: day.ymd, time: at.map(hhmm))
        let when = at.map { start in "at \(said(start))" + (length.map { ", until \(said(start + $0))" } ?? "") } ?? "for any time today"
        return Read(ops: with(day.ops, op), say: "Added “\(title)” \(when).")
    }

    /// Read one entry. Nil: it isn't plain, and Symphony should hear it.
    static func read(_ text: String, _ day: Day) -> Read? {
        let raw = text.trimmingCharacters(in: .whitespacesAndNewlines)
        // Two thoughts in one entry, or a question, is a conversation.
        let joined = sub(#"(\d|[ap]\.?m\.?)\s+[-–—]\s+(?=\d)"#, raw, "$1-")
        if raw.isEmpty || raw.count > 120 || has(#"[?;:\n]"#, sub(#"\d:\d{2}"#, raw, "")) || has(#"[.!,]\s+\S"#, raw) || has(#"\s[-–—]\s"#, joined) { return nil }
        if has(otherDay, raw) { return nil }
        // Someone in the household by name: who it is for, or how they are, is Symphony's to work out.
        let flat = " \(norm(raw)) "
        for name in day.names {
            let n = norm(String(name.split(separator: " ").first ?? ""))
            if n.count > 1 && (flat.contains(" \(n) ") || flat.contains(" \(n)s ")) { return nil }
        }

        let lean: Half? = has(#"\b(tonight|this evening|this afternoon)\b"#, raw) ? .pm : has(#"\bthis morning\b"#, raw) ? .am : nil
        let s = tidy(sub(#"\b(?:today|tonight|this (?:morning|afternoon|evening))\b"#, joined, " "))
        /// A time for something new: what the name says, then whether that hour has already gone by.
        func fresh(_ c: Clock, _ title: String) -> Int {
            let hint = lean ?? nameLean(title)
            let past = c.half == nil && hint == nil && c.h >= 7 && c.h <= 11 && day.now.map { inHalf(c, .am) < startMin($0) } == true
            return minutes(c, lean: hint ?? (past ? .pm : nil))
        }

        // "Kite practice is not happening", "cancel the call", "skip reading"
        let gone = groups(#"^(.+?)\s+(?:at\s+\#(time)\s+)?(?:is|are|s)?\s*(?:not|nt|isnt|arent)\s+happening$"#, sub("[’']", s, ""))
            ?? groups(#"^(.+?)\s+(?:is|are|got)\s+(?:cancelled|canceled|off)$"#, s) ?? groups(#"^(?:cancel|skip)\s+(.+)$"#, s)
        if let gone, let name = gone[1] { return off(day, name) }

        // "move reading from 10am to 6pm", "push dinner to 7"
        if let to = groups(#"^(?:move|push|shift|change|reschedule|bump|put)\s+(.+?)\s+(?:from\s+(\#(time))\s+)?(?:back\s+|up\s+)?to\s+(\#(time))(?:\s+for\s+(\#(length)))?$"#, s), let name = to[1] {
            guard let then = to[3].flatMap(clock) else { return nil }
            let from = to[2].flatMap(clock).map { minutes($0, lean: lean) }
            return moved(day, name, { minutes(then, lean: lean, near: $0) }, to[4].flatMap(lengthOf), from: from)
        }

        // "push dinner back half an hour", "move reading up 30 minutes"
        if let by = groups(#"^(?:move|push|shift|bump)\s+(.+?)\s+(back|later|up)\s+(?:by\s+)?(\#(length))$"#, s), let name = by[1] {
            guard let l = by[3].flatMap(lengthOf) else { return nil }
            let step = by[2]?.lowercased() == "up" ? -l : l
            // Only from a time it already has.
            return moved(day, name, { $0.map { $0 + step } ?? -1 }, nil)
        }

        if has(notPlain, norm(s)) { return nil }

        // "Park walk 8am-930am", "jog from 7 to 8", "Dentist 3pm", "Guitar at 3 for an hour", "add milk"
        let name = sub(#"^add\s+"#, s, "")
        if let span = groups(#"^(.+?)\s+(?:at\s+|from\s+)?(\#(time))\s*(?:-|–|—|to|until|till)\s*(\#(time))$"#, name), let what = span[1] {
            guard let a = span[2].flatMap(clock), let b = span[3].flatMap(clock) else { return nil }
            let end = b.half != nil || b.h > 12 ? minutes(b) : fresh(b, what)
            // "8-9:30am": the start takes the half that puts it before the end.
            var start = a.half != nil || a.h > 12 || a.h == 0 ? minutes(a) : inHalf(a, end >= 12 * 60 ? .pm : .am)
            if a.half == nil && start >= end && start >= 12 * 60 { start -= 12 * 60 }
            if start >= end || has(sentence, norm(what)) || has(asks, norm(what)) { return nil }
            return added(day, what, start, end - start)
        }
        // A bare number with no "at" is part of the name: "Chapter 4".
        if let one = groups(#"^(.+?)\s+(?:at\s+)?(\#(time))(?:\s+for\s+(\#(length)))?$"#, name), let what = one[1],
           has(#"\bat\s+\S+(?:\s+(?:a\.?m\.?|p\.?m\.?))?(?:\s+for\b.*)?$"#, name) || has(#"(?:a\.?m\.?|p\.?m\.?|noon|:\d{2})(?:\s+for\b.*)?$"#, name) {
            guard let then = one[2].flatMap(clock), !has(sentence, norm(what)), !has(asks, norm(what)) else { return nil }
            return added(day, what, fresh(then, what), one[3].flatMap(lengthOf))
        }
        if has(#"\d"#, name) || has(sentence, norm(name)) || has(asks, norm(name)) { return nil }
        // Only a name: two to four words ("Food shopping"), or asked for with "add".
        if name == s && (words(name).count < 2 || words(name).count > 4 || has(chat, norm(name))) { return nil }
        return added(day, name, nil, nil)
    }
}
