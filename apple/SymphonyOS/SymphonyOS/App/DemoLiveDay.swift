#if DEBUG
import Foundation

/// The demo's day to talk through: three things to say and the draft each one makes. No network.
extension DemoMode {
    static let liveWords = ["I want an hour of guitar today", "Boxing at 7:45 instead, and move the passport to tomorrow", "Make guitar 45 minutes at 11"]

    private static func drafts(on day: Date, passport id: UUID?) -> [LiveDraft] {
        let today = PlanCalendar.ymd(day), tomorrow = PlanCalendar.ymd(PlanCalendar.addDays(day, 1))
        func at(_ h: Int, _ m: Int) -> String { LiveDaySave.iso(PlanCalendar.calendar.date(bySettingHour: h, minute: m, second: 0, of: day)!) }
        let guitar = LiveChange(key: "a", op: "add", title: "Guitar", minutes: 60, date: today, time: "13:00")
        var shorter = guitar; shorter.minutes = 45; shorter.time = "11:00"
        let boxing = LiveChange(key: "b", op: "event_move", title: "Boxing", eventId: "demo-Boxing-\(today)", seen: at(9, 0), seenEnd: at(10, 15), date: today, time: "07:45")
        let passport = LiveChange(key: "c", op: "place", title: "Renew the passport", taskId: id?.uuidString.lowercased(), date: tomorrow)
        return [[guitar], [guitar, boxing, passport], [shorter, boxing, passport]].enumerated().map { LiveDraft(key: "demo-\($0.offset)", title: "The day", ops: $0.element) }
    }

    @MainActor static func liveDay(_ tasks: [SymphonyTask]) -> LiveDayTalk.Services {
        let passport = tasks.first { $0.title == "Renew the passport" }?.id
        return .init(talk: { messages, _, day, onDraft in
            try? await Task.sleep(for: .milliseconds(600))
            let n = messages.filter { $0.role == "user" }.count - 1
            let all = drafts(on: day, passport: passport)
            guard all.indices.contains(n) else { return .said("The demo knows three things to say.") }
            onDraft(all[n])
            return .said(["Guitar at 1:00 for an hour, after Marta leaves.", "Boxing is at 7:45 now, which runs over drop-off. The passport waits until tomorrow.", "Guitar is 45 minutes at 11:00, while Marta is still here."][n])
        }, save: { _ in try? await Task.sleep(for: .milliseconds(500)); return .saved(.init()) },
        undo: { _ in true }, push: {}, reload: {})
    }
}
#endif
