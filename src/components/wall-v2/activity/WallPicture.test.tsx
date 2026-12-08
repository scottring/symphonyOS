import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { FamilyMember } from '@/types/family'
import type { WallTodayRow } from '@/lib/wall/wallMomentsModel'
import type { KioskScreen } from '@/lib/wall/activity/kioskScreen'
import type { KioskHomeV1Props } from './KioskHomeV1'
import { WallPicture } from './WallPicture'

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

const cardTitles = (region: HTMLElement) => [...region.querySelectorAll('.kq-card-title')].map((n) => n.textContent)

describe('the wall as the picture Today', () => {
  it('lays the day out as cards, the next one leading with how long until it; each opens its row', () => {
    const p = props('rest')
    render(<WallPicture p={p} night={false} />)
    const day = screen.getByRole('region', { name: 'The day' })
    // Boxing has passed: it's on the path, not a card. Dinner is part of the day.
    expect(cardTitles(day)).toEqual(['Ukulele Club', 'Swim', 'Turkey chili'])
    fireEvent.click(within(day).getByRole('button', { name: /Turkey chili/ }))
    expect(p.onOpenDinner).toHaveBeenCalled()
    const next = within(day).getByRole('button', { name: /^Next, in 2h: Ukulele Club/ })
    expect(next).toHaveClass('is-lead')
    expect(next).toHaveTextContent('Ella')
    fireEvent.click(next)
    expect(p.onTapRow).toHaveBeenCalledWith('uke')
  })

  it('shows four cards at most, dinner always one of them, and counts the rest', () => {
    const rows = [10, 11, 13, 14, 15, 16, 17].map((h) => row(`r${h}`, `Thing ${h}`, h))
    const p = props('rest', { now: at(9, 30), weekend: { ...props('rest').weekend, rows } })
    render(<WallPicture p={p} night={false} />)
    const day = screen.getByRole('region', { name: 'The day' })
    expect(cardTitles(day)).toEqual(['Thing 10', 'Thing 11', 'Thing 13', 'Turkey chili'])
    fireEvent.click(within(day).getByRole('button', { name: '4 more' }))
    expect(p.onOpenDay).toHaveBeenCalled()
  })

  it('in the morning, out the door is a card of its own, with the bag', () => {
    const p = props('out-the-door', { now: at(7) })
    render(<WallPicture p={p} night={false} />)
    const door = within(screen.getByRole('region', { name: 'The day' })).getByRole('button', { name: /^Next, in 20 min: Out the door, 7:20/ })
    expect(door).toHaveTextContent('In the bag · Ella: Library book')
  })

  it('below: to do, the kids’ specials, and tomorrow — each opens', () => {
    const p = props('rest')
    render(<WallPicture p={p} night={false} />)
    fireEvent.click(within(screen.getByRole('region', { name: 'To do' })).getByRole('button', { name: /Paper mail/ }))
    expect(p.onOpenDay).toHaveBeenCalled()
    const school = screen.getByRole('region', { name: 'School' })
    fireEvent.click(within(school).getByRole('button', { name: /Today.*Ella bring Library book/ }))
    expect(p.onOpenKid).toHaveBeenCalledWith(ella)
    const tomorrow = screen.getByRole('region', { name: 'Tomorrow · Wednesday' })
    expect(tomorrow).toHaveTextContent('7:20Out the door')
    expect(tomorrow).toHaveTextContent('4:00Soccer')
  })

  it('School lists late work, then homework and the digests’ asks by date; homework isn’t also in To do', () => {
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
    expect(within(school).getAllByRole('button').map((b) => b.textContent)).toEqual(['2 lateMath retest · Spelling retest', 'ThuFluency homework', 'Thu 2:30Craft fair', 'Nov 19Bazaar sign-up'])
    fireEvent.click(within(school).getByRole('button', { name: /Fluency/ }))
    expect(p.onOpenWork).toHaveBeenCalledWith('t3')
    expect(screen.getByRole('region', { name: 'To do' })).not.toHaveTextContent('Math retest')
  })

  it('says when no dinner is planned, until dinner is over; a dinner on the calendar counts', () => {
    const titles = (over: Partial<KioskHomeV1Props>) => {
      const r = render(<WallPicture p={props('rest', { dinner: null, ...over })} night={false} />)
      const t = cardTitles(screen.getByRole('region', { name: 'The day' }))
      r.unmount()
      return t
    }
    const base = props('rest').weekend
    expect(titles({})).toEqual(['Ukulele Club', 'Swim', 'Nothing planned yet'])
    expect(titles({ now: at(19, 30) })).not.toContain('Nothing planned yet')
    expect(titles({ weekend: { ...base, rows: [row('uke', 'Ukulele Club', 14), row('g', 'Dinner at Grandma’s', 18)] } })).toEqual(['Ukulele Club', 'Dinner at Grandma’s'])
  })

  it('a birthday dinner leads a day with nothing else on the clock (Iris’s birthday, 2026-12-07)', () => {
    const base = props('rest')
    const p = props('rest', { now: at(13, 53), weekend: { ...base.weekend, rows: [] }, dinner: { ...base.dinner!, title: 'Out for Iris’s birthday', at: at(18, 30).getTime() } })
    render(<WallPicture p={p} night={false} />)
    const card = within(screen.getByRole('region', { name: 'The day' })).getByRole('button', { name: 'Next, tonight: Out for Iris’s birthday, 6:30' })
    expect(card).toHaveClass('is-lead', 'is-special')
  })

  it('what’s on now leads until the next thing is an hour off; the school day never does', () => {
    const rows = (title: string) => [row('a', title, 9, [], { endsAt: at(14).getTime() }), row('b', 'Lunch', 13)]
    const lead = (title: string, h: number) => {
      const r = render(<WallPicture p={props('rest', { now: at(h, 5), weekend: { ...props('rest').weekend, rows: rows(title) } })} night={false} />)
      const t = r.container.querySelector('.kq-card.is-lead .kq-card-title')?.textContent
      r.unmount()
      return t
    }
    expect(lead('Family outing', 10)).toBe('Family outing')
    expect(lead('Family outing', 12)).toBe('Lunch')
    expect(lead('School', 10)).toBe('Lunch')
  })

  it('a late task and yesterday’s leftovers wait in To do, not among the cards', () => {
    const base = props('rest')
    const p = props('rest', { weekend: { ...base.weekend, rows: [row('late', 'Call the plumber', 8, [], { kind: 'task', past: true, open: true })], yesterday: [{ id: 'task-tj', title: 'Trader Joe’s', owners: [] }] } })
    render(<WallPicture p={p} night={false} />)
    expect(cardTitles(screen.getByRole('region', { name: 'The day' }))).toEqual(['Turkey chili'])
    const todo = screen.getByRole('region', { name: 'To do' })
    expect(todo).toHaveTextContent('Call the plumberWas 8:00')
    fireEvent.click(within(todo).getByRole('button', { name: /Trader Joe’s.*From yesterday/ }))
    expect(p.onTapRow).toHaveBeenCalledWith('task-tj')
  })

  it('after bedtime: tomorrow’s cards, what’s left from today, who waits on us', () => {
    const p = props('night', { now: at(21) })
    render(<WallPicture p={p} night />)
    const day = screen.getByRole('region', { name: 'Tomorrow · Wednesday' })
    expect(cardTitles(day)).toEqual(['Out the door', 'Soccer'])
    expect(within(day).getByRole('button', { name: /^Next, first thing: Out the door/ })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Left from today' })).toHaveTextContent('Paper mail')
    expect(screen.getByRole('region', { name: 'School' })).toHaveTextContent('TomorrowElla Music')
    expect(screen.getByRole('region', { name: 'Waiting on us' })).toHaveTextContent('FFG tuition')
  })
})
