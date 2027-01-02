import XCTest

/// The town, by hand: giving something to someone, and changing the map.
final class TownUITests: XCTestCase {
    private func launch(_ extra: String...) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-SymphonyDemo", "-Town"] + extra
        app.launch()
        return app
    }

    func testGivingAThingToSomeoneAndTakingItBack() {
        let app = launch("-TownPage", "today")
        let row = app.buttons["Move Renew the passport"]
        XCTAssertTrue(row.waitForExistence(timeout: 10)); row.tap()
        app.buttons["Who does it"].tap()
        app.buttons["Iris"].tap()
        XCTAssertTrue(app.staticTexts["Iris will do it: Renew the passport"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["To do, 3"].waitForExistence(timeout: 5))                 // off your list,
        XCTAssertTrue(app.staticTexts["With other people, 2"].waitForExistence(timeout: 5))    // still in sight
        app.buttons["Undo"].tap()
        // Back on your list. (Mia's own item stays under "With other people".)
        XCTAssertTrue(app.staticTexts["To do, 4"].waitForExistence(timeout: 5))
    }

    func testTalkingThroughTheDaySavingAndTakingItBack() {
        let app = launch("-TownPage", "today")
        let open = app.buttons["Talk through the day"]
        XCTAssertTrue(open.waitForExistence(timeout: 10)); open.tap()
        let state = app.staticTexts["live.state"]
        XCTAssertTrue(state.waitForExistence(timeout: 5)); XCTAssertEqual(state.label, "As planned now")
        let box = app.descendants(matching: .any)["Say or type anything"].firstMatch
        box.tap(); box.typeText("An hour of guitar")
        app.buttons["Send"].tap()
        XCTAssertTrue(app.buttons["Save the day"].waitForExistence(timeout: 5))
        XCTAssertEqual(state.label, "Not saved yet")
        XCTAssertTrue(app.descendants(matching: .any)["live.Guitar"].firstMatch.waitForExistence(timeout: 5))
        app.buttons["Save the day"].tap()
        XCTAssertTrue(app.staticTexts.matching(identifier: "live.state").matching(NSPredicate(format: "label == 'Saved'")).firstMatch.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Save the day"].exists)
        app.buttons["Undo"].tap()
        XCTAssertTrue(app.buttons["Next day"].waitForExistence(timeout: 5))
        app.buttons["Today page"].tap()
        XCTAssertTrue(open.waitForExistence(timeout: 5))
    }

    func testWhatYouHandOverIsInLater() {
        let app = launch("-TownPage", "today")
        let row = app.buttons["Move Renew the passport"]
        XCTAssertTrue(row.waitForExistence(timeout: 10)); row.tap()
        app.buttons["Who does it"].tap(); app.buttons["Iris"].tap()
        app.buttons["Later"].firstMatch.tap()
        let find = app.textFields["Find something"]
        XCTAssertTrue(find.waitForExistence(timeout: 5)); find.tap(); find.typeText("passport")
        XCTAssertTrue(app.staticTexts["With other people"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Move Renew the passport"].exists)
    }

    func testRenamingABuildingAndTurningOneOff() {
        let app = launch("-TownPage", "town")
        XCTAssertTrue(app.buttons["Change your map"].waitForExistence(timeout: 10)); app.buttons["Change your map"].tap()
        app.collectionViews.staticTexts["School"].firstMatch.tap()
        app.buttons["Studio"].tap()
        app.navigationBars.buttons.element(boundBy: 0).tap()
        app.collectionViews.staticTexts["Health, exercise & nutrition"].firstMatch.tap()
        let on = app.switches["On your map"].firstMatch
        XCTAssertTrue(on.waitForExistence(timeout: 5)); on.switches.firstMatch.exists ? on.switches.firstMatch.tap() : on.tap()
        app.navigationBars.buttons.element(boundBy: 0).tap()
        app.buttons["Done"].tap()
        XCTAssertTrue(app.buttons["Studio"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["School"].exists); XCTAssertFalse(app.buttons["Health, exercise & nutrition"].exists)
    }

    func testTheWelcomeLightsARoom() {
        let app = launch("-TownPage", "town", "-TownWelcome", "2")
        let first = app.textFields.firstMatch.exists ? app.textFields.firstMatch : app.textViews.firstMatch
        XCTAssertTrue(app.buttons["Open my town"].waitForExistence(timeout: 10)); first.tap(); first.typeText("Water the ferns\n")
        app.swipeUp()
        let porch = app.buttons["Kitchen"].firstMatch
        for _ in 0..<5 where !porch.isHittable { app.swipeUp() }
        porch.tap(); app.buttons["Open my town"].tap()
        XCTAssertTrue(app.staticTexts["Water the ferns"].waitForExistence(timeout: 5))
    }
}
