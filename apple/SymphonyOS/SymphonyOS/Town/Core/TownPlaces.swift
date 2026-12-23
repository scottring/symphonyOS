import Foundation
import CoreGraphics

/// The town is a map of a mind: one person's, or the one a family shares. Each building is a part of
/// life and its rooms are the things in it. Nine are painted; what they're called and which are on
/// is each person's and family's choice (`TownChoices`). The rooms' short names are `tasks.place`
/// on the server, the same for everyone.
///
/// Everything is measured on the town's own picture, 1200 by 800 units. A building's close-up is a
/// picture of its own, laid over the town at `closeUp`; its rooms are given in that picture's
/// measure (760 units wide) and worked out here in the town's.
enum TownMap {
    static let size = CGSize(width: 1200, height: 800)

    struct Room: Identifiable, Equatable {
        let id: String
        let name: String
        /// Where its light is in the town's picture.
        let light: CGRect
        /// Where it is in the building's close-up, in the town's units.
        let inside: CGRect
    }

    struct Building: Identifiable, Equatable {
        let id: String
        let name: String
        let outline: CGRect
        let closeUp: CGRect
        let rooms: [Room]
    }

    /// The town as it comes, before anyone has changed it.
    static let painted: [Building] = [
        make("station", "Travel", [33, 227, 353, 136], [26.3, 170.1, 380.3], [
            ("trains", "Trains", [80, 268, 108, 93], [111, 209, 218, 165]),
            ("pass", "Passports", [219, 302, 52, 26], [383, 260, 99, 51]),
            ("pack", "Packing", [219, 331, 52, 27], [383, 314, 99, 63]),
            ("fly", "Flights", [292, 303, 86, 47], [529, 260, 184, 114]),
        ]),
        make("friends", "Friends and family", [388, 208, 178, 152], [335.6, 200.8, 282.3], [
            ("pals", "Friends", [402, 254, 78, 50], [169, 180, 217, 97]),
            ("fam", "Family", [486, 254, 71, 50], [396, 180, 221, 97]),
            ("host", "Get-togethers", [402, 310, 78, 46], [169, 287, 217, 102]),
            ("gifts", "Gifts", [486, 310, 71, 46], [396, 287, 221, 102]),
        ]),
        make("school", "School", [588, 178, 258, 188], [531.9, 162.6, 367.8], [
            ("school", "Classrooms", [634, 258, 167, 48], [188, 236, 382, 84]),
            ("soff", "Front office", [634, 308, 84, 46], [188, 324, 156, 88]),
            ("club", "Clubs", [720, 308, 82, 46], [416, 324, 154, 88]),
        ]),
        make("clinic", "Health, exercise & nutrition", [893, 368, 226, 126], [870, 346, 266], [
            ("appt", "Appointments", [927, 396, 100, 47], [128, 155, 260, 122]),
            ("med", "Medicine", [1029, 396, 80, 47], [406, 155, 274, 122]),
            ("ex", "Exercise", [927, 446, 100, 44], [128, 290, 260, 126]),
            ("sleep", "Sleep", [1029, 446, 80, 44], [406, 290, 274, 126]),
        ]),
        make("bank", "Administrative", [912, 222, 240, 150], [866.4, 183.6, 324], [
            ("bills", "Bills", [942, 268, 76, 46], [203, 181, 167, 106]),
            ("tax", "Taxes", [1020, 268, 74, 46], [390, 181, 170, 106]),
            ("law", "Legal", [942, 317, 76, 42], [203, 300, 167, 104]),
            ("ins", "Insurance", [1020, 317, 74, 42], [390, 300, 170, 104]),
        ]),
        make("park", "Outdoors", [48, 376, 291, 122], [25.5, 308.9, 328.4], [
            ("music", "Music", [52, 378, 80, 102], [61, 171, 167, 209]),
            ("out", "Outings", [138, 397, 89, 100], [260, 203, 211, 199]),
            ("rink", "Ice rink", [227, 397, 112, 100], [471, 203, 266, 199]),
        ]),
        make("home", "Home", [340, 404, 564, 236], [331.3, 351.5, 523.2], [
            ("bed", "Bedroom", [425, 446, 76, 54], [137, 132, 114, 76]),
            ("ubath", "Bathroom", [506, 446, 38, 54], [254, 132, 62, 76]),
            ("kroom", "Second bedroom", [596, 446, 94, 54], [388, 132, 126, 76]),
            ("eroom", "Third bedroom", [696, 446, 75, 54], [526, 132, 112, 76]),
            ("living", "Living room", [425, 506, 115, 58], [137, 220, 166, 88]),
            ("kitchen", "Kitchen", [587, 506, 103, 58], [366, 220, 154, 88]),
            ("back", "Back room", [696, 506, 75, 58], [530, 220, 108, 88]),
            ("tv", "TV room", [425, 572, 110, 55], [137, 320, 156, 84]),
            ("office", "Office", [541, 572, 54, 55], [299, 320, 98, 84]),
            ("bbath", "Basement bath", [627, 572, 52, 55], [438, 320, 72, 84]),
            ("shop", "Workshop", [683, 572, 88, 55], [514, 320, 124, 84]),
            ("porch", "Porch", [352, 480, 62, 96], [44, 178, 78, 160]),
            ("ioniq", "Car", [342, 587, 79, 46], [6, 350, 100, 56]),
            ("prius", "Second car", [423, 598, 58, 36], [107, 358, 82, 50]),
            ("yard", "Yard", [780, 571, 122, 54], [650, 320, 108, 84]),
        ]),
        make("stacks", "Work", [952, 506, 196, 128], [895.2, 466.8, 312.4], [
            ("clients", "Clients", [981, 530, 69, 50], [218, 180, 167, 96]),
            ("fin", "Financial", [1054, 530, 69, 50], [400, 180, 147, 96]),
            ("blaw", "Legal", [981, 584, 69, 43], [218, 291, 167, 111]),
            ("paper", "Office", [1054, 584, 69, 43], [400, 291, 147, 111]),
        ]),
        make("shops", "Shops and restaurants", [30, 508, 304, 118], [38.4, 464.4, 298.1], [
            ("food", "Groceries", [51, 556, 43, 58], [51, 214, 102, 187]),
            ("wear", "Clothes", [99, 556, 42, 58], [165, 214, 100, 187]),
            ("supp", "Supplies", [145, 556, 41, 58], [275, 214, 100, 187]),
            ("diy", "Home improvement", [190, 556, 41, 58], [386, 214, 99, 187]),
            ("elec", "Electronics", [236, 556, 41, 58], [497, 214, 100, 187]),
            ("eat", "Restaurants", [281, 556, 42, 58], [609, 214, 104, 187]),
        ]),
    ]

