import XCTest
import SwiftData
import Supabase
@testable import Symphony

final class PlanHelperTests: XCTestCase {
    private let cal = PlanCalendar.calendar
    private func at(_ dayOffset: Int, hour: Int) -> Date {
        let base = cal.startOfDay(for: Date())
        return cal.date(byAdding: .hour, value: hour, to: cal.date(byAdding: .day, value: dayOffset, to: base)!)!
    }

    func testShouldLook() {
        let now = at(0, hour: 9)
        XCTAssertFalse(PlanHelper.shouldLook(first: nil, last: nil, lastRun: nil, now: now))
        XCTAssertFalse(PlanHelper.shouldLook(first: at(-5, hour: 0), last: at(-1, hour: 0), lastRun: nil, now: now))
        XCTAssertFalse(PlanHelper.shouldLook(first: at(1, hour: 0), last: at(3, hour: 0), lastRun: at(0, hour: 6), now: now))
        XCTAssertTrue(PlanHelper.shouldLook(first: at(1, hour: 0), last: at(3, hour: 0), lastRun: at(-1, hour: 20), now: now))
        XCTAssertTrue(PlanHelper.shouldLook(first: at(1, hour: 0), last: at(3, hour: 0), lastRun: nil, now: now))
    }

    func testDecodesSuggestionWithPrivateGroup() throws {
        let json = """
        {"id":"\(UUID())","task_id":"\(UUID())","part":"packing","kind":"checklist","key":"pack","scope":"individual","status":"open",
         "payload":{"title":"Packing","why":"Two nights","groups":[{"name":"Mine","private":true,"items":[{"text":"Charger","tag":"tech"},{"text":"Book"}]}],
         "actions":[{"kind":"ack","label":"Got it"}]}}
        """
        let s = try JSONDecoder().decode(PlanSuggestion.self, from: Data(json.utf8))
        XCTAssertEqual(s.payload.groups?.first?.isPrivate, true)
        XCTAssertEqual(s.payload.groups?.first?.items.count, 2)
        XCTAssertEqual(s.payload.actions?.first?.label, "Got it")
    }

