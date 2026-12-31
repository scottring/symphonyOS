import XCTest
import ImageIO
import SwiftData
@testable import Symphony

@MainActor
final class TownTests: XCTestCase {
    private let me = UUID(), user = UUID()
    private var today: Date { PlanCalendar.day(Date()) }

    private func store() throws -> ModelContext {
        ModelContext(try ModelContainer(for: Schema(SymphonyApp.modelTypes), configurations: ModelConfiguration(isStoredInMemoryOnly: true)))
    }
    private func task(_ title: String, on: Int? = nil, bucket: String? = "someday", place: String? = nil, for who: UUID? = nil) -> SymphonyTask {
        let t = SymphonyTask(userId: user, title: title, scheduledFor: on.map { PlanCalendar.addDays(today, $0) })
        t.bucket = on == nil ? bucket : "timed"; t.place = place; t.assignedTo = who
        return t
    }

    /// The same rooms as the server's shape check and the web (`src/lib/town/places.ts`).
    func testEveryRoomHasOneNameAndSitsInItsCloseUp() {
        let ids = TownMap.buildings.flatMap { $0.rooms.map(\.id) }
        XCTAssertEqual(ids.count, Set(ids).count)
        XCTAssertTrue(ids.allSatisfy { $0.range(of: "^[a-z]{2,12}$", options: .regularExpression) != nil })
        for b in TownMap.buildings { for r in b.rooms { XCTAssertTrue(b.closeUp.insetBy(dx: -1, dy: -1).contains(r.inside), "\(b.id) \(r.id)") } }
    }

    func testWhatLightsUp() {
        let notes = TownNotes(tasks: [task("due", on: 0, place: "kitchen"), task("slip", on: -3, place: "bills"), task("old", on: -30, place: "yard"),
                                      task("soon", on: 4, place: "wear"), task("far", on: 40, place: "fly"), task("theirs", on: 0, place: "music", for: UUID())], me: me)
        XCTAssertEqual(notes.litRooms(week: false), ["kitchen", "bills"])
        XCTAssertEqual(notes.litRooms(week: true), ["kitchen", "bills", "yard", "wear"])
        XCTAssertEqual(notes.headline(week: false), "Two places need you today")
        XCTAssertFalse(notes.notes.contains { $0.task.title == "theirs" })
    }

    /// This week is the household's own week, and an old row with no week of its own is this week's (as the website reads it).
    func testThisWeekIsTheHouseholdsWeek() {
        let was = PlanCalendar.weekStartsOn; defer { PlanCalendar.weekStartsOn = was }
        for day in [0, 1, 6] {
            PlanCalendar.weekStartsOn = day
            let start = PlanCalendar.weekStart(today)
            func row(_ title: String, _ week: Date?) -> SymphonyTask { let t = task(title, bucket: "week"); t.weekStart = week; return t }
            let all = [row("this", start), row("undated", nil), row("next", PlanCalendar.addDays(start, 7)), row("last", PlanCalendar.addDays(start, -7))]
            let on = TownNotes(tasks: all, me: me).notes.filter { $0.when == .week }.map(\.task.title)
            XCTAssertEqual(Set(on), ["this", "undated"], "week starts on \(day)")
            XCTAssertEqual(all.filter { TownNotes.isOnWeek($0, PlanCalendar.addDays(start, 7), current: false) }.map(\.title), ["next"])
        }
    }

    func testDoneLetGoAndStepsAreNotNotes() {
        let done = task("done", on: 0), gone = task("gone"), step = task("step")
        done.completed = true; gone.dismissedAt = Date(); step.parentTaskId = UUID()
        XCTAssertTrue(TownNotes(tasks: [done, gone, step], me: me).notes.isEmpty)
    }

    /// Whatever used to sit on Month, Season or Someday is in the one Later list, and nothing is in neither.
    func testLaterHoldsEverythingWithNoDaySoon() {
        let l = TownLater.build([task("inbox", bucket: "inbox"), task("month", bucket: "month"), task("season", bucket: "quarter"), task("someday"),
                                 task("far", on: 40), task("today", on: 0)], me: me)
        XCTAssertEqual(Set(l.undecided.map(\.title)), ["inbox", "month", "season"]); XCTAssertEqual(l.dated.map(\.title), ["far"])
        XCTAssertEqual(l.rest.map(\.title), ["someday"])
    }

    /// Today keeps one building's things together and loses none of them.
    func testTodayGoesTripByTrip() {
        let rows = [task("a", place: "clients"), task("b", place: "elec"), task("c"), task("d", place: "clients"), task("e", place: "food"), task("f")]
        XCTAssertEqual(TownNotes.byTrip(rows) { $0.place }.map(\.title), ["a", "d", "b", "e", "c", "f"])
    }