    /// What this person sees: the buildings and rooms that are on, by the names they were given.
    /// Set on the main thread by `TownMapStore`, and by tests.
    nonisolated(unsafe) static var choices = TownChoices() { didSet { if choices != oldValue { drawn = Drawn(choices) } } }
    nonisolated(unsafe) private static var drawn = Drawn(TownChoices())
    private struct Drawn {
        let buildings: [Building], byId: [String: Building], buildingOf: [String: Building]
        init(_ c: TownChoices) {
            func name(_ s: TownChoices.Spot?, _ usual: String) -> String { s?.name.flatMap { $0.isEmpty ? nil : $0 } ?? usual }
            let on = painted.filter { c.buildings[$0.id]?.off != true }
            // A town with nothing in it is a mistake, never a choice.
            buildings = (on.isEmpty ? painted : on).map { b in
                Building(id: b.id, name: name(c.buildings[b.id], b.name), outline: b.outline, closeUp: b.closeUp,
                         rooms: b.rooms.filter { c.rooms[$0.id]?.off != true }
                             .map { Room(id: $0.id, name: name(c.rooms[$0.id], $0.name), light: $0.light, inside: $0.inside) })
            }
            byId = Dictionary(uniqueKeysWithValues: buildings.map { ($0.id, $0) })
            buildingOf = Dictionary(uniqueKeysWithValues: buildings.flatMap { b in b.rooms.map { ($0.id, b) } })
        }
    }
    static var buildings: [Building] { drawn.buildings }
    static var byId: [String: Building] { drawn.byId }

    /// A building's sign on the picture: its mark, whatever it's called. The name shows on a pointer's
    /// hover or a press, and is always what VoiceOver reads.
    static func icon(_ id: String) -> String {
        switch id {
        case "station": "tram"; case "friends": "person.2"; case "school": "graduationcap"; case "clinic": "heart"
        case "bank": "building.columns"; case "park": "tree"; case "home": "house"; case "stacks": "briefcase"; case "shops": "bag"
        default: "building.2"
        }
    }
    private static var buildingOf: [String: Building] { drawn.buildingOf }
    static func isRenamed(_ b: Building) -> Bool { painted.first { $0.id == b.id }?.name != b.name }

