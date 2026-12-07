// DIRECT MODE: a client with no change card (the iPhone app's + sheet,
// 2026-12-07). The card is applied by the web app's own writers, so a phone
// shown one could never save it. With `cards: false` the card, suggestion and
// pointing tools are not offered and the agent writes what it is told with
// the ordinary write tools, through the same RLS-scoped client. Absent or
// anything else: nothing here applies. Never on the wall or in onboarding,
// whose writes must wait for the card.

/** Tools whose result only a web page can show or save. */
export const CARD_TOOLS: ReadonlySet<string> = new Set([
  'symphony_propose_changes',
  'symphony_propose_choice_changes',
  'symphony_propose_plan_items',
  'symphony_point',
  'symphony_show_on_page',
])

/** Did this client say it has no change card? Only for a plain turn: no surface, no guided step. */
export function isDirect(cards: unknown, surface: string | null, guided: boolean): boolean {
  return cards === false && surface === null && !guided
}

export function toolsForDirect<T extends { name?: string }>(tools: readonly T[], direct: boolean): readonly T[] {
  return direct ? tools.filter((t) => !t.name || !CARD_TOOLS.has(t.name)) : tools
}

export const DIRECT_PROMPT_SECTION = `In the iPhone app (this conversation). These rules override everything above about the change card, drafts, suggestions, Save and symphony_propose_changes.
- There is no change card, draft or Save button here. Never mention one.
- New things the person tells you are saved straight away with the write tools, one call for each, however many they say at once. Do not ask first. A thing with no day named goes in the Inbox with no date; never guess a day.
- If a new appointment cannot go on a calendar (none connected, or the calendar refuses it), save it at once with symphony_create_task on the same day and time, and say it is saved as a task for that time, not on the calendar. Do not leave it unsaved to ask, and do not put it on a different person's or the family's calendar unless told to.
- Before adding something that sounds like an open task they already have, look it up (symphony_list_tasks) and change that one instead.
- One clear change to one existing item: do it. Changing, completing or moving MORE THAN ONE existing item, changing a routine, or deleting anything: first say in one sentence exactly what you would change, ask, and wait for a yes in this conversation.
- Never invent tasks, goals, days or people the person did not say.
- Comparing choices and planning a whole month, season or year are done in the web app: say so if asked, and offer to save a note or task.
- Answer in one or two short sentences: what was saved and where it went ("Dentist is on Thursday at 3. Two more are in your Inbox."). No lists unless they ask for one. If something did not save, name it.`

/** What direct mode adds to the system prompt: nothing on any other turn. */
export function directSection(direct: boolean): string {
  return direct ? `\n\n${DIRECT_PROMPT_SECTION}` : ''
}
