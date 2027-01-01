import Foundation

/// What the phone hears, made safe to hand on. The recognizer's transcript grows as
/// someone talks, but after a pause it can begin again from nothing: the words before
/// the pause are then settled here, so they are never lost.
struct SpokenWords: Equatable {
    private(set) var current = ""

    /// Takes the newest transcript; returns words that will not change any more, if it began again.
    mutating func hear(_ transcript: String) -> String? {
        let words = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !words.isEmpty else { return nil }   // an empty report takes nothing back
        let before = current
        current = words
        return Self.beganAgain(words, after: before) ? before : nil
    }

    mutating func clear() { current = "" }

    /// A correction keeps most of its words; a new start is much shorter and opens differently.
    static func beganAgain(_ now: String, after before: String) -> Bool {
        let a = plain(before), b = plain(now)
        guard a.count >= 2, b.count * 2 <= a.count else { return false }
        return a.first != b.first
    }

    private static func plain(_ s: String) -> [String] {
        s.lowercased().split(whereSeparator: { !$0.isLetter && !$0.isNumber && $0 != "'" && $0 != "’" }).map(String.init)
    }
}

/// The scripts the Kids' day page is given before it loads.
enum KidsDayScripts {
    /// A Swift value as a JavaScript literal, safe inside a script.
    static func literal(_ value: Any) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed, .sortedKeys]),
              let s = String(data: data, encoding: .utf8) else { return "null" }
        return s.replacingOccurrences(of: "\u{2028}", with: "\\u2028").replacingOccurrences(of: "\u{2029}", with: "\\u2029")
    }

    /// The signed-in person, as the page's own sign-in keeps it. The app alone renews the
    /// sign-in: the page gets no renewal token and a far-off end, so it never tries (two
    /// renewers would sign each other out), and the app hands it each new token.
    static func session(token: String, userId: String, email: String?, now: Date) -> [String: Any] {
        ["access_token": token, "token_type": "bearer", "refresh_token": "held-by-the-app",
         "expires_in": 31_536_000, "expires_at": Int(now.timeIntervalSince1970) + 31_536_000,
         "user": ["id": userId, "email": email ?? "", "aud": "authenticated", "role": "authenticated",
                  "app_metadata": [String: String](), "user_metadata": [String: String](), "created_at": ""] as [String: Any]]
    }

    /// Where supabase-js keeps the sign-in: sb-<project>-auth-token.
    static func sessionKey(_ server: URL) -> String { "sb-\(server.host?.split(separator: ".").first.map(String.init) ?? "")-auth-token" }

    static func keep(_ key: String, _ value: String) -> String { "localStorage.setItem(\(literal(key)), \(literal(value)));" }

    /// Only ever on Symphony's own page.
    static func only(on host: String, _ script: String) -> String { "if (location.host === \(literal(host))) { \(script) }" }

    /// The browser's speech recognition, done by the phone. `abort()` while the page still
    /// wants to listen only takes the words; the microphone stays open.
    static let speech = """
    (() => {
      let on = null
      const tell = (what) => window.webkit.messageHandlers.speech.postMessage(what)
      class Recognition {
        start() { on = this; tell('start') }
        stop() { tell('stop') }
        abort() { if (this.onend) { tell('next'); setTimeout(() => this.onend && this.onend(), 0) } else { on = null; tell('stop') } }
      }
      Recognition.symphonyApp = true
      window.SpeechRecognition = window.webkitSpeechRecognition = Recognition
      const word = (transcript, isFinal) => Object.assign([{ transcript }], { isFinal })
      window.symphonySpeech = {
        words(settled, live) { const results = []; if (settled) results.push(word(settled, true)); if (live) results.push(word(live, false)); if (on && on.onresult) on.onresult({ resultIndex: 0, results }) },
        error(error) { if (on && on.onerror) on.onerror({ error }) },
        end() { if (on && on.onend) on.onend() },
      }
      const drawn = () => { if (document.querySelector('.kd-page, form')) { seen.disconnect(); tell('shown') } }
      const seen = new MutationObserver(drawn)
      seen.observe(document, { childList: true, subtree: true })
    })();
    """
}
