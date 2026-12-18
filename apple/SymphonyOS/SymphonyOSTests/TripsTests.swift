import XCTest
@testable import Symphony

/// The station working: trips, their board and what going away brings with it.
@MainActor
final class TripsTests: XCTestCase {
    private let user = UUID()
    private var today: Date { PlanCalendar.day(Date()) }

    private func task(_ title: String, on: Int? = nil, hour: Int? = nil, until: Int? = nil, place: String? = nil, parent: UUID? = nil) -> SymphonyTask {
        var at = on.map { PlanCalendar.addDays(today, $0) }
        if let h = hour, let d = at { at = PlanCalendar.calendar.date(bySettingHour: h, minute: 8, second: 0, of: d) }
        let t = SymphonyTask(userId: user, title: title, scheduledFor: at)
        t.isAllDay = hour == nil
        t.endsOn = until.map { PlanCalendar.addDays(today, $0) }
        t.place = place; t.parentTaskId = parent
        t.bucket = on == nil ? "someday" : "timed"
        return t
    }

    func testATripIsADatedThingInTrainsOrFlightsNotYetOver() {
        let nyc = task("Family trip to NYC", on: 6, until: 9, place: "trains")
        let past = task("Old trip", on: -10, until: -8, place: "trains")
        let undated = task("Someday to Rome", place: "fly")
        let elsewhere = task("Dinner", on: 2, place: "eat")
        let trips = Trips.build([nyc, past, undated, elsewhere], today: today)
        XCTAssertEqual(trips.map(\.task.title), ["Family trip to NYC"])
        XCTAssertTrue(Trips.build([nyc], room: "fly", today: today).isEmpty)
    }

    func testTheBoardShowsTheLegsOrElseTheGoingAndTheComingBack() {
        let nyc = task("Family trip to NYC", on: 6, until: 9, place: "trains")
        var board = Trips.board(Trips.build([nyc], today: today), now: today)
        XCTAssertEqual(board.map(\.to), ["NYC", "HOME"])
        XCTAssertEqual(board.map(\.status), ["IN 6 DAYS", "RETURN"])
        XCTAssertEqual(board[0].time, "")

        let out = task("Train 176 to New York Moynihan", on: 6, hour: 16, place: "trains", parent: nyc.id)
        let back = task("Train 87 to Baltimore Penn", on: 9, hour: 15, place: "trains", parent: nyc.id)
        board = Trips.board(Trips.build([nyc, back, out], today: today), now: today)
        XCTAssertEqual(board.map(\.number), ["176", "87"])
        XCTAssertEqual(board.map(\.to), ["NEW YORK MOYNIHAN", "BALTIMORE PENN"])
        XCTAssertEqual(board.map(\.time), ["16:08", "15:08"])
        XCTAssertEqual(board.map(\.status), ["IN 6 DAYS", "RETURN"])
    }

    func testCountdownWords() {
        XCTAssertEqual(Trips.status(PlanCalendar.addDays(today, 1), now: today), "TOMORROW")
        XCTAssertEqual(Trips.status(today.addingTimeInterval(3600 * 20), now: today), "TODAY")
        XCTAssertEqual(Trips.status(PlanCalendar.addDays(today, -1), now: today), "GONE")
    }

    func testNamesAndNumbersComeFromTheWords() {
        XCTAssertEqual(Trips.destination("Family trip to NYC"), "NYC")
        XCTAssertEqual(Trips.destination("Flight to Boston on Friday"), "Boston")
        XCTAssertEqual(Trips.destination("Beach week"), "Beach week")
        XCTAssertEqual(Trips.number(in: "Train 176 to New York"), "176")
        XCTAssertEqual(Trips.number(in: "Flight WN 1717 to Baltimore"), "WN 1717")
        XCTAssertNil(Trips.number(in: "Family trip to NYC"))
    }

    func testEachStepFindsItsPart() {
        let id = UUID()
        XCTAssertEqual(Trips.part(of: task("Train 176", on: 6, hour: 16, parent: id)), .there)
        XCTAssertEqual(Trips.part(of: task("Joe's Pizza", place: "eat", parent: id)), .eat)
        XCTAssertEqual(Trips.part(of: task("The Met", place: "out", parent: id)), .todo)
        XCTAssertEqual(Trips.part(of: task("See Aunt Ruth", place: "fam", parent: id)), .people)
        XCTAssertEqual(Trips.part(of: task("Chargers", place: "pack", parent: id)), .packing)
        XCTAssertEqual(Trips.part(of: task("Book the hotel", place: "trains", parent: id)), .stay)
        XCTAssertEqual(Trips.part(of: task("Book Jax's care", place: "trains", parent: id)), .before)
    }

    /// A thing at home on a day you're away is found, and can go to the day before you leave.
    func testWhatsOnTheDaysYouAreAway() {
        let nyc = task("Family trip to NYC", on: 6, until: 9, place: "trains")
        let prep = task("Prep for bathroom renovation", on: 8, place: "ubath")
        let before = task("Laundry", on: 5, place: "living")
        let after = task("Scherr starts", on: 10, place: "ubath")
        let step = task("Pack chargers", on: 7, place: "pack", parent: nyc.id)
        let trip = Trips.build([nyc, prep, before, after, step], today: today)[0]
        XCTAssertEqual(Trips.whileAway(trip, among: [nyc, prep, before, after, step]).map(\.title), ["Prep for bathroom renovation"])
        XCTAssertEqual(Trips.dayBefore(trip), PlanCalendar.addDays(today, 5))
    }

    func testAPartIsSettledNeedsYouOrEmpty() {
        let nyc = task("Family trip to NYC", on: 6, until: 9, place: "trains")
        let eat = task("Joe's Pizza", place: "eat", parent: nyc.id)
        let trip = Trips.build([nyc, eat], today: today)[0]
        XCTAssertEqual(Trips.state(.eat, trip, steps: Trips.steps(.eat, trip), away: []), .planned)
        XCTAssertEqual(Trips.state(.todo, trip, steps: Trips.steps(.todo, trip), away: []), .empty)
        eat.completed = true
        XCTAssertEqual(Trips.state(.eat, trip, steps: Trips.steps(.eat, trip), away: []), .settled)
        XCTAssertEqual(Trips.state(.stay, trip, steps: [], away: []), .empty)
        nyc.location = "Aunt Ruth's"
        XCTAssertEqual(Trips.state(.stay, trip, steps: [], away: []), .settled)
    }
}
