import SwiftUI
import SwiftData
#if os(iOS)
import Speech
import AVFoundation
#endif

/// Tell Symphony (the Duo's quick action, its Lock Screen control, and
/// `symphony://tell`): say it, see the words as you say them, send. What you
/// said is read like the capture bar reads typing — "call the dentist
/// tomorrow at 3" lands on that day; anything without a date goes to the
/// Inbox. The words are heard on the phone (on-device when it can).
struct TellSheet: View {
    let userId: UUID
    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss
    @Environment(AppState.self) private var appState
    @State private var listener = Dictation()
    @State private var text = ""
    @FocusState private var typing: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Tell Symphony").font(.custom("CrimsonPro-Regular", size: 26)).foregroundStyle(Color.textPrimary)
                Spacer()
                Button("Cancel") { listener.stop(); dismiss() }.font(.bodyMedium).foregroundStyle(Color.textSecondary)
            }
            TextField("Say it, or type it…", text: $text, axis: .vertical)
                .font(.custom("CrimsonPro-Regular", size: 21))
                .foregroundStyle(Color.textPrimary)
                .lineLimit(2...6)
                .focused($typing)
                .padding(14)
                .background(Color.bgElevated, in: RoundedRectangle(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color.cardBorder, lineWidth: 1))
            Text(note).font(.bodySmall).foregroundStyle(Color.textTertiary)
            HStack(spacing: 10) {
                Button { toggleListening() } label: {
                    Label(listener.isListening ? "Stop" : "Speak", systemImage: listener.isListening ? "stop.fill" : "mic.fill")
                        .font(.bodyMediumBold)
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .foregroundStyle(listener.isListening ? Color.white : Color.ink)
                        .background(listener.isListening ? Color.amberStrong : Color.bgWarm, in: RoundedRectangle(cornerRadius: 14))
                }
                .buttonStyle(.plain)
                Button { send() } label: {
                    Label("Send", systemImage: "arrow.up")
                        .font(.bodyMediumBold)
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .foregroundStyle(.white)
                        .background(Color.ink, in: RoundedRectangle(cornerRadius: 14))
                }
                .buttonStyle(.plain)
                .disabled(trimmed.isEmpty)
                .opacity(trimmed.isEmpty ? 0.5 : 1)
            }
        }
        .padding(20)
        .background(Color.bgBase.ignoresSafeArea())
        .onChange(of: listener.transcript) { _, words in if !words.isEmpty { text = words } }
        .task {
            // A light household's speech stays on the phone; a full one's is as it always was.
            listener.onDeviceOnly = DailyGate.speechOnPhoneOnly(edition: appState.edition, known: appState.editionKnown)
            await listener.start()
        }
        .onDisappear { listener.stop() }
    }

    private var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }

    private var note: String {
        if let problem = listener.problem { return problem }
        if listener.isListening { return "Listening… say a day or time to put it on the calendar." }
        return "Anything without a day goes to your Inbox."
    }

    private func toggleListening() {
        if listener.isListening { listener.stop() } else { Task { await listener.start() } }
    }

    private func send() {
        listener.stop()
        let parsed = CaptureParser.parse(trimmed)
        guard !parsed.title.isEmpty else { return }
        _ = TaskViewModel(modelContext: modelContext).createTask(
            title: parsed.title, userId: userId, scheduledFor: parsed.date,
            isAllDay: parsed.date != nil ? !parsed.hasTime : false)
        #if os(iOS)
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        #endif
        dismiss()
    }
}

/// Live speech to text for Tell and the walk. Main-actor state; the
/// recognizer's callbacks hop back to the main actor. Each `start()` begins
/// with an empty transcript, and results from an earlier start are dropped.
@MainActor @Observable
final class Dictation {
    var transcript = ""
    var isListening = false
    var problem: String?
    /// The walk sets it: its sounds keep playing while it listens, and after.
    /// Tell leaves it false (record only, others ducked, the session let go on stop).
    @ObservationIgnored var playsAlongside = false
    /// The walk sets it: speech is never sent to a server. Where the phone cannot
    /// recognise on its own, `start()` does not begin and reports speech unavailable.
    /// Tell leaves it false (on-device when it can, as before).
    @ObservationIgnored var onDeviceOnly = false
    /// Called on the main actor with each new transcript, the empty one at a start included.
    @ObservationIgnored var onWords: ((String) -> Void)?
    /// Called on the main actor once a session ends without `stop()`: after `finish()`
    /// has its last words, or by itself (an error, an interruption). Tell leaves it nil.
    @ObservationIgnored var onEnd: (() -> Void)?

