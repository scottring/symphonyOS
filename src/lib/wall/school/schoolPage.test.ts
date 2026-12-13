import { describe, it, expect } from 'vitest'
import type { FamilyMember } from '@/types/family'
import type { SchoolDigest } from '@/lib/schoolDigest/schoolDigests'
import type { V1Kid } from '@/components/wall-v2/activity/kioskHomeTypes'
import { schoolPage } from './schoolPage'

const ella = { id: 'ella', name: 'Ella', initials: 'E', color: 'teal' } as FamilyMember
const kaleb = { id: 'kaleb', name: 'Kaleb', initials: 'K', color: 'orange' } as FamilyMember
const kid = (member: FamilyMember, over: Partial<V1Kid> = {}): V1Kid =>
  ({ member, special: null, tomorrowSpecial: null, bag: [], morning: [], after: [], ...over })
const row = (id: string, title: string, done = false) => ({ row: { entityType: 'task' as const, id, title, done, timeOfDay: null, target: null }, note: null })
const digest = (sections: SchoolDigest['sections']): SchoolDigest => ({ id: 'd', date: '2026-12-02', label: 'Wed, Dec 2', sections, toDoCount: 0, createdAt: new Date() })
const now = new Date(2026, 11, 2, 16, 20) // Wed 2 Dec

