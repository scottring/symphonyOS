import Foundation

/// What the town says about itself, in one place, so every screen says the same thing.
enum TownWords {
    static let title = "A map of your mind"
    static let shared = "A map of the mind your family shares"
    static let what = "Each building is a part of your life, and its rooms are the things in it. When something needs you, its light comes on."
    static let yours = "Name them whatever fits, and turn off what doesn’t."

    /// Other things a painted building could stand for, offered when naming it.
    static let ideas: [String: [String]] = [
        "station": ["Travel", "Adventures", "Projects", "What’s next"],
        "school": ["School", "Learning", "Studio", "Writing"],
        "clinic": ["Health, exercise & nutrition", "Health", "Clinic", "Self-care"],
        "bank": ["Administrative", "Money", "Paperwork"],
        "friends": ["Friends and family", "Friends", "People", "Community"],
        "park": ["Outdoors", "Hobbies", "Garden", "Sport"],
        "home": ["Home", "House", "Apartment"],
        "stacks": ["Work", "Business", "Volunteering", "Job search"],
        "shops": ["Shops and restaurants", "Shops", "Errands", "Shopping"],
    ]
}

/// Whether the welcome has been seen, per person on this device.
enum TownWelcomed {
    static func key(_ user: UUID) -> String { "town.welcomed.\(user.uuidString.lowercased())" }
    static func due(_ user: UUID?, defaults: UserDefaults = .standard) -> Bool {
        guard let user else { return false }
        return !defaults.bool(forKey: key(user))
    }
    static func seen(_ user: UUID, defaults: UserDefaults = .standard) { defaults.set(true, forKey: key(user)) }
}
