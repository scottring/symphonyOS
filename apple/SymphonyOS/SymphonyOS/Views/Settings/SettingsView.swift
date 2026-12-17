import SwiftUI
import SwiftData

struct SettingsView: View {
    @Environment(AuthService.self) private var auth
    @Environment(AppState.self) private var appState
    @Query private var familyMembers: [FamilyMember]
    #if os(iOS)
    @AppStorage(TownFace.key) private var townChosen: Bool?
    private var town: Binding<Bool> { Binding(get: { TownFace.on(chosen: townChosen, edition: appState.edition) }, set: { townChosen = $0 }) }
    #else
    @AppStorage(TownFace.key) private var townOn = true
    private var town: Binding<Bool> { $townOn }
    #endif
    #if os(iOS)
    /// The signed-in person is a test account (`DemoResetService.isTestAccount`); asked only in a
    /// light household, so a full one makes no new read.
    @State private var isTestAccount = false
    #endif

    var body: some View {
        Form {
            // Account
            Section("Account") {
                if let email = auth.currentUser?.email {
                    HStack {
                        Text("Email")
                        Spacer()
                        Text(email)
                            .foregroundStyle(Color.textSecondary)
                    }
                }
                NavigationLink {
                    DeleteAccountView()
                } label: {
                    Text("Delete account")
                        .foregroundStyle(Color.feedbackRed)
                }
            }

            // A test account in a light household can start its demo over (`DemoReset`).
            #if os(iOS)
            if DemoReset.offered(isTestAccount: isTestAccount, edition: appState.edition) {
                Section {
                    DemoResetRow()
                }
            }
            #endif

            // Integrations
            if appState.edition.allows(.googleCalendar) {
            Section("Integrations") {
                NavigationLink {
                    CalendarSettingsView()
                } label: {
                    Label("Google Calendar", systemImage: "calendar")
                }
            }
            }

            // Family
            if appState.edition.allows(.people) {
            Section("Family Members") {
                ForEach(familyMembers, id: \.id) { member in
                    HStack(spacing: 12) {
                        Circle()
                            .fill(Color(hex: member.color) ?? Color.primaryTint)
                            .frame(width: 32, height: 32)
                            .overlay(
                                Text(member.initials)
                                    .font(.captionBold)
                                    .foregroundStyle(.white)
                            )

                        VStack(alignment: .leading) {
                            Text(member.name)
                                .font(.bodyMedium)
                            if let role = member.roleLabel {
                                Text(role.capitalized)
                                    .font(.captionText)
                                    .foregroundStyle(Color.textTertiary)
                            }
                        }
                    }
                }
            }
            }

            // The walk (iPhone only): the one place a replay is asked for.
            #if os(iOS)
            if !town.wrappedValue { Section {
                // A walk left with Leave for now: picked up at the step it was on.
                if appState.walkPaused {
                    Button(WalkCopy.resumeButton) { appState.resumeWalk() }
                }
                Button(WalkCopy.replayButton) {
                    appState.walkReplayRequested = true
                    // Leave More (and Settings with it) for the Planner, under the walk.
                    appState.activeTab = .planner
                }
            } footer: {
                Text(WalkCopy.replayFooter)
            } }
            #endif

            Section {
                Toggle("The town", isOn: town)
            } footer: {
                Text("A map of your mind: each building is a part of your life, and its rooms light up when something in them needs you. You can switch back any time.")
            }

            // About
            Section("About") {
                HStack {
                    Text("Version")
                    Spacer()
                    Text("1.0.0")
                        .foregroundStyle(Color.textTertiary)
                }
            }

            // Sign Out
            Section {
                Button("Sign Out") {
                    Task { await auth.signOut() }
                }
                .foregroundStyle(Color.feedbackRed)
            }
        }
        .navigationTitle("Settings")
        #if os(iOS)
        .task(id: appState.edition) { await readTestAccount() }
        #endif
    }

    #if os(iOS)
    private func readTestAccount() async {
        guard appState.edition == .light, let userId = auth.currentUser?.id else {
            isTestAccount = false
            return
        }
        #if DEBUG
        // A demo launch stands in for a test account and never asks the server.
        if DemoMode.isOn { isTestAccount = true; return }
        #endif
        isTestAccount = await DemoResetService.isTestAccount(userId)
    }
    #endif
}

// MARK: - Color from hex

extension Color {
    init?(hex: String) {
        let hex = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: hex).scanHexInt64(&int)

        let r, g, b: Double
        switch hex.count {
        case 6:
            r = Double((int >> 16) & 0xFF) / 255
            g = Double((int >> 8) & 0xFF) / 255
            b = Double(int & 0xFF) / 255
        default:
            return nil
        }

        self.init(red: r, green: g, blue: b)
    }
}