    /// Whether this recogniser may be used: one that would need a server is refused
    /// when only on-device recognition will do.
    nonisolated static func mayListen(onDeviceOnly: Bool, supportsOnDevice: Bool) -> Bool {
        !onDeviceOnly || supportsOnDevice
    }

    /// How a start begins when only on-device recognition will do (ruling D23), decided at the first
    /// real use, never latched: with on-device support reported, as always (prompts as needed); with
    /// none reported and Speech Recognition already decided (granted or refused earlier), unavailable
    /// with no prompt; with none reported and Speech Recognition never asked, ask for it first and read
    /// the support again before the microphone is ever asked for (the support may only read true once
    /// recognition is allowed). So a phone that cannot is asked once at most, and one that can is never
    /// wrongly switched off. Not consulted at all when `onDeviceOnly` is false (Tell in a full household).
    enum OnDeviceStart: Equatable { case proceed, askSpeechThenReread, unavailable }

    nonisolated static func onDeviceStart(supportsOnDevice: Bool, speechAsked: Bool) -> OnDeviceStart {
        if supportsOnDevice { return .proceed }
        return speechAsked ? .unavailable : .askSpeechThenReread
    }

    #if os(iOS)
    private let recognizer = SFSpeechRecognizer()
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    /// Bumped by every start: a result carrying an older number is from an earlier start.
    @ObservationIgnored private var attempt = 0
    /// The start still asking for permission; `stop()` clears it so that start does not begin.
    @ObservationIgnored private var asking: Int?
    /// While a session that reports its end is live: a call or Siri finishes it.
    @ObservationIgnored private var interruption: (any NSObjectProtocol)?
    #endif

