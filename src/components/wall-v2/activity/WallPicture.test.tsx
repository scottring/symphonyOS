import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { FamilyMember } from '@/types/family'
import type { WallTodayRow } from '@/lib/wall/wallMomentsModel'
import type { KioskScreen } from '@/lib/wall/activity/kioskScreen'
import type { KioskHomeV1Props } from './kioskHomeTypes'
import { TICK_HOLD_MS, WallPicture } from './WallPicture'

// The wall as the picture Today (Scott, 2026-12-04): the sheet under the sky.

const member = (id: string, name: string, color: string) => ({ id, name, initials: name[0], color }) as FamilyMember
const ella = member('e', 'Ella', '#0a7'), kaleb = member('k', 'Kaleb', '#f90'), scott = member('s', 'Scott', '#00f'), iris = member('i', 'Iris', '#808')
const at = (h: number, m = 0) => new Date(2026, 10, 10, h, m)
const row = (id: string, title: string, h: number, owners: string[] = [], over: Partial<WallTodayRow> = {}): WallTodayRow =>
  ({ id, kind: 'event', time: `${((h + 11) % 12) + 1}:00`, end: null, title, sub: null, owners, past: false, now: false, startsAt: at(h).getTime(), ...over })

function props(screen_: KioskScreen, over: Partial<KioskHomeV1Props> = {}): KioskHomeV1Props {
  return {
    pick: { screen: screen_, title: '', dark: false },
    now: at(12),
    anchors: { morning: { start: 405, end: 440 }, home: { start: 1035 }, dinner: 1080, bedtime: { start: 1170, end: 1230 } },
    members: [scott, iris, ella, kaleb],
    kids: [
      { member: ella, special: 'Library', tomorrowSpecial: 'Music', bag: ['Library book'], morning: [], after: [], tomorrowBag: [] },
      { member: kaleb, special: null, tomorrowSpecial: null, bag: [], morning: [], after: [], tomorrowBag: [] },
    ],
    restLine: '', restSub: null, notes: [], talks: [],
    dinner: { key: 'r1', title: 'Turkey chili', imageUrl: null, timeLabel: 'Dinner at 6:00', minutes: null, cue: null, ingredients: [], source: null, hasRecipe: true } as never,
    have: [], scale: 1, question: null,
    bedtime: { title: 'Bedtime', people: [], steps: [], done: 0, total: 0, inProgress: false },
    tomorrow: { label: 'Wednesday', outTheDoor: '7:20', specials: [] },
    weekend: {
      rows: [row('box', 'Boxing', 9, ['s'], { past: true }), row('uke', 'Ukulele Club', 14, ['e', 'k']), row('swim', 'Swim', 16, ['e'])],
      anytime: [{ title: 'Paper mail', owners: ['i'] }],
      tomorrow: [row('soccer', 'Soccer', 16, ['k'])],
      tomorrowLabel: 'Wednesday',
    },
    onTick: vi.fn(), onOpenKid: vi.fn(), onToggleHave: vi.fn(), onScale: vi.fn(), onAddMissing: vi.fn(),
    onOpenRecipe: vi.fn(), onStartCooking: vi.fn(), onTapRow: vi.fn(), onOpenWork: vi.fn(), onNotes: vi.fn(),
    onOpenDay: vi.fn(), onOpenDinner: vi.fn(),
    board: { waits: { theirs: [], ours: [{ id: 'fee', title: 'FFG tuition', from: { name: 'Iris', member: iris }, to: { name: 'FFG' }, when: 'Due today', late: false }] }, news: null },
    ...over,
  }
}

const next = (region: HTMLElement) => region.querySelector('.kq-next-title')?.textContent ?? null
const after = (region: HTMLElement) => [...region.querySelectorAll('.kq-after-t')].map((n) => n.textContent)
const dinnerTitle = () => screen.getByRole('region', { name: 'Dinner' }).querySelector('.kq-dinner-title')?.textContent ?? null

