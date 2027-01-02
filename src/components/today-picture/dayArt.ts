// Scott's own drawings for the things his family does most (2027-01-02).
// Everything else uses activityIcon.ts.
export const DAY_ART: Record<string, string> = {
  camp: '<ellipse cx="26" cy="34" rx="25" ry="2.3" fill="#dfbc78"/><circle cx="37" cy="10" r="7" fill="#f8b24f"/><path fill="#23645b" d="M6 3 0 18h3L0 27h13l-3-9h3ZM46 10l-5 11h2l-4 9h14l-4-9h2Z"/><path fill="#c67336" d="m19 9 12-1 13 23-16 2z"/><path fill="#f29c4c" d="M19 7 4 33h30Z"/><path fill="#214a48" d="M19 16 10 33h16Z"/><path fill="#ffe7a2" d="M19 16v17h7Z"/><path stroke="#6b4d3c" stroke-linecap="round" stroke-width="1.5" d="m17 4 17 29M21 4 4 33"/>',
  jax: '<ellipse fill="#142738" cx="27" cy="34" rx="21" ry="2.5"/><path fill="#eab46c" d="M10 21q-1-7 7-5 4-7 8 0 7-6 9 0 7-1 7 5"/><path fill="#9cc7c1" d="M10 19h31l5 13H5Z"/><path stroke="#5b949e" stroke-width="3.4" stroke-linecap="round" d="M6 32h39M9 19h33"/><g fill="#234852"><path d="M22 28q4-8 8 0 1 3-4 2-5 1-4-2"/><circle cx="21" cy="25" r="1.5"/><circle cx="24" cy="23" r="1.5"/><circle cx="28" cy="23" r="1.5"/><circle cx="31" cy="25" r="1.5"/></g><path fill="#ffdd97" d="M12 0q0 7 6 7-6 0-6 7 0-7-6-7 6 0 6-7M36 4l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/>',
  tidy: '<g transform="rotate(37 26 19)"><rect x="24" y="-4" width="4" height="26" rx="2" fill="#d88949"/><path d="M20 17h12l5 16q-10 4-22 0Z" fill="#ffce77"/><rect x="19" y="17" width="14" height="5" rx="2" fill="#ea8c5c"/><path stroke="#d99242" stroke-width="1.5" d="m21 34 2-8m3 9v-8m6 7-2-7"/></g><path fill="#ffde83" d="M10 2q0 7 6 7-6 0-6 7 0-7-6-7 6 0 6-7M38 19q0 6 6 6-6 0-6 6 0-6-6-6 6 0 6-6M45 12l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/>',
  bed: '<path fill="#ffda86" d="M29 2a15 15 0 1 0 12 21A16 16 0 0 1 29 2Z"/><path fill="#fbf3c7" d="M39 2q0 6 5 6-5 0-5 6 0-6-5-6 5 0 5-6M7 12l1 3 3 1-3 1-1 3-1-3-3-1 3-1ZM45 13l.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9Z"/><path fill="#aaaad9" d="M22 34a5 5 0 0 1 4-7 7 7 0 0 1 13 1q8-1 7 6Z"/>',
  walk: '<circle cx="28" cy="13" r="9" fill="#ffda8b"/><path fill="#8ebfc2" d="M1 31 18 8l14 18 6-12 13 17Z"/><path fill="#f8f3df" d="M11 17l7-9 7 9-5-2-2 3-3-3Z"/><path fill="#468378" d="M2 30q15-11 29-5t20 1v9H2Z"/><path fill="#a3d39d" d="M6 8 0 19h3l-3 8h3l-3 6h14l-4-6h3l-4-8h3ZM45 6l-7 13h3l-5 8h4l-5 6h17l-4-6h4l-5-8h4Z"/><path fill="#f5ce8f" d="M25 24q13 0 3 5t6 6H20q-3-3 5-6t0-5"/>',
}

const WORDS: readonly [RegExp, string][] = [
  [/\b(camp|camping)\b/i, 'camp'],
  [/\bjax\b|\b(feed|dog|cat|puppy)\b.*\b(breakfast|dinner|food)\b|\bfeed the (dog|cat|puppy)\b/i, 'jax'],
  [/\b(tidy|clean|straighten)\w*\b/i, 'tidy'],
  [/\b(to bed|bed|bedtime|lights out|sleep|upstairs)\b/i, 'bed'],
  [/\b(walk|hike|outing)\b/i, 'walk'],
]
/** The drawing for a title, or nothing. */
export const dayArt = (title: string): string | undefined => { const k = WORDS.find(([w]) => w.test(title))?.[1]; return k && DAY_ART[k] }
