import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { KioskWallHome } from './KioskWallHome'
import type { KioskHomeV1Props } from './kioskHomeTypes'
import type { FamilyMember } from '@/types/family'
import type { WallTodayRow } from '@/lib/wall/wallMomentsModel'
import type { KioskScreen } from '@/lib/wall/activity/kioskScreen'

const member = (id: string, name: string, color: string) => ({ id, name, initials: name[0], color }) as FamilyMember
const ella = member('e', 'Ella', '#0a7'), kaleb = member('k', 'Kaleb', '#f90'), scott = member('s', 'Scott', '#00f'), iris = member('i', 'Iris', '#808')
const row = (id: string, title: string, time: string, owners: string[] = [], past = false): WallTodayRow =>
  ({ id, kind: 'event', time, end: null, title, sub: null, owners, past, now: false })
const step = (id: string, title: string) => ({ entityType: 'routine' as const, id, title, done: false, timeOfDay: '06:45', target: null })

function props(screen_: KioskScreen, over: Partial<KioskHomeV1Props> = {}): KioskHomeV1Props {
  return {
    pick: { screen: screen_, title: '', dark: false },
    now: new Date(2026, 10, 10, 7, 46),
    anchors: { morning: { start: 405, end: 440 }, home: { start: 1035 }, dinner: 1080, bedtime: { start: 1170, end: 1230 } },
    members: [scott, iris, ella, kaleb],
    kids: [
      { member: ella, special: 'Library', tomorrowSpecial: 'Music', bag: ['Library book'], morning: [step('m1', 'Get dressed')], after: [], tomorrowBag: [] },
      { member: kaleb, special: 'Art', tomorrowSpecial: 'Library', bag: [], morning: [step('m2', 'Get dressed')], after: [], tomorrowBag: ['Library book'] },
    ],
    restLine: '', restSub: null, notes: [], talks: [],
    dinner: { key: 'r1', title: 'Sheet-Pan Pesto Salmon', imageUrl: null, timeLabel: 'Dinner at 6:00', minutes: null, cue: null, ingredients: [], source: null, hasRecipe: true } as never,
    have: [], scale: 1, question: null,
    bedtime: { title: 'Bedtime', people: [], steps: [], done: 0, total: 0, inProgress: false },
    tomorrow: { label: 'Wednesday', outTheDoor: null, specials: [] },
    weekend: { rows: [row('box', 'Boxing', '9:00a', ['s']), row('marta', 'Marta', '9:30a', ['s']), row('uke', 'Ukulele Club', '2:10p', ['e', 'k'])], anytime: [], tomorrow: [], tomorrowLabel: 'Wednesday' },
    onTick: vi.fn(), onOpenKid: vi.fn(), onToggleHave: vi.fn(), onScale: vi.fn(), onAddMissing: vi.fn(),
    onOpenRecipe: vi.fn(), onStartCooking: vi.fn(), onTapRow: vi.fn(), onOpenWork: vi.fn(), onNotes: vi.fn(),
    board: {
      waits: {
        theirs: [{ id: 'dates', title: 'Winter trip dates', from: { name: 'Iris', member: iris }, to: { name: 'Scott', member: scott }, when: '2 days', late: false }],
        ours: [{ id: 'fee', title: 'FFG tuition', from: { name: 'Iris', member: iris }, to: { name: 'FFG' }, when: 'Due today', late: false }],
      },
      news: null,
    },
    ...over,
  }
}

// What the wall's picture holds is WallPicture's and TownHome's to test.
describe('Home on the wall is one page', () => {
  it('early in the morning, before the routine starts, the wall is today — not the day after', () => {
    const { container } = render(<KioskWallHome {...props('night', { now: new Date(2026, 10, 10, 6, 30) })} />)
    expect(container.querySelector('.is-picture')).toHaveAttribute('data-home', 'day')
    expect(screen.getByRole('region', { name: 'Today' })).toBeInTheDocument()
  })
  it('after dinner, before bedtime ends, it is still today; after it, tomorrow', () => {
    const { container, rerender } = render(<KioskWallHome {...props('bedtime', { now: new Date(2026, 10, 10, 19, 40) })} />)
    expect(container.querySelector('.is-picture')).toHaveAttribute('data-home', 'day')
    rerender(<KioskWallHome {...props('night', { now: new Date(2026, 10, 10, 21, 20) })} />)
    expect(container.querySelector('.is-picture')).toHaveAttribute('data-home', 'night')
  })
  it('draws nothing of the older Home', () => {
    const { container } = render(<KioskWallHome {...props('rest', { now: new Date(2026, 10, 10, 10, 0) })} />)
    expect(container.querySelector('.kh-lead, .kh-main, .kh-panel')).toBeNull()
  })
})
