import Foundation
import SwiftUI
import Supabase

/// Reads the user's Google Calendar through the same Supabase edge functions the
/// web app uses (`google-calendar-events`) and reports whether a connection exists
/// (`calendar_connections`).
///
/// OAuth itself is performed via the proven web connect flow (opened in an in-app
/// browser from CalendarSettingsView). The connection is stored server-side, keyed
/// by user — so once connected on any client (web or iOS), the events are available
/// here. The native app never holds Google tokens; the edge functions do.
@Observable
@MainActor
final class GoogleCalendarService {
    /// One instance for the app, so a day's events survive leaving and
    /// returning to a screen: Today and Week read the same per-day cache and
    /// keep showing what they had while a refresh is in flight.
    static let shared = GoogleCalendarService()

    var isConnected = false
    var isLoading = false
    /// Google events for the last-fetched day, already mapped to timeline items.
    var eventItems: [TimelineItem] = []

    /// Events per local day (YYYY-MM-DD). A missing key means "never loaded"
    /// — distinct from an empty, loaded day.
    private(set) var byDay: [String: [TimelineItem]] = [:]
    private(set) var loadingDays: Set<String> = []
    private var fetchedAt: [String: Date] = [:]

    /// Cached events for `date`, or nil if that day was never loaded.
    func items(for date: Date) -> [TimelineItem]? { byDay[PlanCalendar.ymd(date)] }

    func isLoading(_ date: Date) -> Bool { loadingDays.contains(PlanCalendar.ymd(date)) }

    /// Load `date` unless it was fetched in the last `maxAge` seconds.
    func refresh(_ date: Date, maxAge: TimeInterval = 120) async {
        let key = PlanCalendar.ymd(date)
        #if DEBUG
        if DemoMode.isOn {   // sample events; never a network call in demo mode
            byDay[key] = DemoMode.events(on: date)
            fetchedAt[key] = Date()
            return
        }
        #endif
        if let at = fetchedAt[key], Date().timeIntervalSince(at) < maxAge { return }
        await fetchEvents(for: date)
    }

    /// Load every day of a week (in parallel), each into the per-day cache.
    func refreshWeek(_ weekStart: Date) async {
        await withTaskGroup(of: Void.self) { group in
            for day in PlanCalendar.weekDays(weekStart) {
                group.addTask { await self.refresh(day) }
            }
        }
    }

    /// A read SwiftUI cancelled (`.task(id:)` on a quick day or week flip) is
    /// not a failure: the fetch paths keep whatever was cached, mark nothing
    /// failed and set no fetched-at time for it.
    nonisolated static func isCancellation(_ error: Error, taskCancelled: Bool = Task.isCancelled) -> Bool {
        if error is CancellationError { return true }
        if let url = error as? URLError, url.code == .cancelled { return true }
        return taskCancelled
    }

    // MARK: - A whole period (the calendar fold, 2026-11-04)

    /// Events for a period (a month, a season, a year), read in one call for
    /// the fold's calendar sheet. Keyed by its start and end; nil until read.
    /// Kept apart from the per-day cache, whose "loaded" days Today and Week
    /// rely on.
    private(set) var byPeriod: [String: [PeriodCalendar.Entry]] = [:]
    private(set) var failedPeriods: Set<String> = []
    private var periodFetchedAt: [String: Date] = [:]

    private static func periodKey(_ start: Date, _ end: Date) -> String {
        "\(PlanCalendar.ymd(start))…\(PlanCalendar.ymd(end))"
    }

    func entries(from start: Date, to end: Date) -> [PeriodCalendar.Entry]? { byPeriod[Self.periodKey(start, end)] }

    func periodFailed(from start: Date, to end: Date) -> Bool { failedPeriods.contains(Self.periodKey(start, end)) }

    /// Read `start ..< end` (end exclusive) unless read in the last `maxAge` seconds.
    func refreshPeriod(from start: Date, to end: Date, maxAge: TimeInterval = 300) async {
        let key = Self.periodKey(start, end)
        #if DEBUG
        if DemoMode.isOn {
            var entries: [PeriodCalendar.Entry] = []
            var d = PlanCalendar.day(start)
            while d < end {
                entries += DemoMode.events(on: d).map { PeriodCalendar.Entry(day: d, title: $0.title) }
                d = PlanCalendar.addDays(d, 1)
            }
            byPeriod[key] = entries
            return
        }
        #endif
        if let at = periodFetchedAt[key], Date().timeIntervalSince(at) < maxAge { return }
        struct Body: Encodable {
            let startDate: String
            let endDate: String
            let domain: String
        }
        let iso = ISO8601DateFormatter()
        let body = Body(startDate: iso.string(from: PlanCalendar.day(start)),
                        endDate: iso.string(from: PlanCalendar.day(end)), domain: "all")
        do {
            let resp: EventsResponse = try await supabase.functions.invoke(
                "google-calendar-events",
                options: FunctionInvokeOptions(body: body)
            )
            isConnected = true
            // Each event with its day, all-day ones included (their timeline
            // item has no start time).
            byPeriod[key] = resp.shown.compactMap(\.periodEntry)
            periodFetchedAt[key] = Date()
            failedPeriods.remove(key)
        } catch {
            if Self.isCancellation(error) { return }
            // Keep what was read before; say so only when there is nothing.
            if byPeriod[key] == nil { failedPeriods.insert(key) }
        }
    }

    /// The web app's settings page (hosts the Google Calendar connect card).
    /// Opened in an in-app Safari view so the connection lands in `calendar_connections`.
    static let connectURL = URL(string: "https://app.symphony-os.com/settings")!

    // MARK: - Connection status