    /// By place: Home first, then the fullest building, rooms inside it; nothing is lost.
    func testLaterByPlace() {
        let l = TownLater.build([task("a", place: "clients"), task("b", place: "yard"), task("c", bucket: "inbox"), task("d", place: "food"),
                                 task("e", place: "elec"), task("f", on: 40, place: "yard")], me: me)
        let p = TownLater.byPlace(l)
        XCTAssertEqual(p.places.map(\.id), ["home", "shops", "stacks"]); XCTAssertEqual(p.places.map(\.count), [2, 2, 1])
        XCTAssertEqual(p.places[0].rooms.map(\.room.id), ["yard"]); XCTAssertEqual(p.places[0].rooms[0].rows.map(\.title), ["f", "b"])
        XCTAssertEqual(p.nowhere.map(\.title), ["c"])
    }

    /// Work has rooms of its own.
    func testWorkHasItsOwnRooms() {
        XCTAssertEqual(TownMap.byId["stacks"]?.name, "Work")
        XCTAssertEqual(TownMap.byId["stacks"]?.rooms.map(\.name), ["Clients", "Financial", "Legal", "Office"])
        XCTAssertEqual(TownMap.label("clients"), "Work, Clients")
        let n = TownNotes(tasks: [task("a", on: 0, place: "clients"), task("b", on: 0, place: "law")], me: me, today: today)
        XCTAssertEqual(n.litRooms(week: false), ["clients", "law"]); XCTAssertEqual(n.inside(room: "clients").map(\.task.title), ["a"])
        XCTAssertEqual(TownSharing.suggested(for: "blaw"), "work"); XCTAssertEqual(TownSharing.suggested(for: "law"), "personal")
    }

    /// Every room has its small picture, every building its painting, and all of them one sky and one lawn.
    func testEveryPictureIsThere() {
        #if canImport(UIKit)
        for shared in ["TownSky", "TownLawn", "TownLit", "TownOff", "TownEdge-town"] { XCTAssertNotNil(UIImage(named: shared), shared) }
        for b in TownMap.buildings {
            for name in ["TownIn-\(b.id)", "TownEdge-\(b.id)"] { XCTAssertNotNil(UIImage(named: name), name) }
            for r in b.rooms { XCTAssertNotNil(UIImage(named: "Room-\(r.id)"), r.id) }
        }
        #endif
    }

    /// A house as big as the real one builds its day well inside a frame or two. Searching every
    /// occurrence for every routine took seconds, and the phone closed the app (2026-12-16).
    func testABigHouseBuildsItsDayQuickly() throws {
        let ctx = try store()
        var routines: [Routine] = [], marks: [ActionableInstance] = []
        for n in 0..<145 {
            let r = Routine(userId: user, name: "r\(n)", recurrencePattern: RecurrencePattern(type: "daily")); r.timeOfDay = n % 3 == 0 ? "08:00" : nil
            ctx.insert(r); routines.append(r)
        }
        for n in 0..<1435 {
            let i = ActionableInstance(userId: user, entityType: "routine", entityId: routines[n % 145].id.uuidString.lowercased(), date: PlanCalendar.addDays(today, -(n / 145)))
            i.status = "completed"; ctx.insert(i); marks.append(i)
        }
        let tasks = (0..<1000).map { n in let t = task("t\(n)", on: n % 5 == 0 ? n % 9 : nil); ctx.insert(t); return t }
        try ctx.save()
        let vm = TimelineViewModel(), t0 = ContinuousClock.now
        for d in 0..<4 { vm.buildTimeline(tasks: tasks, routines: routines, instances: marks, date: PlanCalendar.addDays(today, d), domainFilter: .all, userId: user) }
        let took = ContinuousClock.now - t0
        print("FOUR DAYS TOOK \(took)")
        XCTAssertLessThan(took, .seconds(1.5))
    }

    /// Saying Later moves an undecided thing under Later, and a room's list tells the two apart.
    func testSayingLaterDecidesIt() throws {
        let ctx = try store(), w = TownWriter(context: ctx, userId: user)
        let old = task("weed", bucket: "month", place: "yard"), set = task("sand", place: "yard")
        ctx.insert(old); ctx.insert(set); try ctx.save()
        func list() -> [String: [String]] {
            Dictionary(uniqueKeysWithValues: TownNotes.grouped(TownNotes(tasks: [old, set], me: me).inside(room: "yard")).map { ($0.name, $0.rows.map(\.task.title)) })
        }
        XCTAssertNil(TownWhen.of(old)); XCTAssertEqual(TownWhen.of(set), .later)
        XCTAssertEqual(list()[TownLater.undecidedName], ["weed"]); XCTAssertEqual(list()["Later"], ["sand"])
        w.put(old, .later)
        XCTAssertEqual(TownWhen.of(old), .later)
        XCTAssertEqual(list()[TownLater.undecidedName], []); XCTAssertEqual(Set(list()["Later"] ?? []), ["weed", "sand"])
        w.put(old, .today); XCTAssertEqual(TownWhen.of(old), .today)
        w.put(old, .tomorrow); XCTAssertEqual(TownWhen.of(old), .tomorrow)
        w.put(old, .week); XCTAssertEqual(TownWhen.of(old), .week)
        XCTAssertEqual(TownWhen.later.already("sand"), "“sand” is already in Later.")
    }

