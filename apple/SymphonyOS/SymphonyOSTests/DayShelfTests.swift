import XCTest
@testable import Symphony

/// Whose day it is, what is put away, and a kid's plan by hand (web twins: magicDay.test.ts, learned.test.ts,
/// timelineHidden.test.ts, KidPlanEdit.test.tsx).
@MainActor
final class DayShelfTests: XCTestCase {
    private let day = PlanCalendar.calendar.date(from: DateComponents(year: 2027, month: 1, day: 5))!
    private let ymd = "2027-01-05"
    private let sam = UUID(), alex = UUID(), ava = UUID(), liam = UUID()
    private func id(_ u: UUID) -> String { u.uuidString.lowercased() }
    private func at(_ h: Int, _ m: Int = 0) -> Date { PlanCalendar.calendar.date(bySettingHour: h, minute: m, second: 0, of: day)! }
    private var people: [DayPerson] {
        [DayPerson(id: id(alex), name: "Alex", kid: false, ink: 1), DayPerson(id: id(sam), name: "Sam", kid: false, ink: 2), DayPerson(id: id(ava), name: "Ava", kid: true, ink: 3), DayPerson(id: id(liam), name: "Liam", kid: true, ink: 4)]
    }
    private func item(_ title: String, _ type: TimelineItem.ItemType, _ start: Date? = nil, who: [UUID] = [], entity: UUID = UUID(), key: String? = nil) -> TimelineItem {
        TimelineItem(id: "\(type)-\(entity.uuidString)", type: type, title: title, startTime: start, isAllDay: false, completed: false, context: nil, entityId: entity, assignedTo: who, eventKey: key)
    }
    private func sort(_ items: [TimelineItem], hidden: Set<DaySort.Hidden> = [], use: DaySort.Use = .unknown, kept: Set<String> = [], created: [UUID: Date] = [:], touched: String? = nil) -> DaySort.Sorted {
        DaySort.sort(items, on: ymd, hidden: hidden, use: use, kept: kept, created: created, touched: { $0.title == touched }, now: day)
    }

    func testAThingHiddenOnTheWebsiteIsHiddenHere() {
        let t = item("Call the plumber", .task), r = item("Tidy up", .routine, at(9)), e = item("Dentist", .event, at(10), key: "abc_2027")
        XCTAssertEqual(DaySort.hidden(t, on: ymd), .init(item: "task-\(id(t.entityId))", day: ymd))
        XCTAssertEqual(DaySort.hidden(r, on: ymd), .init(item: "routine:\(id(r.entityId))", day: nil))
        XCTAssertEqual(DaySort.hidden(e, on: ymd), .init(item: "event-abc_2027", day: ymd))
        let hidden = Set([t, r, e].map { DaySort.hidden($0, on: ymd) }), s = sort([t, r, e], hidden: hidden)
        XCTAssertTrue(s.items.isEmpty); XCTAssertEqual(s.away.map(\.note), ["This day", "Every time", "This day"])
        // What they just talked about always shows; another day's to-do is back.
        XCTAssertEqual(sort([t, r], hidden: hidden, touched: "Tidy up").items.map(\.title), ["Tidy up"])
        XCTAssertEqual(sort([t], hidden: [.init(item: "task-\(id(t.entityId))", day: "2027-01-04")]).items.count, 1)
    }

    func testARoutineNobodyDoesIsPutAwayUntilItIsKept() {
        let r = item("Family outing", .routine, at(8)), old = [r.entityId: PlanCalendar.addDays(day, -60)], none = DaySort.Use.known([:])
        XCTAssertEqual(sort([r], use: none, created: old).away.map(\.kind), [.routine])
        XCTAssertEqual(sort([r], use: .known([id(r.entityId): 2]), created: old).items.count, 1)
        XCTAssertEqual(sort([r], use: none, kept: [id(r.entityId)], created: old).items.count, 1)
        XCTAssertEqual(sort([r], use: none, created: [r.entityId: PlanCalendar.addDays(day, -3)]).items.count, 1)   // new
        XCTAssertEqual(sort([r], use: .unknown, created: old).items.count, 1)                                         // unread: never vanishes
        XCTAssertEqual(DaySort.countUse([("A#x", "1"), ("a", "1"), ("a", "2")]), ["a": 2])
    }

    func testAnAnswerAboutSomethingPutAwayOffersIt() {
        let away = [DaySort.Away(id: "1", title: "Family outing: walk, bike ride or hike", kind: .routine, note: nil), .init(id: "2", title: "Dinner", kind: .routine, note: nil)]
        XCTAssertEqual(DaySort.away(in: "Your “Family outing” is at 8:00, before dinner.", away).map(\.id), ["1"])
    }

    func testWhatIsForOrAboutTheOnesPicked() {
        func about(_ t: String, _ put: [UUID] = []) -> Set<String> { DaySort.about(t, named: put.map(id), people, me: id(sam)) }
        XCTAssertEqual(about("Pay the invoice"), [id(sam)])
        XCTAssertEqual(about("Settle pickup with Alex"), [id(sam), id(alex)])
        XCTAssertEqual(about("New bin", [alex]), [id(alex)])
        XCTAssertEqual(about("Shoes for the kids"), [id(sam), id(ava), id(liam)])
        XCTAssertEqual(about("Alexandria trip"), [id(sam)])
        XCTAssertEqual(DaySort.who("Skating with Ava and Liam", event: true, named: [], people, me: id(sam)), [id(sam), id(ava), id(liam)])
        XCTAssertEqual(DaySort.who("Family walk", event: false, named: [], people, me: id(sam)).count, 4)
    }

