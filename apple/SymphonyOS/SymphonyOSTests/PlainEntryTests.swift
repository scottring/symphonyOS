import XCTest
@testable import Symphony

/// A plain entry read on the phone, with no AI (web twin: src/lib/today/plainEntry.test.ts).
@MainActor
final class PlainEntryTests: XCTestCase {
    private let ymd = "2027-03-06"
    private func at(_ h: Int, _ m: Int = 0) -> Date { PlanCalendar.calendar.date(from: DateComponents(year: 2027, month: 3, day: 6, hour: h, minute: m))! }
    private var things: [PlainEntry.Thing] {
        [.init(kind: .routine, id: "r-read", title: "Reading", start: at(10)), .init(kind: .event, id: "g-kite", title: "Kite practice (club)", start: at(21)),
         .init(kind: .task, id: "t-tax", title: "Sort the tax papers", start: at(14)), .init(kind: .routine, id: "r-dinner", title: "Dinner", start: at(18))]
    }
    private func day(ops: [LiveChange] = [], kidPlan: Bool = false, now: Date? = nil, things: [PlainEntry.Thing]? = nil) -> PlainEntry.Day {
        .init(ymd: ymd, things: things ?? self.things, ops: ops, names: ["Sam Rivers", "Alex", "Ava"], several: true, kidPlan: kidPlan, now: now)
    }
    private func last(_ text: String, _ d: PlainEntry.Day? = nil) -> LiveChange? { PlainEntry.read(text, d ?? day())?.ops.last }

    func testSomethingNew() {
        let r = PlainEntry.read("Park walk 8am-930am", day())
        XCTAssertEqual(r?.say, "Added “Park walk” at 8:00 AM, until 9:30 AM.")
        XCTAssertEqual(r?.ops, [LiveChange(key: "plain-add-park-walk", op: "add", title: "Park walk", minutes: 90, date: ymd, time: "08:00")])
        XCTAssertEqual(last("Guitar at 3 for an hour")?.time, "15:00"); XCTAssertEqual(last("Guitar at 3 for an hour")?.minutes, 60)
        XCTAssertEqual(last("Jog from 7 to 8")?.time, "07:00")
        XCTAssertEqual(last("Haircut 11-1pm")?.minutes, 120)
        XCTAssertEqual(last("Swim 8 - 9:30am")?.time, "08:00")
        XCTAssertEqual(last("Call the plumber 14:30")?.time, "14:30")
        XCTAssertEqual(last("Movie at 8")?.time, "20:00")
        XCTAssertEqual(last("Pancakes at 8")?.time, "08:00")
        XCTAssertEqual(last("Stretch at 9", day(now: at(14)))?.time, "21:00")
        XCTAssertEqual(last("Stretch at 9", day(now: at(6)))?.time, "09:00")
        let loose = PlainEntry.read("Food shopping", day())
        XCTAssertEqual(loose?.say, "Added “Food shopping” for any time today.")
        XCTAssertNil(loose?.ops.first?.time)
        XCTAssertEqual(last("add milk")?.title, "Milk")
        // The draft keeps what it already held.
        XCTAssertEqual(PlainEntry.read("Park walk 9am", day(ops: loose!.ops))?.ops.map(\.title), ["Food shopping", "Park walk"])
    }

    func testANewTime() {
        let r = PlainEntry.read("move reaeding from 10am to 6pm", day())
        XCTAssertEqual(r?.say, "“Reading” is at 6:00 PM now, moved from 10:00 AM.")
        XCTAssertEqual(r?.ops, [LiveChange(key: "plain-routine_move-r-read", op: "routine_move", title: "Reading", date: ymd, time: "18:00", routineId: "r-read", toDate: ymd)])
        let tax = last("move sort the tax papers to 4")
        XCTAssertEqual(tax?.op, "place"); XCTAssertEqual(tax?.taskId, "t-tax"); XCTAssertEqual(tax?.time, "16:00")
        XCTAssertEqual(last("push dinner to 7")?.time, "19:00")
        XCTAssertEqual(last("Dinner at 7")?.op, "routine_move")
        XCTAssertEqual(last("push dinner back half an hour")?.time, "18:30")
        XCTAssertEqual(last("move reading up 30 minutes")?.time, "09:30")
        // The draft's own new thing changes in place; an earlier move of the same thing is replaced.
        let walk = PlainEntry.read("Park walk 9am", day())!
        XCTAssertEqual(PlainEntry.read("move park walk to 10am", day(ops: walk.ops))?.ops.map(\.time), ["10:00"])
        let seven = PlainEntry.read("push dinner to 7", day())!
        XCTAssertEqual(PlainEntry.read("push dinner to 7:30", day(ops: seven.ops))?.ops.map(\.time), ["19:30"])
    }

