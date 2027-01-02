import { allowanceMessage } from '@/lib/aiAllowance'
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LiveDaySample from './LiveDaySample'
import type { ComponentProps } from 'react'
import type { TimelineItem } from '@/types/timeline'
import { LiveDay } from './LiveDay'
import { liveDayAt } from '@/contexts/LiveTalkContext'

vi.mock('@/hooks/useTranscription', () => ({ useTranscription: () => ({ isSupported: false, isTranscribing: false, transcript: [], startTranscription: () => {}, stopTranscription: () => {} }) }))

const mic = vi.hoisted(() => ({ hear: (_: string) => {}, start: vi.fn() }))
vi.mock('@/hooks/useHandsFree', () => ({ useHandsFree: (hear: (w: string) => void) => { mic.hear = hear; return { supported: true, listening: true, live: '', problem: null, start: mic.start, stop: () => {} } } }))

type LiveDayProps = ComponentProps<typeof LiveDay>
const say = async (text: string, reply: RegExp) => {
  fireEvent.change(screen.getByLabelText('Talk to Symphony'), { target: { value: text } })
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText(reply, undefined, { timeout: 3000 })
}
const row = (title: string) => within(screen.getByLabelText('The day')).getByText(title).closest('li')!

describe('LiveDay', () => {
  it('ticks things off under Any time, in place (Scott, 2027-01-01)', async () => {
    render(<LiveDaySample />)
    const list = screen.getByRole('region', { name: 'Any time' })
    const order = () => within(list).getAllByRole('listitem').map((li) => li.textContent?.slice(0, 12))
    const was = order()
    expect(within(list).getByText('Order new skate laces').closest('li')).toHaveClass('is-done')
    await userEvent.click(within(list).getByRole('button', { name: 'Mark Return the library books done' }))
    expect(within(list).getByText('Return the library books').closest('li')).toHaveClass('is-done')
    expect(order()).toEqual(was)
    await userEvent.click(within(list).getByRole('button', { name: 'Mark Return the library books not done' }))
    expect(within(list).getByText('Return the library books').closest('li')).not.toHaveClass('is-done')
  })
  it('marks late work with the day it was for, on today only', () => {
    const today = new Date(2027, 0, 1), t = { id: 'l1', title: 'Return the cake stand', completed: false, scheduledFor: new Date(2026, 11, 21) }
    const todo = [{ id: 'task-l1', type: 'task', title: t.title, startTime: null, endTime: null, completed: false, originalTask: t } as unknown as TimelineItem]
    const talk = { messages: [], send: vi.fn(), fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']
    const props = { talk, viewedDate: today, items: [], todo, actionsFor: () => null, onSelect: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn() } as unknown as LiveDayProps
    const { rerender } = render(<LiveDay {...props} isToday />)
    expect(screen.getByText('From Mon, Dec 21')).toBeVisible()
    rerender(<LiveDay {...props} isToday={false} />)
    expect(screen.queryByText('From Mon, Dec 21')).toBeNull()
  })

  it('redraws as they talk, steps back one change, and saves only when told', async () => {
    render(<LiveDaySample />)
    expect(screen.getByRole('status')).toHaveTextContent('As planned now')
    expect(screen.queryByRole('button', { name: 'Save the day' })).toBeNull()
    expect(row('Leave for school pickup')).toHaveTextContent('Overlaps Skating lessons')

    await say('I will get them early', /Pickup moves/)
    expect(row('Leave for school pickup')).toHaveTextContent('Moved from 5:15 PM')
    expect(screen.getByRole('status')).toHaveTextContent('Not saved yet')

    await say('An hour of guitar', /open after boxing/)
    await say('After lunch', /Moved to 12:45/)
    expect(row('Guitar')).toHaveTextContent('Moved from 11:00 AM')

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(row('Guitar')).toHaveTextContent('11:00 AM')
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.queryByText('Guitar')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Save the day' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled()
  })

  it('Start over puts the day back as planned', async () => {
    render(<LiveDaySample />)
    await say('I will get them early', /Pickup moves/)
    await userEvent.click(screen.getByRole('button', { name: 'Start over' }))
    expect(screen.getByRole('status')).toHaveTextContent('As planned now')
    expect(row('Leave for school pickup')).toHaveTextContent('5:15 PM')
  })
})

describe('LiveDay with a kid', () => {
  it('draws both days from one conversation, and says what reaches the tablet', async () => {
    render(<LiveDaySample family />)
    expect(row('Play outside')).toHaveTextContent('Liam')
    await userEvent.click(screen.getByRole('button', { name: 'By person' }))
    expect(screen.getByRole('heading', { name: 'Liam’s day' })).toBeInTheDocument()
    expect(row('Play outside')).toHaveClass('is-kid')
    expect(row('Skating lessons')).not.toHaveClass('is-kid')
    await userEvent.click(screen.getByRole('button', { name: 'Timeline' }))

    await say('Dinner at 7', /Dinner is 7:00 for both/)
    // Dinner is one card across both lanes.
    const dinner = within(screen.getByLabelText('The day')).getAllByText('Dinner').flatMap((t) => t.closest('li') ?? [])
    expect(dinner).toHaveLength(1)
    expect(dinner[0]).toHaveClass('is-both')
    expect(dinner[0]).toHaveTextContent('I use my regular voice and clear my place.')
    expect(screen.getByText(/Save also puts Liam’s changes on their tablet/)).toBeInTheDocument()

    await say('Ana is here until 5', /Ana’s visit is in/)
    expect(row('Build something with Ana')).toHaveTextContent('I take turns and let Ana choose too.')
    expect(screen.getByLabelText('Liam’s day', { selector: ':not(h2)' })).toHaveTextContent('Off the day: Reading, 4:00')
    expect(screen.getByLabelText('A note about Liam’s day')).toHaveTextContent('They never see this')
  })

  it('adds two goals to one walk and previews the minutes in the viewing window until Undo', async () => {
    const url = window.location.href
    window.history.replaceState(null, '', '?family&walk')
    try {
      render(<LiveDaySample family />)
      const walk = row('Family walk')
      expect(walk).not.toHaveTextContent('Walk home')
      await say('Give Liam two goals for the walk', /I added a goal/)
      expect(row('Family walk')).toBe(walk)
      expect(walk).toHaveTextContent('8:00 AM – 9:00 AM')
      expect(walk).toHaveTextContent('9:00 AM – 10:00 AM')
      expect(within(walk).getAllByText('Up to 20 min')).toHaveLength(2)
      // Nothing that exists only on the draft is offered for immediate marking.
      expect(within(walk).queryByRole('button', { name: /How did Liam/ })).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'Mia' }))
      expect(screen.getByLabelText('Mia’s screen time')).toHaveTextContent('0 minutes earned')
      await say('He did the first hour on his own', /Liam earned 20/)
      expect(screen.getByLabelText('Liam’s screen time')).toHaveTextContent('20 minutes earned')
      expect(walk).toHaveTextContent('20 min earned')
      expect(walk).toHaveTextContent('Up to 20 min')
      expect(row('Screen time')).toHaveTextContent('5:00 to 5:20, 20 minutes earned')
      await userEvent.click(screen.getByRole('button', { name: 'Mia' }))
      expect(screen.getByLabelText('Mia’s screen time')).toHaveTextContent('0 minutes earned')
      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(within(walk).getAllByText('Up to 20 min')).toHaveLength(2)
      expect(row('Screen time')).toHaveTextContent('Opens up as minutes are earned.')
      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(walk).not.toHaveTextContent('Walk home')
    } finally { window.history.replaceState(null, '', url) }
  })

  it('keeps the calendar action and each child’s check-in separate inside a shared event', async () => {
    const select = vi.fn(), mark = vi.fn(async () => true)
    const talk = { messages: [], send: vi.fn(), fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']
    const plan = { day: '2020-01-05', earnsFor: '2020-01-05', marks: {}, tomorrow: '', blocks: [
      { id: 'out', start: '08:00', what: 'Family walk', goal: 'I stay close.', earns: true },
      { id: 'back', start: '09:00', what: 'Way back', goal: 'I stop at crossings.', earns: true },
      { id: 'home', start: '10:00', what: 'Home', goal: 'Just fun.', earns: false },
    ] }
    const kids = [{ name: 'Mia', id: 'm', room: 'eroom', plan, mark: vi.fn() }, { name: 'Liam', id: 'l', room: 'kroom', plan, mark }]
    const items = [{ id: 'event-one', title: 'Family walk', type: 'event', startTime: new Date(2020, 0, 5, 8), endTime: new Date(2020, 0, 5, 10), completed: false }] as TimelineItem[]
    render(<LiveDay viewedDate={new Date(2020, 0, 5)} isToday={false} items={items} todo={[]} kids={kids}
      talk={talk} onSelect={select} onDateChange={vi.fn()} onClose={vi.fn()} />)
    const walk = within(row('Family walk'))
    await userEvent.click(walk.getByRole('button', { name: /Family walk/ }))
    expect(select).toHaveBeenCalledWith('event-one')
    await userEvent.click(walk.getByRole('button', { name: /How did Liam do at 9:00 AM/ }))
    const tray = within(screen.getByRole('region', { name: 'How Liam’s day is going' }))
    expect(tray.getByRole('heading')).toHaveTextContent('Way back')
    await userEvent.click(tray.getByRole('button', { name: /With help/ }))
    expect(mark).toHaveBeenCalledWith('back', 10)
    expect(kids[0].mark).not.toHaveBeenCalled()
    expect(select).toHaveBeenCalledTimes(1)
  })

  it('asks how an hour went, and each answer adds to screen time at once', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2027, 0, 5, 16, 20) })
    try {
      render(<LiveDaySample family />)
      const tray = within(screen.getByRole('region', { name: 'How Liam’s day is going' }))
      expect(tray.getByRole('status')).toHaveTextContent('20 minutes earned')
      await userEvent.click(tray.getByRole('button', { name: /On their own/ }))
      expect(tray.getByRole('status')).toHaveTextContent('40 minutes earned')
      expect(row('Screen time')).toHaveTextContent('5:45 to 6:25, 40 minutes earned')
      // The next one that has begun, then a hard hour: nothing is lost.
      expect(tray.getByRole('heading')).toHaveTextContent('Reading')
      await userEvent.click(tray.getByRole('button', { name: /Hard hour/ }))
      expect(tray.getByRole('status')).toHaveTextContent('40 minutes earned')
      // Nothing that hasn't begun is asked about or can be picked.
      expect(tray.queryByRole('heading')).toBeNull()
      expect(within(row('Play outside')).queryByRole('button')).toBeNull()
      // Tapping an hour again is how you correct it.
      await userEvent.click(within(row('Reading')).getByRole('button'))
      await userEvent.click(tray.getByRole('button', { name: /With help/ }))
      expect(tray.getByRole('status')).toHaveTextContent('50 minutes earned')
    } finally { vi.useRealTimers() }
  })

  it('asks them to say it again only when that could help', () => {
    const limit = allowanceMessage('ai_daily_limit')
    const props = { viewedDate: new Date(2027, 0, 5), isToday: false, items: [], todo: [], actionsFor: () => null, onSelect: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn() } as unknown as LiveDayProps
    const talk = (content: string, error: string) => ({ messages: [{ id: 'a', role: 'assistant', content }], send: vi.fn(), fresh: vi.fn(), busy: false, error }) as unknown as LiveDayProps['talk']
    const { rerender } = render(<LiveDay {...props} talk={talk(limit, limit)} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/^Nothing has changed\.$/)
    rerender(<LiveDay {...props} talk={talk('Something went wrong on my end.', 'The assistant connection dropped.')} />)
    expect(screen.getByRole('alert')).toHaveTextContent('try saying it again')
  })

  it('measures itself when the day arrives after it opens', () => {
    const see = vi.fn()
    vi.stubGlobal('ResizeObserver', class { observe = see; disconnect() {} })
    const talk = { messages: [], send: vi.fn(), fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']
    const props = { talk, viewedDate: new Date(2027, 0, 5), isToday: false, items: [], todo: [], actionsFor: () => null, onSelect: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn() } as unknown as LiveDayProps
    const { rerender, container } = render(<LiveDay {...props} />)
    rerender(<LiveDay {...props} items={[{ id: 'e', type: 'event', title: 'Lunch', startTime: new Date(2027, 0, 5, 12), endTime: new Date(2027, 0, 5, 13), completed: false } as unknown as TimelineItem]} />)
    expect(row('Lunch')).toBeInTheDocument()
    expect(see.mock.calls.some(([el]) => el === container.querySelector('.mt'))).toBe(true)
    vi.unstubAllGlobals()
  })

  it('plays the day without changing anything', async () => {
    render(<LiveDaySample family />)
    await userEvent.click(screen.getByRole('button', { name: 'Play the day' }))
    await waitFor(() => expect(screen.getByText(/You: Feed the cat/)).toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }))
    await userEvent.click(screen.getByRole('button', { name: /^(Stop|Back to now)$/ }))
    expect(screen.queryByText(/You: Feed the cat/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save the day' })).toBeNull()
  })

  it('hands-free: what is said while it thinks goes next, and words to say are large', async () => {
    render(<LiveDaySample family />)
    act(() => mic.hear('Dinner at 7'))
    act(() => { mic.hear('and Ana'); mic.hear('is here') })
    await screen.findByText('and Ana is here', undefined, { timeout: 3000 })
    await screen.findByText(/Ana’s visit is in/, undefined, { timeout: 3000 })
    act(() => mic.hear('He is melting down'))
    expect(await screen.findByRole('heading', { name: /I’m right here/ }, { timeout: 3000 })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('heading', { name: /I’m right here/ })).toBeNull()
  })
})

