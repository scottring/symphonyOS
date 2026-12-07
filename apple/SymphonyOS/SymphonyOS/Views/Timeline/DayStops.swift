import SwiftUI

extension Color {
    /// The picture's one warm accent: the +, a day worth marking, "in 13 min".
    static let pictureAccent = Color(hex: 0xB9552E)
    static let pictureInk = Color(hex: 0x16232B)
}

/// One stop on the picture Today's path and list: a timed thing or tonight's
/// dinner, in the words a person would use ("Iris lands", not "Flight to
/// Baltimore (WN 1717)" while it's in the air).
struct DayStop: Identifiable {
    let id: String
    /// Nil for dinner from the meal plan.
    let item: TimelineItem?
    let at: Date
    let title: String
    /// The path's short label.
    let short: String
    let detail: String?
    let symbol: String
    /// Under way now.
    var now = false
    /// Over, or ticked off: folded into "earlier".
    var past = false
    /// A birthday or an evening out: drawn bigger, and in the headline.
    var special = false
    /// Its part of the headline, without a full stop.
    var sentence: String
}

enum DayStops {
    /// The household's dinner time, as the kitchen wall shows the meal plan.
    static let dinnerTime = (hour: 18, minute: 30)

    static func clock(_ date: Date) -> String {
        date.formatted(.dateTime.hour(.defaultDigits(amPM: .omitted)).minute())
    }

    /// Whether a timed task's hour has gone by without a tick. It is not over:
    /// it belongs in To do, never folded into "earlier".
    static func slipped(_ item: TimelineItem, now: Date, isToday: Bool) -> Bool {
        guard isToday, item.type == .task, !item.completed, let start = item.startTime, !item.isAllDay else { return false }
        return (item.endTime ?? start.addingTimeInterval(30 * 60)) <= now
    }