    func testNotHappening() {
        let r = PlainEntry.read("reading isn’t happening today", day())
        XCTAssertEqual(r?.say, "“Reading” is skipped today.")
        XCTAssertEqual(r?.ops, [LiveChange(key: "plain-routine_skip-r-read", op: "routine_skip", title: "Reading", date: ymd, routineId: "r-read")])
        XCTAssertEqual(last("skip reading")?.op, "routine_skip")
        let walk = PlainEntry.read("Park walk 9am", day())!
        XCTAssertEqual(PlainEntry.read("cancel park walk", day(ops: walk.ops)), .init(ops: [], say: "Took “Park walk” back off the day."))
    }

    func testWhatGoesToSymphony() {
        for text in ["What does the day look like?", "Help me fit something in", "What can wait", "We’re running half an hour late", "A friend is coming over",
                     "I want to take everyone skating today", "go ice skating", "go ice skating at the rink tomorrow", "the club ended at 230, fix the afternoon",
                     "Move pickup to 4:15 and give me an hour of guitar after the tax call", "invite Jo and Kim to dinner tonight", "ok", "yes", "thanks",
                     "sounds good", "no thanks", "save it", "undo", "Haircut", "Chapter 4", "Dinner 7", "Ava dentist 3pm", "Alex’s recital 6pm", "move piano to 5pm",
                     "move reading to 10am", "sort the tax papers is not happening", "An hour of guitar", "A walk 9am", "Guitar for a bit",
                     // The phone leaves an appointment, and what the whole household does, to Symphony.
                     "push kite practice to 8pm", "Kite practice is not happening tonight", "Kite practice (club) 8pm", "Family walk 8am-930am", "Dinner out 6pm"] {
            XCTAssertNil(PlainEntry.read(text, day()), text)
        }
        XCTAssertNotNil(PlainEntry.read("Dentist 3pm", day()))
        // A kid's hours are planned: what is on their day is Symphony's.
        let planned = day(kidPlan: true, things: [.init(kind: .routine, id: "r-dinner", title: "Dinner", start: at(18), kid: true), things[0]])
        XCTAssertNil(PlainEntry.read("push dinner to 7", planned))
        XCTAssertNotNil(PlainEntry.read("push reading to 11am", planned))
        XCTAssertNotNil(PlainEntry.read("Food shopping", planned))
    }

    func testTheTalkAnswersAPlainEntryItself() async {
        let talk = LiveDayTalk()
        var asked: [String] = []
        let s = LiveDayTalk.Services(talk: { messages, _, _, _ in asked.append(messages.last?.content ?? ""); return .said("Here is one way.") },
                                     save: { _ in .saved(.init()) }, undo: { _ in true }, push: {}, reload: {})
        let date = at(0)
        var went = await talk.say("Park walk 8am-930am", about: date, with: s, plain: day())
        XCTAssertTrue(went); XCTAssertTrue(asked.isEmpty); XCTAssertTrue(talk.readHere)
        XCTAssertEqual(talk.messages.map(\.content), ["Park walk 8am-930am", "Added “Park walk” at 8:00 AM, until 9:30 AM."])
        XCTAssertEqual(talk.draft?.ops.map(\.title), ["Park walk"]); XCTAssertEqual(talk.state, "Not saved yet"); XCTAssertTrue(talk.canSave)

        // A second one joins it; Undo takes back only the second.
        _ = await talk.say("push reading to 11am", about: date, with: s, plain: day())
        XCTAssertEqual(talk.draft?.ops.map(\.op), ["add", "routine_move"])
        await talk.undo(with: s)
        XCTAssertEqual(talk.draft?.ops.map(\.op), ["add"]); XCTAssertFalse(talk.readHere)

        // Anything else is Symphony's.
        went = await talk.say("What can wait?", about: date, with: s, plain: day())
        XCTAssertEqual(asked, ["What can wait?"]); XCTAssertFalse(talk.readHere)

        // Ask Symphony instead: the entry comes back off, and Symphony hears the same words once.
        _ = await talk.say("Food shopping", about: date, with: s, plain: day())
        XCTAssertEqual(talk.draft?.ops.map(\.title), ["Park walk", "Food shopping"])
        went = await talk.askInstead(about: date, with: s)
        XCTAssertTrue(went); XCTAssertEqual(asked, ["What can wait?", "Food shopping"])
        XCTAssertEqual(talk.draft?.ops.map(\.title), ["Park walk"])
        XCTAssertEqual(talk.messages.suffix(2).map(\.content), ["Food shopping", "Here is one way."])
    }
}
