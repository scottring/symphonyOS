import Testing
import Foundation
@testable import Symphony

/// The picture Today's sun path, icons and overlap line (2026-12-04).
struct TodayPictureTests {
    func at(_ h: Int, _ m: Int = 0) -> Date {
        Calendar.current.date(from: DateComponents(year: 2026, month: 12, day: 4, hour: h, minute: m))!
    }
    func item(_ title: String, _ start: Date, _ end: Date? = nil) -> TimelineItem {
        var i = TimelineItem(id: title, type: .event, title: title, startTime: start, isAllDay: false,
                             completed: false, context: nil, entityId: UUID())
        i.endTime = end
        return i
    }

    @Test func sixInTheMorningToTenAtNightSpanThePath() {
        #expect(SunPath.fraction(at(6)) == 0)
        #expect(SunPath.fraction(at(22)) == 1)
        #expect(SunPath.fraction(at(5, 22)) == 0)
        #expect(abs(SunPath.fraction(at(14)) - 0.5) < 0.001)
        #expect(SunPath.point(0.5).y < SunPath.point(0.1).y)
    }

    @Test func crowdedEveningStopsStayApartAndInsideTheHorizon() {
        let stops = SunPath.place([("d", at(21, 50)), ("a", at(19)), ("c", at(21, 45)), ("b", at(19, 30))].map { (item: $0.0, at: $0.1) })
        #expect(stops.map(\.item) == ["a", "b", "c", "d"])
        for i in 1..<stops.count { #expect(stops[i].t - stops[i - 1].t >= 0.11 - 1e-9) }
        #expect(stops.last!.t <= 1)
        #expect(stops.first!.t >= 0)
    }

    @Test func iconsComeFromTheTitle() {
        #expect(ItemSymbol.name(for: "Iris flies to Boston") == "airplane")
        #expect(ItemSymbol.name(for: "Grampappa") == "heart")
        #expect(ItemSymbol.name(for: "Kids’ bedtime") == "moon.stars")
        #expect(ItemSymbol.name(for: "Something else") == nil)
    }

    @Test func saysWhatALaterThingOverlaps() {
        let grampappa = item("Grampappa", at(16), at(20))
        let flight = item("Flight to Boston", at(17, 10), at(18, 45))
        #expect(PictureOverlap.of(flight, in: [grampappa, flight]) == "Overlaps Grampappa by 95 min")
        #expect(PictureOverlap.of(grampappa, in: [grampappa, flight]) == nil)
    }
}
