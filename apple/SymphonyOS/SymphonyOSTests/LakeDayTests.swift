import XCTest
@testable import Symphony

/// The magic timeline's lines and cards on a phone (web twins: src/lib/today/ribbons.test.ts, magicDay.test.ts).
@MainActor
final class LakeDayTests: XCTestCase {
    private let day = PlanCalendar.calendar.date(from: DateComponents(year: 2027, month: 1, day: 5))!
    private func at(_ h: Int, _ m: Int = 0) -> Date { PlanCalendar.calendar.date(bySettingHour: h, minute: m, second: 0, of: day)! }
    private let people = [DayPerson(id: "sam", name: "Sam", kid: false, ink: 0x2F6FB3), DayPerson(id: "alex", name: "Alex", kid: false, ink: 0x0A7669),
                          DayPerson(id: "ava", name: "Ava", kid: true, ink: 0xB9541F), DayPerson(id: "liam", name: "Liam", kid: true, ink: 0x7F51AB)]
    private func row(_ title: String, _ start: Date, _ end: Date, who: [String] = [], small: Bool = false, done: Bool = false) -> MagicDay.Row {
        MagicDay.Row(card: LiveDay.Card(id: "gcal-\(title)", itemId: nil, title: title, detail: "", start: start, end: end, hasEnd: true, room: "", small: small, done: done,
                                        tone: nil, tag: nil, people: who), mine: true, parts: [])
    }
    private func lake(_ rows: [MagicDay.Row], width: CGFloat = 390) -> LakeDay {
        let day = MagicDay(sections: [.init(period: .morning, items: rows.map { .row($0) })])
        return LakeDay.make(LakeDay.moments(day, people: people, me: "alex"), people: people.count, width: width, from: at(7), to: at(21))
    }

    func testAThingIsOnTheLinesOfWhoeverDoesIt() {
        let l = lake([row("Dentist", at(9), at(10), who: ["ava"]), row("Family walk", at(11), at(12)), row("Call the bank", at(13), at(13, 30)), row("Lunch with Liam", at(14), at(15))])
        XCTAssertEqual(l.moments.map(\.who), [[2], [0, 1, 2, 3], [1], [1, 3]])
        // The family's card is wide and in the middle; one person's sits on their own line.
        XCTAssertEqual(l.tiles[1].mid, 195, accuracy: 0.5); XCTAssertGreaterThan(l.tiles[1].size, l.tiles[0].size)
        XCTAssertEqual(l.tiles[0].mid, l.lanes[2], accuracy: 12)
        XCTAssertEqual(l.moments[1].title, "Family walk")
    }

    func testEveryCardFitsThePageAndNoTwoOverlap() {
        let rows = [row("Breakfast", at(7), at(7, 30)), row("Boxing", at(9), at(10, 15), who: ["alex"]), row("Dentist", at(9), at(10), who: ["ava"]),
                    row("Piano lesson for the whole family at the music school", at(9, 30), at(10), who: ["sam", "liam"]), row("Family dinner", at(18), at(19)),
                    row("Bath", at(19), at(19, 15), who: ["ava"], small: true), row("Bath", at(19), at(19, 15), who: ["liam"], small: true)]
        for width in [320.0, 375, 430, 560] {
            let l = lake(rows, width: width)
            XCTAssertEqual(l.tiles.count, rows.count)
            for t in l.tiles {
                XCTAssertGreaterThanOrEqual(t.mid - t.size / 2, 0, "\(t.id) at \(width)"); XCTAssertLessThanOrEqual(t.mid + t.size / 2, width, "\(t.id) at \(width)")
                XCTAssertLessThanOrEqual(t.b, l.height)
            }
            for (i, a) in l.tiles.enumerated() { for b in l.tiles[(i + 1)...] {
                let apart = a.b <= b.a || b.b <= a.a || abs(a.mid - b.mid) >= (a.size + b.size) / 2
                XCTAssertTrue(apart, "\(a.id) and \(b.id) overlap at \(width)")
            } }
            XCTAssertLessThanOrEqual(l.tiles.map(\.lines).max() ?? 0, 3)
        }
    }

