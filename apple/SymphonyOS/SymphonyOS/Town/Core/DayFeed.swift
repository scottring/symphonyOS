#if os(iOS)
import Foundation

/// The Home Screen widgets' days: today and the two after it, every domain. Both faces of the app
/// feed them, and only from today's page, so paging through other days never rewrites them.
@MainActor
enum DayFeed {
    static func publish(tasks: [SymphonyTask], routines: [Routine], instances: [ActionableInstance], eventNotes: [EventNote],
                        focus: [TaskFocus], userId: UUID?, date: Date, isToday: Bool) {
        guard isToday else { return }
        let scratch = TimelineViewModel()
        let days = (0..<WidgetFeed.dayCount).map { offset in
            let day = PlanCalendar.addDays(date, offset)
            let events = CalendarFeed.shared.items(for: day)
            scratch.buildTimeline(tasks: tasks, routines: routines, instances: instances, date: day, domainFilter: .all,
                                  eventItems: events ?? [], eventNotes: eventNotes, focus: focus, userId: userId)
            return WidgetFeed.day(date: day, schedule: scratch.schedule, forToday: scratch.forToday,
                                  dinner: DinnerService.shared.dinner(on: day)?.title, eventsLoaded: events != nil)
        }
        WidgetFeed.publish(days)
    }
}
#endif