    static func make(_ schedule: [TimelineItem], dinner: Dinner?, date: Date, now: Date, isToday: Bool,
                     who: ([UUID]) -> String?) -> [DayStop] {
        var stops = schedule
            .filter { !$0.isAllDay && $0.startTime != nil && !slipped($0, now: now, isToday: isToday) }
            .map { stop($0, now: now, isToday: isToday, who: who($0.assignedTo)) }
        // Dinner from the meal plan, unless the calendar already has one.
        if let dinner, !schedule.contains(where: { $0.title.range(of: #"\bdinner\b"#, options: [.regularExpression, .caseInsensitive]) != nil }),
           let at = Calendar.current.date(bySettingHour: dinnerTime.hour, minute: dinnerTime.minute, second: 0, of: date) {
            stops.append(dinnerStop(dinner, at: at, now: now, isToday: isToday))
        }
        return stops.sorted { $0.at < $1.at }
    }

    private static func stop(_ item: TimelineItem, now: Date, isToday: Bool, who: String?) -> DayStop {
        let start = item.startTime!
        let end = item.endTime ?? start.addingTimeInterval(30 * 60)
        let past = item.completed || (isToday && end <= now)
        let running = isToday && !past && start <= now
        let place = item.location.flatMap(shortPlace)
        if let flight = Flight(item.title) {
            // In the air, what matters is the landing.
            let landing = running && item.endTime != nil
            let name = landing ? (who.map { "\($0) lands" } ?? "Landing") : (who.map { "\($0) flies" } ?? "Flight")
            let title = landing ? "\(name) in \(flight.to)" : "\(name) to \(flight.to)"
            return DayStop(id: item.id, item: item, at: landing ? end : start, title: title, short: name,
                           detail: join(flight.number, place.map { "from \($0)" }), symbol: "airplane", now: running, past: past,
                           sentence: landing ? "\(name) at \(clock(end))" : "\(title) at \(clock(start))")
        }
        let named = who.map { "\(item.title) (\($0))" } ?? item.title
        return DayStop(id: item.id, item: item, at: start, title: item.title, short: item.title,
                       detail: join(running ? "Now, until \(clock(end))" : nil, place, who),
                       symbol: ItemSymbol.name(for: item), now: running, past: past,
                       special: celebrates(item.title),
                       sentence: running ? "\(named) until \(clock(end))" : "\(named) at \(clock(start))")
    }

    private static func dinnerStop(_ dinner: Dinner, at: Date, now: Date, isToday: Bool) -> DayStop {
        let birthday = celebrates(dinner.title)
        let out = dinner.title.range(of: #"^out\b|\bdate night\b|\beat(ing)? out\b"#, options: [.regularExpression, .caseInsensitive]) != nil
        let short = birthday ? "Birthday dinner" : out ? dinner.title : "Dinner"
        return DayStop(id: "dinner-\(dinner.id)", item: nil, at: at, title: dinner.title, short: short, detail: "Dinner",
                       symbol: birthday ? "birthday.cake" : "fork.knife",
                       past: isToday && at.addingTimeInterval(60 * 60) <= now,
                       special: birthday || out, sentence: "\(short) at \(clock(at))")
    }

    private static func celebrates(_ title: String) -> Bool {
        title.range(of: #"\bbirthday\b"#, options: [.regularExpression, .caseInsensitive]) != nil
            && title.range(of: #"\b(prep|gift|present|buy|plan|card|shop)"#, options: [.regularExpression, .caseInsensitive]) == nil
    }

    /// "Flight to Baltimore (WN 1717)" → Baltimore, WN 1717.
    struct Flight {
        let to: String
        let number: String?
        init?(_ title: String) {
            guard let m = title.wholeMatch(of: /(?i)flight to ([^(]+?)\s*(?:\(([^)]+)\))?\s*/) else { return nil }
            to = String(m.1)
            number = m.2.map(String.init)
        }
    }

    /// An address down to its first line and town; a meeting link is no place.
    static func shortPlace(_ location: String) -> String? {
        guard !location.lowercased().hasPrefix("http") else { return nil }
        let parts = location.split(whereSeparator: { $0 == "," || $0.isNewline }).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.prefix(2).joined(separator: ", ")
    }

    private static func join(_ parts: String?...) -> String? {
        let kept = parts.compactMap { $0 }
        return kept.isEmpty ? nil : kept.joined(separator: " \u{00B7} ")
    }

    /// The headline: what's next, then the evening worth marking; on an
    /// ordinary day, how much is left to do.
    static func headline(_ stops: [DayStop], toDo: Int, isToday: Bool) -> String? {
        let parts = sentences(stops, toDo: toDo, isToday: isToday)
        return parts.isEmpty ? nil : parts.joined(separator: " ")
    }

    /// The same, a sentence at a time (the open Duo gives each its own line).
    static func sentences(_ stops: [DayStop], toDo: Int, isToday: Bool) -> [String] {
        let open = stops.filter { !$0.past }
        let next = open.first { $0.now } ?? open.first { $0.item != nil || $0.special } ?? open.first
        let marked = open.first { $0.special && $0.id != next?.id }
        var parts = [next, marked].compactMap { $0?.sentence }
        if parts.isEmpty && isToday && !stops.isEmpty { parts.append("Nothing else timed today") }
        if marked == nil && toDo > 0 { parts.append("\(toDo)\u{00A0}to\u{00A0}do") }
        return parts.map { $0 + "." }
    }

    /// Where the open stops sit along the path (0…1): discs never touch each
    /// other or the now dot; what's under way sits before it, the rest after.
    /// A crowded path closes up evenly rather than running off its end.
    static func along(_ stops: [(t: Double, radius: CGFloat, now: Bool)], now: Double?, gap: CGFloat) -> [Double] {
        var out = stops.map(\.t)
        let air = Double(gap) * 0.3
        func apart(_ a: Int, _ b: Int) -> Double { Double(stops[a].radius + stops[b].radius) + air }
        let running = stops.indices.filter { stops[$0].now }, coming = stops.indices.filter { !stops[$0].now }
        if let now {
            var limit = now - Double(gap)
            var after: Int?
            for i in running.reversed() {
                limit = after.map { out[$0] - apart(i, $0) } ?? limit - Double(stops[i].radius)
                out[i] = max(0, min(out[i], limit))
                after = i
            }
        }
        guard let first = coming.first, let last = coming.last else { return out }
        let floor = min(1, now.map { $0 + Double(gap + stops[first].radius) } ?? 0)
        out[first] = max(out[first], floor)
        for (a, b) in zip(coming, coming.dropFirst()) { out[b] = max(out[b], out[a] + apart(a, b)) }
        if out[last] > 1 {
            out[last] = 1
            for (a, b) in zip(coming, coming.dropFirst()).reversed() { out[a] = min(out[a], out[b] - apart(a, b)) }
            if out[first] < floor {
                let n = Double(max(1, coming.count - 1))
                for (k, i) in coming.enumerated() { out[i] = floor + (1 - floor) * Double(k) / n }
            }
        }
        return out
    }

    /// Unfinished work from yesterday (a few) stays in To do; the rest waits
    /// behind the review line. Looking only: nothing's date is changed.
    static func carried(_ tasks: [SymphonyTask], today: Date, limit: Int = 4) -> [SymphonyTask] {
        let cal = PlanCalendar.calendar
        guard let yesterday = cal.date(byAdding: .day, value: -1, to: today) else { return [] }
        return Array(tasks.filter { t in t.parentTaskId == nil && (t.scheduledFor.map { cal.isDate($0, inSameDayAs: yesterday) } ?? false) }.prefix(limit))
    }
}

/// Where each stop's words go along the path: below or above its disc, with
/// its name or only its time, and never over another stop's disc or words.
enum PathLabels {
    enum Place: Equatable { case below, above }
    struct Label: Equatable {
        var place: Place
        var named: Bool
        var rect: CGRect
    }

    static let maxWidth: CGFloat = 124
    static let timeSize = CGSize(width: 44, height: 17)
    static let namedHeight: CGFloat = 33

    static func width(_ text: String) -> CGFloat { min(maxWidth, max(timeSize.width, CGFloat(text.count) * 6.9 + 6)) }

    static func place(_ stops: [(center: CGPoint, radius: CGFloat, name: String)], obstacles: [CGRect] = [], bounds: CGRect) -> [Label?] {
        let discs = stops.map { CGRect(x: $0.center.x - $0.radius, y: $0.center.y - $0.radius, width: $0.radius * 2, height: $0.radius * 2) } + obstacles
        var taken: [CGRect] = []
        return stops.map { stop in
            for named in [true, false] {
                for place in [Place.below, .above] {
                    let size = named ? CGSize(width: width(stop.name), height: namedHeight) : timeSize
                    let y = place == .below ? stop.center.y + stop.radius + 3 : stop.center.y - stop.radius - 3 - size.height
                    let rect = CGRect(x: stop.center.x - size.width / 2, y: y, width: size.width, height: size.height)
                    guard bounds.contains(rect), !discs.contains(where: { $0.intersects(rect) }),
                          !taken.contains(where: { $0.insetBy(dx: -4, dy: 0).intersects(rect) }) else { continue }
                    taken.append(rect)
                    return Label(place: place, named: named, rect: rect)
                }
            }
            return nil
        }
    }
}
