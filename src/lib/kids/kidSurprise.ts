// Something new on the kids' tablets each day (Scott, 2026-12-23), so the
// list stays interesting while the steps stay where a kid expects them: a
// theme for the day (a critter that rides the progress bar, its own confetti
// and cheers) and a joke that opens only when the whole list is done. Each
// kid gets a different one, so they have a joke to swap. PURE: picked from
// the date, nothing is stored.

import type { KidRoutineKind } from './kidPanelModel'

export interface KidTheme { name: string; critter: string; bits: string[]; cheers: string[] }
export interface KidJoke { ask: string; answer: string }

export const KID_THEMES: KidTheme[] = [
  { name: 'space', critter: '🚀', bits: ['⭐', '🪐', '🌙'], cheers: ['Blast off!', 'Out of this world!'] },
  { name: 'ocean', critter: '🐙', bits: ['🐟', '🐚', '🌊'], cheers: ['Splash!', 'Making waves!'] },
  { name: 'dinosaurs', critter: '🦖', bits: ['🥚', '🌿', '🌋'], cheers: ['Roar!', 'Dino-mite!'] },
  { name: 'race day', critter: '🏎️', bits: ['🏁', '🏆', '⚡'], cheers: ['Vroom!', 'Full speed!'] },
  { name: 'jungle', critter: '🐒', bits: ['🍌', '🌴', '🦜'], cheers: ['Going bananas!', 'Wild!'] },
  { name: 'snow', critter: '🐧', bits: ['❄️', '⛄', '🧊'], cheers: ['So cool!', 'Ice work!'] },
  { name: 'magic', critter: '🦄', bits: ['🌈', '✨', '🔮'], cheers: ['Magic!', 'Ta-da!'] },
  { name: 'snacks', critter: '🍕', bits: ['🍩', '🍿', '🍓'], cheers: ['Delicious!', 'Extra cheesy!'] },
  { name: 'bugs', critter: '🐝', bits: ['🌼', '🍯', '🐞'], cheers: ['Bee-utiful!', 'Buzz buzz!'] },
  { name: 'robots', critter: '🤖', bits: ['⚙️', '🔋', '💡'], cheers: ['Beep boop!', 'Powered up!'] },
]

/** 32 of them: three lists a day step through every one before a repeat. */
export const KID_JOKES: KidJoke[] = [
  { ask: 'What do you call a sleeping dinosaur?', answer: 'A dino-snore!' },
  { ask: 'Why did the bicycle fall over?', answer: 'It was two-tired!' },
  { ask: 'What do you call cheese that isn’t yours?', answer: 'Nacho cheese!' },
  { ask: 'Why can’t you give Elsa a balloon?', answer: 'She’ll let it go!' },
  { ask: 'What do you call a bear with no teeth?', answer: 'A gummy bear!' },
  { ask: 'How do you make an octopus laugh?', answer: 'With ten-tickles!' },
  { ask: 'Why did the banana go to the doctor?', answer: 'It wasn’t peeling well!' },
  { ask: 'What do you call a fish with no eyes?', answer: 'A fsh!' },
  { ask: 'Why was the math book sad?', answer: 'It had too many problems!' },
  { ask: 'What do snowmen eat for breakfast?', answer: 'Frosted Flakes!' },
  { ask: 'How does the moon cut its hair?', answer: 'Eclipse it!' },
  { ask: 'What’s a cat’s favorite color?', answer: 'Purr-ple!' },
  { ask: 'Why do bees have sticky hair?', answer: 'They use honeycombs!' },
  { ask: 'What do you call a dog that does magic?', answer: 'A labracadabrador!' },
  { ask: 'Why did the cookie go to the nurse?', answer: 'It felt crummy!' },
  { ask: 'What kind of tree fits in your hand?', answer: 'A palm tree!' },
  { ask: 'How do you throw a party in space?', answer: 'You planet!' },
  { ask: 'What has ears but can’t hear?', answer: 'A cornfield!' },
  { ask: 'Why did the teddy bear skip dessert?', answer: 'It was stuffed!' },
  { ask: 'What do you get when a cow is on a trampoline?', answer: 'A milkshake!' },
  { ask: 'What gets wetter the more it dries?', answer: 'A towel!' },
  { ask: 'Why are fish so smart?', answer: 'They live in schools!' },
  { ask: 'What did one wall say to the other?', answer: 'Meet you at the corner!' },
  { ask: 'What’s a robot’s favorite snack?', answer: 'Computer chips!' },
  { ask: 'Why didn’t the skeleton go to the dance?', answer: 'It had no body to go with!' },
  { ask: 'What do you call a pig that knows karate?', answer: 'A pork chop!' },
  { ask: 'What did zero say to eight?', answer: 'Nice belt!' },
  { ask: 'Why did the scarecrow win a prize?', answer: 'It was outstanding in its field!' },
  { ask: 'What kind of shoes do frogs wear?', answer: 'Open-toad!' },
  { ask: 'What goes up but never comes down?', answer: 'Your age!' },
  { ask: 'What do you call a dinosaur with a big vocabulary?', answer: 'A thesaurus!' },
  { ask: 'Why do hummingbirds hum?', answer: 'They forgot the words!' },
]

const KIND_AT: Record<KidRoutineKind, number> = { wake: 0, sleep: 1, check: 2 }

/** Days since a fixed one, by the local calendar. */
const dayNumber = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)
const seedOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7)

export function themeFor(memberId: string, now: Date): KidTheme {
  return KID_THEMES[(dayNumber(now) + seedOf(memberId)) % KID_THEMES.length]
}

export function jokeFor(memberId: string, now: Date, kind: KidRoutineKind): KidJoke {
  return KID_JOKES[(dayNumber(now) * 3 + KIND_AT[kind] + seedOf(memberId)) % KID_JOKES.length]
}
