import Foundation

/// What Today says first: what's under way, or what's next. The same words as the web's Today and
/// the kitchen wall.
struct TodayWords: Equatable {
    enum Calendar { case ready, loading }

    let label: String
    let headline: String
    /// The event it's about, to open.
    let item: TimelineItem.ID?

    static func make(events: [TimelineItem], isToday: Bool, dayName: String, now: Date, calendar: Calendar = .ready) -> TodayWords {
        let timed = events.filter { $0.type == .event && !$0.isAllDay && $0.startTime != nil && !$0.isFree }.sorted { $0.startTime! < $1.startTime! }
        if let next = timed.first(where: { !isToday || end($0) > now }), let start = next.startTime {
            let on = isToday && start <= now
            let label = on ? (next.endTime.map { "Now · Until \(clock($0))" } ?? "Now") : "\(isToday ? "Up next" : "First") · \(clock(start))"
            return TodayWords(label: label, headline: next.title, item: next.id)
        }
        // A calendar not read yet is never called a clear day.
        if calendar == .loading { return TodayWords(label: dayName, headline: "Reading your calendar…", item: nil) }
        return TodayWords(label: dayName, headline: timed.isEmpty ? "No plans" : "No more plans", item: nil)
    }

    static func end(_ item: TimelineItem) -> Date { item.endTime ?? item.startTime?.addingTimeInterval(3600) ?? .distantPast }
    static func clock(_ d: Date) -> String { d.formatted(date: .omitted, time: .shortened) }

    /// Things with an hour first, in order; the rest as they come.
    static func inOrder(_ items: [TimelineItem]) -> [TimelineItem] {
        let timed = items.filter { $0.startTime != nil }.sorted { $0.startTime! < $1.startTime! }
        return timed + items.filter { $0.startTime == nil }
    }
}
