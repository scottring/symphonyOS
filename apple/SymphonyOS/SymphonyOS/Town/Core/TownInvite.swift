import Foundation
import Supabase

/// Asking someone onto your family's map. The person gets a link; opening it and signing in with the
/// address it was made for joins them. The server decides who may ask and who may join.
struct TownInvite: Decodable, Identifiable, Equatable {
    var id: UUID
    var email: String
    var token: UUID
    var expires_at: String

    var link: URL { URL(string: "https://app.symphony-os.com/join/\(token.uuidString.lowercased())")! }

    static func message(from: String, to: String) -> String {
        let hello = to.isEmpty ? "" : "\(to), "
        return "\(hello)I’d like to share a map with you in Symphony. It’s a map of the mind our family shares: the things we both need to remember, each in its own place. You get a private map of your own too. Open this link and sign in with the email address I used for you. It works for seven days.\(from.isEmpty ? "" : "\n\n\(from)")"
    }

    /// Good enough to send a letter to. The server has the last word.
    static func address(_ typed: String) -> String? {
        let a = typed.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return a.range(of: #"^[^@\s]+@[^@\s]+\.[^@\s.]{2,}$"#, options: .regularExpression) == nil ? nil : a
    }
    static func initials(_ name: String) -> String {
        let words = name.split(separator: " ")
        let two = words.count > 1 ? words.prefix(2).compactMap(\.first).map(String.init).joined() : String(name.prefix(2))
        return two.uppercased()
    }

    enum Problem: LocalizedError {
        case alreadyAsked, noHousehold
        var errorDescription: String? {
            switch self {
            case .alreadyAsked: "There’s already a link for that address. Cancel it first to make a new one."
            case .noHousehold: "Your account isn’t ready to share yet. Check your connection and try again."
            }
        }
    }

    private struct Person: Encodable {
        var user_id: UUID, auth_user_id: UUID?, is_full_user: Bool, name: String, initials: String, color: String, display_order: Int
    }
    private struct Ask: Encodable { var household_id: UUID, email: String, invited_by: UUID }
    private static let columns = "id, email, token, expires_at"

    /// Links nobody has used yet.
    static func open(household: UUID) async throws -> [TownInvite] {
        #if DEBUG
        if DemoMode.isOn { return [] }
        #endif
        return try await supabase.from("household_invitations").select(columns).eq("household_id", value: household)
            .is("accepted_at", value: nil).gt("expires_at", value: ISO8601DateFormatter().string(from: Date())).execute().value
    }

    /// - Parameters:
    ///   - mine: your own row, if you have one. It's tied to your sign-in here, so the other person's
    ///     not-yet-claimed row can never be mistaken for you.
    ///   - known: there's already a row with their name, waiting to be claimed.
    static func ask(me: UUID, household: UUID?, myName: String, mine: FamilyMember?, theirName: String, known: Bool, email: String) async throws -> TownInvite {
        #if DEBUG
        if DemoMode.isOn { return TownInvite(id: UUID(), email: email, token: UUID(), expires_at: "") }
        #endif
        guard let household else { throw Problem.noHousehold }
        if let mine {
            if mine.authUserId == nil { try await supabase.from("family_members").update(["auth_user_id": me]).eq("id", value: mine.id).execute() }
        } else {
            try await supabase.from("family_members").insert(Person(user_id: me, auth_user_id: me, is_full_user: true, name: myName, initials: initials(myName), color: "blue", display_order: 0)).execute()
        }
        if !known {
            try await supabase.from("family_members").insert(Person(user_id: me, auth_user_id: nil, is_full_user: false, name: theirName, initials: initials(theirName), color: "purple", display_order: 1)).execute()
        }
        do {
            return try await supabase.from("household_invitations").insert(Ask(household_id: household, email: email, invited_by: me)).select(columns).single().execute().value
        } catch let e as PostgrestError where e.code == "23505" { throw Problem.alreadyAsked }
    }

    func cancel() async throws {
        #if DEBUG
        if DemoMode.isOn { return }
        #endif
        try await supabase.from("household_invitations").delete().eq("id", value: id).execute()
    }
}
