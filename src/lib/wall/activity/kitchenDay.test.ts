import { expect, it } from 'vitest'
import { calendarSlot, kitchenDay } from './kitchenDay'
it('rejects stale, private, malformed and overlapping data while allowing parallel events and clearing', () => {
  const date = '2026-01-02'
  const a = { time: 570, len: 15, name: 'Pack bags' }
  const b = { time: 570, len: 60, name: 'Visitor', calendar: true, parallel: true }
  const plan = { date, revision: 1, items: [a,b] }
  expect(kitchenDay(plan,date)).toEqual(plan)
  expect(kitchenDay(plan,'2026-01-03')).toBeNull()
  expect(kitchenDay({...plan,items:[]},date)?.items).toEqual([])
  for (const x of [{...a,private:'note'}, {...a,len:-1}, {...a,time:1439}, {...a,parallel:true}, {...a,name:' '}, a]) {
    expect(kitchenDay({...plan,items:[a,x]},date)).toBeNull()
  }
  expect(kitchenDay({...plan,notes:[]},date)).toBeNull()
})

it('matches a single approved calendar title, excluding other activities, dinner and ambiguous matches', () => {
  const slot = { time: 600, len: 60, name: 'ArtClub · Studio', calendar: true as const }
  const day = { date: '2026-01-02', revision: 5, items: [slot] }
  expect(calendarSlot(day, 'Art club')).toBe(slot)
  expect(calendarSlot(day, 'Art')).toBeUndefined()
  expect(calendarSlot({ ...day, items: [slot, { ...slot, time: 800 }] }, 'Art club')).toBeUndefined()
  expect(calendarSlot({ ...day, items: [{ ...slot, parallel: true }] }, 'Art club')).toBeUndefined()
  expect(calendarSlot({ ...day, items: [{ ...slot, name: 'Dinner' }] }, 'Dinner')).toBeUndefined()
})
