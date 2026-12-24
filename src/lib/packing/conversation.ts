import { sameText, type PackingRow } from './rows'

/** What a typed or spoken line asks for. Anything that is not plainly an
 *  instruction or the name of a thing is `ask`: a sentence is never saved as
 *  an item. */
export type Heard =
  | { kind: 'add' | 'remove' | 'check' | 'uncheck'; who: string; items: string[] }
  | { kind: 'ask'; ideas: string[] }

const QUESTION = /\?\s*$|^(?:what|how|can|could|should|do|does|did|are|is|which|why|when|where|who|will|would|tell|give|move|assign|hand)\b/i
const ADD = /^(?:please\s+)?(?:add|bring|pack|take|include|remember|(?:we|i)(?:’ll|'ll| will)?\s+(?:also\s+)?need(?!\s+to\b))\s+/i
const REMOVE = /^(?:please\s+)?(?:remove|delete|drop|forget|skip|we (?:don't|don’t|do not) need)\s+/i
const CHECK = /^(?:please\s+)?(?:check off|tick(?: off)?|(?:we|i)(?:’ve|'ve| have)? packed|packed)\s+/i
const UNCHECK = /^(?:please\s+)?(?:uncheck|untick|unpack)\s+/i
const SENTENCE = /\b(?:is|are|was|were|am|be|isn.?t|aren.?t|we|i|he|she|they|it|has|have|had|got|packed|staying|stays|coming|going|leaving|left|forgot|lost|broke|broken|need|needs|will|won.?t|don.?t|doesn.?t|can.?t|should|could|would|actually|already|instead|maybe|both|not|no|never|yes|yeah|ok|okay|thanks|thank|hello|hi)\b|i.m\b|we.re\b|[!;:]/i
const MAX_WORDS = 7

const split = (text: string) =>
  text.split(/,\s*(?:and\s+)?|\s+and\s+/i).map((s) => s.trim().replace(/^(?:the|a|an|some|his|her|their|my|our)\s+/i, '')).filter(Boolean)

const IDEAS: [RegExp, string[]][] = [
  [/\b(?:broadway|theat(?:re|er)|a show)\b/i, ['Outfit for the show']],
  [/\b(?:long walks?|walking a lot|lots of walking|walk a lot)\b/i, ['Extra socks', 'Comfortable walking shoes']],
  [/\b(?:swimming|pool|swim)\b/i, ['Swimsuit', 'Goggles']],
  [/\b(?:ice skating|skating)\b/i, ['Thick socks', 'Gloves']],
]

function ideasFor(line: string) {
  if (/\b(?:no|not|skip|never|won.t|don.t)\b/i.test(line)) return []
  return IDEAS.filter(([about]) => about.test(line)).flatMap(([, things]) => things)
}

export function hear(line: string, names: string[], selected: string): Heard {
  const whole = line.trim()
  const ask: Heard = { kind: 'ask', ideas: ideasFor(whole) }
  if (!whole || QUESTION.test(whole)) return ask
  let text = whole.replace(/[.!]+$/, '')
  let who = selected
  let told = false

  for (const name of names) {
    const lead = text.slice(0, name.length + 1)
    if (sameText(lead, name) && /\s$/.test(lead)) {
      // "Sam will bring the hats" gives Sam the hats. "Sam is staying home" does not.
      const rest = text.slice(name.length).trim()
      const taking = /^(?:(?:will|can|should|needs? to|is)\s+)?(?:brings?|packs?|takes?|packing|bringing|taking|needs?(?!\s+to\b))\s+/i.exec(rest)
      if (!taking) return ask
      who = name
      told = true
      text = rest.slice(taking[0].length)
      break
    }
    if (text.toLowerCase().endsWith(' for ' + name.toLowerCase())) {
      who = name
      text = text.slice(0, -name.length - 5).trim()
      break
    }
  }

  let kind: 'add' | 'remove' | 'check' | 'uncheck' = 'add'
  for (const [asks, verb] of [['remove', REMOVE], ['uncheck', UNCHECK], ['check', CHECK], ['add', ADD]] as const) {
    if (verb.test(text)) {
      kind = asks
      told = true
      text = text.replace(verb, '')
      break
    }
  }
  // A quantity correction needs the preceding conversation, even if it is short.
  if (!told && /^(?:just|only|instead|make that|one less|one more|same as)\b|\b(?:per|each|between us)\b/i.test(text)) return ask
  const items = split(text)
  const thing = (s: string) => s.split(/\s+/).length <= MAX_WORDS && !SENTENCE.test(s)
  if (!items.length || !items.every(thing)) return ask
  // A bare activity ("Broadway show") is a plan, not something to pack.
  if (!told && ask.ideas.length) return ask
  return { kind, who, items }
}

/** Rows a spoken name means: the exact item, else every item containing it. */
export function matching(rows: PackingRow[], items: string[], who: string) {
  const mine = rows.filter((r) => !who || r.who === who)
  const exact = mine.filter((r) => items.some((i) => sameText(i, r.item)))
  return exact.length ? exact : mine.filter((r) => items.some((i) => r.item.toLowerCase().includes(i.toLowerCase())))
}