    func testAddingGoesWhereYouAreAndSaysWhoSeesIt() throws {
        let ctx = try store(), w = TownWriter(context: ctx, userId: user)
        let a = try XCTUnwrap(w.add("Descale the kettle", when: .later, place: "kitchen", sharing: TownSharing.suggested(for: "kitchen")))
        XCTAssertEqual(a.place, "kitchen"); XCTAssertTrue(a.placeDirty); XCTAssertEqual(a.context, "family"); XCTAssertEqual(a.bucket, "inbox")
        XCTAssertNotEqual(a.scope, "individual")
        let b = try XCTUnwrap(w.add("Call the dentist", when: .today, place: nil, sharing: TownSharing.suggested(for: nil)))
        XCTAssertEqual(b.scope, "individual"); XCTAssertEqual(PlanCalendar.day(try XCTUnwrap(b.scheduledFor)), today)
        let c = try XCTUnwrap(w.add("Learn the cello", when: .later, place: nil, sharing: "personal"))
        XCTAssertEqual(TownWhen.of(c), .later); XCTAssertNil(TownWhen.of(a))
        XCTAssertNil(w.add("   ", when: .today, place: nil, sharing: "personal"))
        XCTAssertEqual(TownSharing.suggested(for: "bed"), "personal"); XCTAssertEqual(TownSharing.suggested(for: "clients"), "work")
    }

    func testAnAppointmentSaysItsDayAndTime() throws {
        let said = CaptureParser.parse("appointment with Dr. Lee Jan 6 10am")
        XCTAssertEqual(said.title, "appointment with Dr. Lee"); XCTAssertTrue(said.hasTime)
        let line = TownWhen.said(try XCTUnwrap(said.date), hasTime: said.hasTime)
        XCTAssertTrue(line.contains("Jan 6")); XCTAssertTrue(line.contains("10:00"))
        XCTAssertFalse(TownWhen.said(today, hasTime: false).contains(":"))
    }

