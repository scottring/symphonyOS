import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { KidPanelView, gateQuestion, stepKind } from './KidPanelView'
import { buildKidRoutines, type NightMark } from '@/lib/kids/kidPanelModel'
import { jokeFor, themeFor } from '@/lib/kids/kidSurprise'
import { withTicks } from './KidKioskRoute'
import type { KidRow, MemberDayModel } from '@/lib/wall/kidDayModel'
import type { KidRoomLights } from '@/hooks/useKidRoomLights'

const K = ['kaleb']
const r = (id: string, title: string, time: string | null, done = false, by?: string[]): KidRow => ({ entityType: 'routine', id, title, done, timeOfDay: time, target: null, ...(by ? { by } : {}) })
const model: MemberDayModel = {
  needed: [], reading: null, school: null, homework: [], papers: [], notices: [], isEmpty: false,
  collections: [
    { id: 'm', title: 'School morning', timeOfDay: '06:45', rows: [r('dress', 'Get dressed', null, true), r('teeth', 'Brush teeth', null)] },
    { id: 'bed', title: 'Kids Bedtime routine', timeOfDay: '19:30', rows: [
      r('up', 'Upstairs, brush teeth', null, true), r('pjs', 'Pajamas on', null), r('pee', 'Pee', null, false, K),
      r('read', 'In bed for reading', '20:15'), r('alarm', 'Pee alarm on', null, false, K), r('out', 'Lights out', '20:30'),
    ] },
  ],
  bands: { morning: [], afternoon: [], evening: [], anytime: [] },
}
const NIGHT = new Date(2026, 11, 10, 19, 52)
const member = { id: 'kaleb', name: 'Kaleb', color: 'orange' }
const view = (extra: Partial<Parameters<typeof KidPanelView>[0]> = {}) => (
  <KidPanelView member={member} routines={buildKidRoutines(model, 'kaleb', NIGHT)} now={NIGHT} onToggle={vi.fn()} {...extra} />
)

