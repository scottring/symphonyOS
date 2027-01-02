// The little drawing beside each thing on the timeline: what is being done,
// not the room it happens in, so no two kinds of thing look alike (Scott,
// 2027-01-01: "the icons are very repetitive"). Only a picture.

export interface ActivityIcon { icon: string; tint: string }

const RED = '#f8d9d6', ORANGE = '#fbe2cb', YELLOW = '#f9ebbd', GREEN = '#d8ead5', TEAL = '#d0e8e6', BLUE = '#d3e6f5', VIOLET = '#e0dcf4', PINK = '#f6daea', GRAY = '#e3e6e6'
type Row = readonly [words: RegExp, icon: string, tint: string]

/** Words that name one thing. The first one said wins ("Shower, then
 *  tidy"); at the same word, the earlier row does. */
const PLAIN: readonly Row[] = [
  [/\bboxing\b/i, '🥊', RED],
  [/\b(ice |public )*skat(e|es|ing)\b|\bice rink\b/i, '⛸️', BLUE],
  [/\bvs\b/i, '🏆', YELLOW],
  [/\bhockey\b/i, '🏒', BLUE],
  [/\bsoccer\b|\bshin guards\b/i, '⚽', GREEN],
  [/\b(basketball|hoops)\b/i, '🏀', ORANGE],
  [/\bbaseball\b/i, '⚾', GREEN],
  [/\bswim\w*|\bpool\b/i, '🏊', BLUE],
  [/\byoga\b|\bstretch(es|ing)?\b/i, '🧘', VIOLET],
  [/\b(gym|workout|work out|strength|exercis\w*|pt|physical therapy)\b/i, '🏋️', RED],
  [/\b(run|running|jog)\b/i, '🏃', ORANGE],
  [/\b(sled\w*|snow\w*|ski\w*)\b/i, '🛷', BLUE],
  [/\b(play(ing)? )?(outside|outdoors)\b|\bbikes?\b|\bbike ride\b|\bscooters?\b/i, '🚲', GREEN],
  [/\bplayground\b/i, '🛝', YELLOW],
  [/\bfeed the fish\b/i, '🐟', BLUE],
  [/\bfeed\b|\bwalk (the |our )?dog\b|\b(cat|dog|puppy|kitten|vet)\b/i, '🐾', ORANGE],
  [/\b(walk|walking|hike|hiking|outing)\b/i, '🥾', GREEN],
  [/\b(park|arboretum|garden\w*)\b/i, '🌳', GREEN],
  [/\bbeach\b/i, '🏖️', YELLOW],
  [/\b(zoo|aquarium)\b/i, '🦒', YELLOW],
  [/\bmuseum\b/i, '🏛️', GRAY],
  [/\b(house)?plants\b/i, '🪴', GREEN],
  [/\bbreakfast\b|\bbrunch\b/i, '🥞', YELLOW],
  [/\blunch(es)?\b/i, '🥪', GREEN],
  [/\b(dinner|supper)\b/i, '🍝', RED],
  [/\bsnacks?\b/i, '🍎', RED],
  [/\b(grocer\w*|supermarket|food shopping)\b/i, '🛒', GREEN],
  [/\bbak(e|ing)\b/i, '🧁', PINK],
  [/\b(cook\w*|soup|meal\w*|food)\b/i, '🍲', ORANGE],
  [/\b(restaurant|reservation)\b/i, '🍽️', GRAY],
  [/\bpizza\b/i, '🍕', ORANGE],
  [/\bcoffee\b/i, '☕', ORANGE],
  [/\bwater bottles?\b|\bdrink water\b/i, '💧', BLUE],
  [/\b(dishes|dishwasher)\b|\bset the table\b|\bclear the table\b/i, '🧽', YELLOW],
  [/\blaundry\b|\bhamper\b|\b(wash|fold) clothes\b/i, '🧺', TEAL],
  [/\b(dressed|clothes|shoes|underwear)\b/i, '👕', BLUE],
  [/\b(dentist|orthodontist)\b/i, '🦷', TEAL],
  [/\b(teeth|tooth)\b/i, '🪥', TEAL],
  [/\b(shower|showers)\b/i, '🚿', BLUE],
  [/\bbath\b/i, '🛁', BLUE],
  [/\b(hair\w*|salon)\b/i, '💇', PINK],
  [/\bnails\b/i, '💅', PINK],
  [/\b(medicine|meds|dose|prescription|pharmacy|refill|vitamins?)\b/i, '💊', RED],
  [/\b(injection|vaccine|flu shot)\b/i, '💉', TEAL],
  [/\b(doctor|dr|clinic|hospital|neurology|mri|acupuncture|checkup|check-up|therap(y|ist)|ultrasound)\b/i, '🩺', TEAL],
  [/\b(wake|waking|wake-up)\b/i, '🌅', ORANGE],
  [/\b(bed|bedtime|sleep|nap|lights out)\b/i, '🛏️', VIOLET],
  [/\b(pajamas|pjs)\b/i, '🌙', VIOLET],
  [/\b(screens?|tv|youtube)\b/i, '📺', VIOLET],
  [/\b(movies?|film)\b/i, '🍿', RED],
  [/\b(video games?|minecraft|roblox|ipad|tablet)\b/i, '🎮', VIOLET],
  [/\b(a|the) show\b|\b(showcase|theater|theatre|concert|recital)\b/i, '🎭', PINK],
  [/\b(lego\w*|build\w*)\b/i, '🔨', ORANGE],
  [/\b(draw\w*|paint\w*|art|crafts?|color(ing)?)\b/i, '🎨', PINK],
  [/\b(guitar|band)\b/i, '🎸', RED],
  [/\b(piano|keyboard)\b/i, '🎹', GRAY],
  [/\b(music|songs?|sing\w*|choir)\b/i, '🎵', VIOLET],
  [/\b(math|arithmetic)\b/i, '🧮', ORANGE],
  [/\b(reads?|reading|story|stories)\b|(?<!^)\bbooks?\b/i, '📖', TEAL],
  [/\blibrary\b/i, '📚', TEAL],
  [/\b(homework|study|worksheets?|spelling)\b/i, '✏️', YELLOW],
  [/\b(write|writing|draft|essay|journal|note)\b/i, '📝', YELLOW],
  [/\b(pick ?up|drop ?off|school|ffg)\b/i, '🚌', YELLOW],
  [/\b(camp|backpacks?|book ?bags?)\b/i, '🎒', GREEN],
  [/\b(flight|fly|airport)\b/i, '✈️', BLUE],
  [/\b(train|amtrak)\b/i, '🚆', BLUE],
  [/\b(pack|packed|packing|suitcases?)\b/i, '🧳', ORANGE],
  [/\bhotel\b/i, '🏨', GRAY],
  [/\b(car|drive|driving|oil change)\b/i, '🚗', RED],
  [/\b(meeting|standup|interview)\b/i, '👥', VIOLET],
  [/\b(call|phone|facetime)\b/i, '📞', VIOLET],
  [/\b(zoom|teams call|video call|webinar)\b/i, '💻', GRAY],
  [/\b(emails?|e-mail|mail|reply)\b/i, '✉️', BLUE],
  [/\b(report|paperwork|forms?|invoice|contract|tax(es)?)\b/i, '📄', GRAY],
  [/\b(bills?|budget|financ\w*|venmo|pay|payment|due|mortgage|bank|cash)\b/i, '💵', GREEN],
  [/\b(packages?|usps|ups|return)\b/i, '📦', ORANGE],
  [/\b(recycling|bins?|trash|garbage)\b/i, '♻️', GREEN],
  [/\b(pee|poop|potty|toilet)\b/i, '🚽', GRAY],
  [/\b(tidy|clean|cleaning|vacuum|straighten)\b/i, '🧹', YELLOW],
  [/\b(fix|repair|install|renovat\w*|contractor|plumber|electrician)\b/i, '🔧', GRAY],
  [/\b(puzzles?|free play)\b/i, '🧩', PINK],
  [/\b(board games?|cards|games?)\b/i, '🎲', RED],
  [/\b(birthdays?|bday|anniversary)\b/i, '🎂', PINK],
  [/\b(christmas|xmas)\b/i, '🎄', GREEN],
  [/\bnew year\S* (day|eve)\b/i, '🎆', VIOLET],
  [/\bthanksgiving\b/i, '🦃', ORANGE],
  [/\b(party|parties|parade)\b/i, '🎉', PINK],
  [/\b(quiet|calm|rest|relax|break|free time)\b/i, '🛋️', ORANGE],
]
/** Words that only help when nothing above was said. */
const LOOSE: readonly Row[] = [
  [/\b(play ?dates?|friends?|play (at|with)|visit|grandma|grandpa|grampappa)\b|\bgo to \S+[’']s\b/i, '👋', YELLOW],
  [/\b(shop|shopping|store|buy|order|errands?)\b/i, '🛍️', PINK],
  [/\bplay(ing|time)?\b/i, '🧸', ORANGE],
  [/\bappointment\b/i, '🩺', TEAL],
  [/\b(practice|class|lessons?|training)\b/i, '🎯', RED],
  [/\b(kitchen)\b/i, '🍳', YELLOW],
  [/\b(home|porch|house)\b/i, '🏡', GREEN],
  [/\b(talk|discuss|plan|planning)\b/i, '💬', BLUE],
]
const OTHER: ActivityIcon = { icon: '📌', tint: GRAY }

const firstSaid = (rows: readonly Row[], title: string): ActivityIcon | undefined => {
  let best: { at: number; row: Row } | undefined
  for (const row of rows) {
    const at = title.search(row[0])
    if (at >= 0 && (!best || at < best.at)) best = { at, row }
  }
  return best && { icon: best.row[1], tint: best.row[2] }
}

export function activityIcon(title: string): ActivityIcon {
  // "My choice, no screens" is not screen time.
  title = title.replace(/,?\s*\bno screens?\b/i, '')
  return firstSaid(PLAIN, title) ?? firstSaid(LOOSE, title) ?? OTHER
}
