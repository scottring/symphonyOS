import XCTest
@testable import Symphony

/// The day as it would be with the draft on it (web twin: src/lib/today/liveDay.test.ts).
@MainActor
final class LiveDayTests: XCTestCase {
    private let day = PlanCalendar.calendar.date(from: DateComponents(year: 2027, month: 1, day: 5))!
    private func at(_ h: Int, _ m: Int = 0) -> Date { PlanCalendar.calendar.date(bySettingHour: h, minute: m, second: 0, of: day)! }
    private let kid = UUID(), routine = UUID(), books = UUID(), car = UUID()
    private func item(_ type: TimelineItem.ItemType, _ title: String, _ start: Date? = nil, _ end: Date? = nil, id: UUID = UUID(), key: String? = nil, who: [UUID] = []) -> TimelineItem {
        TimelineItem(id: key.map { "gcal-\($0)" } ?? "\(type.rawValue)-\(id.uuidString)", type: type, title: title, startTime: start, isAllDay: start == nil, completed: false,
                     context: nil, entityId: id, assignedTo: who, eventKey: key, endTime: end)
    }
    private var items: [TimelineItem] {
        [item(.event, "Gym class", at(9), at(10, 15), key: "g1"), item(.event, "Tax call", at(14), at(14, 45), key: "g2"),
         item(.event, "Skating", at(17), at(18), key: "g3", who: [kid]), item(.routine, "Leave for pickup", at(17, 15), id: routine, who: [kid])]
    }
    private func draft(_ ops: LiveChange..., key: String = "s1") -> LiveDraft {
        LiveDraft(key: key, title: "Tuesday", ops: ops.enumerated().map { i, o in var o = o; o.key = "\(key)-\(i)"; return o })
    }
    private func op(_ kind: String, _ title: String, _ set: (inout LiveChange) -> Void = { _ in }) -> LiveChange {
        var o = LiveChange(key: "", op: kind, title: title, date: "2027-01-05"); set(&o); return o
    }
    private func card(_ d: LiveDay, _ title: String) -> LiveDay.Card? { d.cards.first { $0.title == title } }
    private func make(_ d: LiveDraft?, _ more: [TimelineItem] = [], before: [String: String] = [:]) -> LiveDay { LiveDay.make(day: day, items: items + more, draft: d, before: before) }

    func testAsSavedWithOpenStretchesAndBothSidesOfAClash() {
        let d = make(nil)
        XCTAssertEqual(d.cards.map(\.title), ["Gym class", "Tax call", "Skating", "Leave for pickup"])
        XCTAssertEqual(d.rows.compactMap { if case .open(let g) = $0 { [g.start, g.end] } else { nil } }, [[at(10, 15), at(14)], [at(14, 45), at(17)]])
        XCTAssertEqual(card(d, "Leave for pickup")?.tag, "Overlaps Skating")
        XCTAssertEqual(card(d, "Skating")?.tag, "Overlaps Leave for pickup")
    }

    func testAMovedRoutineKeepsItsCardAndTheClashIsGone() {
        let d = make(draft(op("routine_move", "Leave for pickup") { $0.routineId = routine.uuidString.lowercased(); $0.toDate = "2027-01-05"; $0.time = "16:15" }))
        let c = card(d, "Leave for pickup")
        XCTAssertEqual(c?.id, "routine-\(routine.uuidString)"); XCTAssertEqual(c?.start, at(16, 15)); XCTAssertEqual(c?.tone, .changed)
        XCTAssertEqual(c?.tag, "Moved from \(TodayWords.clock(at(17, 15)))")
        XCTAssertNil(card(d, "Skating")?.tone); XCTAssertTrue(d.also.isEmpty)
    }

    func testAMovedAppointmentKeepsItsLengthAndAQuestionMovesNothing() {
        let move = op("event_move", "Tax call") { $0.eventId = "g2"; $0.time = "11:00" }
        XCTAssertEqual(card(make(draft(move)), "Tax call")?.end, at(11, 45))
        var asked = move; asked.question = "Does 11 work for them?"
        let d = make(draft(asked))
        XCTAssertEqual(card(d, "Tax call")?.start, at(14)); XCTAssertEqual(d.also.map(\.where_), ["Does 11 work for them?"])
    }

