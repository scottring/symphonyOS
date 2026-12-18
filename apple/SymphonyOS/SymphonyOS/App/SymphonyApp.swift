import SwiftUI
import SwiftData
import AppIntents
import Supabase
import CoreText
#if canImport(UIKit)
import UIKit
#endif

@main
struct SymphonyApp: App {
    #if os(iOS)
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    #endif
    @State private var authService = AuthService()
    @State private var appState = AppState()

    init() {
        #if os(macOS)
        // UIAppFonts is the iPhone's key; the Mac registers the same bundled files itself.
        let fonts = Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: nil) ?? []
        CTFontManagerRegisterFontURLs(fonts as CFArray, .process, true, nil)
        #endif
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(authService)
                .environment(appState)
                .background(Color.bgBase)
                .demoContainerIfRequested()
                // symphony://tell — the Lock Screen's Tell Symphony control.
                // symphony://today — the Lock Screen's next-up Live Activity.
                .onOpenURL { url in
                    guard url.scheme == "symphony", url.host == "tell" || url.host == "today" else { return }
                    appState.activeTab = .planner
                    appState.horizon = .today
                    appState.goToToday()
                    if url.host == "tell" { appState.tellRequested = true }
                }
        }
        .modelContainer(for: Self.modelTypes)
    }
}

extension SymphonyApp {
    /// Every stored model: the container is built from it and account
    /// deletion wipes it, so the wipe can never miss one.
    static let modelTypes: [any PersistentModel.Type] = [
        SymphonyTask.self,
        Project.self,
        Routine.self,
        Contact.self,
        FamilyMember.self,
        ActionableInstance.self,
        EventNote.self,
        WeeklyTemplate.self,
        Household.self,
        UserProfile.self,
        SymphonyList.self,
        SymphonyListItem.self,
        TaskCommitment.self,
        TaskFocus.self,
        Goal.self,
        GoalArea.self,
        PendingChange.self,
    ]
}

// MARK: - Siri / Shortcuts capture
//
// "Hey Siri, add <X> to Symphony" drops a task in the inbox without launching
// the app. It writes straight to Supabase using the stored session (so it works
// from the lock screen and doesn't depend on the local SwiftData sync loop).

struct CaptureTaskIntent: AppIntent {
    static var title: LocalizedStringResource = "Capture to Symphony"
    static var description = IntentDescription("Add an item to your Symphony inbox.")
    static var openAppWhenRun = false

    @Parameter(title: "Task", requestValueDialog: "What would you like to add?")
    var task: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let trimmed = task.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            return .result(dialog: "Nothing to add.")
        }

        let session: Session
        do {
            session = try await supabase.auth.session
        } catch {
            return .result(dialog: "Open Symphony and sign in first, then try again.")
        }

        // Parse a spoken date/time out of the phrase: "call plumber tomorrow at
        // 3pm" → scheduled; otherwise it lands in the inbox.
        let parsed = CaptureParser.parse(trimmed)
        let scheduledISO = parsed.date.map { ISO8601DateFormatter().string(from: $0) }
        // Which room of the town it hangs in, so it shows in a building and not only the inbox.
        let room = await RoomGuess.guess(parsed.title)

        struct NewTask: Encodable {
            let user_id: String
            let title: String
            let bucket: String
            let completed: Bool
            let scheduled_for: String?
            let is_all_day: Bool
            let place: String?
            let ends_on: String?
            let context: String?
            let scope: String
        }

        let newTask = NewTask(
            user_id: session.user.id.uuidString,
            title: parsed.title,
            bucket: parsed.date != nil ? "timed" : "inbox",
            completed: false,
            scheduled_for: scheduledISO,
            is_all_day: parsed.date != nil ? !parsed.hasTime : false,
            place: room?.id,
            ends_on: parsed.endDate.map(PlanCalendar.ymd),
            context: room?.sharing,
            scope: ScopeRule.scopeForDomain(context: room?.sharing, assignees: [], selfMemberId: nil)
        )

        do {
            try await supabase.from("tasks").insert(newTask).execute()
            if let date = parsed.date {
                let style: Date.FormatStyle = parsed.hasTime
                    ? .dateTime.weekday(.abbreviated).hour().minute()
                    : .dateTime.weekday(.wide).month().day()
                let when = parsed.endDate.map { "\(date.formatted(style)) to \($0.formatted(style))" } ?? date.formatted(style)
                return .result(dialog: "\(RoomGuess.said(parsed.title, room: room?.name, when: when))")
            }
            return .result(dialog: "\(RoomGuess.said(parsed.title, room: room?.name, when: nil))")
        } catch {
            return .result(dialog: "Couldn't add that right now — try again in a moment.")
        }
    }
}