describe('schoolPage: the digest as Bring tomorrow · homework · teachers · coming up', () => {
  it('a to-do for tomorrow in Kaleb’s class goes in the bag, by Kaleb', () => {
    const p = schoolPage({ digest: digest([{ source: 'Kaleb – Ms Ruiz', toDo: [{ title: 'Bring a library book', when: 'Tomorrow 7:40am' }], goodToKnow: [], chatter: '' }]), kids: [kid(ella), kid(kaleb)], now })
    expect(p.bring).toEqual([{ kidId: 'kaleb', text: 'Bring a library book' }])
  })

  it('the next school day by name is tomorrow too, but not that weekday next week', () => {
    const p = schoolPage({ digest: digest([{ source: 'ClassDojo', toDo: [{ title: 'Sneakers for gym', when: 'Thursday' }, { title: 'Pajama day', when: 'Thu Dec 10' }, { title: 'Field trip slip', when: 'Thu Dec 3' }], goodToKnow: [], chatter: '' }]), kids: [kid(ella)], now })
    expect(p.bring.map((b) => b.text)).toEqual(['Sneakers for gym', 'Field trip slip'])
    expect(p.comingUp).toEqual([{ when: 'Thu Dec 10', title: 'Pajama day' }])
  })

  it('a kid’s tomorrow bag comes first, by that kid', () => {
    const p = schoolPage({ digest: null, kids: [kid(ella, { tomorrowBag: ['Library book'] })], now })
    expect(p.bring).toEqual([{ kidId: 'ella', text: 'Library book' }])
  })

  it('a dated to-do is coming up, verbatim; things to know and undated to-dos are from the teachers', () => {
    const p = schoolPage({ digest: digest([{ source: 'WhatsApp · Ella’s class', toDo: [{ title: 'Winter concert, 6:30', when: 'Fri Dec 11' }, { title: 'Send in a box of tissues', details: 'Any brand' }], goodToKnow: ['Girls on the Run party moved to the gym'], chatter: 'Lots of pictures' }]), kids: [kid(ella), kid(kaleb)], now })
    expect(p.comingUp).toEqual([{ when: 'Fri Dec 11', title: 'Winter concert, 6:30' }])
    expect(p.teachers).toEqual([
      { source: 'WhatsApp · Ella’s class', kidId: 'ella', title: 'Send in a box of tissues', details: 'Any brand' },
      { source: 'WhatsApp · Ella’s class', kidId: 'ella', title: 'Girls on the Run party moved to the gym', details: null },
    ])
  })

  it('homework already on a kid’s list is not coming up again', () => {
    const p = schoolPage({
      digest: digest([{ source: 'ClassDojo', toDo: [{ title: 'Study for Unit 4 math test', when: 'Thu Dec 10' }, { title: 'Winter concert', when: 'Fri Dec 11' }], goodToKnow: [], chatter: '' }]),
      kids: [kid(ella, { work: { today: [], week: [{ id: 'u4', title: 'Study for Unit 4 math test', due: 'Thu' }] } })], now,
    })
    expect(p.comingUp.map((c) => c.title)).toEqual(['Winter concert'])
  })

  // Final review, 2026-12-02: "tomorrow" is the digest's tomorrow, not the clock's.
  it('last night’s “tomorrow” is this morning’s bag, with today’s bag beside it', () => {
    const tue = { ...digest([{ source: 'Kaleb – Ms Ruiz', toDo: [{ title: 'Pajama day', when: 'Tomorrow' }], goodToKnow: [], chatter: '' }]), date: '2026-12-01' }
    const p = schoolPage({ digest: tue, kids: [kid(kaleb, { bag: ['Library book'], tomorrowBag: ['Swim bag'] })], now: new Date(2026, 11, 2, 7, 15) })
    expect(p.bringLabel).toBe('This morning')
    expect(p.bring).toEqual([{ kidId: 'kaleb', text: 'Library book' }, { kidId: 'kaleb', text: 'Pajama day' }])
  })

  it('after school, the bag is for the next school day', () => {
    const p = schoolPage({ digest: null, kids: [kid(kaleb, { bag: ['Library book'], tomorrowBag: ['Swim bag'] })], now })
    expect(p.bringLabel).toBe('Thursday morning')
    expect(p.bring.map((b) => b.text)).toEqual(['Swim bag'])
  })

  it('a weekday with a time is still that day; a time is not a date', () => {
    const p = schoolPage({ digest: digest([{ source: 'ClassDojo', toDo: [{ title: 'Field trip, arrive early', when: 'Thursday 7:40am' }, { title: 'Picture day', when: 'Thu 8am' }], goodToKnow: [], chatter: '' }]), kids: [], now })
    expect(p.bring.map((b) => b.text)).toEqual(['Field trip, arrive early', 'Picture day'])
  })

  it('what has passed is gone from coming up; a relative day shows as its date', () => {
    const mon = { ...digest([{ source: 'ClassDojo', toDo: [{ title: 'Spirit day', when: 'Mon Nov 30' }, { title: 'Bake sale', when: 'Tomorrow' }, { title: 'Book fair', when: 'Fri Dec 4' }], goodToKnow: [], chatter: '' }]), date: '2026-12-02' }
    const p = schoolPage({ digest: { ...mon, sections: [{ ...mon.sections[0], toDo: [...mon.sections[0].toDo, { title: 'Concert', when: 'Wednesday' }] }] }, kids: [], now: new Date(2026, 11, 2, 7, 15) })
    // At 7:15 Wednesday the bag is this morning's; tomorrow (Thursday) is coming up, by its date.
    expect(p.comingUp).toEqual([{ when: 'Thu Dec 3', title: 'Bake sale' }, { when: 'Fri Dec 4', title: 'Book fair' }, { when: 'Wednesday', title: 'Concert' }])
  })

  it('coming up holds three at most', () => {
    const toDo = ['Mon Dec 7', 'Tue Dec 8', 'Wed Dec 9', 'Fri Dec 11'].map((when) => ({ title: when, when }))
    expect(schoolPage({ digest: digest([{ source: 'ClassDojo', toDo, goodToKnow: [], chatter: '' }]), kids: [], now }).comingUp).toHaveLength(3)
  })

  it('homework: tonight’s first, then the week’s; three a kid and a count of the rest; done work is gone', () => {
    const p = schoolPage({
      digest: null, now,
      kids: [kid(ella, { work: { today: [row('a', 'Math sheet'), row('b', 'Reading log'), row('x', 'Done already', true)], week: [{ id: 'c', title: 'Spelling list 12', due: 'Fri' }, { id: 'd', title: 'Leaf collection', due: 'Next Tue' }, { id: 'e', title: 'Book report', due: 'Dec 14' }] } })],
    })
    expect(p.homework[0].items).toEqual([
      { id: 'a', title: 'Math sheet', due: 'Tonight', soon: true },
      { id: 'b', title: 'Reading log', due: 'Tonight', soon: true },
      { id: 'c', title: 'Spelling list 12', due: 'Fri', soon: false },
    ])
    expect(p.homework[0].more).toBe(2)
  })

  it('no digest: nothing from it', () => {
    const p = schoolPage({ digest: null, kids: [kid(ella)], now })
    expect(p).toEqual({ bringLabel: 'Thursday morning', bring: [], homework: [{ member: ella, items: [], more: 0 }], teachers: [], comingUp: [] })
  })
})
