import Foundation

/// The little drawing beside each thing on the timeline: what is being done, not the room it happens in
/// (web twin: `src/lib/today/activityIcon.ts`; the two tables match row for row). Only a picture.
struct ActivityIcon: Equatable {
    let icon: String
    let tint: UInt32

    private typealias Row = (words: NSRegularExpression, icon: ActivityIcon)
    private static func rows(_ raw: [(String, String, UInt32)]) -> [Row] {
        raw.compactMap { re, icon, tint in (try? NSRegularExpression(pattern: re, options: .caseInsensitive)).map { ($0, ActivityIcon(icon: icon, tint: tint)) } }
    }

    /// Words that name one thing. The first one said wins; at the same word, the earlier row does.
    private static let plain = rows([
        (#"\bboxing\b"#, "🥊", 0xF8D9D6),
        (#"\b(ice |public )*skat(e|es|ing)\b|\bice rink\b"#, "⛸️", 0xD3E6F5),
        (#"\bvs\b"#, "🏆", 0xF9EBBD),
        (#"\bhockey\b"#, "🏒", 0xD3E6F5),
        (#"\bsoccer\b|\bshin guards\b"#, "⚽", 0xD8EAD5),
        (#"\b(basketball|hoops)\b"#, "🏀", 0xFBE2CB),
        (#"\bbaseball\b"#, "⚾", 0xD8EAD5),
        (#"\bswim\w*|\bpool\b"#, "🏊", 0xD3E6F5),
        (#"\byoga\b|\bstretch(es|ing)?\b"#, "🧘", 0xE0DCF4),
        (#"\b(gym|workout|work out|strength|exercis\w*|pt|physical therapy)\b"#, "🏋️", 0xF8D9D6),
        (#"\b(run|running|jog)\b"#, "🏃", 0xFBE2CB),
        (#"\b(sled\w*|snow\w*|ski\w*)\b"#, "🛷", 0xD3E6F5),
        (#"\b(play(ing)? )?(outside|outdoors)\b|\bbikes?\b|\bbike ride\b|\bscooters?\b"#, "🚲", 0xD8EAD5),
        (#"\bplayground\b"#, "🛝", 0xF9EBBD),
        (#"\bfeed the fish\b"#, "🐟", 0xD3E6F5),
        (#"\bfeed\b|\bwalk (the |our )?dog\b|\b(cat|dog|puppy|kitten|vet)\b"#, "🐾", 0xFBE2CB),
        (#"\b(walk|walking|hike|hiking|outing)\b"#, "🥾", 0xD8EAD5),
        (#"\b(park|arboretum|garden\w*)\b"#, "🌳", 0xD8EAD5),
        (#"\bbeach\b"#, "🏖️", 0xF9EBBD),
        (#"\b(zoo|aquarium)\b"#, "🦒", 0xF9EBBD),
        (#"\bmuseum\b"#, "🏛️", 0xE3E6E6),
        (#"\b(house)?plants\b"#, "🪴", 0xD8EAD5),
        (#"\bbreakfast\b|\bbrunch\b"#, "🥞", 0xF9EBBD),
        (#"\blunch(es)?\b"#, "🥪", 0xD8EAD5),
        (#"\b(dinner|supper)\b"#, "🍝", 0xF8D9D6),
        (#"\bsnacks?\b"#, "🍎", 0xF8D9D6),
        (#"\b(grocer\w*|supermarket|food shopping)\b"#, "🛒", 0xD8EAD5),
        (#"\bbak(e|ing)\b"#, "🧁", 0xF6DAEA),
        (#"\b(cook\w*|soup|meal\w*|food)\b"#, "🍲", 0xFBE2CB),
        (#"\b(restaurant|reservation)\b"#, "🍽️", 0xE3E6E6),
        (#"\bpizza\b"#, "🍕", 0xFBE2CB),
        (#"\bcoffee\b"#, "☕", 0xFBE2CB),
        (#"\bwater bottles?\b|\bdrink water\b"#, "💧", 0xD3E6F5),
        (#"\b(dishes|dishwasher)\b|\bset the table\b|\bclear the table\b"#, "🧽", 0xF9EBBD),
        (#"\blaundry\b|\bhamper\b|\b(wash|fold) clothes\b"#, "🧺", 0xD0E8E6),
        (#"\b(dressed|clothes|shoes|underwear)\b"#, "👕", 0xD3E6F5),
        (#"\b(dentist|orthodontist)\b"#, "🦷", 0xD0E8E6),
        (#"\b(teeth|tooth)\b"#, "🪥", 0xD0E8E6),
        (#"\b(shower|showers)\b"#, "🚿", 0xD3E6F5),
        (#"\bbath\b"#, "🛁", 0xD3E6F5),
        (#"\b(hair\w*|salon)\b"#, "💇", 0xF6DAEA),
        (#"\bnails\b"#, "💅", 0xF6DAEA),
        (#"\b(medicine|meds|dose|prescription|pharmacy|refill|vitamins?)\b"#, "💊", 0xF8D9D6),
        (#"\b(injection|vaccine|flu shot)\b"#, "💉", 0xD0E8E6),
        (#"\b(doctor|dr|clinic|hospital|neurology|mri|acupuncture|checkup|check-up|therap(y|ist)|ultrasound)\b"#, "🩺", 0xD0E8E6),
        (#"\b(bed|bedtime|sleep|nap|lights out)\b"#, "🛏️", 0xE0DCF4),
        (#"\b(pajamas|pjs)\b"#, "🌙", 0xE0DCF4),
        (#"\b(screens?|tv|youtube)\b"#, "📺", 0xE0DCF4),
        (#"\b(movies?|film)\b"#, "🍿", 0xF8D9D6),
        (#"\b(video games?|minecraft|roblox|ipad|tablet)\b"#, "🎮", 0xE0DCF4),
        (#"\b(a|the) show\b|\b(showcase|theater|theatre|concert|recital)\b"#, "🎭", 0xF6DAEA),
        (#"\b(lego\w*|build\w*)\b"#, "🔨", 0xFBE2CB),
        (#"\b(draw\w*|paint\w*|art|crafts?|color(ing)?)\b"#, "🎨", 0xF6DAEA),
        (#"\b(guitar|band)\b"#, "🎸", 0xF8D9D6),
        (#"\b(piano|keyboard)\b"#, "🎹", 0xE3E6E6),
        (#"\b(music|songs?|sing\w*|choir)\b"#, "🎵", 0xE0DCF4),
        (#"\b(math|arithmetic)\b"#, "🧮", 0xFBE2CB),
        (#"\b(reads?|reading|story|stories)\b|(?<!^)\bbooks?\b"#, "📖", 0xD0E8E6),
        (#"\blibrary\b"#, "📚", 0xD0E8E6),
        (#"\b(homework|study|worksheets?|spelling)\b"#, "✏️", 0xF9EBBD),
        (#"\b(write|writing|draft|essay|journal|note)\b"#, "📝", 0xF9EBBD),
        (#"\b(pick ?up|drop ?off|school|ffg)\b"#, "🚌", 0xF9EBBD),
        (#"\b(camp|backpacks?|book ?bags?)\b"#, "🎒", 0xD8EAD5),
        (#"\b(flight|fly|airport)\b"#, "✈️", 0xD3E6F5),
        (#"\b(train|amtrak)\b"#, "🚆", 0xD3E6F5),
        (#"\b(pack|packed|packing|suitcases?)\b"#, "🧳", 0xFBE2CB),
        (#"\bhotel\b"#, "🏨", 0xE3E6E6),
        (#"\b(car|drive|driving|oil change)\b"#, "🚗", 0xF8D9D6),
        (#"\b(meeting|standup|interview)\b"#, "👥", 0xE0DCF4),
        (#"\b(call|phone|facetime)\b"#, "📞", 0xE0DCF4),
        (#"\b(zoom|teams call|video call|webinar)\b"#, "💻", 0xE3E6E6),
        (#"\b(emails?|e-mail|mail|reply)\b"#, "✉️", 0xD3E6F5),
        (#"\b(report|paperwork|forms?|invoice|contract|tax(es)?)\b"#, "📄", 0xE3E6E6),
        (#"\b(bills?|budget|financ\w*|venmo|pay|payment|due|mortgage|bank|cash)\b"#, "💵", 0xD8EAD5),
        (#"\b(packages?|usps|ups|return)\b"#, "📦", 0xFBE2CB),
        (#"\b(recycling|bins?|trash|garbage)\b"#, "♻️", 0xD8EAD5),
        (#"\b(pee|poop|potty|toilet)\b"#, "🚽", 0xE3E6E6),
        (#"\b(tidy|clean|cleaning|vacuum|straighten)\b"#, "🧹", 0xF9EBBD),
        (#"\b(fix|repair|install|renovat\w*|contractor|plumber|electrician)\b"#, "🔧", 0xE3E6E6),
        (#"\b(puzzles?|free play)\b"#, "🧩", 0xF6DAEA),
        (#"\b(board games?|cards|games?)\b"#, "🎲", 0xF8D9D6),
        (#"\b(birthdays?|bday|anniversary)\b"#, "🎂", 0xF6DAEA),
        (#"\b(christmas|xmas)\b"#, "🎄", 0xD8EAD5),
        (#"\bnew year\S* (day|eve)\b"#, "🎆", 0xE0DCF4),
        (#"\bthanksgiving\b"#, "🦃", 0xFBE2CB),
        (#"\b(party|parties|parade)\b"#, "🎉", 0xF6DAEA),
        (#"\b(quiet|calm|rest|relax|break|free time)\b"#, "🛋️", 0xFBE2CB),
    ])
    /// Words that only help when nothing above was said.
    private static let loose = rows([
        (#"\b(play ?dates?|friends?|play (at|with)|visit|grandma|grandpa|grampappa)\b|\bgo to \S+[’']s\b"#, "👋", 0xF9EBBD),
        (#"\b(shop|shopping|store|buy|order|errands?)\b"#, "🛍️", 0xF6DAEA),
        (#"\bplay(ing|time)?\b"#, "🧸", 0xFBE2CB),
        (#"\bappointment\b"#, "🩺", 0xD0E8E6),
        (#"\b(practice|class|lessons?|training)\b"#, "🎯", 0xF8D9D6),
        (#"\b(kitchen)\b"#, "🍳", 0xF9EBBD),
        (#"\b(home|porch|house)\b"#, "🏡", 0xD8EAD5),
        (#"\b(talk|discuss|plan|planning)\b"#, "💬", 0xD3E6F5),
    ])
    static let other = ActivityIcon(icon: "📌", tint: 0xE3E6E6)

    private static func firstSaid(_ rows: [Row], _ title: String) -> ActivityIcon? {
        var best: (at: Int, icon: ActivityIcon)?
        for row in rows {
            guard let at = row.words.firstMatch(in: title, range: NSRange(title.startIndex..., in: title))?.range.location else { continue }
            if best == nil || at < best!.at { best = (at, row.icon) }
        }
        return best?.icon
    }
    static func of(_ title: String) -> ActivityIcon { firstSaid(plain, title) ?? firstSaid(loose, title) ?? other }
}
