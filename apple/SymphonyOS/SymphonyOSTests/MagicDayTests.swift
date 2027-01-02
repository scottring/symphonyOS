import XCTest
@testable import Symphony

/// Everyone's day down one clock (web twins: src/lib/today/magicTimeline.test.ts, activityIcon.test.ts).
@MainActor
final class MagicDayTests: XCTestCase {
    private let day = PlanCalendar.calendar.date(from: DateComponents(year: 2027, month: 1, day: 5))!
    private let ymd = "2027-01-05"
    private func at(_ h: Int, _ m: Int = 0) -> Date { PlanCalendar.calendar.date(bySettingHour: h, minute: m, second: 0, of: day)! }
    private func event(_ title: String, _ start: Date, _ end: Date, who: [UUID] = []) -> TimelineItem {
        TimelineItem(id: "gcal-\(title)", type: .event, title: title, startTime: start, isAllDay: false, completed: false, context: nil, entityId: UUID(), assignedTo: who, eventKey: title, endTime: end)
    }
    private func part(_ id: String, _ start: String, _ what: String, earns: Bool = true, goal: String = "I try.") -> LiveKid.Part { .init(id: id, start: start, what: what, goal: goal, earns: earns) }
    private func plan(_ parts: [LiveKid.Part], _ marks: [String: Int] = [:], earnsFor: String? = nil) -> LiveKid.Plan { .init(blocks: parts, tomorrow: "", earnsFor: earnsFor ?? ymd, marks: marks) }
    private func kid(_ name: String, _ p: LiveKid.Plan?, id: String? = nil) -> LiveKidDay { LiveKidDay(id: id ?? name.lowercased(), name: name, room: "kroom", plan: p) }
    private func make(_ items: [TimelineItem], _ kids: [LiveKidDay], _ draft: LiveDraft? = nil) -> MagicDay {
        MagicDay.make(LiveDay.make(day: day, items: items, draft: draft, kids: kids, today: day), kids: kids, draft: draft, on: ymd)
    }
    private func change(_ was: LiveKid.Plan, _ now: LiveKid.Plan) -> LiveDraft {
        LiveDraft(key: "d", title: "T", ops: [LiveChange(key: "k", op: "kid_day", title: "Liam’s day", kid: LiveKid(kind: "day", kidId: "liam", kidName: "Liam", owner: "o", day: ymd, plan: now, planWas: was))])
    }

    func testEveryoneStandsInOneListUnderTheTimeOfDay() {
        let m = make([event("Boxing", at(9), at(10, 15)), event("Call", at(14), at(15))], [kid("Liam", plan([part("a", "13:00", "Build"), part("b", "18:00", "Dinner")]))])
        XCTAssertEqual(m.sections.map(\.period), [.morning, .afternoon, .evening])
        XCTAssertEqual(m.rows.map(\.card.title), ["Boxing", "Build", "Call", "Dinner"]); XCTAssertEqual(m.rows.map(\.who), ["You", "Liam", "You", "Liam"])
        XCTAssertEqual(m.sections[0].items.count, 2)      // and the open stretch after boxing
    }

    func testAGoalSitsInsideTheFamilyEventItBelongsTo() {
        let m = make([event("Family walk", at(8), at(10))], [kid("Liam", plan([part("a", "08:00", "Walk to the river"), part("b", "09:00", "Walk home"), part("c", "10:00", "Reading")], ["a": 20]))])
        XCTAssertEqual(m.rows.map(\.card.title), ["Family walk", "Reading"])
        XCTAssertEqual(m.rows[0].parts.map(\.label), ["20 min earned", "Up to 20 min"]); XCTAssertTrue(m.rows[0].layered); XCTAssertEqual(m.rows[0].who, "You & Liam")
        // Someone else's appointment at the same hour is not theirs, unless it says so.
        let id = UUID(), liam = kid("Liam", plan([part("a", "09:00", "Build"), part("z", "10:00", "Bed", earns: false)]), id: id.uuidString.lowercased())
        XCTAssertEqual(make([event("Dentist", at(9), at(10))], [liam]).rows.count, 3)
        XCTAssertEqual(make([event("Dentist", at(9), at(10), who: [id])], [liam]).rows.map(\.card.title), ["Dentist", "Bed"])
    }

