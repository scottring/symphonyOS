import Testing
import Foundation
import CoreGraphics
@testable import Symphony

/// The picture Today, version 2 (2026-12-07): its words, its path, the + sheet's turn.
struct DayStopsTests {
    let iris = UUID()
    func at(_ h: Int, _ m: Int = 0) -> Date {
        Calendar.current.date(from: DateComponents(year: 2026, month: 12, day: 7, hour: h, minute: m))!
    }
    func item(_ title: String, _ start: Date, _ end: Date? = nil, type: TimelineItem.ItemType = .event, people: [UUID] = []) -> TimelineItem {
        var i = TimelineItem(id: title, type: type, title: title, startTime: start, isAllDay: false, completed: false, context: nil, entityId: UUID())
        i.endTime = end
        i.assignedTo = people
        return i
    }
    func dinner(_ title: String) -> Dinner {
        Dinner(id: UUID(), title: title, notes: nil, imageURL: nil, prepMinutes: nil, sourceURL: nil, ingredients: [], instructions: [])
    }
    func day(_ items: [TimelineItem], _ meal: Dinner?, now: Date) -> [DayStop] {
        DayStops.make(items, dinner: meal, date: at(0), now: now, isToday: true) { $0.contains(iris) ? "Iris" : nil }
    }

    @Test func aFlightInTheAirSaysWhoLandsAndWhen() {
        let flight = item("Flight to Baltimore (WN 1717)", at(11, 20), at(12, 55), people: [iris])
        let stops = day([item("Boxing", at(9), at(10, 15)), flight], dinner("Out for Iris\u{2019}s birthday"), now: at(12, 42))
        #expect(DayStops.headline(stops, toDo: 4, isToday: true) == "Iris lands at 12:55. Birthday dinner at 6:30.")
        #expect(stops.filter(\.past).map(\.title) == ["Boxing"])
        #expect(stops.last?.special == true)
    }

    @Test func aFlightNobodyOwnsNamesNobody() {
        let stops = day([item("Flight to Baltimore (WN 1717)", at(11, 20), at(12, 55))], nil, now: at(12, 42))
        #expect(DayStops.headline(stops, toDo: 0, isToday: true) == "Landing at 12:55.")
    }

    @Test func anOrdinaryDayCountsWhatIsLeft() {
        let stops = day([item("Dentist", at(15))], dinner("Salmon"), now: at(12))
        #expect(DayStops.headline(stops, toDo: 2, isToday: true) == "Dentist at 3:00. 2\u{00A0}to\u{00A0}do.")
    }

    @Test func aTaskWhoseHourWentByIsNeverFoldedAway() {
        let task = item("Call the bank", at(9), type: .task)
        #expect(DayStops.slipped(task, now: at(12), isToday: true))
        #expect(day([task], nil, now: at(12)).isEmpty)
        #expect(!DayStops.slipped(item("Boxing", at(9)), now: at(12), isToday: true))
    }

    @Test func aBirthdayErrandIsNotTheBirthday() {
        #expect(day([item("Birthday gift for Mommy", at(15))], nil, now: at(12)).first?.special == false)
        #expect(day([item("Birthday dinner", at(18))], dinner("Out"), now: at(12)).count == 1)
    }

    @Test func discsKeepClearOfNowAndEachOther() {
        let r: CGFloat = 0.04, gap: CGFloat = 0.03
        let ts = DayStops.along([(0.40, r, true), (0.43, r, false), (0.44, r, false), (0.99, r, false), (1.0, r, false)], now: 0.42, gap: gap)
        #expect(ts[0] <= 0.42 - 0.07 + 1e-9)
        #expect(ts[1] >= 0.42 + 0.07 - 1e-9)
        for i in 2..<ts.count { #expect(ts[i] - ts[i - 1] >= 0.08 - 1e-9) }
        #expect(ts.last! <= 1)
        let late = DayStops.along([(0.97, r, false), (1, r, false), (1, r, false)], now: 0.96, gap: gap)
        #expect(late.allSatisfy { (0...1).contains($0) })
    }

    @Test func pathWordsNeverOverlap() {
        let stops = (0..<6).map { (center: CGPoint(x: 40 + CGFloat($0) * 42, y: 60), radius: CGFloat(18), name: "A fairly long name") }
        let rects = PathLabels.place(stops, bounds: CGRect(x: -16, y: -40, width: 400, height: 220)).compactMap { $0?.rect }
        for (i, a) in rects.enumerated() { for b in rects[(i + 1)...] { #expect(!a.intersects(b)) } }
        #expect(!rects.isEmpty)
    }

    // MARK: The + sheet's turn

    func turn(_ lines: [String], reached: Bool = true) -> SymphonyAgent.Reply {
        var t = SymphonyAgent.Turn()
        t.reached = reached
        for l in lines { if let e = SymphonyAgent.event(line: "data: " + l) { t.take(e) } }
        return t.reply ?? t.broken()
    }

    @Test func aFinishedTurnSaysWhatTheAgentSaid() {
        let r = turn([#"{"type":"tool_result","name":"symphony_create_task","ok":true,"ids":["a"]}"#,
                      #"{"type":"done","reply":"Dentist is on Thursday at 3.","outcome":{"state":"saved","writes":[]}}"#])
        #expect(r == .init(text: "Dentist is on Thursday at 3.", wrote: true))
    }

    @Test func aCardThePhoneCannotSaveIsNeverCalledSaved() {
        let r = turn([#"{"type":"change_set","title":"x"}"#, #"{"type":"done","reply":"I put it on a card."}"#])
        #expect(r.failed && !r.wrote)
    }

    @Test func aBrokenTurnNeverClaimsToKnow() {
        #expect(turn([], reached: false).text.contains("Nothing was saved"))
        #expect(turn([]).text.contains("may or may not"))
        #expect(turn([#"{"type":"tool_result","name":"symphony_create_task","ok":true}"#]).text.contains("may be saved"))
    }

    @Test func theRequestSaysThePhoneHasNoCards() throws {
        let data = try SymphonyAgent.body(messages: [.init(role: "user", content: "milk")], memberId: iris, date: at(12), turnId: UUID())
        let json = try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        #expect(json["cards"] as? Bool == false)
        #expect((json["workspaceContext"] as? [String: String])?["date"] == "2026-12-07")
    }

    @Test func onlyYesterdaysTasksJoinToDo() {
        func task(_ title: String, _ daysAgo: Int) -> SymphonyTask {
            let t = SymphonyTask(userId: iris, title: title)
            t.scheduledFor = Calendar.current.date(byAdding: .day, value: -daysAgo, to: at(9))
            return t
        }
        #expect(DayStops.carried([task("gift", 1), task("old", 2)], today: at(12)).map(\.title) == ["gift"])
    }
}
