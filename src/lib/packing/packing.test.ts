import { describe, expect, it } from 'vitest'
import { added, assigned, proposed, removed, undo } from './changes'
import { hear, matching } from './conversation'
import { isFamilyPackingList, previousPackingList, readRow, type StoredRow } from './rows'
import type { List } from '@/types/list'

const names = ['Alex', 'Sam', 'Ann', 'Anna']
const row = (id: string, text: string, note: string | null = null, completed = false): StoredRow => ({ id, text, note, completed, sort_order: Number(id) })
const read = (...stored: StoredRow[]) => stored.map((s) => readRow(s, names))
const list = (over: Partial<List>): List => ({ id: 'l', title: 'Lake packing', category: 'travel', visibility: 'family', sortOrder: 0, createdAt: new Date(0), updatedAt: new Date(0), ...over })

describe('hearing a line', () => {
  it.each([
    'What charging gear do we need for the kids?', 'One tablet is staying home', 'Actually both are coming, and we packed one cable.',
    'We are seeing a Broadway show', 'Sam is staying home', 'Sam needs to leave early', 'thanks', 'both', 'It might snow, so maybe boots',
    'Give the hats to Sam', 'we need to leave by three', 'No tablets this time', 'Sam’s cable broke',
  ])('never turns “%s” into items', (line) => { expect(hear(line, names, '').kind).toBe('ask') })
  it.each([
    ['socks', 'add', '', ['socks']],
    ['Add gloves for Sam', 'add', 'Sam', ['gloves']],
    ['Sam will bring the hats and scarves', 'add', 'Sam', ['hats', 'scarves']],
    ['we need snacks, wipes, and water', 'add', '', ['snacks', 'wipes', 'water']],
    ['Anna needs boots', 'add', 'Anna', ['boots']],
    ['remove snacks', 'remove', '', ['snacks']],
    ['We don’t need boots', 'remove', '', ['boots']],
    ['we packed the hats', 'check', '', ['hats']],
    ['unpack hats', 'uncheck', '', ['hats']],
  ])('hears “%s”', (line, kind, who, items) => { expect(hear(line, names, '')).toEqual({ kind, who, items }) })
  it('offers ideas for an activity', () => {
    expect(hear('We are seeing a Broadway show', [], '')).toEqual({ kind: 'ask', ideas: ['Outfit for the show'] })
  })
  it('finds the exact item before looser matches', () => {
    const rows = read(row('1', 'Hats'), row('2', 'Sun hats'))
    expect(matching(rows, ['hats'], '')).toHaveLength(1)
    expect(matching(rows, ['sun'], '')).toHaveLength(1)
  })
})

describe('who packs it', () => {
  it('believes the visible name over the hidden note after a kitchen edit', () => {
    expect(readRow(row('1', 'Sam — Socks', 'Packing · Alex'), names)).toMatchObject({ who: 'Sam', item: 'Socks' })
    expect(readRow(row('1', 'Sam — Socks'), names)).toMatchObject({ who: 'Sam', item: 'Socks' })
    expect(readRow(row('1', 'Socks', 'Packing · Alex'), names)).toMatchObject({ who: 'Alex', item: 'Socks' })
    expect(readRow(row('1', 'Cable — long one'), names)).toMatchObject({ who: '', item: 'Cable — long one' })
  })
  it('keeps whose it is when a parent packs one of two alike, and drops it going back', () => {
    const rows = read(row('1', 'Sam — Tablet'), row('2', 'Ann — Tablet'))
    const change = assigned(rows[0], 'Alex', rows)
    expect(change.after?.text).toBe('Alex — Sam’s Tablet')
    const later = read(change.after!, rows[1].stored)
    expect(assigned(later[0], 'Sam', later).after?.text).toBe('Sam — Tablet')
  })
  it('leaves a person’s own note alone', () => {
    const rows = read(row('1', 'Tent', 'in the attic'))
    expect(assigned(rows[0], 'Sam', rows).after).toMatchObject({ text: 'Sam — Tent', note: 'in the attic' })
  })
})

describe('changes', () => {
  const rows = read(row('1', 'Sam — Tablet', 'Packing · Sam'), row('2', 'Rain jackets'), row('3', 'IDs', null, true))
  it('does not repeat an item, and hands over one nobody has', () => {
    expect(added(['tablet', 'Tablet'], 'Sam', rows)).toEqual([])
    const [change] = added(['rain jackets'], 'Alex', rows)
    expect(change).toMatchObject({ before: { id: '2' }, after: { id: '2', text: 'Alex — Rain jackets' } })
  })
  it('undoes a removal exactly, tick and all', () => {
    expect(undo(removed(rows[2]))).toMatchObject({ before: null, after: rows[2].stored })
  })
  it('keeps only proposals that fit the list and the family', () => {
    const changes = proposed([
      { action: 'add', item: 'Boots', who: 'Sam' }, { action: 'add', item: 'boots', who: 'sam' }, { action: 'add', item: 'Hat', who: 'Stranger' },
      { action: 'check', ref: 1 }, { action: 'remove', ref: 1 }, { action: 'check', ref: 3 }, { action: 'assign', ref: 2, who: 'Alex' },
      { action: 'remove', ref: 99 }, { action: 'drop table' }, null, 'x',
    ], rows, names)
    expect(changes.map((c) => c.label)).toEqual(['Add Boots · Sam', 'Packed: Tablet · Sam', 'Alex packs Rain jackets'])
    expect(proposed('nonsense', rows, names)).toEqual([])
  })
})

it('uses only lists the whole family can see', () => {
  expect(isFamilyPackingList(list({}))).toBe(true)
  expect(isFamilyPackingList(list({ visibility: 'self' }))).toBe(false)
  expect(isFamilyPackingList(list({ hiddenFrom: ['u'] }))).toBe(false)
  expect(previousPackingList([list({ id: 'now' }), list({ id: 'private', visibility: 'self' }), list({ id: 'old' })], 'now')?.id).toBe('old')
})
