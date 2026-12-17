// Pages are read with year, season and month lists in mind; Symphony keeps
// Today, Week and Later. What a page put on one of those lists is an ordinary
// task in Later.

import type { Analysis, Item } from '../../../supabase/functions/plan-from-paper/lib/plan'

const LISTS = new Set(['year', 'season', 'month'])

function flattenItem(item: Item): Item {
  const kind = item.kind === 'goal' ? 'task' : item.kind
  const relationships = item.relationships.filter((r) => r.target_kind !== 'year_goal' && r.target_kind !== 'period_goal')
  if (!LISTS.has(item.placement.level)) return { ...item, kind, relationships }
  return { ...item, kind, relationships, placement: { level: 'someday', label: 'Later', start: null } }
}

export function flattenAnalysis(a: Analysis): Analysis {
  return { ...a, items: a.items.map(flattenItem) }
}