    func testThatDaysVersionOfARoutineIsOneCard() {
        let outing = item("Family outing: walk, bike ride or hike", .routine, at(8)), walk = item("Family walk", .event, at(8), key: "w")
        func cards(_ said: Set<DaySort.Hidden> = [], _ items: [TimelineItem]? = nil) -> [LiveDay.Card] { LiveDay.make(day: day, items: items ?? [outing, walk], draft: nil, said: { SameThing.said(said, $0, $1) }).cards }
        XCTAssertEqual(cards().map(\.title), ["Family walk"]); XCTAssertEqual(cards().first?.standsFor?.routine, outing.title); XCTAssertNil(cards().first?.tag)
        let apart = SameThing.pair(.apart, outing.entityId, "Family walk")
        XCTAssertEqual(apart, .init(item: "apart:\(id(outing.entityId)):family walk", day: nil)); XCTAssertEqual(cards([apart]).count, 2)
        // Different things stay two; told they are one, they are.
        let zoo = item("Zoo trip", .event, at(8), key: "z")
        XCTAssertEqual(cards([], [outing, zoo]).count, 2)
        XCTAssertEqual(cards([SameThing.pair(.same, outing.entityId, "Zoo trip")], [outing, zoo]).map(\.title), ["Zoo trip"])
        XCTAssertTrue(SameThing.are("Dinner", at(18), "Dinner with Sam and Ana", at(18, 30)))
        for (a, b) in [("Walk the dog", "Family walk"), ("Dinner", "Buy snacks for dinner"), ("Family outing", "Family dinner")] { XCTAssertFalse(SameThing.are(a, at(18), b, at(18))) }
    }

    func testPickingPeopleLeavesOnlyTheirRows() {
        let kid = LiveKidDay(id: id(liam), name: "Liam", room: "r", plan: .init(blocks: [.init(id: "a", start: "15:00", what: "Snack", goal: "", earns: true)], tomorrow: "", earnsFor: ymd))
        let items = [item("Boxing", .task, at(9)), item("Call the bank", .task, at(11), who: [alex]), item("Walk with Liam", .task, at(13))]
        let all = MagicDay.make(LiveDay.make(day: day, items: items, draft: nil, kids: [kid], today: day), kids: [kid], draft: nil, on: ymd)
        func titles(_ p: [UUID]) -> [String] { all.only(Set(p.map(id)), people, me: id(sam)).rows.map(\.card.title) }
        XCTAssertEqual(titles([]).count, 4); XCTAssertEqual(titles([alex]), ["Call the bank"]); XCTAssertEqual(titles([liam]), ["Walk with Liam", "Snack"])
        XCTAssertEqual(titles([alex, liam]), ["Call the bank", "Walk with Liam", "Snack"])
        XCTAssertEqual(all.only([id(liam)], people, me: id(sam)).lanes.count, 1)       // the minutes stay in sight
    }

    func testAPlanByHand() {
        let snack = LiveKid.Part(id: "a", start: "15:00", what: "Snack", goal: "I sit.", earns: true, worth: 40, prize: "Music")
        let yesterday = LiveKid.Plan(blocks: [snack], tomorrow: "", earnsFor: ymd, marks: ["a": 40])
        var d = KidPlanDraft(LiveKidDay(id: id(liam), name: "Liam", room: "r", plan: nil, near: ["2027-01-04": yesterday]), day: ymd)
        XCTAssertFalse(d.dirty); XCTAssertNotNil(d.problem)
        d.begin(.before, now: nil)
        XCTAssertEqual(d.plan.blocks.map(\.worth), [40]); XCTAssertEqual(d.plan.blocks.map(\.prize), ["Music"]); XCTAssertNotEqual(d.plan.blocks[0].id, "a")
        XCTAssertTrue(d.plan.marks.isEmpty); XCTAssertEqual(d.plan.earnsFor, "2027-01-06")       // minutes were for the day after
        let new = d.add()
        XCTAssertEqual(d.problem?.at, new)
        d.plan.blocks[1].what = " Reading "; d.plan.blocks[1].start = "15:00"
        XCTAssertEqual(d.problem?.words, "Two parts start at the same time.")
        d.plan.blocks[1].start = "16:00"; d.plan.blocks[1].earns = false; d.plan.blocks[1].prize = "x"
        XCTAssertNil(d.problem); XCTAssertEqual(d.tidy.blocks[1].what, "Reading"); XCTAssertNil(d.tidy.blocks[1].prize)
        d.begin(.home, now: at(14, 30)); XCTAssertEqual(d.plan.blocks.first?.start, "14:00")
        d.begin(.evening, now: at(17, 30)); XCTAssertEqual(d.plan.blocks.map(\.start), ["17:30", "18:00", "19:00", "20:00"])
    }
}