describe('KidPanelView', () => {
  it('shows the routine for the time of day as a list of steps, Kaleb’s own included', () => {
    render(view())
    expect(screen.getByRole('heading', { name: 'Going to sleep' })).toBeInTheDocument()
    const list = screen.getByRole('region', { name: 'Going to sleep' })
    expect(within(list).getAllByRole('listitem').map((li) => li.querySelector('.kk-step-title')!.textContent))
      .toEqual(['Upstairs', 'Pajamas on', 'Pee', 'In bed for reading', 'Pee alarm on', 'Lights out'])
    expect(list).toHaveTextContent('8:15')
    expect(screen.getByText('1 of 6')).toBeInTheDocument()
  })

  it('has none of the old screen: no trail, next, later, timer or thought catcher', () => {
    render(view())
    for (const gone of [/trail/i, /^NEXT$/, /LATER/, /Timer/, /Got a thought/]) expect(screen.queryByText(gone)).toBeNull()
  })

  it('the circle checks a step off with a cheer, and a second tap undoes it', () => {
    vi.useFakeTimers()
    try {
      const onToggle = vi.fn()
      const { container } = render(view({ onToggle }))
      fireEvent.click(screen.getByRole('button', { name: 'Mark Pajamas on done' }))
      expect(onToggle).toHaveBeenCalledWith(expect.objectContaining({ key: 'routine:pjs' }), true)
      expect(container.querySelector('.kk-cheer')).toHaveTextContent(themeFor('kaleb', NIGHT).cheers[0])
      act(() => { vi.advanceTimersByTime(2000) })
      expect(container.querySelector('.kk-cheer')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Mark Upstairs not done' }))
      expect(onToggle).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'routine:up' }), false)
    } finally { vi.useRealTimers() }
  })

  it('the picture or the words open the close-up; "I did it" moves on to the next step', () => {
    const onToggle = vi.fn()
    render(view({ onToggle }))
    fireEvent.click(screen.getByRole('button', { name: 'Pee: see it big' }))
    const big = screen.getByRole('dialog', { name: 'Pee' })
    expect(big).toHaveTextContent('Step 3 of 6')
    fireEvent.click(within(big).getByRole('button', { name: 'I did it' }))
    expect(onToggle).toHaveBeenCalledWith(expect.objectContaining({ key: 'routine:pee' }), true)
    expect(screen.getByRole('dialog', { name: 'In bed for reading' })).toHaveTextContent('at 8:15')
    fireEvent.click(screen.getByRole('button', { name: 'My list' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('the tabs switch between wake-up and go-to-sleep', () => {
    render(view())
    fireEvent.click(screen.getByRole('button', { name: /Wake up/ }))
    expect(screen.getByRole('heading', { name: 'Wake up' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Wake up' })).toHaveTextContent('Brush teeth')
  })

  it('no tabs on a day with only one routine', () => {
    const weekend = { ...model, collections: model.collections.filter((c) => c.id !== 'm') }
    render(<KidPanelView member={member} routines={buildKidRoutines(weekend, 'kaleb', NIGHT)} now={NIGHT} onToggle={vi.fn()} />)
    expect(screen.queryByRole('navigation', { name: 'My routines' })).toBeNull()
  })

  it('says when it is all done', () => {
    const all = withTicks(model, new Map(['pjs', 'pee', 'read', 'alarm', 'out'].map((id) => [`routine:${id}`, true])))
    render(<KidPanelView member={member} routines={buildKidRoutines(all, 'kaleb', NIGHT)} now={NIGHT} onToggle={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('Sleep tight')
  })

  it('Lights opens this tablet’s lights, and only when it has some', () => {
    const room: KidRoomLights = { quiet: false, change: vi.fn(), lights: [{ id: 'light.k1', name: 'Kaleb 1', on: false, unavailable: false, brightness: null, rgb: null, dims: true, colors: false, whites: false, reportedAt: new Date() }] }
    const { unmount } = render(view())
    expect(screen.queryByRole('button', { name: 'Lights' })).toBeNull()
    unmount()
    render(view({ lights: { room } }))
    fireEvent.click(screen.getByRole('button', { name: 'Lights' }))
    expect(screen.getByRole('dialog', { name: 'My lights' })).toHaveTextContent('Kaleb 1')
  })

  it('finishing the list opens the day’s joke, and a tap tells the answer', () => {
    const { unmount } = render(view())
    const joke = jokeFor('kaleb', NIGHT, 'sleep')
    expect(screen.queryByText(joke.ask)).toBeNull()
    unmount()
    const all = withTicks(model, new Map(['pjs', 'pee', 'read', 'alarm', 'out'].map((id) => [`routine:${id}`, true])))
    render(<KidPanelView member={member} routines={buildKidRoutines(all, 'kaleb', NIGHT)} now={NIGHT} onToggle={vi.fn()} />)
    fireEvent.click(screen.getByText(joke.ask))
    expect(screen.getByText(joke.answer)).toBeInTheDocument()
  })

  it('a tap on the badge hides private steps; only a two-second hold shows them again', () => {
    vi.useFakeTimers()
    try {
      const Host = () => {
        const [guests, setGuests] = useState(false)
        return view({ privacy: { guests, choose: setGuests } })
      }
      render(<Host />)
      const badge = screen.getByRole('button', { name: /Friends are here/ })
      const press = (ms: number) => { fireEvent.pointerDown(badge); act(() => { vi.advanceTimersByTime(ms) }); fireEvent.pointerUp(badge); fireEvent.click(badge) }
      press(50)
      expect(badge).toHaveAttribute('aria-pressed', 'true')
      press(500)
      expect(badge).toHaveAttribute('aria-pressed', 'true')
      press(2000)
      expect(badge).toHaveAttribute('aria-pressed', 'false')
    } finally { vi.useRealTimers() }
  })

  describe('one button for all the lights', () => {
    const bulb = (id: string, on: boolean, unavailable = false) => ({ id, name: id, on, unavailable, brightness: null, rgb: null, dims: true, colors: false, whites: false, reportedAt: new Date() })
    const roomOf = (lights: KidRoomLights['lights'], quiet = false): KidRoomLights => ({ quiet, change: vi.fn(), lights })

    it('turns every reachable light off when any is on, and ignores a double tap', () => {
      const room = roomOf([bulb('light.a', true), bulb('light.b', false), bulb('light.c', true, true)])
      render(view({ lights: { room } }))
      const all = screen.getByRole('button', { name: 'Turn all lights off' })
      fireEvent.click(all)
      fireEvent.click(all)
      expect(vi.mocked(room.change).mock.calls).toEqual([['light.a', { on: false }], ['light.b', { on: false }]])
    })
    it('turns them all on when all are off', () => {
      const room = roomOf([bulb('light.a', false), bulb('light.b', false)])
      render(view({ lights: { room } }))
      fireEvent.click(screen.getByRole('button', { name: 'Turn all lights on' }))
      expect(vi.mocked(room.change).mock.calls).toEqual([['light.a', { on: true }], ['light.b', { on: true }]])
    })
    it('takes no taps when the lights aren’t answering', () => {
      render(view({ lights: { room: roomOf([bulb('light.a', true)], true) } }))
      expect(screen.getByRole('button', { name: 'Turn all lights off' })).toBeDisabled()
    })
  })

  it('the picture comes from the words a kid reads', () => {
    expect(stepKind({ head: 'Shower', title: 'Shower: walk there in your towel or robe' })).toBe('shower')
    expect(stepKind({ head: 'Upstairs', title: 'Upstairs, brush teeth' })).toBe('teeth')
    expect(stepKind({ head: 'Pee alarm on', title: 'Pee alarm on' })).toBe('alarm')
  })
})

describe('a checklist on the tablet', () => {
  const withList: MemberDayModel = {
    ...model,
    collections: [
      ...model.collections,
      { id: 'list', title: 'Dry-night checklist', timeOfDay: null, rows: [
        r('water', 'Drink water', null, false, K), r('soda', 'No soda or fizzy drinks', null, false, K),
        r('c-pee', 'Pee', null, false, K), r('c-alarm', 'Pee alarm on', null, false, K),
      ] },
    ],
  }
  const routines = () => buildKidRoutines(withList, 'kaleb', NIGHT)

  it('is a third tab, with what to do during the day and at night', () => {
    render(<KidPanelView member={member} routines={routines()} now={NIGHT} onToggle={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Checklist/ }))
    const list = screen.getByRole('region', { name: 'Checklist' })
    expect(within(list).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['During the day', 'At night'])
    expect(list).toHaveTextContent('Tap each one when it’s done')
    expect(screen.getByText('0 of 4')).toBeInTheDocument()
  })

  it('ticking a night thing passes its go-to-sleep twin along, so both lists get it', () => {
    const onToggle = vi.fn()
    render(<KidPanelView member={member} routines={routines()} now={NIGHT} onToggle={onToggle} />)
    fireEvent.click(screen.getByRole('button', { name: /Checklist/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Mark Pee alarm on done' }))
    expect(onToggle).toHaveBeenCalledWith(expect.objectContaining({ key: 'routine:c-alarm', twins: [expect.objectContaining({ id: 'alarm' })] }), true)
  })

  it('a tick from either list shows in both', () => {
    const ticked = withTicks(withList, new Map([['routine:alarm', true], ['routine:c-alarm', true]]))
    render(<KidPanelView member={member} routines={buildKidRoutines(ticked, 'kaleb', NIGHT)} now={NIGHT} onToggle={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Mark Pee alarm on not done' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Checklist/ }))
    expect(screen.getByRole('button', { name: 'Mark Pee alarm on not done' })).toBeInTheDocument()
  })
})

describe('leaving kid mode', () => {
  it('opens only when a grown-up holds the clock for two seconds', () => {
    vi.useFakeTimers()
    try {
      render(view({ exit: { note: 'Unpairs the tablet.', onExit: vi.fn() } }))
      const clock = screen.getByRole('button', { name: /press and hold/ })
      fireEvent.pointerDown(clock); act(() => { vi.advanceTimersByTime(1000) }); fireEvent.pointerUp(clock)
      act(() => { vi.advanceTimersByTime(3000) })
      expect(screen.queryByRole('dialog', { name: 'For grown-ups' })).toBeNull()
      fireEvent.pointerDown(clock); act(() => { vi.advanceTimersByTime(2000) })
      expect(screen.getByRole('dialog', { name: 'For grown-ups' })).toHaveTextContent('Unpairs the tablet.')
    } finally { vi.useRealTimers() }
  })
  it('leaves only on the right answer; a wrong one asks a new question', async () => {
    const onExit = vi.fn()
    render(view({ initialSheet: 'grownups', exit: { note: 'x', onExit } }))
    const ask = () => screen.getByText(/What is \d+ × \d+\?/).textContent!.match(/(\d+) × (\d+)/)!.slice(1).map(Number)
    const [a, b] = ask()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: String(a * b + 1) } })
    fireEvent.click(screen.getByRole('button', { name: 'Leave kid mode' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Not quite')
    expect(onExit).not.toHaveBeenCalled()
    const [c, d] = ask()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: String(c * d) } })
    fireEvent.click(screen.getByRole('button', { name: 'Leave kid mode' }))
    await waitFor(() => expect(onExit).toHaveBeenCalledTimes(1))
  })
  it('has no way out without an exit (the clock is just a clock)', () => {
    render(view())
    expect(screen.queryByRole('button', { name: /press and hold/ })).toBeNull()
  })
  it('asks a question with a two-digit answer or more', () => {
    for (const x of [0, 0.5, 0.999]) {
      const { a, b } = gateQuestion(() => x)
      expect(a).toBeGreaterThanOrEqual(3); expect(a).toBeLessThanOrEqual(9)
      expect(b).toBeGreaterThanOrEqual(11); expect(b).toBeLessThanOrEqual(19)
    }
  })
})

// Scott, 2026-12-10: on Kaleb's tablet, on its side, "Hang your towel on the
// hook in your room" ran out of its row, because every row was held to an
// equal share of the screen. jsdom lays nothing out and reads no media
// queries, so the rules are read from the stylesheet.
describe('long step names on the tablet', () => {
  const css = async () => (await import('node:fs')).readFileSync('src/styles/kid-kiosk.css', 'utf8')
  const landscape = (s: string) => [...s.matchAll(/@media \(orientation: landscape\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n')
  it('wrap, long words included', async () => {
    const rule = /\.kk-step-title \{([^}]*)\}/.exec(await css())
    expect(rule?.[1]).toMatch(/overflow-wrap: break-word/)
    expect(rule?.[1]).not.toMatch(/white-space: nowrap|text-overflow|overflow: hidden/)
  })
  it('make their row grow on a tablet on its side: no row is held to a share smaller than its words', async () => {
    const rows = /\.kk-steps \{[^}]*grid-template-rows: ([^;]+);/.exec(landscape(await css()))
    expect(rows).not.toBeNull()
    expect(rows![1]).toMatch(/minmax\(min-content, 1fr\)/)
  })
  it('keep the circle a big enough target on its side', async () => {
    const check = /\.kid-kiosk \.kk-step-check \{ width: calc\((\d+) \* var\(--p\)\); height: calc\((\d+) \* var\(--p\)\);/.exec(landscape(await css()))
    expect(Number(check?.[1])).toBeGreaterThanOrEqual(64)
    expect(Number(check?.[2])).toBeGreaterThanOrEqual(64)
  })
})

describe('the whole list on one screen', () => {
  const nightOf = (n: number): MemberDayModel => ({
    ...model,
    collections: [model.collections[0], { id: 'bed', title: 'Kids Bedtime routine', timeOfDay: '19:30', rows: Array.from({ length: n }, (_, i) => r(`s${i}`, `Step ${i + 1}`, null)) }],
  })
  const list = (n: number) => {
    const { container } = render(<KidPanelView member={member} routines={buildKidRoutines(nightOf(n), 'kaleb', NIGHT)} now={NIGHT} onToggle={vi.fn()} />)
    return container.querySelector('.kk-steps')!
  }
  it('puts a list longer than seven steps into two columns upright', () => {
    const el = list(14) as HTMLElement
    expect(el).toHaveClass('is-long')
    expect(el.style.getPropertyValue('--rows')).toBe('7')
  })
  it('keeps a short list in one column', () => {
    expect(list(6)).not.toHaveClass('is-long')
  })
  it('starts at full size when the list already fits', () => {
    const el = list(14)
    expect(el).not.toHaveClass('is-snug')
    expect(el).not.toHaveClass('is-tight')
  })
  it('has a two-column layout upright and snug and tight steps in the stylesheet', async () => {
    const s = (await import('node:fs')).readFileSync('src/styles/kid-kiosk.css', 'utf8')
    const portrait = [...s.matchAll(/@media \(orientation: portrait\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n')
    expect(portrait).toMatch(/\.kk-steps\.is-long \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)[^}]*grid-auto-flow: column/)
    expect(s).toMatch(/\.kk-steps\.is-snug \{/)
    expect(s).toMatch(/\.kk-steps\.is-tight \{/)
  })
})

describe('Dry or wet', () => {
  const MORNING = new Date(2026, 11, 11, 6, 52)
  const withList = (): MemberDayModel => ({
    ...model,
    collections: [...model.collections, { id: 'list', title: 'Dry-night checklist', timeOfDay: null, rows: [
      r('night', 'Dry or wet?', null, false, K), r('soda', 'No soda or fizzy drinks', null, false, K),
    ] }],
  })
  const dryView = (m: MemberDayModel, onNight = vi.fn(), nightMark: NightMark | null = null) => (
    <KidPanelView member={member} routines={buildKidRoutines(m, 'kaleb', MORNING, { nightMark })} now={MORNING} onToggle={vi.fn()} onNight={onNight} initialPick="check" />
  )

  it('has Dry and Wet buttons in place of the circle; either answers it, with the same cheer', () => {
    const onNight = vi.fn()
    const { container } = render(dryView(withList(), onNight))
    const row = screen.getByRole('group', { name: 'Dry or wet?' })
    expect(screen.queryByRole('button', { name: 'Mark Dry or wet? done' })).toBeNull()
    fireEvent.click(within(row).getByRole('button', { name: 'Wet' }))
    expect(onNight).toHaveBeenCalledWith(expect.objectContaining({ key: 'routine:night' }), 'wet')
    expect(container.querySelector('.kk-cheer')).toHaveTextContent('Got it!')
    fireEvent.click(within(row).getByRole('button', { name: 'Dry' }))
    expect(onNight).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'routine:night' }), 'dry')
  })

  it('says when: under "When you wake up", first, about last night', () => {
    render(dryView(withList()))
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual(['When you wake up', 'During the day'])
    const row = screen.getByRole('group', { name: 'Dry or wet?' }).closest('li')!
    expect(row).toHaveTextContent('About last night')
    fireEvent.click(screen.getByRole('button', { name: 'Dry or wet?: see it big' }))
    expect(within(screen.getByRole('dialog', { name: 'Dry or wet?' })).getByText('About last night')).toBeInTheDocument()
  })

  it('shows today’s answer, and tapping it again takes it back', () => {
    const onNight = vi.fn()
    render(dryView(withList(), onNight, 'dry'))
    const row = screen.getByRole('group', { name: 'Dry or wet?' })
    expect(within(row).getByRole('button', { name: 'Dry' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(row).getByRole('button', { name: 'Wet' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(within(row).getByRole('button', { name: 'Dry' }))
    expect(onNight).toHaveBeenCalledWith(expect.objectContaining({ key: 'routine:night' }), null)
  })

  it('the close-up asks the same with two big buttons, then moves on', () => {
    const onNight = vi.fn()
    render(dryView(withList(), onNight))
    fireEvent.click(screen.getByRole('button', { name: 'Dry or wet?: see it big' }))
    const dialog = screen.getByRole('dialog', { name: 'Dry or wet?' })
    expect(within(dialog).queryByText('I did it')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dry' }))
    expect(onNight).toHaveBeenCalledWith(expect.objectContaining({ key: 'routine:night' }), 'dry')
    expect(screen.getByRole('dialog', { name: 'No soda or fizzy drinks' })).toBeInTheDocument()
  })

})

describe('My day', () => {
  const plan = {
    day: '2026-12-10', earnsFor: '2026-12-11', tomorrow: 'Home all day', marks: { ball: 20 as const },
    blocks: [{ id: 'ball', start: '17:00', what: 'Throw the ball', goal: '', earns: true }, { id: 'book', start: '19:00', what: 'Game or book', goal: 'I pick something calm.', earns: true }, { id: 'bed', start: '20:00', what: 'Bed', goal: '', earns: false }],
  }
  it('leads on a day a grown-up started: now, next, tomorrow and the minutes', () => {
    render(view({ day: { plan, today: 0, tomorrow: 20 } }))
    const mine = screen.getByRole('region', { name: 'My day' })
    for (const words of ['Now, until 8:00', 'Game or book', 'Next, 8:00', 'Bed', 'Tomorrow', 'Home all day', 'Screen time for tomorrow', '20 min']) expect(mine).toHaveTextContent(words)
    expect(within(mine).queryByRole('button')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Going to sleep/ }))
    expect(screen.getByRole('region', { name: 'Going to sleep' })).toBeInTheDocument()
  })
  it('gives way to go-to-sleep at bed', () => {
    const late = new Date(2026, 11, 10, 20, 1)
    render(view({ now: late, day: { plan, today: 0 } }))
    expect(screen.getByRole('region', { name: 'Going to sleep' })).toBeInTheDocument()
  })
  it('minutes saved the evening before show without taking over', () => {
    render(view({ day: { plan: null, today: 40 } }))
    expect(screen.getByRole('region', { name: 'Going to sleep' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'My day' }))
    expect(screen.getByRole('region', { name: 'My day' })).toHaveTextContent('Screen time today40 min')
  })

  const deal = { id: 'd', day: '2026-12-10', title: 'Staying up late', promises: ['I stay in my bed until morning.'], alwaysOk: 'I can come get a grown-up.', worth: 20, earnsFor: '2026-12-11', agreed: false, outcome: null, wordsAt: 'w' }
  it('a deal to agree to comes first, and agreeing keeps the kid there', async () => {
    const onAgree = vi.fn().mockResolvedValue(true)
    const { rerender } = render(view({ day: { plan: null, today: 0, deals: [deal] }, onAgree }))
    const mine = () => screen.getByRole('region', { name: 'My day' })
    for (const words of ['Our deal', 'Staying up late', '20 min', 'I stay in my bed until morning.', 'Always OK']) expect(mine()).toHaveTextContent(words)
    fireEvent.click(screen.getByRole('button', { name: 'I agree' }))
    expect(onAgree).toHaveBeenCalledWith(deal)
    rerender(view({ day: { plan: null, today: 0, deals: [{ ...deal, agreed: true }] }, onAgree }))
    await waitFor(() => expect(mine()).toHaveTextContent('I agreed'))
    expect(screen.queryByRole('button', { name: 'I agree' })).toBeNull()
  })
  it('a deal that changed meanwhile has to be read again', async () => {
    render(view({ day: { plan: null, today: 0, deals: [deal] }, onAgree: vi.fn().mockResolvedValue(false) }))
    fireEvent.click(screen.getByRole('button', { name: 'I agree' }))
    expect(await screen.findByRole('button', { name: /Read it again/ })).toBeEnabled()
  })
})
