import SwiftUI
import SwiftData

/// How the + sheet opens: from the dock, ready to type; from the Lock Screen's
/// Tell, already listening; from the town's add box, with the words already said.
enum AskStart: Identifiable, Equatable {
    case typing, listening, said(String)
    /// A picture, with any words already typed beside it.
    case picture(Data, String)
    var id: String {
        switch self {
        case .typing: "typing"
        case .listening: "listening"
        case .said(let words): "said \(words)"
        case .picture(let d, let words): "picture \(d.hashValue) \(words)"
        }
    }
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
    #if os(iOS)
    @State private var listener = Dictation()
    #endif
    @State private var text = ""
    @State private var picture: Data?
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
                Text("Add something, change something or ask. Paste a whole message, or add a picture.")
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
            #if os(iOS)
            if let problem = listener.problem { Text(problem).font(.bodySmall).foregroundStyle(Color.textSecondary) }
            #endif
            if let picture, let image = AskPicture.view(picture) {
                image.resizable().scaledToFill().frame(width: 76, height: 76).clipShape(RoundedRectangle(cornerRadius: 14))
                    .accessibilityLabel("The picture you're sending")
                    .overlay(alignment: .topTrailing) {
                        Button { self.picture = nil } label: {
                            Image(systemName: "xmark").font(.system(size: 10, weight: .bold)).foregroundStyle(.white)
                                .frame(width: 22, height: 22).background(Color.black.opacity(0.65), in: Circle()).frame(width: 44, height: 44)
                        }
                        .buttonStyle(.plain).accessibilityLabel("Take the picture out").offset(x: 18, y: -18)
                    }
                    .padding(.top, 8)
            }
            composer
        }
        .takesPictures { picture = $0 }
        .padding(20)
        .background(Color.bgBase.ignoresSafeArea())
        .interactiveDismissDisabled(working || !trimmed.isEmpty || picture != nil)
        #if os(iOS)
        .onChange(of: listener.transcript) { _, words in if !words.isEmpty { text = words } }
        .onDisappear { listener.stop() }
        #endif
        .task {
            switch start {
            case .said(let words): if thread.isEmpty { text = words; send() }
            case .picture(let data, let words): if thread.isEmpty { picture = data; text = words; typing = true }
            case .typing: typing = true
            case .listening:
                #if os(iOS)
                await listener.start()
                #else
                typing = true
                #endif
            }
        }
    }

    private var conversation: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                ForEach(Array(thread.enumerated()), id: \.offset) { _, m in
                    let mine = m.role == "user"
                    if let p = m.picture.flatMap(AskPicture.view) {
                        p.resizable().scaledToFit().frame(maxWidth: 180, maxHeight: 180, alignment: .trailing).clipShape(RoundedRectangle(cornerRadius: 14))
                            .frame(maxWidth: .infinity, alignment: .trailing).accessibilityLabel("Your picture")
                    }
                    if !m.content.isEmpty { Text(m.content)
                        .font(mine ? .bodyMedium : .custom("CrimsonPro-Regular", size: 20))
                        .foregroundStyle(Color.textPrimary)
                        .textSelection(.enabled)
                        .padding(.horizontal, mine ? 14 : 0).padding(.vertical, mine ? 9 : 2)
                        .background(mine ? Color.bgWarm : .clear, in: RoundedRectangle(cornerRadius: 16))
                        .frame(maxWidth: .infinity, alignment: mine ? .trailing : .leading) }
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
            AskPictureButton(onPage: { onPhoto(); dismiss() }, onPicture: { picture = $0 }) { round("photo", fill: Color.bgWarm, ink: Color.ink) }
                .disabled(working)
                #if os(macOS)
                .menuStyle(.button).fixedSize()
                #endif
            TextField(prompt, text: $text, axis: .vertical)
                .textFieldStyle(.plain)
                .font(.bodyLarge).foregroundStyle(Color.textPrimary)
                .lineLimit(1...5)
                .focused($typing)
                #if os(macOS)
                .onSubmit(send)
                #endif
                .padding(.horizontal, 14).padding(.vertical, 11)
                .background(Color.bgElevated, in: RoundedRectangle(cornerRadius: 22))
                .overlay(RoundedRectangle(cornerRadius: 22).strokeBorder(Color.cardBorder, lineWidth: 1))
            #if os(iOS)
            Button { listener.isListening ? listener.stop() : listen() } label: {
                round(listener.isListening ? "stop.fill" : "mic.fill", fill: listener.isListening ? Color.amberStrong : Color.bgWarm,
                      ink: listener.isListening ? .white : Color.ink)
            }
            .disabled(working)
            .accessibilityLabel(listener.isListening ? "Stop listening" : "Speak")
            #endif
            if !trimmed.isEmpty || picture != nil {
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

    private var prompt: String {
        #if os(iOS)
        picture != nil ? "Say what it's for" : "Type it, or tap the mic"
        #else
        picture != nil ? "Say what it's for, or just send it" : thread.isEmpty ? "Type it, or paste a picture" : "Say more"
        #endif
    }

    #if os(iOS)
    private func listen() {
        typing = false
        Task { await listener.start() }
    }
    #endif

    private func buzz() {
        #if os(iOS)
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        #endif
    }

    private func send() {
        let words = trimmed
        guard !words.isEmpty || picture != nil, !working else { return }
        #if os(iOS)
        listener.stop()
        #endif
        text = ""
        unsaved = nil
        thread.append(.init(role: "user", content: words, hint: TownAsk.hint(words, picture: picture != nil), picture: picture))
        picture = nil
        working = true
        let member = FamilyMember.current(in: familyMembers, authUserId: userId)?.id
        let sent = thread
        Task {
            // What's only on this phone goes up first, so the agent sees it.
            await appState.pushNow?()
            let reply = await SymphonyAgent.send(sent, memberId: member, date: appState.selectedDate, turnId: UUID())
            thread.append(.init(role: "assistant", content: reply.text))
            working = false
            if reply.failed, !words.isEmpty, !words.hasSuffix("?") { unsaved = words }   // a question is nothing to keep
            if reply.wrote {
                buzz()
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
        buzz()
        unsaved = nil
        thread.append(.init(role: "assistant", content: parsed.date == nil ? "Saved in your Inbox." : "Saved on its day."))
    }
}
