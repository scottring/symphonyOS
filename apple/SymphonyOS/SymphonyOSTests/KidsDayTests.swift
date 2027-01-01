import XCTest
@testable import Symphony

final class KidsDayTests: XCTestCase {
    func testGrowingAndCorrectedWordsSettleNothing() {
        var w = SpokenWords()
        XCTAssertNil(w.hear("He's"))
        XCTAssertNil(w.hear("He's melting town"))
        XCTAssertNil(w.hear("He's melting down"))
        XCTAssertNil(w.hear(""))
        XCTAssertEqual(w.current, "He's melting down")
    }

    func testWordsBeforeAPauseAreKeptWhenTheTranscriptBeginsAgain() {
        var w = SpokenWords()
        _ = w.hear("We are running half an hour late")
        XCTAssertEqual(w.hear("So can"), "We are running half an hour late")
        XCTAssertNil(w.hear("So can you push dinner"))
        XCTAssertEqual(w.current, "So can you push dinner")
    }

    func testThePageNeverRenewsTheSignIn() throws {
        let now = Date(timeIntervalSince1970: 1_000)
        let s = KidsDayScripts.session(token: "t", userId: "u", email: nil, now: now)
        XCTAssertEqual(s["access_token"] as? String, "t")
        XCTAssertEqual(s["refresh_token"] as? String, "held-by-the-app")
        XCTAssertEqual(s["expires_at"] as? Int, 31_537_000)
        XCTAssertEqual(KidsDayScripts.sessionKey(URL(string: "https://abc.supabase.co")!), "sb-abc-auth-token")
    }

    func testWordsCannotEndTheScript() {
        XCTAssertEqual(KidsDayScripts.literal("a\"); b(\u{2028}"), "\"a\\\"); b(\\u2028\"")
        XCTAssertTrue(KidsDayScripts.only(on: "x.y", "go()").hasPrefix("if (location.host === \"x.y\")"))
    }
}
