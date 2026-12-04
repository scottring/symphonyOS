import Foundation
import CoreGraphics

// The sun's path and the things' icons, shared by the picture Today (app)
// and the Next up widget (2026-12-04). The web draws the same path
// (src/components/today-picture/sunPath.ts).

/// The sun's path, 6 AM at the left horizon to 10 PM at the right: a
/// quadratic curve in unit space (x 0…1 left→right, y 0…1 top→bottom).
enum SunPath {
    static let startMinute = 6.0 * 60
    static let endMinute = 22.0 * 60
    static let p0 = CGPoint(x: 0.02, y: 0.92)
    static let p1 = CGPoint(x: 0.5, y: -0.22)
    static let p2 = CGPoint(x: 0.98, y: 0.92)

    static func fraction(_ date: Date, calendar: Calendar = .current) -> Double {
        let c = calendar.dateComponents([.hour, .minute], from: date)
        let minutes = Double((c.hour ?? 0) * 60 + (c.minute ?? 0))
        return min(1, max(0, (minutes - startMinute) / (endMinute - startMinute)))
    }

    static func point(_ t: Double) -> CGPoint {
        let a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t
        return CGPoint(x: a * p0.x + b * p1.x + c * p2.x, y: a * p0.y + b * p1.y + c * p2.y)
    }

    struct Stop<T> {
        let item: T
        let t: Double
        /// Its label sits above, when the stop before is too close.
        var labelAbove = false
        var point: CGPoint { SunPath.point(t) }
    }

    /// Stops in time order, kept `minSep` apart along the path and inside the horizons.
    static func place<T>(_ items: [(item: T, at: Date)], minSep: Double = 0.11, calendar: Calendar = .current) -> [Stop<T>] {
        let sorted = items.sorted { $0.at < $1.at }
        var ts = sorted.map { fraction($0.at, calendar: calendar) }
        for i in ts.indices.dropFirst() { ts[i] = max(ts[i], ts[i - 1] + minSep) }
        if let last = ts.last, last > 1 {
            ts[ts.count - 1] = 1
            for i in stride(from: ts.count - 2, through: 0, by: -1) { ts[i] = min(ts[i], ts[i + 1] - minSep) }
            ts = ts.map { max(0, $0) }
        }
        var out: [Stop<T>] = []
        for (entry, t) in zip(sorted, ts) {
            let close = out.last.map { t - $0.t < 0.14 } ?? false
            out.append(Stop(item: entry.item, t: t, labelAbove: close ? !out.last!.labelAbove : false))
        }
        return out
    }
}

/// An SF Symbol for a thing by its title (web `itemIcon`), or nil for the kind's own.
enum ItemSymbol {
    private static let rules: [(String, String)] = [
        (#"\breturns?\b|\bamazon\b"#, "shippingbox"),
        (#"\b(deliver|delivery|arriv(es|ing)|package)\b"#, "truck.box"),
        (#"\b(pay|deposit|invoice|bill|tax(es)?)\b|\$\d"#, "banknote"),
        (#"\b(doctor|dentist|neuro\w*|appointment|clinic|therapy|physio|med(s|ication)?)\b"#, "stethoscope"),
        (#"\b(call|zoom|teams|meet|phone)\b"#, "phone"),
        (#"\b(pick ?up|drop[- ]?off|school|class|test|retest|homework|slip)\b"#, "graduationcap"),
        (#"\b(drive|carpool)\b"#, "car"),
        (#"\b(dinner|lunch|breakfast|meal|feed|cook)\b"#, "fork.knife"),
        (#"\b(grocer(y|ies)|shop(ping)?)\b"#, "basket"),
        (#"\b(bed ?time|sleep)\b"#, "moon.stars"),
        (#"\b(boxing|gym|workout|run|swim|yoga|strength|training)\b"#, "figure.run"),
        (#"\b(renovat\w*|contractor|repair|fix|project|bath(room)?|install)\b"#, "hammer"),
        (#"\b(birthday|party)\b"#, "birthday.cake"),
        (#"\b(flight|flies|trip|travel|airport)\b"#, "airplane"),
        (#"\b(application|apply|send|email|draft|report|proposal)\b"#, "doc.text"),
        (#"\b(grand(ma|pa|pappa|mother|father)|grampappa|visit|family)\b"#, "heart"),
        (#"\b(meeting|sync|standup|1:1)\b"#, "person.2"),
    ]

    static func name(for title: String) -> String? {
        for (pattern, symbol) in rules where title.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil {
            return symbol
        }
        return nil
    }

}
