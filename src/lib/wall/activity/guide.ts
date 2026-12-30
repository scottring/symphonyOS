// Shared screen content only. A place specifies one shelf or one drawer.
// Private notes, questions and authentication information never enter a map.
export interface Place {
  zone: string
  bank: string
  slot: string
  items: string
  aliases: string
  status: 'Agreed' | 'Try this' | 'In place' | 'Decide' | 'Later' | 'Move' | 'Out'
}
const fields = ['zone', 'bank', 'slot', 'items', 'aliases', 'status']
const states = ['Agreed', 'Try this', 'In place', 'Decide', 'Later', 'Move', 'Out']
export function parseGuide(raw: unknown): Place[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > 160) return null
  for (const r of raw) {
    if (!r || typeof r !== 'object' || Object.keys(r).length !== fields.length ||
        !fields.every(k => Object.hasOwn(r,k) && typeof r[k] === 'string' && r[k].length <= 280 && (k === 'aliases' || r[k].trim())) ||
        !states.includes(r.status)) return null
  }
  return raw
}

const ignore = new Set('i my we our it do does did should are is a an what which where the this that to on of need get find put keep goes go back away live belong can you me how stuff things please for there these in at with us show store stored stash have want looking look tell like home take and from return your them putaway could would supposed belong belongs live lives'.split(' '))
function tokens(input: string) {
  return [...new Set(input.toLowerCase().replace(/['’]s\b/g,'').replace(/pull[- ]?outs?/g,'pullout')
    .replace(/\b(?:no|number) (\d)/g,'$1')
    .replace(/\b(?:1st|first)\b/g,'1')
    .replace(/\b(?:second|2nd)\b/g,'2').replace(/\b(?:third|3rd)\b/g,'3')
    .replace(/\b(?:fourth|4th)\b/g,'4').split(/[^a-z0-9]+/).filter(w=>w && !ignore.has(w))
    .map(w=>w.replace(/(ss|ch|sh|x)es$/,'$1').replace(/ies$/,'y').replace(/([^s])s$/,'$1')))]
}
export function lookup(rows: Place[], question: string) {
  const words = tokens(question.replace(/\b(?:putting|placing|storing)\b/gi,''))
  if (!words.length) return []
  const hits = rows.map(row=>{
    const items = tokens(row.items+' '+row.aliases)
    const labels = tokens([row.zone,row.bank,row.slot].join(' '))
    let score = 0
    for (const word of words) {
      const weight = items.includes(word) ? 4 : labels.includes(word) ? 3 :
        word.length >= 4 && [...items,...labels].some(s=>s.startsWith(word)) ? 1 : 0
      if (!weight) return {row,score:0}
      score += weight
    }
    return {row,score}
  }).filter(x=>x.score).sort((a,b)=>b.score-a.score)
  return hits.map(x=>x.row)
}

export type Board = { dinner: string; now: string; next: string }
export function boardAnswer(q: string, board: Board) {
  const phrase = q.toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9 ]/g,'').trim().replace(/\s+/g,' ')
  if (/^(?:dinner|supper|(?:whats|what is|what are we (?:having|eating))(?: for)? (?:dinner|supper|tonight))(?: tonight| today)?$/.test(phrase)) return board.dinner || 'There’s no dinner on the wall yet.'
  if (/^(?:whats |what is |what comes |what do we do )?next( up)?$/.test(phrase)) return board.next || 'No next activity is showing.'
  if (/^(?:now|what now|whats happening|whats on|what are we doing|whats up)(?: right now| now)?$/.test(phrase)) return board.now
  return ''
}