    func testACallSparkWroteUpIsNotAPlan() throws {
        func event(_ note: String) throws -> GoogleCalendarEvent {
            try JSONDecoder().decode(GoogleCalendarEvent.self, from: Data(#"{"google_event_id":"a","title":"Appointment Scheduled for January 6","start_time":"2026-12-16T12:30:00-05:00","description":\#(note)}"#.utf8))
        }
        XCTAssertTrue(try event(#""Created via <a href='https://sparkmailapp.com/features/calendar-and-meeting-notes?utm_source=calendar'>Spark +AI Meeting Notes</a>""#).isCallRecord)
        XCTAssertFalse(try event(#""Bring the forms""#).isCallRecord); XCTAssertFalse(try event("null").isCallRecord)
    }

    /// A place goes up only from the screen that set it, so an ordinary edit can't wipe another's.
    func testPlaceIsSentOnlyWhenSetHere() throws {
        let ctx = try store(), t = task("x", place: "yard"); ctx.insert(t); try ctx.save()
        XCTAssertNil(SyncEngine.serializeRow(table: "tasks", id: t.id, context: ctx)?["place"])
        TownWriter(context: ctx, userId: user).hang(t, in: "kitchen")
        XCTAssertEqual(SyncEngine.serializeRow(table: "tasks", id: t.id, context: ctx)?["place"]?.stringValue, "kitchen")
    }

    /// A close-up never shows past its own edge when it's big enough to fill the window.
    func testTheCameraStaysInside() {
        let home = TownMap.byId["home"]!, size = CGSize(width: 466, height: 300)
        for room in home.rooms {
            let seen = TownCamera.aim(in: size, building: home, room: room).rect(home.closeUp)
            XCTAssertLessThanOrEqual(seen.minX, 0.5, room.id); XCTAssertGreaterThanOrEqual(seen.maxX, 465.5, room.id)
        }
    }

    /// Going into a room never blows the painting up into a blur, and the room stays in the window.
    func testARoomComesOnlyAsNearAsThePaintingIsClear() {
        for size in [CGSize(width: 1338, height: 1357), CGSize(width: 890, height: 626), CGSize(width: 390, height: 280)] {
            for b in TownMap.buildings { for room in b.rooms {
                let whole = TownCamera.aim(in: size, building: b).scale, cam = TownCamera.aim(in: size, building: b, room: room)
                let stretch = cam.scale * 2 * b.closeUp.width / TownCamera.closeUpPixels
                XCTAssertTrue(stretch <= 2.41 || cam.scale <= whole * 1.251, "\(room.id) \(stretch)")
                let r = cam.rect(room.inside)
                XCTAssertTrue(r.midX >= 0 && r.midX <= size.width && r.midY >= 0 && r.midY <= size.height, "\(room.id) \(size)")
            } }
        }
    }

    func testTheAddBoxTellsAThingToDoFromARequest() {
        let known = ["Make dentist appointment", "Put down sand", "Cancel Loom", "Get the Prius washed", "Take out the trash", "Transfer plants", "Finish the draft"]
        func asks(_ s: String) -> Bool { TownAsk.job(s, known: { known }) != nil }
        for s in ["What's left today?", "what is for dinner", "Who has the kids Friday", "is the car done", "Can you move my afternoon", "Laundry?", "move the dentist to Friday", "Push the Prius to tomorrow",
                  "skip the trash tonight", "mark the prius done", "reschedule dentist later", "what\u{2019}s next week like"] {
            XCTAssertTrue(asks(s), s)
        }
        for s in ["Buy milk", "Dentist Thursday at 3", "Move the couch", "Do the laundry", "Cancel Loom", "cancel loom today", "Put down sand", "Finish the draft", "Change the furnace filter Friday", "Cancel Netflix",
                  "Which", "Wills signed", "Call Christian about the renewal", "Remove the old umbrella", "Delete", ""] {
            XCTAssertFalse(asks(s), s)
        }
    }

    func testPastedDetailsGoToSymphonyNotIntoATitle() throws {
        let card = "Dr. Pat Example, DDS, is a general dentist who practices at The Center of Dentistry (100 Main St, Suite 2, Towson, MD 21204; (410) 555-0134)."
        for s in [card, "Call the plumber 410-555-0134", "Renew at https://example.com/renew", "Milk\nEggs\nBread"] { XCTAssertEqual(TownAsk.job(s, known: { [] }), .details, s) }
        XCTAssertEqual(TownAsk.job("What is 410-555-0134?", known: { [] }), .question)
        for s in ["Buy 12 eggs", "Pay $1,250 deposit", "Dentist Thursday at 3:30", "Print 2027 calendar"] { XCTAssertNil(TownAsk.job(s, known: { [] }), s) }
        XCTAssertNotNil(TownAsk.hint(card, picture: false)); XCTAssertNil(TownAsk.hint("Buy milk", picture: false)); XCTAssertNotNil(TownAsk.hint("", picture: true))
    }

    func testAPictureIsSentAsThePictureAndItsWords() throws {
        let px = try XCTUnwrap(CGContext(data: nil, width: 3000, height: 1000, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.makeImage())
        let png = NSMutableData(); let to = try XCTUnwrap(CGImageDestinationCreateWithData(png, "public.png" as CFString, 1, nil)); CGImageDestinationAddImage(to, px, nil); CGImageDestinationFinalize(to)
        let jpeg = try XCTUnwrap(AskPicture.prepared(png as Data))
        XCTAssertEqual(UIImage(data: jpeg)?.size.width, 1568)
        XCTAssertNil(AskPicture.prepared(Data("not a picture".utf8)))
        let talk: [SymphonyAgent.Message] = [.init(role: "user", content: "one", picture: jpeg), .init(role: "user", content: "", picture: jpeg), .init(role: "assistant", content: "Saved."), .init(role: "user", content: "three", picture: jpeg)]
        let sent = try XCTUnwrap(JSONSerialization.jsonObject(with: SymphonyAgent.body(messages: talk, memberId: nil, date: Date(), turnId: UUID())) as? [String: Any])
        let m = try XCTUnwrap(sent["messages"] as? [[String: Any]])
        XCTAssertEqual(m[0]["content"] as? String, "one"); XCTAssertEqual(m[2]["content"] as? String, "Saved.")
        let blocks = try XCTUnwrap(m[3]["content"] as? [[String: Any]])
        XCTAssertEqual(blocks.map { $0["type"] as? String }, ["image", "text"])
        XCTAssertEqual((blocks[0]["source"] as? [String: Any])?["media_type"] as? String, "image/jpeg")
        XCTAssertEqual(((m[1]["content"] as? [[String: Any]])?[1])?["text"] as? String, "Sort out what's in this picture.")
    }

    // MARK: A map people change

    private func changed(_ c: TownChoices, _ check: () throws -> Void) rethrows { TownMap.choices = c; defer { TownMap.choices = TownChoices() }; try check() }

    /// The family's names, a person's own on top, and what's off is gone without losing what hung there.
    func testAMapSomebodyChanged() throws {
        let family = TownChoices(buildings: ["shops": .init(off: true)], rooms: ["kroom": .init(name: "Liam’s room"), "yard": .init(off: true)])
        let own = TownChoices(buildings: ["school": .init(name: "Studio")], rooms: ["kroom": .init(name: "The boy’s room"), "yard": .init(off: false)])
        changed(family) {
            XCTAssertEqual(TownMap.label("kroom"), "Liam’s room"); XCTAssertNil(TownMap.room("yard")); XCTAssertNil(TownMap.building(of: "food"))
            let n = TownNotes(tasks: [task("gate", on: 0, place: "yard"), task("kettle", on: 0, place: "kitchen")], me: me)
            XCTAssertEqual(n.notes.count, 2); XCTAssertEqual(n.homeless.map(\.task.title), ["gate"])
            let l = TownLater.byPlace(TownLater.build([task("milk", place: "food")], me: me))
            XCTAssertEqual(l.nowhere.map(\.title), ["milk"])
        }
        changed(own.over(family)) {
            XCTAssertEqual(TownMap.label("kroom"), "The boy’s room"); XCTAssertNotNil(TownMap.room("yard")); XCTAssertEqual(TownMap.label("soff"), "Studio, Front office")
        }
        changed(TownChoices(buildings: Dictionary(uniqueKeysWithValues: TownMap.painted.map { ($0.id, .init(off: true)) }))) { XCTAssertEqual(TownMap.buildings.count, TownMap.painted.count) }
        XCTAssertEqual(TownMap.label("kroom"), "Second bedroom")
    }

    /// A building with a new name could be anything, so nothing in it is shared by surprise.
    func testARenamedBuildingStartsPrivate() {
        XCTAssertEqual(TownSharing.suggested(for: "club"), "family")
        changed(TownChoices(buildings: ["school": .init(name: "Therapy"), "stacks": .init(name: "Studio")])) {
            XCTAssertEqual(TownSharing.suggested(for: "club"), "personal"); XCTAssertEqual(TownSharing.suggested(for: "paper"), "work"); XCTAssertEqual(TownSharing.suggested(for: "kitchen"), "family")
        }
    }

    /// Saved the way the website and the server read it, and never broken by what they might send.
    func testChoicesGoUpAndComeBack() throws {
        var c = TownChoices()
        c.set(building: "school") { $0.name = TownChoices.name("  Studio ", or: "School") }; c.set(room: "soff") { $0.off = true }; c.set(room: "club") { $0.name = TownChoices.name("Clubs", or: "Clubs") }
        XCTAssertEqual(c, TownChoices(buildings: ["school": .init(name: "Studio")], rooms: ["soff": .init(off: true)]))
        let sent = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(c)) as? [String: [String: [String: AnyHashable]]])
        XCTAssertEqual(sent, ["buildings": ["school": ["name": "Studio"]], "rooms": ["soff": ["off": true]]])
        for odd in ["{}", #"{"buildings":null}"#, #"{"buildings":3,"rooms":{"soff":{"off":true,"new":1}}}"#] { XCTAssertNoThrow(try JSONDecoder().decode(TownChoices.self, from: Data(odd.utf8)), odd) }
        c.set(room: "soff") { $0.off = nil }; XCTAssertNil(c.rooms["soff"])
    }

    /// The control room's door: on one person's own map, only to a private address, and kept when the map is put back.
    func testTheControlRoomBelongsToOnePerson() throws {
        let c = try JSONDecoder().decode(TownChoices.self, from: Data(#"{"controlRoom":"https://mac.example.ts.net/control","rooms":{"soff":{"off":true}}}"#.utf8))
        XCTAssertEqual(c.controlRoomURL?.host(), "mac.example.ts.net"); XCTAssertEqual(try JSONDecoder().decode(TownChoices.self, from: JSONEncoder().encode(c)), c)
        XCTAssertNil(TownChoices().over(c).controlRoomURL); XCTAssertTrue(c.asItCame.isEmpty); XCTAssertNotNil(c.asItCame.controlRoomURL)
        for bad in ["http://mac.example.ts.net/", "https://example.com/control", "https://ts.net.example.com/", "https://a:b@mac.example.ts.net/", "javascript:alert(1)", ""] {
            var o = TownChoices(); o.controlRoom = bad; XCTAssertNil(o.controlRoomURL, bad)
        }
    }

    /// Kept on the phone per person: the next launch has it with no signal, and nobody sees another's.
    func testTheMapIsKeptPerPerson() throws {
        let d = try XCTUnwrap(UserDefaults(suiteName: "town-map-test")); d.removePersistentDomain(forName: "town-map-test"); defer { TownMap.choices = TownChoices() }
        let a = TownMapStore(defaults: d, online: false), other = UUID()
        a.open(for: user, household: nil); a.save(TownChoices(rooms: ["bills": .init(name: "Secret")]), family: false)
        XCTAssertEqual(TownMap.room("bills")?.name, "Secret"); XCTAssertTrue(a.waiting)
        a.open(for: other, household: nil); XCTAssertEqual(TownMap.room("bills")?.name, "Bills"); XCTAssertTrue(a.mine.isEmpty)
        let b = TownMapStore(defaults: d, online: false); b.open(for: user, household: nil)
        XCTAssertEqual(TownMap.room("bills")?.name, "Secret"); XCTAssertTrue(b.waiting)
    }

    /// Somebody new starts in the town; everyone else keeps what they chose.
    func testWhoStartsInTheTown() {
        XCTAssertTrue(TownFace.on(chosen: nil, edition: .light)); XCTAssertTrue(TownFace.on(chosen: nil, edition: .full))
        XCTAssertTrue(TownFace.on(chosen: true, edition: .full)); XCTAssertFalse(TownFace.on(chosen: false, edition: .light)); XCTAssertFalse(TownFace.on(chosen: false, edition: .full))
        XCTAssertFalse(TownPage.all(in: .light).contains(.routines)); XCTAssertEqual(TownPage.all(in: .full), TownPage.allCases)
    }

    // MARK: Giving things to people

    private func person(_ name: String, auth: UUID? = nil, order: Int = 0) -> FamilyMember {
        let m = FamilyMember(userId: user, name: name, initials: String(name.prefix(1)), color: "blue"); m.authUserId = auth; m.displayOrder = order
        return m
    }

    /// A phone's town fills the height and swipes sideways, never past either end of the painting.
    func testThePhoneTownSwipesSidewaysAndStops() {
        let phone = CGSize(width: 402, height: 700)
        let mid = TownCamera.aim(in: phone, fill: true)
        XCTAssertGreaterThan(mid.scale, phone.width / 1200 * 1.5)
        let far = TownCamera.aim(in: phone, fill: true, pan: 10_000), back = TownCamera.aim(in: phone, fill: true, pan: -10_000)
        XCTAssertEqual(far.origin.x, 0, accuracy: 0.5)
        XCTAssertEqual(back.origin.x + 1200 * back.scale, phone.width, accuracy: 0.5)
        XCTAssertEqual(TownCamera.aim(in: phone, fill: false, pan: 300), TownCamera.aim(in: phone))
    }

    /// The people filter: one person's things only (any of their records), or things nobody has.
    func testShowingOnePersonsThings() {
        let me = person("Pat", auth: user), partner = person("Alex", auth: UUID(), order: 1), older = person("alex ", order: 3), kid = person("Liam", order: 2)
        let mine = task("mine", on: 0, for: me.id), theirs = task("theirs", on: 0, for: partner.id), oldRecord = task("old record", on: 0, for: older.id)
        let anyone = task("anyone", on: 0), kids = task("kids", on: 0, for: kid.id)
        let both = task("both", on: 0); both.assignedToAll = [me.id, partner.id]
        let all = [mine, theirs, oldRecord, anyone, kids, both], members = [me, partner, older, kid]
        func titles(_ kept: String) -> Set<String> { Set(TownNotes(tasks: all, me: me.id, who: TownWho.from(kept, members: members)).notes.map(\.task.title)) }
        XCTAssertEqual(titles(""), ["mine", "anyone", "both"])
        XCTAssertEqual(titles("alex"), ["theirs", "old record", "both"])
        XCTAssertEqual(titles("pat"), ["mine", "both"])
        XCTAssertEqual(titles(TownWho.nobodyKey), ["anyone"])
        XCTAssertEqual(titles("somebody gone"), titles(""))
        XCTAssertTrue(TownNotes.withOthers(all, me: me.id, who: .only([me.id]), people: members).isEmpty)
        XCTAssertFalse(TownNotes.withOthers(all, me: me.id, people: members).isEmpty)
        XCTAssertEqual(TownLater.build([task("someday", for: partner.id), task("free")], me: me.id, who: TownWho.from("alex", members: members)).count, 1)
    }

    func testGivingAThingToSomeoneKeepsItInSight() throws {
        let ctx = try store(), mine = person("Pat", auth: user), theirs = person("Alex Lee", auth: UUID(), order: 1), kid = person("Liam", order: 2), old = person("alex lee", order: 3)
        let w = TownWriter(context: ctx, userId: user, members: [mine, old, theirs, kid])
        XCTAssertEqual(w.people.map(\.id), [mine.id, theirs.id, kid.id]); XCTAssertEqual(w.myself, mine.id)
        let t = try XCTUnwrap(w.add("Call the plumber", when: .today, place: nil, sharing: "personal")); XCTAssertEqual(t.scope, "individual")
        w.give(t, to: [theirs.id])
        XCTAssertEqual(t.assignedTo, theirs.id); XCTAssertEqual(t.assignedToAll, [theirs.id]); XCTAssertEqual(t.scope, "couple")     // they have to be able to see it
        XCTAssertTrue(TownNotes(tasks: [t], me: mine.id).notes.isEmpty); XCTAssertEqual(TownNotes(tasks: [t], me: theirs.id).notes.count, 1)
        let out = TownNotes.withOthers([t], me: mine.id, people: w.people)
        XCTAssertEqual(out.map(\.person.name), ["Alex Lee"]); XCTAssertEqual(out.first?.rows.map(\.title), ["Call the plumber"])
        w.give(t, to: []); XCTAssertNil(t.assignedTo); XCTAssertNil(t.assignedToAll); XCTAssertEqual(t.scope, "individual"); XCTAssertEqual(TownNotes(tasks: [t], me: mine.id).notes.count, 1)
        let k = try XCTUnwrap(w.add("Feed the cat", when: .today, place: "kitchen", sharing: "family", doer: kid.id))
        XCTAssertEqual(k.assignedToAll, [kid.id]); XCTAssertEqual(k.scope, "compound")
        XCTAssertTrue(TownWriter(context: ctx, userId: user, members: [mine]).people.count == 1 && !TownWriter(context: ctx, userId: user, members: [mine]).together)
    }

    func testAnInvitationIsMadeForARealAddressAndNamesItsPage() throws {
        XCTAssertEqual(TownInvite.address("  Ben@Example.com \n"), "ben@example.com")
        for wrong in ["", "ben", "ben@", "ben@example", "ben @example.com", "@example.com"] { XCTAssertNil(TownInvite.address(wrong), wrong) }
        XCTAssertEqual(TownInvite.initials("Ben"), "BE"); XCTAssertEqual(TownInvite.initials("Ana Maria Cruz"), "AM")
        let t = UUID(uuidString: "11111111-ABCD-4111-8111-111111111111")!
        XCTAssertEqual(TownInvite(id: UUID(), email: "", token: t, expires_at: "").link.absoluteString, "https://app.symphony-os.com/join/11111111-abcd-4111-8111-111111111111")
        XCTAssertTrue(TownInvite.message(from: "Ana", to: "Ben").hasPrefix("Ben, I’d like"))
    }
    func testSiriSaysWhichRoomItWentTo() {
        XCTAssertEqual(RoomGuess.said("call the lawyer", room: "Administrative: Legal", when: nil), "Added “call the lawyer” to Administrative, Legal.")
        XCTAssertEqual(RoomGuess.said("dentist", room: "Health, exercise & nutrition: Appointments", when: "Tue 3:00 PM"), "Added “dentist” for Tue 3:00 PM, in Health, exercise & nutrition, Appointments.")
        XCTAssertEqual(RoomGuess.said("milk", room: nil, when: nil), "Added “milk” to your Symphony inbox.")
        XCTAssertEqual(RoomGuess.said("milk", room: nil, when: "Friday"), "Added “milk” for Friday.")
    }
    func testNoonIsATimeAndLeavesNoDanglingAt() {
        let lunch = CaptureParser.parse("lunch with mom and gary at noon")
        XCTAssertEqual(lunch.title, "lunch with mom and gary")
        XCTAssertTrue(lunch.hasTime)
        XCTAssertEqual(lunch.date.map { Calendar.current.component(.hour, from: $0) }, 12)
        let call = CaptureParser.parse("call the lawyer at 3pm")
        XCTAssertEqual(call.title, "call the lawyer"); XCTAssertTrue(call.hasTime)
        XCTAssertEqual(CaptureParser.parse("call the lawyer").title, "call the lawyer")
        XCTAssertFalse(CaptureParser.parse("pay the bill on Friday").hasTime)
        XCTAssertEqual(CaptureParser.parse("pay the bill on Friday").title, "pay the bill")
    }
    /// A room set while the task's own push was in flight wasn't in that push: it stays queued.
    func testARoomSetDuringAPushStaysQueued() {
        XCTAssertTrue(SyncEngine.placeMoved(sent: "clean", now: "dirty:law"))
        XCTAssertTrue(SyncEngine.placeMoved(sent: "dirty:food", now: "dirty:law"))
        XCTAssertFalse(SyncEngine.placeMoved(sent: "dirty:law", now: "dirty:law"))
        XCTAssertFalse(SyncEngine.placeMoved(sent: "clean", now: "clean"))
        XCTAssertFalse(SyncEngine.placeMoved(sent: "dirty:law", now: nil))
        XCTAssertFalse(SyncEngine.placeMoved(sent: nil, now: nil))
    }
    /// The guess sets who sees it only when nobody chose, and nothing changed it while it was asked.
    func testTheGuessSaysWhoSeesItOnlyWhenNobodyChose() {
        let fam = RoomGuess.Guess(place: "fly", name: "Travel: Flights", sharing: "family")
        XCTAssertEqual(RoomGuess.sharing(fam, chose: false, was: "personal", now: "personal"), "family")
        XCTAssertNil(RoomGuess.sharing(fam, chose: true, was: "personal", now: "personal"))
        XCTAssertNil(RoomGuess.sharing(fam, chose: false, was: "personal", now: "work"))
        XCTAssertNil(RoomGuess.sharing(fam, chose: false, was: "family", now: "family"))
        XCTAssertNil(RoomGuess.sharing(RoomGuess.Guess(place: "fly", name: "Travel: Flights", sharing: nil), chose: false, was: "personal", now: "personal"))
    }
    /// "Dec 24-27" is one task from the 24th through the 27th, not just the 24th.
    func testADateRangeIsReadWithItsLastDay() {
        let trip = CaptureParser.parse("family trip to NYC dec 24-27")
        XCTAssertEqual(trip.title, "family trip to NYC")
        XCTAssertFalse(trip.hasTime)
        let first = try! XCTUnwrap(trip.date.map(PlanCalendar.day)), last = try! XCTUnwrap(trip.endDate)
        XCTAssertEqual(PlanCalendar.calendar.dateComponents([.day], from: first, to: last).day, 3)
        XCTAssertEqual(PlanCalendar.calendar.component(.day, from: last), 27)
        XCTAssertNotNil(CaptureParser.parse("ski week from Jan 3 to Jan 7").endDate)
        XCTAssertNil(CaptureParser.parse("dentist dec 24").endDate)
        XCTAssertNil(CaptureParser.parse("lunch with mom and gary at noon").endDate)
    }

    /// A range shows on each of its days, lights its room while it's under way, and isn't late until it's over.
    func testARangeCoversEachOfItsDays() throws {
        let trip = task("trip", on: -1, place: "fly")
        trip.endsOn = PlanCalendar.addDays(today, 2)
        XCTAssertTrue(trip.isRange)
        XCTAssertTrue(trip.covers(today)); XCTAssertTrue(trip.covers(PlanCalendar.addDays(today, 2)))
        XCTAssertFalse(trip.covers(PlanCalendar.addDays(today, 3))); XCTAssertFalse(trip.covers(PlanCalendar.addDays(today, -2)))
        XCTAssertEqual(TownNotes.when(trip, today: today), .today)
        XCTAssertEqual(TownWhen.of(trip, today: today), .today)
        let note = try XCTUnwrap(TownNotes(tasks: [trip], me: me).notes.first)
        XCTAssertFalse(note.late)
        let one = task("one day", on: 0)
        XCTAssertFalse(one.isRange); XCTAssertNil(one.rangeLabel)
        one.endsOn = PlanCalendar.addDays(today, -1)          // an end before the start is no range
        XCTAssertFalse(one.isRange); XCTAssertEqual(one.lastDay, today)
    }

    func testARangeSaysItsDays() {
        var c = DateComponents(); c.year = 2026; c.month = 12; c.day = 24
        let t = SymphonyTask(userId: user, title: "trip", scheduledFor: PlanCalendar.calendar.date(from: c))
        c.day = 27; t.endsOn = PlanCalendar.calendar.date(from: c)
        XCTAssertEqual(t.rangeLabel, "Dec 24–27")
        c.year = 2027; c.month = 1; c.day = 2; t.endsOn = PlanCalendar.calendar.date(from: c)
        c.year = 2026; c.month = 12; c.day = 30; t.scheduledFor = PlanCalendar.calendar.date(from: c)
        XCTAssertEqual(t.rangeLabel, "Dec 30 – Jan 2")
    }

    /// Moving a range keeps its length; taking its day away ends the range.
    func testMovingARangeKeepsItsLength() throws {
        let ctx = try store()
        let t = task("trip", on: 3); t.endsOn = PlanCalendar.addDays(today, 6); ctx.insert(t)
        let plan = PlanWriter(context: ctx, userId: user)
        plan.move(t, to: .day(PlanCalendar.addDays(today, 4), allDay: true))
        XCTAssertEqual(t.endsOn, PlanCalendar.addDays(today, 7))
        XCTAssertTrue(t.endsOnDirty)
        plan.move(t, to: .someday)
        XCTAssertNil(t.endsOn)
    }
    /// A range typed in the town box goes up with the new task.
    func testATypedRangeIsSent() throws {
        let ctx = try store()
        let w = TownWriter(context: ctx, userId: user)
        let t = try XCTUnwrap(w.add("family trip to NYC dec 24-27", when: .later, place: nil, sharing: "family"))
        XCTAssertNotNil(t.endsOn); XCTAssertTrue(t.endsOnDirty); XCTAssertTrue(t.isRange)
    }
    /// "Remember that…" teaches Symphony; "remember to…" is still a to-do.
    func testRememberThatGoesToSymphony() {
        XCTAssertEqual(TownAsk.job("remember that Gary is family", known: { [] }), .change)
        XCTAssertEqual(TownAsk.job("From now on trips go in Travel", known: { [] }), .change)
        XCTAssertNil(TownAsk.job("remember to buy milk", known: { [] }))
    }
}
