#if os(iOS)
import SwiftUI
import SwiftData

/// How the + sheet opens: from the dock, ready to type; from the Lock Screen's
/// Tell, already listening.
enum AskStart: String, Identifiable {
    case typing, listening
    var id: String { rawValue }
}

/// The one place to put things in (Scott, 2026-12-07: "I don't know where to
/// input things still"): type it or say it, and Symphony's own agent sorts it
/// out without leaving the app. If it can't be reached, the words can still go
/// to the Inbox, so nothing said here is lost.
struct AskSheet: View {
    let userId: UUID
    let start: AskStart
    /// Photograph a page instead (the older capture sheet).
    var onPhoto: () -> Void

    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss
    @Environment(AppState.self) private var appState
    @Query private var familyMembers: [FamilyMember]
    @State private var listener = Dictation()
    @State private var text = ""
    @State private var thread: [SymphonyAgent.Message] = []
    @State private var working = false
    /// The last thing said, when it did not save.
    @State private var unsaved: String?
    @FocusState private var typing: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("What's up?").font(.custom("CrimsonPro-Regular", size: 26)).foregroundStyle(Color.textPrimary)
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                Button("Close") { dismiss() }.disabled(working).font(.bodyMediumBold).foregroundStyle(Color.ink).frame(minHeight: 44)
            }
            if thread.isEmpty {
                Text("Add something, change something or ask. \u{201C}Dentist Thursday at 3, and we need milk.\u{201D}")
                    .font(.bodyMedium).foregroundStyle(Color.textSecondary)
                Spacer(minLength: 0)
            } else {
                conversation
            }
            if let unsaved, !working {
                Button { keep(unsaved) } label: {
                    Label("Save it anyway", systemImage: "tray.and.arrow.down")
                        .font(.bodyMediumBold).foregroundStyle(Color.ink)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(Color.bgWarm, in: RoundedRectangle(cornerRadius: 14))
                }
                .buttonStyle(.plain)
            }
            if let problem = listener.problem { Text(problem).font(.bodySmall).foregroundStyle(Color.textSecondary) }
            composer
        }
        .padding(20)
        .background(Color.bgBase.ignoresSafeArea())
        .interactiveDismissDisabled(working || !trimmed.isEmpty)
        .onChange(of: listener.transcript) { _, words in if !words.isEmpty { text = words } }
        .task {
            if start == .listening { await listener.start() } else { typing = true }
        }
        .onDisappear { listener.stop() }
    }

    private var conversation: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                ForEach(Array(thread.enumerated()), id: \.offset) { _, m in
                    let mine = m.role == "user"
                    Text(m.content)
                        .font(mine ? .bodyMedium : .custom("CrimsonPro-Regular", size: 20))
                        .foregroundStyle(Color.textPrimary)
                        .textSelection(.enabled)
                        .padding(.horizontal, mine ? 14 : 0).padding(.vertical, mine ? 9 : 2)
                        .background(mine ? Color.bgWarm : .clear, in: RoundedRectangle(cornerRadius: 16))
                        .frame(maxWidth: .infinity, alignment: mine ? .trailing : .leading)
                }
                if working {
                    HStack(spacing: 8) { ProgressView(); Text("Working on it\u{2026}").font(.bodyMedium).foregroundStyle(Color.textSecondary) }
                }
            }
        }
        .defaultScrollAnchor(.bottom)
        .frame(maxHeight: .infinity)
    }

    private var composer: some View {
        HStack(alignment: .bottom, spacing: 8) {
            Button { onPhoto(); dismiss() } label: { round("camera", fill: Color.bgWarm, ink: Color.ink) }
                .accessibilityLabel("Photograph a page")
            TextField("Type it, or tap the mic", text: $text, axis: .vertical)
                .font(.bodyLarge).foregroundStyle(Color.textPrimary)
                .lineLimit(1...5)
                .focused($typing)
                .padding(.horizontal, 14).padding(.vertical, 11)
                .background(Color.bgElevated, in: RoundedRectangle(cornerRadius: 22))
                .overlay(RoundedRectangle(cornerRadius: 22).strokeBorder(Color.cardBorder, lineWidth: 1))
            Button { listener.isListening ? listener.stop() : listen() } label: {
                round(listener.isListening ? "stop.fill" : "mic.fill", fill: listener.isListening ? Color.amberStrong : Color.bgWarm,
                      ink: listener.isListening ? .white : Color.ink)
            }
            .disabled(working)
            .accessibilityLabel(listener.isListening ? "Stop listening" : "Speak")
            if !trimmed.isEmpty {
                Button(action: send) { round("arrow.up", fill: Color.pictureAccent, ink: .white) }
                    .disabled(working)
                    .opacity(working ? 0.5 : 1)
                    .accessibilityLabel("Send")
            }
        }
        .buttonStyle(.plain)
    }

    private func round(_ symbol: String, fill: Color, ink: Color) -> some View {
        Image(systemName: symbol).font(.system(size: 17, weight: .semibold))
            .foregroundStyle(ink).frame(width: 44, height: 44).background(fill, in: Circle())
    }

    private var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }

    private func listen() {
        typing = false
        Task { await listener.start() }
    }

    private func send() {
        let words = trimmed
        guard !words.isEmpty, !working else { return }
        listener.stop()
        text = ""
        unsaved = nil
        thread.append(.init(role: "user", content: words))
        working = true
        let member = FamilyMember.current(in: familyMembers, authUserId: userId)?.id
        let sent = thread
        Task {
            // What's only on this phone goes up first, so the agent sees it.
            await appState.pushNow?()
            let reply = await SymphonyAgent.send(sent, memberId: member, date: appState.selectedDate, turnId: UUID())
            thread.append(.init(role: "assistant", content: reply.text))
            working = false
            if reply.failed { unsaved = words }
            if reply.wrote {
                UINotificationFeedbackGenerator().notificationOccurred(.success)
                appState.agentWrites += 1
                await appState.resyncNow?()
            }
        }
    }

    /// The old way in: read for a day and time on the phone, else the Inbox.
    private func keep(_ words: String) {
        let parsed = CaptureParser.parse(words)
        _ = TaskViewModel(modelContext: modelContext).createTask(
            title: parsed.title.isEmpty ? words : parsed.title, userId: userId, scheduledFor: parsed.date,
            isAllDay: parsed.date != nil ? !parsed.hasTime : false)
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        unsaved = nil
        thread.append(.init(role: "assistant", content: parsed.date == nil ? "Saved in your Inbox." : "Saved on its day."))
    }
}
#endif