    /// Nil for a room that's off: what hung there has no place until it's given one.
    static func building(of place: String?) -> Building? { place.flatMap { buildingOf[$0] } }
    static func room(_ place: String?) -> Room? { building(of: place)?.rooms.first { $0.id == place } }

    /// "Kitchen", or "Administrative, Bills" away from home: where a thing is, in a row's small print.
    static func label(_ place: String?) -> String? {
        guard let b = building(of: place), let r = room(place) else { return nil }
        return b.id == "home" ? r.name : "\(b.name), \(r.name)"
    }

    private static func make(_ id: String, _ name: String, _ o: [CGFloat], _ c: [CGFloat],
                             _ rooms: [(String, String, [CGFloat], [CGFloat])]) -> Building {
        let f = c[2] / 760
        return Building(
            id: id, name: name, outline: CGRect(x: o[0], y: o[1], width: o[2], height: o[3]),
            closeUp: CGRect(x: c[0], y: c[1], width: c[2], height: c[2] / 1.5),
            rooms: rooms.map { key, title, t, r in
                Room(id: key, name: title, light: CGRect(x: t[0], y: t[1], width: t[2], height: t[3]),
                     inside: CGRect(x: c[0] + r[0] * f, y: c[1] + r[1] * f, width: r[2] * f, height: r[3] * f))
            })
    }
}

/// Where the town is seen from: `scale` points to a unit, with the picture's corner at `origin`.
struct TownCamera: Equatable {
    var scale: CGFloat
    var origin: CGPoint

    func rect(_ r: CGRect) -> CGRect {
        CGRect(x: origin.x + r.minX * scale, y: origin.y + r.minY * scale, width: r.width * scale, height: r.height * scale)
    }

    /// Frames `building` (or one of its `room`s, or the whole town) in a window, leaving `clear`
    /// for what floats over it. A close-up big enough to fill the window never shows past its edge.
    /// A room comes only as near as the painting stays clear (`pixels` is the screen's, per point).
    /// `fill`: the whole town fills the height and is swiped sideways (a phone), `pan` points from its middle.
    static func aim(in size: CGSize, clear: (top: CGFloat, bottom: CGFloat) = (0, 0),
                    building: TownMap.Building? = nil, room: TownMap.Room? = nil, pixels: CGFloat = 2,
                    fill: Bool = false, pan: CGFloat = 0) -> TownCamera {
        guard size.width > 0, size.height > 0 else { return .init(scale: 1, origin: .zero) }
        let h = max(80, size.height - clear.top - clear.bottom)
        let target: CGRect
        if let room { target = room.inside.insetBy(dx: -room.inside.width * 0.06, dy: -room.inside.height * 0.06) }
        else if let building {
            target = CGRect(x: building.closeUp.minX, y: building.outline.minY - 3,
                            width: building.closeUp.width, height: building.outline.height + 8)
        } else if fill {
            // A phone: from the roofs to the last house, with only a strip of grass in front.
            target = CGRect(x: 0, y: 168, width: 1200, height: 478)
        } else { target = CGRect(x: 0, y: 159, width: 1200, height: 492) }
        var s = min(size.width / target.width, h / target.height)
        if building == nil && room == nil { s = fill ? h / target.height : max(s, size.width / 1200) }
        if let building, room != nil {
            let whole = aim(in: size, clear: clear, building: building).scale
            s = min(s, max(whole * 1.25, 2.4 * closeUpPixels / building.closeUp.width / pixels))
        }
        var x = size.width / 2 - target.midX * s, y = clear.top + h / 2 - target.midY * s
        // The whole town in a tall window: most of the room left over goes to the sky, not the lawn in front.
        if building == nil && room == nil, h > target.height * s { y = clear.top + (h - target.height * s) * 0.8 - target.minY * s }
        if let edge = building?.closeUp {
            x = keep(x, edge.minX, edge.width, size.width, s)
            y = keep(y, edge.minY, edge.height, size.height, s)
        } else {
            x = keep(x + (building == nil && room == nil ? pan : 0), 0, 1200, size.width, s)
        }
        return .init(scale: s, origin: CGPoint(x: x, y: y))
    }

    /// How wide a building's close-up is painted.
    static let closeUpPixels: CGFloat = 1536

    private static func keep(_ at: CGFloat, _ from: CGFloat, _ length: CGFloat, _ window: CGFloat, _ s: CGFloat) -> CGFloat {
        guard length * s >= window else { return at }
        return min(-from * s, max(window - (from + length) * s, at))
    }
}
