#if DEBUG
import Foundation

/// The demo's day to talk through: three things to say and the draft each one makes. No network.
extension DemoMode {
    static let liveWords = CommandLine.arguments.contains("-LiveKids")
        ? ["Push dinner back half an hour for both of us", "Ana’s here until five. What should they do?", "Liam’s melting down"]
        : ["I want an hour of guitar today", "Boxing at 7:45 instead, and move the passport to tomorrow", "Make guitar 45 minutes at 11"]

    private static func drafts(on day: Date, passport id: UUID?) -> [LiveDraft] {
        let today = PlanCalendar.ymd(day), tomorrow = PlanCalendar.ymd(PlanCalendar.addDays(day, 1))
        func at(_ h: Int, _ m: Int) -> String { LiveDaySave.iso(PlanCalendar.calendar.date(bySettingHour: h, minute: m, second: 0, of: day)!) }
        let guitar = LiveChange(key: "a", op: "add", title: "Guitar", minutes: 60, date: today, time: "13:00")
        var shorter = guitar; shorter.minutes = 45; shorter.time = "11:00"
        let boxing = LiveChange(key: "b", op: "event_move", title: "Boxing", eventId: "demo-Boxing-\(today)", seen: at(9, 0), seenEnd: at(10, 15), date: today, time: "07:45")
        let passport = LiveChange(key: "c", op: "place", title: "Renew the passport", taskId: id?.uuidString.lowercased(), date: tomorrow)
        return [[guitar], [guitar, boxing, passport], [shorter, boxing, passport]].enumerated().map { LiveDraft(key: "demo-\($0.offset)", title: "The day", ops: $0.element) }
    }

    /// All but one is still done, so there is something to bring back.
    static func keptRoutines(_ all: [Routine]) -> Set<String> {
        let gone = all.filter { $0.timeOfDay != nil }.min { $0.name < $1.name }?.id
        return Set(all.filter { $0.id != gone }.map { $0.id.uuidString.lowercased() })
    }

    private static let liamParts: [LiveKid.Part] = (CommandLine.arguments.contains("-TwoKids") ? [
        .init(id: "w1", start: "13:00", what: "Walk to the river", goal: "I stay where you can see me.", earns: true),
        .init(id: "w2", start: "14:00", what: "Walk home", goal: "I keep going when I’m tired.", earns: true)] : []) + [
        .init(id: "b1", start: "15:30", what: "Snack", goal: "I sit at the table and tell one thing about today.", earns: true),
        .init(id: "b2", start: "16:00", what: "Build something", goal: "I ask for help before I get upset.", earns: true),
        .init(id: "b3", start: "17:00", what: "Ball outside", goal: "I come in the first time I’m called.", earns: true),
        .init(id: "b8", start: "17:45", what: "Screen time", goal: "I use the minutes I earned.", earns: false),
        .init(id: "b4", start: "18:30", what: "Dinner", goal: "I stay at the table until we’re done.", earns: true),
        .init(id: "b5", start: "20:00", what: "Bedtime", goal: "Pajamas, teeth, two chapters.", earns: false)]
    private static func liamPlan(_ parts: [LiveKid.Part]) -> LiveKid.Plan { .init(blocks: parts.sorted { $0.start < $1.start }, tomorrow: "", earnsFor: PlanCalendar.ymd(Date()), marks: ["b1": 20]) }
    static var liveKids: [LiveKidDay] { [LiveKidDay(id: "liam", name: "Liam", room: "kroom", plan: liamPlan(liamParts))] + (CommandLine.arguments.contains("-TwoKids") ? [LiveKidDay(id: "mia", name: "Mia", room: "eroom", plan: .init(blocks: [
        .init(id: "m1", start: "15:30", what: "Snack", goal: "I sit at the table and tell one thing about today.", earns: true),
        .init(id: "m2", start: "16:00", what: "Reading", goal: "I pick a book and settle in.", earns: true),
        .init(id: "m4", start: "18:30", what: "Dinner", goal: "I help set the table.", earns: true)], tomorrow: "", earnsFor: PlanCalendar.ymd(Date()), marks: ["m1": 10, "m2": 20]))] : []) }

    /// `-LiveKids`: dinner later for both, a friend over, and a hard minute.
    private static func family(on day: Date) -> [(LiveDraft, String)] {
        let today = PlanCalendar.ymd(day)
        let dinner = LiveChange(key: "a", op: "add", title: "Dinner", minutes: 45, date: today, time: "19:00")
        func kid(_ parts: [LiveKid.Part]) -> LiveChange {
            LiveChange(key: "k", op: "kid_day", title: "Liam’s day, today", kid: LiveKid(kind: "day", kidId: "liam", kidName: "Liam", owner: "o", day: today, plan: liamPlan(parts), planWas: liamPlan(liamParts)))
        }
        var later = liamParts; for i in later.indices where later[i].id == "b4" { later[i].start = "19:00" }
        let friend = later.filter { $0.id != "b2" } + [.init(id: "b6", start: "16:00", what: "Build something with Ana", goal: "I take turns and let Ana choose too.", earns: true),
                                                       .init(id: "b7", start: "16:45", what: "Quiet break", goal: "I take a few minutes on my own.", earns: true)]
        let note = LiveChange(key: "n", op: "kid_note", title: "A note about Liam’s day", kid: LiveKid(kind: "note", kidId: "liam", kidName: "Liam", owner: "o", day: today, note: "Ana here: a break after 45 minutes helps."))
        func draft(_ n: Int, _ ops: [LiveChange]) -> LiveDraft { LiveDraft(key: "family-\(n)", title: "The day", ops: ops) }
        return [(draft(0, [dinner, kid(later)]), "Dinner is 7:00 for both of you. Liam’s bedtime stays at 8:00."),
                (draft(1, [dinner, kid(friend), note]), "Ana’s visit is in. They build first, then Liam gets a short break before outside."),
                (draft(2, [dinner, kid(friend), note]), "Sit near him and keep your voice low. Everything else can wait.\n\nSay to Liam: I’m right here. Nothing is wrong. Let’s take three slow breaths.")]
    }

    @MainActor static func liveDay(_ tasks: [SymphonyTask]) -> LiveDayTalk.Services {
        let passport = tasks.first { $0.title == "Renew the passport" }?.id
        return .init(talk: { messages, _, day, onDraft in
            try? await Task.sleep(for: .milliseconds(600))
            let n = messages.filter { $0.role == "user" }.count - 1
            if CommandLine.arguments.contains("-LiveKids") {
                let all = family(on: day)
                guard all.indices.contains(n) else { return .said("The demo knows three things to say.") }
                onDraft(all[n].0)
                return .said(all[n].1)
            }
            let all = drafts(on: day, passport: passport)
            guard all.indices.contains(n) else { return .said("The demo knows three things to say.") }
            onDraft(all[n])
            return .said(["Guitar at 1:00 for an hour, after Marta leaves.", "Boxing is at 7:45 now, which runs over drop-off. The passport waits until tomorrow.", "Guitar is 45 minutes at 11:00, while Marta is still here."][n])
        }, save: { _ in try? await Task.sleep(for: .milliseconds(500)); return .saved(.init()) },
        undo: { _ in true }, push: {}, reload: {})
    }
}
#endif
