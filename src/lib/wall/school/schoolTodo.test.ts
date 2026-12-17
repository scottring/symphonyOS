import { describe, expect, it } from 'vitest'
import type { FamilyMember } from '@/types/family'
import type { V1Kid } from '@/components/wall-v2/activity/kioskHomeTypes'
import type { SchoolDigest } from '@/lib/schoolDigest/schoolDigests'
import { townNotes } from '@/lib/town/townNotes'
import { digestLine, kidTick, schoolTodo } from './schoolTodo'

const now = new Date(2026, 11, 16, 17, 10)
const kid = (id: string, more: Partial<V1Kid>): V1Kid => ({ member: { id, name: id } as FamilyMember, special: null, tomorrowSpecial: null, bag: [], tomorrowBag: [], papers: [], morning: [], after: [], ...more } as V1Kid)
const hw = (id: string, title: string, day: number, due: string, late = false) => ({ id, title, due, late, notes: null, dueOn: new Date(2026, 11, day) })
const digest = (date: string, at: Date): SchoolDigest => ({ id: date, date, label: date, sections: [], toDoCount: 0, createdAt: at })

describe('what school still wants', () => {
  it('lists one row for both children, late work included, soonest group first', () => {
    const shared = [hw('a', 'Fluency homework', 17, 'Tomorrow'), hw('b', 'Unit 6 math', 15, 'Late', true), hw('c', 'Arrays project', 28, 'Dec 28')]
    const rows = schoolTodo({ kids: [kid('liam', { homework: shared, papers: [{ id: 'p1', title: 'Return the envelope', due: 'Mon', late: true, heldByName: null, done: false }] }), kid('mia', { homework: shared, papers: [{ id: 'p2', title: 'Return the envelope', due: 'Mon', late: true, heldByName: null, done: false }] })], notes: [], ahead: [], now })
    expect(rows.map((r) => [r.group, r.title])).toEqual([['Tomorrow', 'Fluency homework'], ['Still open', 'Unit 6 math'], ['Still open', 'Return the envelope'], ['Coming up', 'Arrays project']])
    expect(rows[1].note).toBe('Was due Tuesday')
    // Two papers of the same name are two tasks: each letter ticks its own.
    expect(rows[2].kids.map((k) => k.taskId)).toEqual(['p1', 'p2'])
  })
  it('adds school errands that are due, not ones for next week, and never clubs', () => {
    const notes = townNotes([
      { id: 'g', title: 'Drop the gift card', place: 'soff', scheduledFor: new Date(2026, 11, 14) },
      { id: 'n', title: 'Pick up early', place: 'soff', scheduledFor: new Date(2026, 11, 18) },
      { id: 'c', title: 'Chess club', place: 'clubs', scheduledFor: new Date(2026, 11, 16) },
    ], now)
    expect(schoolTodo({ kids: [], notes, ahead: [], now }).map((r) => r.title)).toEqual(['Drop the gift card'])
  })
  it('keeps what the digest asked and nobody made a task of, once, without a tick', () => {
    const ahead = [{ title: 'Return bazaar money', when: 'Tomorrow', inDays: 1, optional: false }, { title: 'Fluency homework due', when: 'Tomorrow', inDays: 1, optional: false }]
    const rows = schoolTodo({ kids: [kid('liam', { homework: [hw('a', 'Fluency homework', 17, 'Tomorrow')] })], notes: [], ahead, now })
    expect(rows.map((r) => r.title)).toEqual(['Fluency homework', 'Return bazaar money'])
    expect(rows[1]).toMatchObject({ group: 'Also in the digest', note: 'Tomorrow', kids: [], ids: [] })
  })
  it('keeps homework no child is named on', () => {
    expect(schoolTodo({ kids: [], notes: [], ahead: [], loose: [hw('z', 'Spelling', 17, 'Tomorrow')], now })[0]).toMatchObject({ title: 'Spelling', ids: ['z'] })
  })
})

describe("one child's tick", () => {
  const kids = ['liam', 'mia'], both = { completed: false, assignedTo: null, assignedToAll: ['liam', 'mia'] }
  it('leaves the other child still owing it, then finishes', () => {
    const one = kidTick(both, kids, 'liam', true)
    expect(one).toEqual({ completed: false, assignedToAll: ['mia'], assignedTo: null })
    // Finished, it keeps its last names: nothing is wiped.
    expect(kidTick({ completed: false, assignedTo: null, assignedToAll: ['mia'] }, kids, 'mia', true)).toEqual({ completed: true })
  })
  it('puts a child back, before and after it was finished', () => {
    expect(kidTick({ completed: false, assignedTo: null, assignedToAll: ['mia'] }, kids, 'liam', false).assignedToAll).toEqual(['mia', 'liam'])
    expect(kidTick({ completed: true, assignedTo: null, assignedToAll: ['mia'] }, kids, 'mia', false)).toEqual({ completed: false, assignedToAll: ['mia'], assignedTo: null })
  })
  it('never drops a grown-up from the task', () => {
    expect(kidTick({ completed: false, assignedTo: 'parent', assignedToAll: ['parent', 'liam', 'mia'] }, kids, 'liam', true)).toEqual({ completed: false, assignedToAll: ['parent', 'mia'], assignedTo: 'parent' })
  })
})

describe('the digest says when it came, and when it did not', () => {
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m)
  it('today, waiting, and missing', () => {
    expect(digestLine([digest('2026-12-16', at(16, 17, 3))], now)).toEqual({ text: 'Digest in at 5:03', bad: false })
    expect(digestLine([digest('2026-12-15', at(15, 17, 3))], at(16, 9))).toEqual({ text: 'Next digest at 5:00', bad: false })
    expect(digestLine([digest('2026-12-15', at(15, 17, 3))], at(16, 18))?.bad).toBe(true)
    expect(digestLine([digest('2026-12-13', at(13, 17, 3))], at(16, 9))?.text).toContain('No digest since Sunday')
    expect(digestLine([], now)?.bad).toBe(true)
    expect(digestLine(undefined, now)).toBeNull()
  })
})