describe('the wall as the picture Today: four blocks that never move (2026-12-09)', () => {
  it('Today: the next thing large with how long until it, then what follows; each opens its row', () => {
    const p = props('rest')
    render(<WallPicture p={p} night={false} />)
    const day = screen.getByRole('region', { name: 'Today' })
    // Boxing has passed: it's on the path. Dinner has its own block.
    expect(next(day)).toBe('Ukulele Club')
    expect(after(day)).toEqual(['Swim'])
    const lead = within(day).getByRole('button', { name: /^Next, in 2h: Ukulele Club/ })
    expect(lead).toHaveTextContent('Ella')
    fireEvent.click(lead)
    expect(p.onTapRow).toHaveBeenCalledWith('uke')
  })

  it('Dinner keeps its own block all day, whole name showing, and opens dinner', () => {
    const p = props('rest', { now: at(8, 33), weekend: { ...props('rest').weekend, rows: [] } })
    render(<WallPicture p={p} night={false} />)
    // A quiet day: dinner does not take over the sheet.
    expect(screen.getByRole('region', { name: 'Today' })).toHaveTextContent('Nothing else on the calendar today.')
    const d = within(screen.getByRole('region', { name: 'Dinner' })).getByRole('button', { name: /Dinner, Turkey chili, 6:00/ })
    expect(d).not.toHaveClass('is-lead') // hours off: "tonight" is enough
    fireEvent.click(d)
    expect(p.onOpenDinner).toHaveBeenCalled()
  })

  it('dinner is marked when it’s close, and still shows once it’s eaten', () => {
    const r = render(<WallPicture p={props('rest', { now: at(17, 30) })} night={false} />)
    expect(within(screen.getByRole('region', { name: 'Dinner' })).getByRole('button')).toHaveClass('is-lead')
    r.unmount()
    render(<WallPicture p={props('rest', { now: at(19, 30) })} night={false} />)
    expect(dinnerTitle()).toBe('Turkey chili')
  })

  it('shows two after the next thing and counts the rest; under-way things aren’t “after”', () => {
    const rows = [row('on', 'Under way', 9, [], { endsAt: at(12).getTime() }), ...[10, 11, 13, 14, 15].map((h) => row(`r${h}`, `Thing ${h}`, h))]
    const p = props('rest', { now: at(9, 30), weekend: { ...props('rest').weekend, rows } })
    render(<WallPicture p={p} night={false} />)
    const day = screen.getByRole('region', { name: 'Today' })
    expect(next(day)).toBe('Thing 10')
    expect(after(day)).toEqual(['Thing 11', 'Thing 13'])
    fireEvent.click(within(day).getByRole('button', { name: '+2 more today' }))
    expect(p.onOpenDay).toHaveBeenCalled()
  })

  it('in the morning, out the door leads, with the bag', () => {
    const p = props('out-the-door', { now: at(7) })
    render(<WallPicture p={p} night={false} />)
    const door = within(screen.getByRole('region', { name: 'Today' })).getByRole('button', { name: /^Next, in 20 min: Out the door, 7:20/ })
    expect(door).toHaveTextContent('In the bag · Ella: Library book')
  })

  it('below: School and To do, each opens; no tomorrow column by day', () => {
    const p = props('rest')
    render(<WallPicture p={p} night={false} />)
    fireEvent.click(within(screen.getByRole('region', { name: 'To do' })).getByRole('button', { name: /Paper mail/ }))
    expect(p.onOpenDay).toHaveBeenCalled()
    const school = screen.getByRole('region', { name: 'School' })
    fireEvent.click(within(school).getByRole('button', { name: /Today.*Ella bring Library book/ }))
    expect(p.onOpenKid).toHaveBeenCalledWith(ella)
    expect(screen.queryByRole('region', { name: /^Tomorrow/ })).toBeNull()
  })

  it('School: late work named once with a count, then homework and the digests’ asks by date; homework isn’t also in To do', () => {
    const base = props('rest')
    const hw = (id: string, title: string) => ({ row: { entityType: 'task' as const, id, title, done: false, timeOfDay: null, target: null }, note: 'late' })
    const work = { today: [hw('t1', 'Math retest'), hw('t2', 'Spelling retest')], week: [{ id: 't3', title: 'Fluency homework', due: 'Thu' }] }
    const p = props('rest', {
      onOpenSchool: vi.fn(), kids: base.kids.map((k) => ({ ...k, special: null, bag: [], work })),
      weekend: { ...base.weekend, yesterday: [{ id: 'task-t1', title: 'Math retest', owners: [] }] },
      board: { ...base.board!, school: [{ title: 'Craft fair', when: 'Thu 2:30', inDays: 2, optional: false }, { title: 'Bazaar sign-up', when: 'Nov 19', inDays: 9, optional: false }, { title: 'Fluency homework sheet', when: 'Thu', inDays: 2, optional: false }] },
    })
    render(<WallPicture p={p} night={false} />)
    const school = screen.getByRole('region', { name: 'School' })
    expect(within(school).getAllByRole('button').map((b) => b.textContent)).toEqual(['+1 more', '2 lateMath retest and 1 more', 'ThuFluency homework', 'Thu 2:30Craft fair'])
    fireEvent.click(within(school).getByRole('button', { name: /Fluency/ }))
    expect(p.onOpenWork).toHaveBeenCalledWith('t3')
    expect(screen.getByRole('region', { name: 'To do' })).not.toHaveTextContent('Math retest')
  })

  it('says when no dinner is planned; a dinner on the calendar counts', () => {
    const title = (over: Partial<KioskHomeV1Props>) => {
      const r = render(<WallPicture p={props('rest', { dinner: null, ...over })} night={false} />)
      const t = dinnerTitle()
      r.unmount()
      return t
    }
    const base = props('rest').weekend
    expect(title({})).toBe('Nothing planned yet')
    expect(title({ weekend: { ...base, rows: [row('uke', 'Ukulele Club', 14), row('g', 'Dinner at Grandma’s', 18)] } })).toBe('Dinner at Grandma’s')
  })

  it('a birthday dinner is marked in its block (Iris’s birthday, 2026-12-07)', () => {
    const base = props('rest')
    const p = props('rest', { now: at(13, 53), weekend: { ...base.weekend, rows: [] }, dinner: { ...base.dinner!, title: 'Out for Iris’s birthday', at: at(18, 30).getTime() } })
    render(<WallPicture p={p} night={false} />)
    const card = within(screen.getByRole('region', { name: 'Dinner' })).getByRole('button', { name: 'Next, tonight: Dinner, Out for Iris’s birthday, 6:30' })
    expect(card).toHaveClass('is-special')
  })

  it('what’s on now leads until the next thing is an hour off; the school day never does', () => {
    const rows = (title: string) => [row('a', title, 9, [], { endsAt: at(14).getTime() }), row('b', 'Lunch', 13)]
    const lead = (title: string, h: number) => {
      const r = render(<WallPicture p={props('rest', { now: at(h, 5), weekend: { ...props('rest').weekend, rows: rows(title) } })} night={false} />)
      const t = next(screen.getByRole('region', { name: 'Today' }))
      r.unmount()
      return t
    }
    expect(lead('Family outing', 10)).toBe('Family outing')
    expect(lead('Family outing', 12)).toBe('Lunch')
    expect(lead('School', 10)).toBe('Lunch')
  })

  it('a late task and yesterday’s leftovers wait in To do, not in Today', () => {
    const base = props('rest')
    const p = props('rest', { weekend: { ...base.weekend, rows: [row('late', 'Call the plumber', 8, [], { kind: 'task', past: true, open: true })], yesterday: [{ id: 'task-tj', title: 'Trader Joe’s', owners: [] }] } })
    render(<WallPicture p={p} night={false} />)
    expect(next(screen.getByRole('region', { name: 'Today' }))).toBeNull()
    const todo = screen.getByRole('region', { name: 'To do' })
    expect(todo).toHaveTextContent('Call the plumberWas 8:00')
    fireEvent.click(within(todo).getByRole('button', { name: /Trader Joe’s.*From yesterday/ }))
    expect(p.onTapRow).toHaveBeenCalledWith('task-tj')
  })

  it('after bedtime: tomorrow first thing, what’s left from today, who waits on us', () => {
    const p = props('night', { now: at(21) })
    render(<WallPicture p={p} night />)
    const day = screen.getByRole('region', { name: 'Tomorrow · Wednesday' })
    expect(next(day)).toBe('Out the door')
    expect(after(day)).toEqual(['Soccer'])
    expect(within(day).getByRole('button', { name: /^Next, Wednesday, first thing: Out the door/ })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Left from today' })).toHaveTextContent('Paper mail')
    expect(screen.getByRole('region', { name: 'School' })).toHaveTextContent('TomorrowElla Music')
    expect(screen.getByRole('region', { name: 'Waiting on us' })).toHaveTextContent('FFG tuition')
  })

  // Scott, 2026-12-11: "you can't click to complete tasks on the home page, it
  // just takes you to a much denser more difficult to interact with list".
  describe('To do ticks off on Home', () => {
    const tickable = () => {
      const base = props('rest')
      return props('rest', {
        onCompleteRow: vi.fn(), onUndoRow: vi.fn(),
        weekend: {
          ...base.weekend,
          rows: [row('task-late', 'Call the plumber', 8, [], { kind: 'task', past: true, open: true })],
          anytime: [{ title: 'Return picture day form', owners: ['e', 'k'], ids: ['task-1', 'task-2'] }],
          yesterday: [{ id: 'task-tj', title: 'Trader Joe’s', owners: [] }],
        },
      })
    }

    it('a tap ticks the task, every task behind the row, and never opens the day', () => {
      const p = tickable()
      render(<WallPicture p={p} night={false} />)
      const todo = screen.getByRole('region', { name: 'To do' })
      fireEvent.click(within(todo).getByRole('button', { name: 'Mark Return picture day form done' }))
      expect(p.onCompleteRow).toHaveBeenCalledWith('task-1', 'Return picture day form')
      expect(p.onCompleteRow).toHaveBeenCalledWith('task-2', undefined)
      fireEvent.click(within(todo).getByRole('button', { name: 'Mark Call the plumber done' }))
      expect(p.onCompleteRow).toHaveBeenCalledWith('task-late', 'Call the plumber')
      fireEvent.click(within(todo).getByRole('button', { name: 'Mark Trader Joe’s done' }))
      expect(p.onCompleteRow).toHaveBeenCalledWith('task-tj', 'Trader Joe’s')
      expect(p.onOpenDay).not.toHaveBeenCalled()
      expect(p.onTapRow).not.toHaveBeenCalled()
    })

    it('ticked, the row stays checked a moment, even once the refetch drops it; a second tap undoes it', () => {
      vi.useFakeTimers()
      try {
        const p = tickable()
        const { rerender } = render(<WallPicture p={p} night={false} />)
        const todo = () => screen.getByRole('region', { name: 'To do' })
        fireEvent.click(within(todo()).getByRole('button', { name: 'Mark Trader Joe’s done' }))
        // The wall refetches: done tasks are not on its lists.
        rerender(<WallPicture p={{ ...p, weekend: { ...p.weekend, yesterday: [] } }} night={false} />)
        const done = within(todo()).getByRole('button', { name: 'Trader Joe’s, done. Tap to undo' })
        expect(done).toHaveAttribute('aria-pressed', 'true')
        fireEvent.click(done)
        expect(p.onUndoRow).toHaveBeenCalledWith('task-tj', 'Trader Joe’s')
        expect(within(todo()).queryByText('Trader Joe’s')).toBeNull()

        // Left alone, it leaves.
        fireEvent.click(within(todo()).getByRole('button', { name: 'Mark Call the plumber done' }))
        expect(within(todo()).getByRole('button', { name: 'Call the plumber, done. Tap to undo' })).toBeInTheDocument()
        rerender(<WallPicture p={{ ...p, weekend: { ...p.weekend, rows: [], yesterday: [] } }} night={false} />)
        act(() => { vi.advanceTimersByTime(TICK_HOLD_MS) })
        expect(within(todo()).queryByText('Call the plumber')).toBeNull()
      } finally {
        vi.useRealTimers()
      }
    })
  })
})