    func testTalkRefusalAndSuccess() {
        let refused = TalkReply.from(data: Data(#"{"ok":false,"code":"ai_limit","error":"You have used today's allowance."}"#.utf8))
        XCTAssertTrue(refused.refused)
        XCTAssertEqual(refused.text, "You have used today's allowance.")
        let fine = TalkReply.from(data: Data(#"{"ok":true,"reply":"Moved it.","changed":true}"#.utf8))
        XCTAssertEqual(fine, TalkReply(text: "Moved it.", changed: true, refused: false))
        XCTAssertFalse(TalkReply.from(data: Data(#"{"ok":false,"code":"failed","error":"x"}"#.utf8)).refused)
    }

    func testLookResult() {
        XCTAssertEqual(LookResult.from(data: Data(#"{"ok":true,"runId":"r","count":2}"#.utf8)), .ok)
        XCTAssertEqual(LookResult.from(data: Data(#"{"ok":false,"code":"ai_limit","error":"Used up for today."}"#.utf8)), .limited("Used up for today."))
        XCTAssertEqual(LookResult.from(data: Data(#"{"ok":false,"code":"failed","error":"x"}"#.utf8)), .failed)
        XCTAssertEqual(LookResult.from(data: Data("nope".utf8)), .failed)
    }

    private func row(_ part: String, _ kind: String, _ key: String, status: String = "open") -> String {
        #"{"id":"\#(UUID())","task_id":"00000000-0000-4000-8000-000000000001","part":"\#(part)","kind":"\#(kind)","key":"\#(key)","scope":"compound","status":"\#(status)","payload":{"title":"\#(key)"}}"#
    }

    func testGroupedPutsNeedsYouFirstAndLeavesOutDropped() throws {
        let json = "[" + [
            row("todo", "idea", "todo:skate"),
            row("away", "needs_you", "away:clash"),
            row("todo", "idea", "todo:museum", status: "dropped"),
            row("packing", "checklist", "pack"),
            row("todo", "idea", "todo:math"),
            row("stay", "needs_you", "stay:hotel"),
            row("there", "needs_you", "there:old", status: "dropped"),
            row("todo", "note", "todo:weather", status: "kept"),
        ].joined(separator: ",") + "]"
        let all = try JSONDecoder().decode([PlanSuggestion].self, from: Data(json.utf8))
        let g = PlanHelper.grouped(all)
        XCTAssertEqual(g.needsYou.map(\.key), ["away:clash", "stay:hotel"])
        XCTAssertEqual(g.byPart["todo"]?.map(\.key), ["todo:skate", "todo:math", "todo:weather"])
        XCTAssertEqual(g.byPart["packing"]?.map(\.key), ["pack"])
        XCTAssertNil(g.byPart["there"])
        XCTAssertNil(g.byPart["away"], "needs_you rows go in needsYou, not under their part")
    }

    func testSharedListLeavesOutPrivateGroups() throws {
        let json = #"{"id":"\#(UUID())","task_id":"\#(UUID())","part":"packing","kind":"checklist","key":"pack","scope":"compound","status":"open","payload":{"title":"Packing","groups":[{"name":"Clothes","items":[{"text":"Pajamas"}]},{"name":"Just you","private":true,"items":[{"text":"Medications"}]}]}}"#
        let s = try JSONDecoder().decode(PlanSuggestion.self, from: Data(json.utf8))
        XCTAssertEqual(PlanHelper.listItems(s, shared: true).map(\.text), ["Pajamas"])
        XCTAssertEqual(PlanHelper.listItems(s, shared: false).map(\.text), ["Pajamas", "Medications"])
    }

    // MARK: Final review fixes

    /// Keeping "Museum · Sun 10:30" makes a step with those words; it must not be put on next Sunday.
    @MainActor
    func testKeepingAnIdeaDoesNotReadADateFromItsTitle() throws {
        let ctx = ModelContext(try ModelContainer(for: Schema(SymphonyApp.modelTypes), configurations: ModelConfiguration(isStoredInMemoryOnly: true)))
        let w = TownWriter(context: ctx, userId: UUID())
        let kept = try XCTUnwrap(w.add("Museum · Sun 10:30", when: .later, place: "travel", sharing: "family", parse: false))
        XCTAssertEqual(kept.title, "Museum · Sun 10:30")
        XCTAssertNil(kept.scheduledFor)
        // Typed by a person, the same words still go on a day.
        let typed = try XCTUnwrap(w.add("Museum · Sun 10:30", when: .later, place: "travel", sharing: "family"))
        XCTAssertNotNil(typed.scheduledFor)
    }

    /// One bad row (or a move with a taskId that isn't a UUID) can't blank the trip view.
    func testDecodesRowsOneByOne() throws {
        let good = #"{"id":"\#(UUID())","task_id":"\#(UUID())","part":"before","kind":"needs_you","key":"before:clash","scope":"compound","status":"open","payload":{"title":"Clash","actions":[{"kind":"move_task","taskId":"not-a-uuid","to":"2027-02-10","label":"Move"}]}}"#
        let bad = #"{"id":"\#(UUID())","task_id":"\#(UUID())","part":"eat","kind":"idea","key":"eat:x","scope":"compound","status":"open","payload":{"why":"no title"}}"#
        let rows = try PlanHelper.decodeRows(Data("[\(good),\(bad)]".utf8))
        XCTAssertEqual(rows.map(\.key), ["before:clash"])
        XCTAssertEqual(rows.first?.payload.actions?.first?.taskId, "not-a-uuid")
        XCTAssertThrowsError(try PlanHelper.decodeRows(Data("nope".utf8)))
    }

    /// The talk sent is the last 20 turns, starting on the person's.
    func testTalkWindow() {
        let turns = (0..<41).map { (role: $0 % 2 == 0 ? "user" : "assistant", text: "turn \($0)") }
        let sent = PlanHelper.window(turns)
        XCTAssertLessThanOrEqual(sent.count, 20)
        XCTAssertEqual(sent.first?.role, "user")
        XCTAssertEqual(sent.first?.text, "turn 22")
        XCTAssertEqual(sent.last?.text, "turn 40")
        XCTAssertEqual(PlanHelper.window([(role: "user", text: "hi")]).map(\.text), ["hi"])
    }

    /// × takes one item off the stored checklist, and drops a group left empty.
    func testRemovingAChecklistItem() throws {
        let payload: [String: AnyJSON] = [
            "title": .string("Pack"),
            "groups": .array([
                .object(["name": .string("Clothes"), "items": .array([.object(["text": .string("Coats")]), .object(["text": .string("Hats"), "tag": .string("new")])])]),
                .object(["name": .string("Games"), "items": .array([.object(["text": .string("Cards")])])]),
            ]),
        ]
        let next = try XCTUnwrap(PlanHelper.removing("hats", from: payload))
        guard case .array(let groups)? = next["groups"], case .object(let clothes) = groups[0], case .array(let items)? = clothes["items"] else { return XCTFail("shape") }
        XCTAssertEqual(groups.count, 2)
        XCTAssertEqual(items.count, 1)
        XCTAssertEqual(next["title"], .string("Pack"))
        let noGames = try XCTUnwrap(PlanHelper.removing("Cards", from: payload))
        guard case .array(let left)? = noGames["groups"] else { return XCTFail("shape") }
        XCTAssertEqual(left.count, 1)
        XCTAssertNil(PlanHelper.removing("Skis", from: payload))
    }

    /// A failed talk is not a reply: it goes under the bar, not into the talk.
    func testTalkFailureIsNotAReply() {
        let failed = TalkReply.from(data: Data(#"{"ok":false,"code":"failed","error":"Couldn't do that just now. Try again.","changed":true}"#.utf8))
        XCTAssertTrue(failed.failed)
        XCTAssertFalse(failed.refused)
        XCTAssertTrue(failed.changed)
        XCTAssertEqual(failed.text, "Couldn't do that just now. Try again.")
        XCTAssertTrue(TalkReply.from(data: Data("nope".utf8)).failed)
        XCTAssertFalse(TalkReply.from(data: Data(#"{"ok":true,"reply":"Done.","changed":false}"#.utf8)).failed)
    }
}
