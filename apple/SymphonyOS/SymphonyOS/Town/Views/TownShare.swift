import SwiftUI
import SwiftData

/// Share your map: who's on it, and a link for somebody new.
struct TownShare: View {
    @Environment(AppState.self) private var appState
    @Environment(AuthService.self) private var auth
    @Query private var members: [FamilyMember]
    @Query private var households: [Household]
    @State private var myName = ""
    @State private var theirName = ""
    @State private var email = ""
    @State private var links: [TownInvite] = []
    @State private var working = false
    @State private var problem: String?

    private var mine: FamilyMember? { ScopeRule.memberForAuthUser(in: members, authUserId: auth.currentUser?.id) }
    private var here: [FamilyMember] { members.filter { $0.authUserId != nil && $0.id != mine?.id } }
    private var household: UUID? { households.min { $0.createdAt < $1.createdAt }?.id }
    private var from: String { mine?.name ?? trimmed(myName) }
    private var ready: Bool { !from.isEmpty && !trimmed(theirName).isEmpty && TownInvite.address(email) != nil && !working }
    private func trimmed(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        Form {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text(TownWords.shared).font(.displayMedium).foregroundStyle(Color.textPrimary)
                    Text("Anything marked for the family shows on both your maps, and you can give each other things to do. Everything else stays yours. What you’ve added so far stays yours until you share it.")
                        .font(.bodyMedium).foregroundStyle(Color.textSecondary)
                }
                .padding(.vertical, 4)
            }
            if !here.isEmpty {
                Section("On this map with you") { ForEach(here) { Text($0.name).font(.bodyLarge) } }
            }
            ForEach(links) { link in
                Section {
                    ShareLink(item: link.link, message: Text(TownInvite.message(from: from, to: ""))) { Label("Send the link", systemImage: "square.and.arrow.up") }
                    Button("Cancel this link", role: .destructive) { cancel(link) }
                } header: { Text(link.email).textCase(nil) } footer: { Text("Only send it to them: whoever opens it and signs in joins your map. It works for seven days.") }
            }
            Section {
                if mine == nil { TextField("Your first name", text: $myName).textContentType(.givenName) }
                TextField("Their first name", text: $theirName)
                TextField("The email they’ll sign in with", text: $email).autocorrectionDisabled()
                    #if os(iOS)
                    .keyboardType(.emailAddress).textInputAutocapitalization(.never)
                    #endif
                Button(working ? "Making the link" : "Make their link", action: ask).disabled(!ready)
            } header: { Text("Ask someone") } footer: {
                Text(problem ?? "You send it yourself. Symphony doesn’t email anyone.").foregroundStyle(problem == nil ? Color.textSecondary : Color.red)
            }
        }
        .formStyle(.grouped)
        .navigationTitle("Share your map")
        .task { if let household { links = (try? await TownInvite.open(household: household)) ?? [] } }
    }

    private func ask() {
        guard ready, let me = auth.currentUser?.id, let address = TownInvite.address(email) else { return }
        working = true; problem = nil
        let their = trimmed(theirName)
        let known = members.contains { $0.authUserId == nil && $0.id != mine?.id && $0.name.lowercased() == their.lowercased() }
        Task {
            do {
                links.insert(try await TownInvite.ask(me: me, household: household, myName: from, mine: mine, theirName: their, known: known, email: address), at: 0)
                theirName = ""; email = ""
            } catch {
                problem = (error as? TownInvite.Problem)?.errorDescription ?? "The link wasn’t made. Check your connection and try again."
            }
            await appState.resyncNow?()      // the names just added, or a half-finished try's
            working = false
        }
    }

    private func cancel(_ link: TownInvite) {
        Task {
            do { try await link.cancel(); links.removeAll { $0 == link } } catch { problem = "The link is still there. Check your connection and try again." }
        }
    }
}
