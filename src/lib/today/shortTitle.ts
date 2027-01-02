/** The first part of a long title, where a card has room for a few words. The
 *  whole of it is one tap away. */
export function shortTitle(title: string): string {
  if (title.length <= 34) return title
  const at = title.search(/\s*[(;:—–]|,\s/)
  return at >= 12 ? title.slice(0, at).trim() : title
}