    func start() async {
        #if os(iOS)
        guard !isListening else { return }
        hear("")
        attempt += 1
        let mine = attempt
        asking = mine
        problem = nil
        // On the phone only (`onDeviceStart`, D23). With `onDeviceOnly` false none of this runs.
        var rereadSupport = false
        if onDeviceOnly {
            switch Self.onDeviceStart(supportsOnDevice: recognizer?.supportsOnDeviceRecognition ?? false,
                                      speechAsked: SFSpeechRecognizer.authorizationStatus() != .notDetermined) {
            case .unavailable: problem = "Speech isn't available right now — type it instead."; return
            case .askSpeechThenReread: rereadSupport = true
            case .proceed: break
            }
        }
        let speech = await withCheckedContinuation { (c: CheckedContinuation<SFSpeechRecognizerAuthorizationStatus, Never>) in
            SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) }
        }
        guard speech == .authorized else { problem = "Allow Speech Recognition in Settings to speak — or type it."; return }
        // Recognition now allowed: on-device support read again; still none, the microphone is never asked for.
        if rereadSupport, !(recognizer?.supportsOnDeviceRecognition ?? false) {
            problem = "Speech isn't available right now — type it instead."; return
        }
        guard await AVAudioApplication.requestRecordPermission() else { problem = "Allow the microphone in Settings to speak — or type it."; return }
        guard let recognizer, recognizer.isAvailable,
              Self.mayListen(onDeviceOnly: onDeviceOnly, supportsOnDevice: recognizer.supportsOnDeviceRecognition)
        else { problem = "Speech isn't available right now — type it instead."; return }
        // Stopped (or started again) while the permission prompts were up: do not begin.
        guard asking == mine, !isListening else { return }
        asking = nil

        do {
            let session = AVAudioSession.sharedInstance()
            if playsAlongside {
                try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .mixWithOthers])
                try session.setAllowHapticsAndSystemSoundsDuringRecording(true)
            } else {
                try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            }
            try session.setActive(true, options: .notifyOthersOnDeactivation)

            let request = Self.request(for: recognizer)
            self.request = request

            Self.feed(engine.inputNode, into: request)
            engine.prepare()
            try engine.start()
            isListening = true
            watchForInterruptions()

            recognize(recognizer, request, attempt: mine)
        } catch {
            problem = "Couldn't start listening — type it instead."
            stop()
            if playsAlongside { Self.playAlong() }      // stop() may have found nothing to take down
        }
        #else
        hear("")
        problem = "Type it here."
        #endif
    }

    /// The words so far were taken: listen on from here with an empty transcript, the microphone
    /// never closing, so the next words are not clipped (Kids' day). Nothing when not listening.
    func nextTurn() {
        #if os(iOS)
        guard isListening, let recognizer else { return }
        attempt += 1
        let old = (request, task)
        let next = Self.request(for: recognizer)
        request = next
        Self.feed(engine.inputNode, into: next)
        old.0?.endAudio()
        old.1?.cancel()
        transcript = ""
        recognize(recognizer, next, attempt: attempt)
        #endif
    }

    private func hear(_ words: String) {
        transcript = words
        onWords?(words)
    }

    #if os(iOS)
    private static func request(for recognizer: SFSpeechRecognizer) -> SFSpeechAudioBufferRecognitionRequest {
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }
        return request
    }

    private func recognize(_ recognizer: SFSpeechRecognizer, _ request: SFSpeechAudioBufferRecognitionRequest, attempt mine: Int) {
        task = Self.listen(recognizer, to: request) { [weak self] words, done in
            Task { @MainActor in
                guard let self, self.attempt == mine else { return }
                if let words { self.hear(words) }
                if done { self.end() }
            }
        }
    }

    /// The microphone's buffers, on the audio thread, into the request.
    nonisolated private static func feed(_ input: AVAudioInputNode, into request: SFSpeechAudioBufferRecognitionRequest) {
        let format = input.outputFormat(forBus: 0)
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
            request.append(buffer)
        }
    }

    /// The recognizer's results, off the main actor; `update` hops back.
    nonisolated private static func listen(_ recognizer: SFSpeechRecognizer, to request: SFSpeechAudioBufferRecognitionRequest,
                                           update: @escaping @Sendable (String?, Bool) -> Void) -> SFSpeechRecognitionTask {
        recognizer.recognitionTask(with: request) { result, error in
            update(result?.bestTranscription.formattedString, error != nil || (result?.isFinal ?? false))
        }
    }

    /// Back to the walk's sounds: the session stays on, mixing, so a sound can play straight after.
    private static func playAlong() {
        try? AVAudioSession.sharedInstance().setCategory(.ambient, mode: .default, options: .mixWithOthers)
    }

    /// The session ended by itself or after `finish()`: tidy up as `stop()` does, then
    /// say so. A session already stopped has no end to report.
    private func end() {
        guard isListening || task != nil else { return }
        tearDown()
        onEnd?()
    }

    private func tearDown() {
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        task?.cancel()
        request = nil
        task = nil
        isListening = false
        if let interruption {
            NotificationCenter.default.removeObserver(interruption)
            self.interruption = nil
        }
        if playsAlongside {
            Self.playAlong()
        } else {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
    }

    /// Only for a caller that hears about ends (the walk): an interruption finishes the
    /// session, so its last words and its end still arrive. Tell is untouched.
    private func watchForInterruptions() {
        guard onEnd != nil else { return }
        interruption = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
        ) { [weak self] note in
            let type = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            guard type == AVAudioSession.InterruptionType.began.rawValue else { return }
            MainActor.assumeIsolated { self?.finish() }
        }
    }
    #endif

    /// Letting go: the microphone stops, but the recognition is not cancelled, so its
    /// last words still arrive through `onWords`, then `onEnd`. Does nothing when not listening.
    func finish() {
        #if os(iOS)
        guard isListening, task != nil else { return }
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        #endif
    }

    func stop() {
        #if os(iOS)
        asking = nil
        guard isListening || task != nil else { return }
        tearDown()
        #endif
    }
}