    func testANewThingKeepsItsCardBetweenDrafts() {
        let first = draft(op("add", "Guitar") { $0.time = "11:00"; $0.minutes = 60 })
        let one = make(first), two = make(draft(op("add", "Guitar") { $0.time = "12:45"; $0.minutes = 60 }, key: "s2"), before: first.addTimes)
        XCTAssertEqual(card(one, "Guitar")?.tag, "New"); XCTAssertEqual(card(one, "Guitar")?.room, "music"); XCTAssertNil(card(one, "Guitar")?.itemId)
        XCTAssertEqual(two.changed(since: one), card(two, "Guitar")?.id); XCTAssertNil(two.changed(since: two))
        XCTAssertEqual(card(two, "Guitar")?.id, card(one, "Guitar")?.id); XCTAssertEqual(card(two, "Guitar")?.tag, "Moved from \(TodayWords.clock(at(11)))")
    }

    func testTasksGetATimeOrLeaveTheDay() {
        let d = make(draft(op("place", "Return books") { $0.taskId = books.uuidString.lowercased(); $0.time = "12:00" },
                           op("place", "Wash car") { $0.taskId = car.uuidString.lowercased(); $0.date = "2027-01-07" }),
                     [item(.task, "Return books", id: books), item(.task, "Wash car", id: car)])
        XCTAssertEqual(card(d, "Return books")?.tag, "Now has a time"); XCTAssertTrue(d.loose.isEmpty); XCTAssertEqual(d.also.map(\.title), ["Wash car"])
    }

    func testSkippedAndClashingLengths() {
        let skip = make(draft(op("routine_skip", "Leave for pickup") { $0.routineId = routine.uuidString.lowercased() }))
        XCTAssertNil(card(skip, "Leave for pickup")); XCTAssertEqual(skip.also.first?.where_, "Skipped this day")
        let long = make(draft(op("add", "Long lunch") { $0.time = "13:00"; $0.minutes = 90 }))
        XCTAssertEqual(card(long, "Tax call")?.tag, "Overlaps Long lunch"); XCTAssertEqual(card(long, "Long lunch")?.tone, .clash)
    }

    func testRooms() {
        XCTAssertEqual(LiveRoom.of(title: "Guitar", place: "shop", context: nil, type: .task), "shop")
        XCTAssertEqual(LiveRoom.of(title: "Boxing", place: nil, context: nil, type: .event), "ex")
        XCTAssertEqual(LiveRoom.of(title: "Dr. Rosen", place: nil, context: nil, type: .event), "appt")
        XCTAssertEqual(LiveRoom.of(title: "Write to Guy", place: nil, context: nil, type: .task), "write")
        XCTAssertEqual(LiveRoom.of(title: "Something else", place: nil, context: "work", type: .task), "paper")
        for b in TownMap.painted { for r in b.rooms { XCTAssertTrue(CGRect(x: 0, y: 0, width: 1.001, height: 1.001).contains(LiveRoom.crop(r.id).box), r.id) } }
    }

    // MARK: Asking

    func testTheRequestIsALiveDayAndNeverTheOneThatSaves() throws {
        let note = SymphonyAgent.DraftNote(draft(op("add", "Guitar") { $0.time = "11:00" }), state: "pending")
        let body = try XCTUnwrap(JSONSerialization.jsonObject(with: SymphonyAgent.liveBody(messages: [.init(role: "user", content: "hi")], memberId: nil, date: day, note: note, turnId: UUID())) as? [String: Any])
        XCTAssertNil(body["cards"]); XCTAssertEqual((body["liveDay"] as? [String: Any])?["date"] as? String, "2027-01-05"); XCTAssertEqual((body["liveDay"] as? [String: Any])?["kids"] as? Bool, true); XCTAssertEqual((body["liveDay"] as? [String: Any])?["rewards"] as? Bool, true)
        XCTAssertEqual((body["changeCard"] as? [String: Any])?["state"] as? String, "pending")
    }

