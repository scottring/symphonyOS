import Foundation
import Supabase

/// What somebody changed on their map: only the differences from the town as it comes. A family has
/// one set and each person may have their own, laid over it. The same shape as `town_maps.choices`
/// and `TownChoices` in src/lib/town/places.ts.
struct TownChoices: Codable, Equatable {
    struct Spot: Codable, Equatable {
        var name: String?
        var off: Bool?
        /// Kept off the kitchen wall (buildings only).
        var offWall: Bool?
        var isEmpty: Bool { name == nil && off == nil && offWall == nil }

        func over(_ under: Spot?) -> Spot {
            Spot(name: name ?? under?.name, off: off ?? under?.off, offWall: offWall ?? under?.offWall)
        }
    }
    var buildings: [String: Spot] = [:]
    var rooms: [String: Spot] = [:]
    /// Where this person's own control room answers (the kiosk, the tablets, the lights, the car). Nobody
    /// has one until they're given it, and it is only ever read from a person's own map, never the family's.
    var controlRoom: String?
    var isEmpty: Bool { buildings.isEmpty && rooms.isEmpty }

    init(buildings: [String: Spot] = [:], rooms: [String: Spot] = [:]) { self.buildings = buildings; self.rooms = rooms }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        buildings = (try? c.decodeIfPresent([String: Spot].self, forKey: .buildings)) ?? [:]
        rooms = (try? c.decodeIfPresent([String: Spot].self, forKey: .rooms)) ?? [:]
        controlRoom = try? c.decodeIfPresent(String.self, forKey: .controlRoom)
    }

    func over(_ under: TownChoices) -> TownChoices {
        TownChoices(buildings: buildings.merging(under.buildings) { mine, theirs in mine.over(theirs) },
                    rooms: rooms.merging(under.rooms) { mine, theirs in mine.over(theirs) })
    }

    /// Every name and building back as it comes. The control room isn't part of the painting, so it stays.
    var asItCame: TownChoices { var c = TownChoices(); c.controlRoom = controlRoom; return c }

    /// The control room's address, when it's a safe one to open: https, on a private Tailscale name.
    var controlRoomURL: URL? {
        guard let u = controlRoom.flatMap(URL.init(string:)), u.scheme == "https", u.user == nil, u.host()?.hasSuffix(".ts.net") == true else { return nil }
        return u
    }

    /// A name as it's kept: trimmed, not endless, and nothing at all when it's what it would be anyway.
    static func name(_ words: String, or usual: String) -> String? {
        let said = String(words.trimmingCharacters(in: .whitespacesAndNewlines).prefix(24))
        return said.isEmpty || said == usual ? nil : said
    }

    mutating func set(building id: String, _ change: (inout Spot) -> Void) { Self.set(&buildings, id, change) }
    mutating func set(room id: String, _ change: (inout Spot) -> Void) { Self.set(&rooms, id, change) }
    private static func set(_ all: inout [String: Spot], _ id: String, _ change: (inout Spot) -> Void) {
        var s = all[id] ?? Spot()
        change(&s)
        all[id] = s.isEmpty ? nil : s
    }
}

/// This household's and this person's maps: kept on the phone, so the town opens by its own names
/// with no signal, and saved to `town_maps`, whose row policies decide who reads which.
@Observable
@MainActor
final class TownMapStore {
    static let shared = TownMapStore()

    private(set) var family = TownChoices()
    private(set) var mine = TownChoices()
    /// A change made here hasn't reached the server yet.
    private(set) var waiting = false
    private var user: UUID?
    private var household: UUID?
    private var unsent: Set<String> = []
    private var sending: Task<Void, Never>?
    private let defaults: UserDefaults
    private let online: Bool

    init(defaults: UserDefaults = .standard, online: Bool = true) {
        #if DEBUG
        // A demo starts from the town as it comes, every time.
        let demo = DemoMode.isOn && defaults == .standard
        if demo { UserDefaults.standard.removePersistentDomain(forName: "town.map.demo") }
        self.defaults = demo ? UserDefaults(suiteName: "town.map.demo") ?? defaults : defaults
        self.online = online && !DemoMode.isOn
        #else
        self.defaults = defaults
        self.online = online
        #endif
    }

    private struct Kept: Codable { var family = TownChoices(), mine = TownChoices(), unsent: Set<String> = [] }
    private func key(_ user: UUID) -> String { "town.map.\(user.uuidString.lowercased())" }

    /// This person's maps as last seen on this device. Someone else's are never shown meanwhile.
    func open(for user: UUID, household: UUID?) {
        self.household = household ?? self.household
        guard self.user != user else { return }
        self.user = user
        self.household = household
        sending?.cancel()
        let kept = defaults.data(forKey: key(user)).flatMap { try? JSONDecoder().decode(Kept.self, from: $0) } ?? Kept()
        family = kept.family; mine = kept.mine; unsent = kept.unsent
        show()
    }

    private func show() {
        waiting = !unsent.isEmpty
        TownMap.choices = mine.over(family)
        guard let user, let data = try? JSONEncoder().encode(Kept(family: family, mine: mine, unsent: unsent)) else { return }
        defaults.set(data, forKey: key(user))
    }

    func save(_ choices: TownChoices, family shared: Bool) {
        if shared { family = choices } else { mine = choices }
        unsent.insert(shared ? "family" : "mine")
        show()
        sending?.cancel()
        sending = Task {
            try? await Task.sleep(for: .seconds(1))     // a name being typed goes up once
            if !Task.isCancelled { await send() }
        }
    }

    private struct Row: Codable {
        var household_id: UUID?
        var user_id: UUID?
        var choices: TownChoices
    }

    /// What this device changed goes up first, so reading never undoes it.
    func refresh() async {
        guard online, let user else { return }
        await send()
        guard let rows: [Row] = try? await supabase.from("town_maps").select("household_id, user_id, choices").execute().value,
              user == self.user else { return }
        if !unsent.contains("family") { family = rows.first { $0.household_id != nil }?.choices ?? TownChoices() }
        if !unsent.contains("mine") { mine = rows.first { $0.user_id == user }?.choices ?? TownChoices() }
        show()
    }

    private func send() async {
        guard online, let user else { return }
        for layer in unsent {
            let shared = layer == "family", sent = shared ? family : mine
            if shared && household == nil { continue }
            let row = Row(household_id: shared ? household : nil, user_id: shared ? nil : user, choices: sent)
            do {
                try await supabase.from("town_maps").upsert(row, onConflict: shared ? "household_id" : "user_id").execute()
                // Changed again while it was on its way: that goes up next time.
                if user == self.user, sent == (shared ? family : mine) { unsent.remove(layer) }
            } catch { print("TownMapStore: \(error)") }
        }
        if user == self.user { show() }
    }
}
