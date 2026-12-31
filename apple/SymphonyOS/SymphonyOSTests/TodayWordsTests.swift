import XCTest
@testable import Symphony

/// What Today says first, on the phone and the Duo.
final class TodayWordsTests: XCTestCase {
    private let day = Calendar.current.startOfDay(for: Date())
    private func at(_ h: Int, _ m: Int = 0) -> Date { Calendar.current.date(bySettingHour: h, minute: m, second: 0, of: day)! }
    private func event(_ title: String, _ start: Date?, _ end: Date? = nil, allDay: Bool = false, free: Bool = false) -> TimelineItem {
        TimelineItem(id: title, type: .event, title: title, startTime: start, isAllDay: allDay, completed: false, context: nil, entityId: UUID(), isFree: free, endTime: end)
    }
    private func words(_ events: [TimelineItem], now: Date, today: Bool = true, calendar: TodayWords.Calendar = .ready) -> TodayWords {
        TodayWords.make(events: events, isToday: today, dayName: today ? "Today" : "Friday", now: now, calendar: calendar)
    }

    func testNextNowAndOver() {
        let events = [event("Dentist", at(14), at(15)), event("Boxing", at(9), at(10))]
        XCTAssertEqual(words(events, now: at(8)).headline, "Boxing")
        XCTAssertTrue(words(events, now: at(8)).label.hasPrefix("Up next"))
        XCTAssertTrue(words(events, now: at(9, 30)).label.hasPrefix("Now"))
        XCTAssertEqual(words(events, now: at(10)).headline, "Dentist")
        XCTAssertEqual(words(events, now: at(16)).headline, "No more plans")
        XCTAssertNil(words(events, now: at(16)).item)
    }

    func testAnotherDayStartsAtItsFirstThing() {
        let w = words([event("Dentist", at(14)), event("Boxing", at(9))], now: at(23), today: false)
        XCTAssertEqual(w.headline, "Boxing"); XCTAssertTrue(w.label.hasPrefix("First"))
    }

    func testAllDayAndFreeThingsAreNotNext() {
        XCTAssertEqual(words([event("Holiday", nil, allDay: true), event("Maybe", at(12), free: true)], now: at(8)).headline, "No plans")
    }

    func testAnUnreadCalendarIsNeverCalledClear() {
        XCTAssertEqual(words([], now: at(8), calendar: .loading).headline, "Reading your calendar…")
        XCTAssertEqual(words([], now: at(8)).headline, "No plans")
    }

    func testThingsWithAnHourComeFirst() {
        func task(_ t: String, _ s: Date?) -> TimelineItem { TimelineItem(id: t, type: .task, title: t, startTime: s, isAllDay: false, completed: false, context: nil, entityId: UUID()) }
        XCTAssertEqual(TodayWords.inOrder([task("a", nil), task("b", at(15)), task("c", nil), task("d", at(9))]).map(\.title), ["d", "b", "a", "c"])
    }
}