    func testReadsADraftFromTheStream() {
        let line = #"data: {"type":"change_set","set":{"key":"k","title":"T","weekStart":"2027-01-03","ops":[{"key":"k-0","op":"add","title":"Guitar","date":"2027-01-05","time":"11:00","minutes":45,"somethingNew":[1]}]}}"#
        XCTAssertEqual(SymphonyAgent.draft(line: line)?.ops.first?.minutes, 45)
        XCTAssertNil(SymphonyAgent.draft(line: #"data: {"type":"done","reply":"ok"}"#))
    }

    // MARK: The conversation

    func testDraftsStepBackAndAFailedTurnKeepsTheWords() async {
        let talk = LiveDayTalk()
        var next: LiveDraft? = draft(op("add", "Guitar"))
        var notes: [String?] = []
        let s = LiveDayTalk.Services(talk: { _, note, _, show in notes.append(note?.state); if let next { show(next); return .said("There.") }; return .failed(nil) },
                                     save: { _ in .saved(.init()) }, undo: { _ in true }, push: {}, reload: {})
        _ = await talk.say("guitar", about: day, with: s)
        next = draft(op("add", "Guitar"), op("add", "Walk"), key: "s2")
        _ = await talk.say("and a walk", about: day, with: s)
        await talk.undo(with: s)
        XCTAssertEqual(talk.draft?.key, "s1")
        next = nil
        let went = await talk.say("hmm", about: day, with: s)
        XCTAssertFalse(went); XCTAssertNotNil(talk.problem); XCTAssertEqual(talk.draft?.key, "s1"); XCTAssertEqual(talk.messages.last?.role, "assistant")
        _ = await talk.say("Yes, save it.", about: day, with: s)
        XCTAssertNil(talk.draft); XCTAssertEqual(talk.state, "Saved"); XCTAssertEqual(notes, [nil, "pending", "pending"])     // "save it" never went to the agent
        await talk.undo(with: s)
        XCTAssertEqual(talk.state, "As planned now")
        XCTAssertFalse(LiveDayTalk.approves("save an hour for guitar"))
    }

    func testAnAnswerThatNeverCameCanOnlyBeCheckedAndAnUnknownChangeBlocksSaving() async {
        let talk = LiveDayTalk()
        var next = draft(op("add", "Guitar"))
        var outcome = LiveDaySave.Outcome.unknown
        let s = LiveDayTalk.Services(talk: { _, _, _, show in show(next); return .said("") }, save: { _ in outcome }, undo: { _ in true }, push: {}, reload: {})
        _ = await talk.say("guitar", about: day, with: s)
        await talk.save(with: s)
        XCTAssertEqual(talk.saving, .unknown); XCTAssertTrue(talk.canSave); XCTAssertFalse(talk.canTalk); XCTAssertFalse(talk.canUndo)
        outcome = .saved(.init()); await talk.save(with: s)
        XCTAssertEqual(talk.state, "Saved")
        next = draft(op("add", "Guitar"), op("routine_change", "Dishes"), key: "s3")
        _ = await talk.say("and dishes on Mondays", about: day, with: s)
        XCTAssertFalse(talk.canSave); XCTAssertTrue(talk.beyondPhone?.contains("Dishes") == true)
    }
}

/// Saving: what is asked of the server, in order, and what each kind of trouble leaves behind.
@MainActor
final class LiveDaySaveTests: XCTestCase {
    private final class Wire: LiveDayWire, @unchecked Sendable {
        struct Call { let method, path: String; let query: [String: String]; let headers: [String: String]; let body: [String: Any] }
        var calls: [Call] = []
        var tables: [String: String] = [:]
        /// Answers for the journal's begin, in turn.
        var begins = [#"{"id":"C","attempt":"A","status":"open","fresh":true}"#]
        var trouble: (Call) throws -> Void = { _ in }
        func ask(_ method: String, _ path: String, query: [URLQueryItem], headers: [String: String], body: Data?) async throws -> Data {
            let call = Call(method: method, path: path, query: Dictionary(query.map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { a, _ in a }), headers: headers,
                            body: body.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:])
            calls.append(call)
            try trouble(call)
            let name = path.components(separatedBy: "/").last!
            switch name {
            case "begin_reviewed_change": return Data((begins.count > 1 ? begins.removeFirst() : begins[0]).utf8)
            case "undo_reviewed_change": return Data("true".utf8)
            case "google-calendar-create-event", "finish_reviewed_change": return Data("{}".utf8)
            default: return Data((method == "GET" ? tables[name] ?? "[]" : #"[{"id":"x"}]"#).utf8)
            }
        }
        var names: [String] { calls.map { "\($0.method) \($0.path.components(separatedBy: "/").last!)" } }
        func writes(_ table: String) -> [Call] { calls.filter { $0.method != "GET" && $0.path == "rest/v1/\(table)" } }
    }
    private let me = UUID(uuidString: "00000000-0000-4000-8000-000000000001")!
    private let task = "00000000-0000-4000-8000-0000000000aa", routine = "00000000-0000-4000-8000-0000000000bb"
    private let now = PlanCalendar.calendar.date(from: DateComponents(year: 2027, month: 1, day: 5, hour: 8))!
    private func saver(_ w: Wire, startOf: @escaping (String) -> Date? = { _ in nil }) -> LiveDaySave { LiveDaySave(wire: w, userId: me, startOf: startOf, now: { [now] in now }) }
    private func op(_ kind: String, _ set: (inout LiveChange) -> Void = { _ in }) -> LiveChange { var o = LiveChange(key: kind, op: kind, title: "Thing", date: "2027-01-05"); set(&o); return o }
    private func draft(_ ops: LiveChange...) -> LiveDraft { LiveDraft(key: "d", title: "T", ops: ops) }
    private var move: LiveChange { op("event_move") { $0.eventId = "g"; $0.time = "11:00"; $0.seen = "2027-01-05T19:00:00.000Z"; $0.seenEnd = "2027-01-05T19:45:00.000Z" } }

    func testAnAddIsJournalledAndFiledLikeTheWebs() async {
        let w = Wire()
        let out = await saver(w).save(draft(op("add") { $0.time = "11:00"; $0.minutes = 45; $0.context = "family" }))
        XCTAssertEqual(out, .saved(.init(rows: .init(id: "C", attempt: "A"))))
        XCTAssertEqual(w.names, ["POST begin_reviewed_change", "POST tasks", "POST finish_reviewed_change"])
        let row = w.writes("tasks")[0]
        XCTAssertEqual(row.headers["x-symphony-command"], "C"); XCTAssertEqual(row.headers["x-symphony-attempt"], "A")
        XCTAssertEqual(row.body["bucket"] as? String, "timed"); XCTAssertEqual(row.body["is_all_day"] as? Bool, false)
        XCTAssertEqual(row.body["estimated_duration"] as? Int, 45); XCTAssertEqual(row.body["scope"] as? String, "compound")
    }

    func testPlacingCarriesItsWeekItsChoiceAndItsSteps() async {
        let w = Wire()
        w.tables = ["tasks": #"[{"id":"\#(task)","bucket":"week","updated_at":"2027-01-01T00:00:00.123456+00:00"}]"#,
                    "task_commitments": #"[{"level":"week","period_start":"2020-01-05","status":"open"},{"level":"month","period_start":"2027-01-01","status":"open"}]"#,
                    "task_focus": #"[{"user_id":"\#(me.uuidString.lowercased())","date":"2027-01-06"}]"#]
        _ = await saver(w).save(draft(op("place") { $0.taskId = task; $0.time = "12:00"; $0.seen = "2027-01-01T00:00:00.123456+00:00" }))
        let rows = w.writes("tasks")
        XCTAssertEqual(rows.count, 2); XCTAssertEqual(rows[0].body["month_start"] as? String, "2027-01-01"); XCTAssertEqual(rows[1].query["parent_task_id"], "eq.\(task)")
        XCTAssertEqual(w.writes("task_commitments").map { $0.body["status"] as? String }, ["carried"])
        XCTAssertEqual(w.writes("task_focus").map(\.method), ["DELETE", "POST"])
        XCTAssertTrue(w.writes("task_commitments").allSatisfy { $0.headers["x-symphony-command"] == "C" })
    }

    func testSomedaySaysSoAgainAfterItsRecordsGo() async {
        let w = Wire()
        w.tables = ["tasks": #"[{"id":"\#(task)","bucket":"week"}]"#, "task_commitments": #"[{"level":"week","period_start":"2027-01-03","status":"open"}]"#]
        _ = await saver(w).save(draft(op("someday") { $0.taskId = task }))
        XCTAssertEqual(w.writes("tasks").prefix(2).map { $0.body["bucket"] as? String }, ["someday", "someday"])
    }

    func testARoutineMovedThatDayOrToAnother() async {
        let w = Wire(); w.tables = ["routines": #"[{"id":"r"}]"#]
        _ = await saver(w).save(draft(op("routine_move") { $0.routineId = routine; $0.toDate = "2027-01-05"; $0.time = "16:15" }))
        XCTAssertEqual(w.writes("actionable_instances").map(\.method), ["POST", "PATCH"])
        XCTAssertEqual(w.writes("actionable_instances")[1].body["status"] as? String, "pending")
        let other = Wire(); other.tables = w.tables
        _ = await saver(other).save(draft(op("routine_move") { $0.routineId = routine; $0.toDate = "2027-01-06" }))
        XCTAssertEqual(other.writes("actionable_instances")[1].body["status"] as? String, "deferred")
        XCTAssertEqual(other.writes("actionable_instances")[1].body["planned_on"] as? String, "2027-01-06")
    }

    func testATaskChangedSinceIsRefusedAndTheAppointmentGoesBack() async {
        let w = Wire(); w.tables = ["tasks": #"[{"id":"\#(task)","updated_at":"2027-01-02T00:00:00+00:00"}]"#]
        let out = await saver(w).save(draft(move, op("assign") { $0.taskId = task; $0.seen = "2027-01-01T00:00:00+00:00" }))
        XCTAssertEqual(out, .stale("Thing")); XCTAssertTrue(w.writes("tasks").isEmpty)
        let moves = w.calls.filter { $0.path.hasSuffix("create-event") }
        XCTAssertEqual(moves.count, 2); XCTAssertEqual(moves[1].body["startTime"] as? String, "2027-01-05T19:00:00.000Z")
        XCTAssertEqual(moves[0].body["calendarId"] as? String, "primary")
    }

    func testAnAppointmentSomebodyMovedIsNotMovedAgain() async {
        let w = Wire()
        let out = await saver(w, startOf: { [now] _ in now }).save(draft(move))
        XCTAssertEqual(out, .stale("Thing")); XCTAssertTrue(w.calls.isEmpty)
    }

    func testARefusedWriteIsTakenBack() async {
        let w = Wire(); w.trouble = { if $0.path == "rest/v1/tasks" { throw LiveDaySave.Refused(status: 403) } }
        let out = await saver(w).save(draft(op("add")))
        XCTAssertEqual(out, .failed); XCTAssertEqual(w.names.last, "POST undo_reviewed_change")
    }

    func testALostAnswerIsCheckedNotRepeated() async {
        let w = Wire(); var lose = true
        w.trouble = { if lose && $0.path.hasSuffix("finish_reviewed_change") { throw URLError(.networkConnectionLost) } }
        let d = draft(op("add"))
        let first = await saver(w).save(d)
        XCTAssertEqual(first, .unknown)
        lose = false; w.begins = [#"{"id":"C","attempt":"A","status":"saved","fresh":false}"#]
        let again = await saver(w).save(d)
        XCTAssertEqual(again, .saved(.init(rows: .init(id: "C", attempt: "A")))); XCTAssertEqual(w.writes("tasks").count, 1)
        let keys = w.calls.filter { $0.path.hasSuffix("begin_reviewed_change") }.map { $0.body["p_key"] as? String }
        XCTAssertEqual(keys[0], keys[1])
    }

    func testAHalfWrittenTryIsClosedBeforeAnother() async {
        let w = Wire(); w.begins = [#"{"id":"C","attempt":"A","status":"open","fresh":false}"#, #"{"id":"C","attempt":"B","status":"open","fresh":true}"#]
        _ = await saver(w).save(draft(op("add")))
        XCTAssertEqual(w.names, ["POST begin_reviewed_change", "POST undo_reviewed_change", "POST begin_reviewed_change", "POST tasks", "POST finish_reviewed_change"])
        XCTAssertEqual(w.writes("tasks")[0].headers["x-symphony-attempt"], "B")
    }

    func testUndoKeepsNewerChanges() async {
        let w = Wire(); w.trouble = { if $0.path.hasSuffix("undo_reviewed_change") { throw LiveDaySave.Refused(status: 409, code: "PT409") } }
        let ok = await saver(w).undo(.init(rows: .init(id: "C", attempt: "A"), moves: [move]))
        XCTAssertFalse(ok); XCTAssertFalse(w.names.contains("POST google-calendar-create-event"))
    }

    func testWhatThePhoneCannotSaveSavesNothing() async {
        let w = Wire()
        let out = await saver(w).save(draft(op("add"), op("merge")))
        XCTAssertEqual(out, .failed); XCTAssertTrue(w.calls.isEmpty)
    }
}

/// A kid's day on the parent's draft: every word shown, one Save for both, minutes never lowered.
@MainActor
final class LiveKidTests: XCTestCase {
    private final class Wire: LiveDayWire, @unchecked Sendable {
        struct Call { let method, table: String; let query: [String: String]; let body: [String: Any] }
        var calls: [Call] = []
        var tables: [String: String] = [:]
        var trouble: (Call) throws -> Void = { _ in }
        func ask(_ method: String, _ path: String, query: [URLQueryItem], headers: [String: String], body: Data?) async throws -> Data {
            let call = Call(method: method, table: path.components(separatedBy: "/").last!, query: Dictionary(query.map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { a, _ in a }),
                            body: body.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:])
            calls.append(call)
            try trouble(call)
            switch call.table {
            case "begin_reviewed_change": return Data(#"{"id":"C","attempt":"A","status":"open","fresh":true}"#.utf8)
            case "undo_reviewed_change": return Data("true".utf8)
            case "finish_reviewed_change": return Data("{}".utf8)
            default: return Data((method == "GET" ? tables[call.table] ?? "[]" : #"[{"id":"x"}]"#).utf8)
            }
        }
        var writes: [String] { calls.filter { $0.method != "GET" }.map { "\($0.method) \($0.table)" } }
    }
    private let today = "2027-01-05"
    private let noon = PlanCalendar.calendar.date(from: DateComponents(year: 2027, month: 1, day: 5, hour: 12))!
    private let snack = LiveKid.Part(id: "b1", start: "15:30", what: "Snack", goal: "I sit down.", earns: true)
    private let dinner = LiveKid.Part(id: "b2", start: "18:30", what: "Dinner", goal: "I stay.", earns: true)
    private func plan(_ parts: [LiveKid.Part], _ marks: [String: Int] = [:]) -> LiveKid.Plan { .init(blocks: parts, tomorrow: "", earnsFor: today, marks: marks) }
    private var later: LiveKid.Part { var d = dinner; d.start = "19:00"; return d }
    private func kid(_ was: LiveKid.Plan?, _ now: LiveKid.Plan) -> LiveKid { LiveKid(kind: "day", kidId: "liam", kidName: "Liam", owner: "o", day: today, plan: now, planWas: was) }
    private var moved: LiveKid { kid(plan([snack, dinner]), plan([snack, later])) }
    private func op(_ k: LiveKid) -> LiveChange { LiveChange(key: "k-\(k.kind)", op: "kid_\(k.kind)", title: "Liam’s day, today", kid: k) }
    private var add: LiveChange { LiveChange(key: "a", op: "add", title: "Dinner", date: today, time: "19:00") }
    private func draft(_ ops: LiveChange...) -> LiveDraft { LiveDraft(key: "d", title: "T", ops: ops) }

    func testTwoKidsDoingTheSameThingShareOneCard() {
        var mia = kid(nil, plan([.init(id: "m1", start: "14:00", what: "Play at Ana’s", goal: "", earns: false), { var d = later; d.goal = "I help."; return d }()]))
        mia.kidId = "mia"; mia.kidName = "Mia"
        let liam = kid(plan([dinner]), plan([.init(id: "b7", start: "14:00", what: "Play at Ana’s", goal: "", earns: false), later]))
        let cards = LiveKid.cards([op(mia), op(liam)], on: today, kids: [], all: false)
        XCTAssertEqual(cards.map(\.tag), ["Mia and Liam · New", "Mia · New, Liam · Was 6:30"])
        XCTAssertEqual(cards.map(\.room), ["pals", "kitchen"])
        XCTAssertEqual(cards[1].detail, "Mia: I help. Liam: I stay.")
    }
    private func saver(_ w: Wire) -> LiveDaySave { LiveDaySave(wire: w, userId: UUID(), now: { [noon] in noon }) }
    private func saved(_ parts: [LiveKid.Part]) -> String {
        let blocks = String(decoding: try! JSONEncoder().encode(parts), as: UTF8.self)
        return #"[{"blocks":\#(blocks),"earns_for":"\#(today)","tomorrow":""}]"#
    }

    func testAPlanChangedByHandKeepsItsMinutesAndPrize() async {
        let w = Wire(); w.tables["kid_days"] = saved([snack, dinner])
        let save = LiveDaySave(wire: w, userId: UUID()), kid = LiveKidDay(id: "liam", name: "Liam", room: "eroom", plan: plan([snack, dinner]), owner: "o")
        var big = dinner; big.worth = 60; big.prize = "I pick the music."
        var d = KidPlanDraft(kid, day: today); d.plan.blocks = [snack, big]
        let went = await save.savePlan(kid, today, d.tidy, was: d.was)
        XCTAssertEqual(went, .saved); XCTAssertEqual(w.writes, ["POST kid_days"])
        let blocks = w.calls.last?.body["blocks"] as? [[String: Any]]
        XCTAssertEqual(blocks?.last?["worth"] as? Int, 60); XCTAssertEqual(blocks?.last?["prize"] as? String, "I pick the music."); XCTAssertNil(blocks?.first?["worth"])
        // Marked since it was opened: their plan isn't written over.
        w.calls = []; w.tables["kid_day_marks"] = #"[{"block_id":"b1","minutes":20}]"#
        let again = await save.savePlan(kid, today, d.tidy, was: d.was)
        XCTAssertEqual(again, .changed); XCTAssertEqual(w.writes, [])
    }

    func testHidingWritesOneRowOfTheirOwn() async {
        let w = Wire(), me = UUID(), save = LiveDaySave(wire: w, userId: me)
        let routine = await save.setHidden(.init(item: "routine:r1", day: nil), true), back = await save.setHidden(.init(item: "routine:r1", day: nil), false)
        XCTAssertTrue(routine && back)
        XCTAssertEqual(w.calls.map { "\($0.method) \($0.table)" }, ["POST timeline_hidden", "DELETE timeline_hidden"])
        XCTAssertEqual(w.calls[0].body["user_id"] as? String, me.uuidString.lowercased()); XCTAssertTrue(w.calls[0].body["day"] is NSNull)
        XCTAssertEqual(w.calls[1].query, ["user_id": "eq.\(me.uuidString.lowercased())", "item": "eq.routine:r1", "day": "is.null"])
        w.trouble = { _ in throw LiveDaySave.Refused(status: 500) }
        let hidden = await save.hidden(on: today), use = await save.routineUse()
        XCTAssertNil(hidden); XCTAssertEqual(use, .unknown)
    }

    func testAKidsChangeStandsInThePictureAndNeedsEveryWordShown() {
        let note = LiveKid(kind: "note", kidId: "liam", kidName: "Liam", owner: "o", day: today, note: "Ana was here.")
        let d = draft(op(moved), op(note))
        let kids = [LiveKidDay(id: "liam", name: "Liam", room: "eroom", plan: plan([snack, dinner]))]
        let day = LiveDay.make(day: noon, items: [], draft: d, kids: kids, today: noon)
        XCTAssertEqual(day.cards.map(\.title), ["Dinner"]); XCTAssertEqual(day.cards.first?.tag, "Liam · Was 6:30"); XCTAssertEqual(day.cards.first?.detail, "I stay.")
        XCTAssertTrue(day.also.isEmpty); XCTAssertEqual(day.kids.map(\.hidden), [true]); XCTAssertEqual(day.kids.first?.lines, ["Ana was here."])
        XCTAssertEqual(LiveDay.make(day: noon, items: [], draft: d, kids: kids, allKids: true, today: noon).cards.map(\.title), ["Snack", "Dinner"])
        XCTAssertEqual(d.tablets, ["Liam"]); XCTAssertTrue(d.beyondPhone.isEmpty); XCTAssertEqual(draft(op(note)).tablets, [])
        let tomorrow = LiveDay.make(day: PlanCalendar.addDays(noon, 1), items: [], draft: draft(op(moved)), kids: kids, today: noon)
        XCTAssertEqual(tomorrow.kids.first?.lines, ["7:00 Dinner: I stay. (Was 6:30)"])
    }

    func testOnlyAWaitingKidsChangeGoesBackWholeAndItReadsFromTheStream() throws {
        XCTAssertEqual(SymphonyAgent.DraftNote(draft(op(moved)), state: "pending").kids, [moved]); XCTAssertNil(SymphonyAgent.DraftNote(draft(op(moved)), state: "approved").kids)
        let line = #"data: {"type":"change_set","set":{"key":"k","title":"T","ops":[{"key":"k:kid0","op":"kid_day","title":"Liam’s day","kid":{"kind":"day","kidId":"liam","kidName":"Liam","owner":"o","day":"2027-01-05","plan":{"blocks":[{"id":"b1","start":"15:30","what":"Snack","goal":"I sit down.","earns":true}],"tomorrow":"","earnsFor":"2027-01-05","marks":{"b1":20}}}}]}}"#
        let k = try XCTUnwrap(SymphonyAgent.draft(line: line)?.ops.first?.kid)
        XCTAssertEqual(k.plan, plan([snack], ["b1": 20])); XCTAssertNil(k.planWas); XCTAssertEqual(k.changes.first?.tag, "New · 20 minutes earned")
    }

    func testTheKidsPartIsSavedLastAndTheJournalNeverSeesIt() async throws {
        let w = Wire(); w.tables["kid_days"] = saved([snack, dinner])
        guard case .saved(let r) = await saver(w).save(draft(op(moved), add)) else { return XCTFail() }
        XCTAssertEqual(w.writes, ["POST begin_reviewed_change", "POST tasks", "POST finish_reviewed_change", "POST kid_days"])
        XCTAssertFalse("\(w.calls.first { $0.table == "begin_reviewed_change" }!.body)".contains("Liam"))
        let row = try XCTUnwrap(w.calls.last?.body)
        XCTAssertEqual((row["blocks"] as? [[String: Any]])?.last?["start"] as? String, "19:00"); XCTAssertEqual(row["user_id"] as? String, "o")
        w.calls = []; w.tables["kid_days"] = saved([snack, later])
        let back = await saver(w).undo(r)
        XCTAssertTrue(back); XCTAssertEqual(w.writes, ["POST kid_days", "POST undo_reviewed_change"])
        XCTAssertEqual((w.calls.first { $0.method == "POST" }?.body["blocks"] as? [[String: Any]])?.last?["start"] as? String, "18:30")
    }

    func testAKidsDayChangedSinceSavesNothing() async {
        let w = Wire(); var other = dinner; other.what = "Pizza"; w.tables["kid_days"] = saved([snack, other])
        let out = await saver(w).save(draft(add, op(moved)))
        XCTAssertEqual(out, .stale("Liam’s day, today")); XCTAssertTrue(w.writes.isEmpty)
    }

    func testARefusedTabletPutsTheParentsPartBackToo() async {
        let w = Wire(); w.tables["kid_days"] = saved([snack, dinner])
        w.trouble = { if $0.method == "POST" && $0.table == "kid_days" { throw LiveDaySave.Refused(status: 403) } }
        let out = await saver(w).save(draft(add, op(moved)))
        XCTAssertEqual(out, .failed); XCTAssertEqual(w.writes.last, "POST undo_reviewed_change")
    }

    func testMinutesAreNeverLoweredAndUndoKeepsADaySomeoneHasMarked() async {
        let w = Wire(); w.tables["kid_days"] = saved([snack]); w.tables["kid_day_marks"] = #"[{"block_id":"b1","minutes":20}]"#
        let ten = kid(plan([snack]), plan([snack], ["b1": 10]))
        _ = await saver(w).save(draft(op(ten)))
        XCTAssertTrue(w.writes.isEmpty)
        // A new day, then twenty minutes given on it: Undo leaves it on the tablet.
        let back = await saver(w).undo(.init(kids: [kid(nil, plan([snack]))]))
        XCTAssertFalse(back); XCTAssertTrue(w.writes.isEmpty)
    }

    func testWordsToSayToAKidAndWordsThatEndListening() {
        let s = SayTo("Sit near him.\n\n**Say to Liam:** “I’m right here. Three slow breaths.”")
        XCTAssertEqual(s?.name, "Liam"); XCTAssertEqual(s?.words, "I’m right here. Three slow breaths."); XCTAssertNil(SayTo("I would say to wait."))
        XCTAssertEqual(LiveKidDay.room(for: "Shower, then tidy my room", own: "eroom"), "ubath"); XCTAssertEqual(LiveKidDay.room(for: "Bedtime", own: "eroom"), "eroom")
        #if os(iOS)
        XCTAssertTrue(LiveEar.isStop("Okay, that’s all for now.")); XCTAssertFalse(LiveEar.isStop("stop listening to the radio at 5"))
        #endif
    }
}
