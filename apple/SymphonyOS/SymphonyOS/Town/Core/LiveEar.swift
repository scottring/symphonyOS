import Foundation
import Observation
#if os(iOS)
import UIKit

/// Hands-free talking about the day (web `useHandsFree.ts`): one tap opens the microphone and it stays
/// open. A pause sends what was said. The phone does the listening; the answer comes as text.
@Observable @MainActor
final class LiveEar {
    /// Long enough to stop and think mid-sentence.
    static let pause = Duration.milliseconds(2200)
    /// Nothing heard for this long: close the microphone rather than listen all day.
    static let idle = Duration.seconds(180)

    private(set) var listening = false
    /// What it has heard since the last pause.
    private(set) var live = ""
    private(set) var problem: String?
    @ObservationIgnored var onSay: (String) -> Void = { _ in }

    @ObservationIgnored private let mic = Dictation()
    @ObservationIgnored private var heard = SpokenWords()
    @ObservationIgnored private var settled = ""
    @ObservationIgnored private var pausing: Task<Void, Never>?
    @ObservationIgnored private var idling: Task<Void, Never>?
    @ObservationIgnored private var fails = 0

    init() {
        mic.onWords = { [weak self] in self?.hear($0) }
        mic.onEnd = { [weak self] in self?.ended() }
    }

    func start() async {
        guard !listening else { return }
        problem = nil; fails = 0; clear()
        listening = true
        quiet()
        #if DEBUG
        if let said = UserDefaults.standard.string(forKey: "LiveHear") { await pretend(said); return }
        #endif
        await open()
    }

    /// Words already heard are sent, not lost, unless the page is going away.
    func stop(sending: Bool = true) { close(nil, sending: sending) }

    /// What was said so far, now, without waiting for the pause.
    func send() {
        let words = take()
        if Self.isStop(words) { close(nil, sending: false); return }
        mic.nextTurn()
        if !words.isEmpty { onSay(words) }
    }

    /// Said alone, these end listening and go nowhere.
    nonisolated static func isStop(_ words: String) -> Bool {
        words.range(of: #"^\s*(?:ok(?:ay)?,?\s+)?(?:stop listening|stop talking|that['’]?s all(?: for now)?|we['’]?re done)[.!]*\s*$"#, options: [.regularExpression, .caseInsensitive]) != nil
    }

    func hear(_ transcript: String) {
        if let before = heard.hear(transcript) { settled = Self.join(settled, before) }
        guard listening, !transcript.isEmpty else { return }
        fails = 0
        live = Self.join(settled, heard.current)
        pausing?.cancel()
        pausing = Task { [weak self] in
            try? await Task.sleep(for: Self.pause)
            guard !Task.isCancelled else { return }
            self?.send()
        }
        quiet()
    }

    private func open() async {
        await mic.start()
        guard listening else { mic.stop(); return }      // stopped while it was asking
        if mic.isListening { UIApplication.shared.isIdleTimerDisabled = true } else { close(mic.problem ?? "The microphone stopped. Tap to try again, or type.", sending: true) }
    }

    /// The phone ends a long listen by itself; it is still the person's turn.
    private func ended() {
        guard listening else { return }
        settled = Self.join(settled, heard.current); heard.clear()
        fails += 1
        guard fails < 4 else { close("The microphone stopped. Tap to try again, or type.", sending: true); return }
        Task { try? await Task.sleep(for: .milliseconds(150)); if listening { await open() } }
    }

    private func quiet() {
        idling?.cancel()
        idling = Task { [weak self] in
            try? await Task.sleep(for: Self.idle)
            guard !Task.isCancelled else { return }
            self?.close("Stopped listening after a few quiet minutes.", sending: true)
        }
    }

    private func close(_ why: String?, sending: Bool) {
        guard listening else { return }
        listening = false
        pausing?.cancel(); idling?.cancel()
        mic.stop()
        UIApplication.shared.isIdleTimerDisabled = false
        problem = why
        let words = take()
        if sending, !words.isEmpty, !Self.isStop(words) { onSay(words) }
    }

    private func take() -> String {
        pausing?.cancel()
        let words = Self.join(settled, heard.current)
        clear()
        return words
    }
    private func clear() { settled = ""; live = ""; heard.clear() }
    private static func join(_ a: String, _ b: String) -> String { "\(a) \(b)".trimmingCharacters(in: .whitespaces) }

    #if DEBUG
    /// Debug: `-LiveHear "first thing|second thing"` is heard, a turn each, where no microphone is.
    private func pretend(_ said: String) async {
        for turn in said.split(separator: "|") {
            let words = turn.split(separator: " ")
            for n in words.indices {
                try? await Task.sleep(for: .milliseconds(120))
                guard listening else { return }
                hear(words[...n].joined(separator: " "))
            }
            try? await Task.sleep(for: .seconds(5))
        }
    }
    #endif
}
#endif