describe('liveDayAt', () => {
  it('is on only at Today with live=1', () => {
    expect(liveDayAt('/today', '?live=1', '2027-01-04')).toBe('2027-01-04')
    expect(liveDayAt('/today', '?live=1&date=2027-01-05', '2027-01-04')).toBe('2027-01-05')
    expect(liveDayAt('/today', '', '2027-01-04')).toBeNull()
    expect(liveDayAt('/week', '?live=1', '2027-01-04')).toBeNull()
  })
})

describe('LiveDay over several days', () => {
  const on = (day: RegExp) => within(screen.getByRole('region', { name: day }))
  it('moves things across a weekend from one conversation, with one Save', async () => {
    render(<LiveDaySample days="weekend" />)
    expect(screen.getByRole('button', { name: 'Weekend' })).toHaveAttribute('aria-pressed', 'true')
    expect(on(/Friday/).queryByText('Staff meeting')).toBeNull()
    expect(on(/Friday/).getByText(/1 thing before evening/)).toBeInTheDocument()
    await say('Skating Saturday morning', /Skating is Saturday/)
    expect(on(/Saturday/).getByText('Skating').closest('li')).toHaveTextContent('10:30 AM')
    expect(screen.getByRole('button', { name: 'Day' })).toBeDisabled()
    await say('Something outside Sunday', /I put a walk/)
    await say('Keep Sunday night quiet', /Grandma’s call moves/)
    expect(on(/Sunday/).queryByText('Call with Grandma')).toBeNull()
    expect(on(/Saturday/).getByText('Call with Grandma').closest('li')).toHaveTextContent('Until 4:30 PMMoved from Sunday')
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(on(/Sunday/).getByText('Call with Grandma')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save the weekend' }))
    await waitFor(() => expect(screen.getByText('Saved')).toBeInTheDocument())
  })
  it('a longer stretch opens the day that just changed, and then the one they pick', async () => {
    render(<LiveDaySample days="trip" />)
    const strip = within(screen.getByRole('list', { name: 'Days' }))
    expect(strip.getAllByRole('button')).toHaveLength(9)
    expect(screen.getByRole('region', { name: /Friday, February 12/ })).toBeInTheDocument()
    await say('We are at the cabin Monday to Thursday', /cabin is on Monday/)
    expect(screen.getByRole('region', { name: /Monday, February 15/ })).toBeInTheDocument()
    expect(strip.getAllByText('Changed')).toHaveLength(4)
    await say('Yes', /dentist is Friday/i)
    expect(on(/Friday, February 19/).getByText('Dentist').closest('li')).toHaveTextContent('Moved from Wednesday')
    await userEvent.click(strip.getByRole('button', { name: /^Sat 13/ }))
    expect(screen.getByRole('region', { name: /Saturday, February 13/ })).toBeInTheDocument()
  })
})
