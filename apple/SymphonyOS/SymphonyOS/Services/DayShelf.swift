import Foundation
import Observation

/// What is put away from this person's timeline, and how it comes back. The phone remembers what they
/// hid, so the page opens right and a failed read never brings it back.
@Observable @MainActor
final class DayShelf {
    private(set) var use = DaySort.Use.loading
    private(set) var kept: Set<String> = []
    private(set) var hidden: Set<DaySort.Hidden> = []
    /// What was just done, and how to take it back.
    private(set) var said: (words: String, undo: (() -> Void)?)?
    /// Whose days are shown; nobody means everyone.
    var picked: [String] = []

    /// Nil in the demo: nothing is kept.
    @ObservationIgnored private var server: LiveDaySave?
    @ObservationIgnored private var key = ""
    /// A read that began before a tap would undo the tap.
    @ObservationIgnored private var taps = 0
    @ObservationIgnored private var sayings = 0

    func load(_ server: LiveDaySave, on ymd: String) async {
        self.server = server
        let mine = "day.hidden.\(server.userId.uuidString.lowercased())"
        if key != mine { key = mine; hidden = (UserDefaults.standard.data(forKey: mine)).flatMap { try? JSONDecoder().decode(Set<DaySort.Hidden>.self, from: $0) } ?? [] }
        let at = taps
        async let h = server.hidden(on: ymd), k = server.keptRoutines(), u = server.routineUse()
        let (fresh, always, counted) = await (h, k, u)
        if let always, at == taps { kept = always }
        if counted != .unknown || use == .loading { use = counted }
        if let fresh, at == taps { put(hidden.filter { $0.day != nil && $0.day != ymd }.union(fresh)) }
    }
    func demo(away: Set<String>) { use = .known([:]); kept = away }

    private func put(_ next: Set<DaySort.Hidden>) {
        hidden = next
        if server != nil { UserDefaults.standard.set(try? JSONEncoder().encode(next), forKey: key) }
    }

    func hide(_ item: TimelineItem, on ymd: String, _ on: Bool = true) {
        let h = DaySort.hidden(item, on: ymd)
        taps += 1
        put(on ? hidden.union([h]) : hidden.subtracting([h]))
        if on { say("“\(DaySort.short(item.title))” is hidden\(h.day == nil ? " from your timeline" : " for this day")") { [weak self] in self?.hide(item, on: ymd, false) } }
        guard let server else { return }
        Task { if await !server.setHidden(h, on) { say(on ? "Hidden on this phone. It didn’t reach your other devices." : "Back on this phone. It didn’t reach your other devices.") } }
    }

    /// Two that look alike: keep both, or show one. Remembered for next time.
    func tell(_ what: SameThing.Said, _ p: LiveDay.Pair) {
        let now = SameThing.pair(what, p.routineId, p.title), other = SameThing.pair(what == .apart ? .same : .apart, p.routineId, p.title), had = hidden.contains(other)
        func write(_ put: DaySort.Hidden?, _ drop: DaySort.Hidden?) {
            taps += 1
            self.put(hidden.subtracting(drop.map { [$0] } ?? []).union(put.map { [$0] } ?? []))
            guard let server else { return }
            Task {
                var ok = true
                if let drop { ok = await server.setHidden(drop, false) }
                if let put { ok = await server.setHidden(put, true) && ok }
                if !ok { say("Changed on this phone. It didn’t reach your other devices.") }
            }
        }
        write(now, had ? other : nil)
        let routine = DaySort.short(p.routine), title = DaySort.short(p.title)
        say(what == .apart ? "“\(routine)” and “\(title)” both show" : "“\(title)” now counts as “\(routine)”") { write(had ? other : nil, now) }
    }

    /// Put away for want of use, or hidden: back on the timeline.
    func bringBack(_ row: DaySort.Away, _ item: TimelineItem?, on ymd: String, created: Date?) {
        guard let item else { return }
        if row.kind == .hidden { hide(item, on: ymd, false) }
        // Hidden, and nobody has done it lately either: back means shown.
        guard !DaySort.inUse(item, use, kept: kept, created: created, now: Date()) else { return }
        let id = item.entityId.uuidString.lowercased()
        taps += 1
        kept.insert(id)
        say("“\(DaySort.short(item.title))” stays on the timeline")
        guard let server else { return }
        Task { if await !server.keepRoutine(id) { kept.remove(id); say("That didn’t save. Check the connection and try again.") } }
    }

    func say(_ words: String, undo: (() -> Void)? = nil) {
        sayings += 1
        let n = sayings
        said = (words, undo)
        Task { try? await Task.sleep(for: .seconds(10)); if n == sayings { said = nil } }
    }
    func hush() { sayings += 1; said = nil }
}
