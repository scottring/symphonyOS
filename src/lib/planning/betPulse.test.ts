import { describe, it, expect } from 'vitest'
import { partitionSeason, betPulse, goalChapters, PICK_CAP } from './betPulse'
import type { Task } from '@/types/task'

let n = 0
function task(over: Partial<Task>): Task {
  n += 1
  return {
    id: `t${n}`, title: `task ${n}`, completed: false,
    createdAt: new Date(2026, 6, 1 + (n % 20)), // July, ordered
    ...over,
  } as Task
}

const NOW = new Date(2026, 6, 20) // Jul 20 — Summer (Jun/Jul/Aug by the default seasons), current month = Jul

describe('partitionSeason', () => {
  it('splits open quarter tasks by explicit choice: picked → picks (by pickedAt), unpicked → shelf (by createdAt)', () => {
    const p1 = task({ bucket: 'quarter', pickedAt: new Date(2026, 6, 10) })
    const p2 = task({ bucket: 'quarter', pickedAt: new Date(2026, 6, 5) })
    const b1 = task({ bucket: 'quarter' })
    const noise = [task({ bucket: 'month' }), task({ bucket: 'quarter', completed: true, pickedAt: new Date() })]
    const { picks, shelf } = partitionSeason([p1, p2, b1, ...noise])
    expect(picks.map((t) => t.id)).toEqual([p2.id, p1.id]) // pickedAt order
    expect(shelf.map((t) => t.id)).toEqual([b1.id])
  })

  it('has no implicit cap — picking is explicit; the cap is enforced by the swap UI', () => {
    const many = Array.from({ length: 10 }, (_, i) => task({ bucket: 'quarter', pickedAt: new Date(2026, 6, 1 + i) }))
    expect(partitionSeason(many).picks).toHaveLength(10)
    expect(PICK_CAP).toBe(10)
  })
})

describe('betPulse', () => {
  it('marks a month with a threaded scheduled move; current month bucket=month counts too', () => {
    const bet = task({ bucket: 'quarter', pickedAt: new Date() })
    const julyMove = task({ bucket: 'timed', scheduledFor: new Date(2026, 6, 25), sourceId: bet.id })
    const monthMove = task({ bucket: 'month', sourceId: bet.id, completed: true })
    const p = betPulse(bet, [bet, julyMove, monthMove], NOW)
    // Default seasons: Summer starts Jun 1, so its months are Jun/Jul/Aug;
    // NOW (Jul 20) is the current (index 1) month.
    expect(p.months.map((m) => m.label)).toEqual(['Jun', 'Jul', 'Aug'])
    expect(p.months[1].hasMoves).toBe(true)
    expect(p.months[1].hasDone).toBe(true)
    expect(p.months[0].hasMoves).toBe(false)
    expect(p.starving).toBe(false)
  })

  it('threads via shared goalId as well as sourceId', () => {
    const bet = task({ bucket: 'quarter', goalId: 'g1', pickedAt: new Date() })
    const move = task({ bucket: 'timed', scheduledFor: new Date(2026, 7, 3), goalId: 'g1' })
    const p = betPulse(bet, [bet, move], NOW)
    expect(p.months[2].hasMoves).toBe(true) // Aug is the season's third month now
  })

  it('starving = open pick with no moves in the current month', () => {
    const bet = task({ bucket: 'quarter', pickedAt: new Date() })
    const p = betPulse(bet, [bet], NOW)
    expect(p.starving).toBe(true)
    const won = task({ bucket: 'quarter', completed: true, pickedAt: new Date() })
    expect(betPulse(won, [won], NOW).starving).toBe(false)
  })
})

describe('goalChapters', () => {
  it('groups goal-threaded PICKS by the season they were picked in; shelf items make no chapter', () => {
    const spring = task({ bucket: 'quarter', goalId: 'g1', pickedAt: new Date(2026, 3, 5), completed: true })
    const summer = task({ bucket: 'quarter', goalId: 'g1', pickedAt: new Date(2026, 6, 5) })
    const shelved = task({ bucket: 'quarter', goalId: 'g1' })
    const other = task({ bucket: 'quarter', goalId: 'g2', pickedAt: new Date() })
    const ch = goalChapters('g1', [spring, summer, shelved, other])
    expect(ch).toHaveLength(2)
    expect(ch[0]).toMatchObject({ label: 'Spring 2026', state: 'won' })
    expect(ch[1]).toMatchObject({ label: 'Summer 2026', state: 'open' })
  })

  it('anchors the chapter year on the configured season start across the year wrap', () => {
    // Default seasons: Winter starts Dec 1 — so a December pick and the
    // following January's pick are both "Winter" of the year the season
    // STARTED, not the calendar year of the pick.
    localStorage.clear()
    const dec = task({ bucket: 'quarter', goalId: 'g1', pickedAt: new Date(2026, 11, 10) })
    const jan = task({ bucket: 'quarter', goalId: 'g1', pickedAt: new Date(2027, 0, 15) })
    const ch = goalChapters('g1', [dec, jan])
    expect(ch).toHaveLength(2)
    expect(ch[0].label).toBe('Winter 2026')
    expect(ch[1].label).toBe('Winter 2026')
  })
})
