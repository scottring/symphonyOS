import type { List } from '@/types/list'
import { isFamilyPackingList } from '@/lib/packing/rows'
import { nycTrip } from './nycTrip'

export const travelDayPath = '/today?trip=nyc'

export function travelShortcutActive(now: number) {
  return now >= Date.parse('2026-12-10T00:00:00-05:00') &&
    now < Date.parse('2026-12-28T00:00:00-05:00')
}

export function packingNavigation(lists: List[], params: URLSearchParams, now = Date.now()) {
  const available = lists.filter(isFamilyPackingList)
    .sort((a,b) => b.createdAt.getTime() - a.createdAt.getTime())
  const nyc = available.find(list => list.title === nycTrip.packingTitle)
  const shortcut = travelShortcutActive(now) && nyc ? nyc : available.find(list =>
    list.title !== nycTrip.packingTitle && !/^test\b/i.test(list.title) &&
    now - list.createdAt.getTime() < 14 * 86400000)
  const id = params.get('packList')
  const selected = id ? available.find(list => list.id === id) :
    params.get('trip') === 'nyc' ? nyc : undefined
  return { selected, shortcut, nyc, available }
}