    func testALineRunsThroughItsOwnCardsAndRoundTheOthers() {
        let l = lake([row("Dentist", at(9), at(10), who: ["ava"]), row("Family walk", at(11), at(12))])
        XCTAssertEqual(l.lines.count, 4)
        let walk = l.tiles[1], dentist = l.tiles[0]
        for (p, line) in l.lines.enumerated() {
            // Everyone meets in the walk, each a little apart from the next.
            XCTAssertTrue(line.bends.contains { abs($0.to.y - walk.a) < 1.5 && abs($0.to.x - (walk.mid + walk.off[p]!)) < 0.5 }, "person \(p)")
            // It only ever runs down the page.
            XCTAssertEqual(line.bends.map(\.to.y), line.bends.map(\.to.y).sorted())
            XCTAssertEqual(line.bends.last!.to.y, l.height - 4, accuracy: 0.5)
        }
        XCTAssertTrue(l.lines[2].bends.contains { abs($0.to.y - dentist.a) < 1.5 && abs($0.to.x - dentist.mid) < 0.5 })
        // Nobody else's line cuts through the dentist.
        for p in [0, 1, 3] {
            for b in l.lines[p].bends where b.to.y >= dentist.a && b.to.y <= dentist.b { XCTAssertFalse(abs(b.to.x - dentist.mid) < dentist.size / 2, "person \(p)") }
        }
    }

    func testTimeNeverRunsBackwardsAndAnEmptyStretchSaysSo() {
        let l = lake([row("Boxing", at(9), at(10, 15), who: ["alex"]), row("Call", at(9, 30), at(10), who: ["sam"]), row("Skating", at(15), at(17))])
        let times = stride(from: 7.0, through: 21, by: 0.25).map { at(Int($0), Int(($0 - Double(Int($0))) * 60)) }
        let places = times.map(l.pos)
        XCTAssertEqual(places, places.sorted())
        XCTAssertGreaterThan(l.pos(at(12)), l.tiles[0].b); XCTAssertLessThan(l.pos(at(12)), l.tiles[2].a)
        XCTAssertEqual(l.gaps.count, 1)
        XCTAssertEqual(l.gaps.first.map { LakeDay.openWords($0.from, $0.to) }, "4h 45m open")
        XCTAssertGreaterThanOrEqual(l.tiles[2].a - l.tiles[0].b, 64)          // room for those words
        XCTAssertEqual(LakeDay.openWords(at(10), at(12)), "2 hours open"); XCTAssertEqual(LakeDay.openWords(at(10), at(10, 1)), "1 minute open")
    }

    func testTheDaySaysWhatIsNowOrNextForYou() {
        let m = lake([row("Boxing", at(9), at(10, 15), who: ["alex"]), row("Dentist", at(10, 30), at(11), who: ["ava"]), row("Skating", at(15), at(17))]).moments
        func says(_ now: Date?) -> String { let s = LakeDay.says(m, me: 1, now: now); return [s.text, s.strong].compactMap { $0 }.joined(separator: " ") }
        XCTAssertEqual(says(at(8, 20)), "Boxing in 40 minutes.")
        XCTAssertEqual(says(at(9, 30)), "Boxing until \(TodayWords.clock(at(10, 15))).")
        XCTAssertEqual(says(at(10, 40)), "Open until \(TodayWords.clock(at(15))).")          // the dentist is Ava's
        XCTAssertEqual(says(at(18)), "Nothing more has a time today.")
        XCTAssertEqual(says(nil), "2 things have a time.")
        XCTAssertEqual(LakeDay.says([], me: 1, now: nil).strong, "open.")
    }

    func testAnEmptyDayStillHasItsLines() {
        let l = lake([])
        XCTAssertEqual(l.height, 360); XCTAssertEqual(l.lines.count, 4); XCTAssertTrue(l.tiles.isEmpty); XCTAssertTrue(l.gaps.isEmpty)
        XCTAssertEqual(l.lanes.first!, 39, accuracy: 0.1); XCTAssertEqual(l.lanes.last!, 351, accuracy: 0.1)
    }

    func testTheLightFollowsTheHourAndTheFamilysOwnDrawingsAreUsed() {
        XCTAssertEqual([at(6), at(9), at(16, 59), at(18), at(21), at(2)].map(LakeDay.Sky.at), [.dawn, .daylight, .daylight, .dawn, .moonlight, .moonlight])
        XCTAssertEqual(["Family walk", "Kids to bed", "Tidy the playroom", "Jax's breakfast", "Pack for camp", "Boxing"].map(LakeArt.named),
                       ["DayArt-walk", "DayArt-bed", "DayArt-tidy", "DayArt-jax", "DayArt-camp", nil])
    }
}
