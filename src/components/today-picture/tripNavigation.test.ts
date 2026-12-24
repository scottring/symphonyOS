import { expect, it } from 'vitest'
import type { List } from '@/types/list'
import { nycTrip } from './nycTrip'
import { packingNavigation } from './tripNavigation'

const trip = { id:'trip', category:'travel', visibility:'family', title:nycTrip.packingTitle, createdAt:new Date('2026-12-15') } as List
const other = { ...trip, id:'other', title:'TEST New York packing', createdAt:new Date('2026-12-24') }
const params = new URLSearchParams('view=alongside&trip=nyc')
it('opens the same trip from old links and the current shortcut', () => {
  const nav = packingNavigation([other,trip],params,Date.parse('2026-12-24'))
  expect(nav.shortcut).toBe(trip)
  expect(nav.selected).toBe(trip)
  expect(packingNavigation([trip],new URLSearchParams('packList=trip')).selected).toBe(trip)
})
it('retires the shortcut after return while keeping bookmarks and respecting hidden lists', () => {
  const nav = packingNavigation([trip],params,Date.parse('2026-12-28T05:00:00Z'))
  expect(nav.shortcut).toBeUndefined()
  expect(nav.selected).toBe(trip)
  expect(packingNavigation([other,{...trip,hiddenFrom:['me']}],params).selected).toBeUndefined()
})