    func checkConnection() async {
        struct Row: Decodable { let id: UUID }
        do {
            let rows: [Row] = try await supabase
                .from("calendar_connections")
                .select("id")
                .eq("provider", value: "google")
                .execute()
                .value
            isConnected = !rows.isEmpty
        } catch {
            isConnected = false
        }
    }

    func disconnect() async {
        do {
            try await supabase
                .from("calendar_connections")
                .delete()
                .eq("provider", value: "google")
                .execute()
            isConnected = false
            eventItems = []
            byDay = [:]
            fetchedAt = [:]
            byPeriod = [:]
            periodFetchedAt = [:]
        } catch {
            // Best-effort; leave state as-is on failure.
        }
    }

    // MARK: - Events

    func fetchEvents(for date: Date) async {
        let cal = Calendar.current
        let start = cal.startOfDay(for: date)
        guard let end = cal.date(byAdding: .day, value: 1, to: start) else { return }

        struct Body: Encodable {
            let startDate: String
            let endDate: String
            let domain: String
        }
        let iso = ISO8601DateFormatter()
        let body = Body(
            startDate: iso.string(from: start),
            endDate: iso.string(from: end),
            // 'all' mirrors the kiosk: show every calendar regardless of domain
            // mappings (events bypass the app's work/family/personal switcher).
            domain: "all"
        )

        let key = PlanCalendar.ymd(start)
        isLoading = true
        loadingDays.insert(key)
        defer {
            loadingDays.remove(key)
            isLoading = !loadingDays.isEmpty
        }
        do {
            let resp: EventsResponse = try await supabase.functions.invoke(
                "google-calendar-events",
                options: FunctionInvokeOptions(body: body)
            )
            isConnected = true   // a successful call means a connection exists
            let items = resp.shown.map { $0.toTimelineItem() }
            byDay[key] = items
            fetchedAt[key] = Date()
            eventItems = items
        } catch {
            if Self.isCancellation(error) { return }   // a flip, not a failure: change nothing
            // Keep what was cached — a transient failure must not blank a day
            // that already showed its events. A day never loaded stays empty.
            if byDay[key] == nil { byDay[key] = [] }
            eventItems = byDay[key] ?? []
        }
    }
}

// MARK: - Decoding

private struct EventsResponse: Decodable {
    let events: [GoogleCalendarEvent]?
    var shown: [GoogleCalendarEvent] { (events ?? []).filter { !$0.isCallRecord } }
}

/// Subset of the `google-calendar-events` payload the timeline needs.
struct GoogleCalendarEvent: Decodable {
    let googleEventId: String
    let title: String
    let startTime: String
    /// When it ends — the day column draws it to scale. Nil for an all-day
    /// event or an older cached payload.
    let endTime: String?
    let allDay: Bool?
    let location: String?
    /// The series id for a recurring instance — where the "Free" flag lives
    /// (`event_notes` keyed by this instead of the instance id). Nil for a
    /// one-off event.
    let recurringEventId: String?
    let description: String?

    /// Spark puts the calls it writes notes on into the calendar, titled by what was said
    /// ("Appointment Scheduled for January 6", today at 12:30). That's a record, not a plan.
    var isCallRecord: Bool { description?.contains("sparkmailapp.com/features/calendar-and-meeting-notes") ?? false }

    enum CodingKeys: String, CodingKey {
        case googleEventId = "google_event_id"
        case title
        case startTime = "start_time"
        case endTime = "end_time"
        case allDay = "all_day"
        case location
        case recurringEventId = "recurring_event_id"
        case description
    }

    func toTimelineItem() -> TimelineItem {
        let start = Self.parseISO(startTime)
        let isAllDay = allDay ?? (start == nil)
        return TimelineItem(
            id: "gcal-\(googleEventId)",
            type: .event,
            title: title,
            startTime: isAllDay ? nil : start,
            isAllDay: isAllDay,
            completed: false,
            context: nil,
            entityId: UUID(),          // Google events have no Symphony UUID
            location: location,
            eventKey: googleEventId,
            recurringEventId: recurringEventId,
            endTime: isAllDay ? nil : endTime.flatMap(Self.parseISO),
            eventFirstDay: isAllDay ? Self.day(startTime) : nil,
            // Google's all-day end is the day after the last.
            eventLastDay: isAllDay ? endTime.flatMap(Self.day).map { PlanCalendar.addDays($0, -1) } : nil
        )
    }

    /// The local day in an all-day time's "YYYY-MM-DD…", never shifted by the time zone.
    static func day(_ s: String) -> Date? {
        let parts = s.prefix(10).split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return PlanCalendar.calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
    }

    /// The event's day and title for the calendar sheet. An all-day event's
    /// day is the date in its synthetic `YYYY-MM-DDT12:00:00.000Z` start,
    /// read as a local date (never shifted by the time zone).
    var periodEntry: PeriodCalendar.Entry? {
        let start = Self.parseISO(startTime)
        if allDay ?? (start == nil) {
            let parts = startTime.prefix(10).split(separator: "-").compactMap { Int($0) }
            guard parts.count == 3,
                  let day = PlanCalendar.calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
            else { return nil }
            return PeriodCalendar.Entry(day: day, title: title)
        }
        return start.map { PeriodCalendar.Entry(day: PlanCalendar.day($0), title: title) }
    }

    /// Google timed events come as `…-04:00` (no fractional seconds); the edge
    /// function's synthetic all-day times come as `…T12:00:00.000Z`. Try both.
    private static func parseISO(_ s: String) -> Date? {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = withFraction.date(from: s) { return d }
        return ISO8601DateFormatter().date(from: s)
    }
}