/// The room a new task hangs in when nobody chose one (Siri, the town's box): the assistant picks it
/// from the words and the person's own map (symphony-agent, mode "place"). It never holds anything up
/// for long: no answer in 4 seconds is no room.
enum RoomGuess {
    /// The room (if one is clearly right) and who sees it: personal, family or work.
    struct Guess: Decodable, Equatable {
        let place: String?; let name: String?; let sharing: String?
        var id: String? { place }
    }

    static func guess(_ title: String) async -> Guess? {
        await withTaskGroup(of: Guess?.self) { group in
            group.addTask {
                guard let reply: Guess = try? await supabase.functions.invoke(
                    "symphony-agent", options: FunctionInvokeOptions(body: ["mode": "place", "title": title])),
                      reply.place != nil || reply.sharing != nil else { return nil }
                return reply
            }
            group.addTask { try? await Task.sleep(for: .seconds(4)); return nil }
            let first = await group.next() ?? nil
            group.cancelAll()
            return first
        }
    }

    /// The guessed sharing to apply: only when nobody chose one and it is still as it was saved.
    static func sharing(_ g: Guess, chose: Bool, was: String?, now: String?) -> String? {
        guard !chose, let s = g.sharing, now == was, s != now else { return nil }
        return s
    }

    /// What Siri says back: "Added “call the lawyer” to Administrative, Legal."
    static func said(_ title: String, room: String?, when: String?) -> String {
        let place = room.map { $0.replacingOccurrences(of: ": ", with: ", ") }
        switch (place, when) {
        case let (p?, w?): return "Added “\(title)” for \(w), in \(p)."
        case let (p?, nil): return "Added “\(title)” to \(p)."
        case let (nil, w?): return "Added “\(title)” for \(w)."
        case (nil, nil): return "Added “\(title)” to your Symphony inbox."
        }
    }
}

struct SymphonyShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: CaptureTaskIntent(),
            // Not "Add to …": Siri hears that as a Reminders list called Symphony.
            phrases: [
                "Capture in \(.applicationName)",
                "New task in \(.applicationName)",
                "Tell \(.applicationName)",
            ],
            shortTitle: "Capture",
            systemImageName: "plus.circle"
        )
        // NOTE: phrases can only interpolate AppEnum/AppEntity parameters — a
        // free-text med name can't be spoken inline. "Log my meds" logs the
        // default ("all"); a specific med is configurable in the Shortcuts app.
        AppShortcut(
            intent: LogMedicationIntent(),
            phrases: [
                "Log my meds in \(.applicationName)",
                "Log my medication in \(.applicationName)",
            ],
            shortTitle: "Log Meds",
            systemImageName: "pills.fill"
        )
    }
}

// MARK: - Push notifications (device token registration)
//
// Captures the APNs device token and stores it in `device_tokens` so a server
// can target this device. Inert until the app has the Push Notifications
// capability + paid provisioning (free signing → didFailToRegister, ignored).

#if os(iOS)
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let token = deviceToken.map { String(format: "%02x", $0) }.joined()
        Task { await PushTokens.store(token) }
    }
    func application(_ application: UIApplication,
                     didFailToRegisterForRemoteNotificationsWithError error: Error) {
        // Expected without the Push capability / paid provisioning — ignore.
    }
    /// Every orientation, except while a light household's phone-sized screen is held upright (F26).
    func application(_ application: UIApplication,
                     supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
        OrientationHold.mask
    }
}

enum PushTokens {
    /// Ask iOS for an APNs token. Call once the user is signed in.
    static func register() {
        UIApplication.shared.registerForRemoteNotifications()
    }

    static func store(_ token: String) async {
        guard let userId = try? await supabase.auth.session.user.id else { return }
        struct Row: Encodable { let user_id: String; let token: String; let platform: String }
        try? await supabase.from("device_tokens")
            .upsert(Row(user_id: userId.uuidString, token: token, platform: "ios"), onConflict: "token")
            .execute()
    }
}
#endif
