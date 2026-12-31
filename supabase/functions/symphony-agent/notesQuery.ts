// A title typed by the model, for symphony_read_note's near match (liveDay.ts).

/** A plain-words query made safe inside a PostgREST or() filter: its commas,
 *  parentheses, dots, quotes and wildcards are filter syntax, so a natural
 *  question ("Kaleb's school, pickup times") broke the keyword fallback. */
export function noteKeyword(query: string): string {
  return query.replace(/[,().:*%"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
}