    func testWhatTheKidsDoTogetherIsOneRowAndEachIsAskedAbout() {
        let m = make([], [kid("Ava", plan([part("a", "18:00", "Dinner", goal: "I help.")], ["a": 10])), kid("Liam", plan([part("b", "18:00", "Dinner together", goal: "I stay.")]))])
        XCTAssertEqual(m.rows.count, 1); XCTAssertEqual(m.rows[0].who, "Ava & Liam"); XCTAssertEqual(m.rows[0].card.detail, "Ava: I help. Liam: I stay."); XCTAssertEqual(m.rows[0].parts.map(\.mark), [10, nil])
    }

    func testScreenTimeOpensUpAsMinutesAreEarned() {
        let parts = [part("a", "15:00", "Snack"), part("b", "16:00", "Reading"), part("s", "17:45", "Screen time", earns: false)]
        XCTAssertEqual(make([], [kid("Liam", plan(parts))]).rows.last?.card.detail, "Opens up as minutes are earned.")
        let some = make([], [kid("Liam", plan(parts, ["a": 20, "b": 10]))]).rows.last
        XCTAssertEqual(some?.screen, .init(minutes: 30, until: "18:15")); XCTAssertEqual(some?.card.detail, "5:45 to 6:15, 30 minutes earned")
        XCTAssertFalse(MagicDay.isScreenTime(part("x", "11:00", "My choice, no screens", earns: false)))
    }

    func testMinutesCountTheEveningBeforeAndDealsKeptUpToTwoHours() {
        var liam = kid("Liam", plan([part("a", "15:00", "Snack")], ["a": 20]))
        liam.near = [ymd: liam.plan!, "2027-01-04": plan([part("n", "19:00", "Game")], ["n": 10], earnsFor: ymd), "2027-01-06": plan([part("o", "09:00", "Out")], ["o": 20], earnsFor: "2027-01-06")]
        liam.credits = [.init(earnsFor: ymd, minutes: 20), .init(earnsFor: "2027-01-06", minutes: 60)]
        XCTAssertEqual(make([], [liam]).lanes.first?.minutes, 50)
        liam.credits = [.init(earnsFor: ymd, minutes: 200)]
        XCTAssertEqual(make([], [liam]).lanes.first?.minutes, 120)
    }

    func testAMarkedHourStaysWhateverTheDraftSaysAndANewOneCannotBeMarkedYet() {
        let was = plan([part("a", "15:00", "Snack"), part("b", "16:00", "Reading")], ["a": 20]), liam = kid("Liam", was)
        let m = make([], [liam], change(was, plan([part("b", "16:30", "Reading"), part("n", "17:00", "Build")])))
        XCTAssertEqual(m.rows.map(\.card.title), ["Snack", "Reading", "Build"]); XCTAssertEqual(m.lanes.first?.minutes, 20)
        XCTAssertEqual(m.rows.map(\.card.tag), [nil, "Was 4:00", "New"])
        XCTAssertEqual(m.rows.map { $0.parts[0].canMark(now: at(20)) }, [true, true, false]); XCTAssertFalse(m.rows[1].parts[0].canMark(now: at(16)))
        XCTAssertEqual(m.changed(since: make([], [liam])), "kid-liam-b")
    }

    func testEachOrdinaryThingHasItsOwnDrawing() {
        let names = ["Breakfast", "Leave for school pickup", "Boxing", "Lunch", "Call with Robin", "Snack", "Reading", "Play outside", "Skating lessons", "Screen time", "Dinner", "Shower", "Brush teeth", "Pajamas", "Bed",
                     "Build something", "Free play", "Family walk", "Math project", "Guitar", "Dentist", "Tidy bedrooms"]
        let drawn = names.map { ActivityIcon.of($0).icon }
        XCTAssertEqual(Set(drawn).count, names.count); XCTAssertFalse(drawn.contains("📌"))
        for (title, icon) in [("Shower, then tidy my room", "🚿"), ("Call Ann for her birthday", "📞"), ("Feed the cat", "🐾"), ("Go to Ben’s", "👋"), ("Book dentist appointment", "🦷"), ("Check in with Robin", "📌"),
                              ("Return the library books", "📦"), ("Walk the dog", "🐾"), ("Carpet sample", "📌"), ("Pick up kids at school → ice skating by 4:30", "🚌")] {
            XCTAssertEqual(ActivityIcon.of(title).icon, icon, title)
        }
    }
}
