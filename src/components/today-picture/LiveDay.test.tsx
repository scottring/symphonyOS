import { allowanceMessage } from '@/lib/aiAllowance'
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LiveDaySample from './LiveDaySample'
import type { ComponentProps } from 'react'
import type { TimelineItem } from '@/types/timeline'
import { LiveDay } from './LiveDay'
import { liveDayAt } from '@/contexts/LiveTalkContext'
import { CanvasActivityProvider, useCanvasActivity, type CanvasActivity } from '@/contexts/CanvasActivityContext'

vi.mock('@/hooks/useTranscription', () => ({ useTranscription: () => ({ isSupported: false, isTranscribing: false, transcript: [], startTranscription: () => {}, stopTranscription: () => {} }) }))

const mic = vi.hoisted(() => ({ hear: (_: string) => {}, start: vi.fn() }))
vi.mock('@/hooks/useHandsFree', () => ({ useHandsFree: (hear: (w: string) => void) => { mic.hear = hear; return { supported: true, listening: true, live: '', problem: null, start: mic.start, stop: () => {} } } }))

type LiveDayProps = ComponentProps<typeof LiveDay>
const say = async (text: string, reply: RegExp) => {
  fireEvent.change(screen.getByLabelText('Talk to Symphony'), { target: { value: text } })
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText(reply, undefined, { timeout: 3000 })
}
// The line at the top can name the next thing too ("Piano tuner in 40 minutes"), and that is not a row.
const row = (title: string) => within(screen.getByLabelText('The day')).getAllByText(title).map((el) => el.closest('li')).find((li) => li && !li.closest('.mt-path'))!

describe('LiveDay', () => {
  it('hangs what has no time as lanterns: open one to do it', async () => {
    render(<LiveDaySample />)
    const list = screen.getByRole('list', { name: 'Any time' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    // Done things are not in the way.
    expect(within(list).queryByText('Order new skate laces')).toBeNull()
    await userEvent.click(within(list).getByRole('button', { name: /Return the library books/ }))
    const sheet = within(screen.getByRole('dialog', { name: 'Return the library books' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(list).queryByText('Return the library books')).toBeNull()
  })
  it('puts away what slipped with no deadline, today only, and brings it back when asked', async () => {
    localStorage.clear()
    const today = new Date(2027, 0, 1), t = { id: 'l1', title: 'Return the cake stand', completed: false, scheduledFor: new Date(2026, 11, 21) }
    const todo = [{ id: 'task-l1', type: 'task', title: t.title, startTime: null, endTime: null, completed: false, originalTask: t } as unknown as TimelineItem]
    const talk = { messages: [], send: vi.fn(), fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']
    const props = { talk, viewedDate: today, items: [], todo, actionsFor: () => null, onSelect: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn() } as unknown as LiveDayProps
    const { rerender } = render(<LiveDay {...props} isToday={false} />)
    expect(screen.getByRole('list', { name: 'Any time' })).toHaveTextContent('Return the cake stand')
    rerender(<LiveDay {...props} isToday />)
    expect(screen.queryByRole('list', { name: 'Any time' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: '1 put away' }))
    expect(screen.getByRole('dialog', { name: 'Put away' })).toHaveTextContent('From Mon, Dec 21')
    await userEvent.click(screen.getByRole('button', { name: 'Bring back Return the cake stand' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('list', { name: 'Any time' })).toHaveTextContent('Return the cake stand')
    localStorage.clear()
  })
  it('shows a routine nobody checks off, from the answer that mentions it or from what is put away', async () => {
    localStorage.clear()
    const today = new Date(2027, 0, 2), routine = { id: 'r1', name: 'Family outing: walk or hike', created_at: '2026-01-01T00:00:00Z' }
    const at = new Date(2027, 0, 2, 8), items = [{ id: 'routine-r1', type: 'routine', title: routine.name, startTime: at, endTime: null, completed: false, originalRoutine: routine }] as unknown as TimelineItem[]
    const talk = { messages: [{ id: 'a', role: 'assistant', content: '3:00 works. Your family outing is at 8:00.', timestamp: at }], send: vi.fn(), fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']
    const onShowRoutine = vi.fn()
    const props = { talk, viewedDate: today, isToday: true, items, todo: [], magic: { userId: 'u', members: [], use: new Map(), tasks: [], onShowRoutine }, onSelect: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn() } as unknown as LiveDayProps
    const { rerender } = render(<LiveDay {...props} />)
    // A time at the start of an answer keeps its first number.
    expect(screen.getByText(/^3:00 works/)).toBeInTheDocument()
    expect(document.querySelector('.mgd-moment')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /^Show “Family outing/ }))
    await userEvent.click(screen.getByRole('button', { name: '1 put away' }))
    await userEvent.click(screen.getByRole('button', { name: /^Show on timeline: Family outing/ }))
    expect(onShowRoutine.mock.calls).toEqual([['r1'], ['r1']])
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    rerender(<LiveDay {...props} items={[{ ...items[0], originalRoutine: { ...routine, show_on_day_grid: true } } as unknown as TimelineItem]} />)
    expect(screen.queryByRole('button', { name: /^Show “/ })).toBeNull()
  })
  it('picks more than one person, and what hangs at the top follows them', async () => {
    localStorage.clear()
    const today = new Date(2027, 0, 2), member = (id: string, name: string, n: number) => ({ id, name, color: 'blue', display_order: n, member_type: 'adult' })
    const todo = [['a', 'Return the cake stand', 'dana'], ['b', 'Order the desk', 'sam'], ['c', 'Call the roofer', 'lee'], ['d', 'Settle the pickup with Sam', 'dana']]
      .map(([id, title, who]) => ({ id: `task-${id}`, type: 'task', title, startTime: null, endTime: null, completed: false, who, originalTask: { id, title, completed: false } }) as unknown as TimelineItem)
    const talk = { messages: [], send: vi.fn(), fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']
    const props = { talk, viewedDate: today, isToday: true, items: [], todo, whoOf: (i: TimelineItem) => [(i as unknown as { who: string }).who], actionsFor: () => null, onSelect: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn(),
      magic: { userId: 'u', meId: 'dana', members: [member('dana', 'Dana', 0), member('sam', 'Sam', 1), member('lee', 'Lee', 2)], use: new Map(), tasks: [] } } as unknown as LiveDayProps
    render(<LiveDay {...props} />)
    const hung = () => within(screen.getByRole('list', { name: 'Any time' })).getAllByRole('listitem').map((l) => l.textContent)
    const pick = (name: string) => userEvent.click(within(screen.getByRole('group', { name: 'Show only these people' })).getByRole('button', { name: new RegExp(name) }))
    expect(hung()).toHaveLength(3)
    await pick('Sam')
    expect(hung()).toEqual(['Order the desk', 'Settle the pickup with Sam'])
    await pick('Lee')
    expect(hung()).toEqual(['Order the desk', 'Call the roofer', 'Settle the pickup with Sam'])
    await pick('Sam')
    expect(hung()).toEqual(['Call the roofer'])
    await userEvent.click(screen.getByRole('button', { name: 'Show everyone' }))
    expect(hung()).toHaveLength(3)
    localStorage.clear()
  })
  it('hides any one thing from its card, and brings it back from what is put away', async () => {
    localStorage.clear()
    const today = new Date(2027, 0, 2), at = new Date(2027, 0, 2, 10)
    const items = [{ id: 'event-e1', type: 'event', title: 'Piano tuner', startTime: at, endTime: new Date(2027, 0, 2, 11), completed: false }] as unknown as TimelineItem[]
    const talk = { messages: [], send: vi.fn(), fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']
    const onHide = vi.fn()
    const page = (hidden: { item: string; day: string | null }[]) => <LiveDay {...{ talk, viewedDate: today, isToday: true, items, todo: [], onSelect: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn(),
      magic: { userId: 'u', members: [], use: new Map(), tasks: [], hidden, onHide } } as unknown as LiveDayProps} />
    const { rerender } = render(page([]))
    await userEvent.click(within(row('Piano tuner')).getByRole('button'))
    await userEvent.click(screen.getByRole('button', { name: 'Hide from timeline' }))
    expect(onHide).toHaveBeenLastCalledWith([items[0]], 'Piano tuner', true)
    rerender(page([{ item: 'event-e1', day: '2027-01-02' }]))
    expect(document.querySelector('.mgd-moment')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: '1 put away' }))
    await userEvent.click(within(screen.getByRole('region', { name: 'You hid these' })).getByRole('button', { name: 'Bring back Piano tuner' }))
    expect(onHide).toHaveBeenLastCalledWith([items[0]], 'Piano tuner', false)
    // Hidden on that day only.
    rerender(page([{ item: 'event-e1', day: '2027-01-01' }]))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(row('Piano tuner')).toBeInTheDocument()
  })
  it('joins that day’s version of a routine to it, checks off both, and keeps both when told', async () => {
    localStorage.clear()
    const today = new Date(2027, 0, 2), at = new Date(2027, 0, 2, 8)
    const walk = { id: 'task-w', type: 'task', title: 'Family walk', startTime: at, completed: false }, outing = { id: 'routine-o', type: 'routine', title: 'Family outing: walk or hike', startTime: at, completed: false, originalRoutine: { id: 'o' } }
    const talk = { messages: [], send: vi.fn(), fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']
    const onPair = vi.fn(), onToggleDone = vi.fn()
    const page = (hidden: { item: string; day: string | null }[]) => <LiveDay {...{ talk, viewedDate: today, isToday: true, items: [walk, outing], todo: [], onSelect: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn(), onToggleDone,
      magic: { userId: 'u', members: [], use: 'unknown', tasks: [], hidden, onPair } } as unknown as LiveDayProps} />
    const { rerender } = render(page([]))
    expect(document.querySelectorAll('.mgd-moment')).toHaveLength(1)
    await userEvent.click(document.querySelector('.mgd-moment button')!)
    await userEvent.click(screen.getByRole('button', { name: /done/i }))
    expect(onToggleDone.mock.calls.map(([i]) => i.id)).toEqual(['task-w', 'routine-o'])
    await userEvent.click(document.querySelector('.mgd-moment button')!)
    await userEvent.click(screen.getByRole('button', { name: 'Keep both' }))
    expect(onPair).toHaveBeenCalledWith('apart', expect.objectContaining({ routineId: 'o', title: 'Family walk' }))
    rerender(page([{ item: 'apart:o:family walk', day: null }]))
    expect(document.querySelectorAll('.mgd-moment')).toHaveLength(2)
  })
  it('changes a child’s goal, minutes and prize by hand, and never one already earned', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2027, 0, 5, 16, 20) })
    try {
      render(<LiveDaySample family />)
      await userEvent.click(screen.getByRole('button', { name: /^L?Liam/ }))
      await userEvent.click(screen.getByRole('button', { name: 'Change goals and prizes' }))
      const sheet = within(screen.getByRole('dialog', { name: 'Liam’s goals and prizes' }))
      expect(sheet.queryByRole('button', { name: /Build something/ })).toBeNull() // earned: stays
      await userEvent.click(sheet.getByRole('button', { name: /Play outside/ }))
      const form = within(sheet.getByRole('group', { name: 'Change Play outside' }))
      await userEvent.click(form.getByRole('button', { name: '40' }))
      await userEvent.type(form.getByLabelText(/A prize too/), 'I pick dessert.')
      // A stray tap outside doesn't lose it.
      await userEvent.keyboard('{Escape}')
      expect(sheet.getByText('Your changes aren’t saved.')).toBeInTheDocument()
      await userEvent.click(sheet.getByRole('button', { name: 'Keep changing' }))
      await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      const path = within(screen.getByRole('list', { name: 'Liam’s path to screen time' }))
      expect(path.getByText('Play outside').closest('li')).toHaveTextContent('Up to 40')
      expect(path.getByText('Play outside').closest('li')).toHaveTextContent('I pick dessert.')
    } finally { vi.useRealTimers() }
  })
  it('has no lists under the timeline', () => {
    render(<LiveDaySample family />)
    expect(screen.queryByRole('region', { name: 'Any time' })).toBeNull()
    expect(screen.queryByRole('region', { name: /How Liam/ })).toBeNull()
  })
  it('offers what it learned with a star, and stops when asked', async () => {
    localStorage.clear()
    const sat = (ago: number) => new Date(2027, 0, 9 - 7 * ago, 9)
    const onAdd = vi.fn(async () => true)
    const tasks = [1, 2].map((n) => ({ id: `w${n}`, title: 'Wash the car', completed: true, completedAt: sat(n), scheduledFor: sat(n) }))
    const talk = { messages: [], send: vi.fn(), fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']
    const props = { talk, viewedDate: new Date(2027, 0, 9), isToday: false, items: [], todo: [], actionsFor: () => null, onSelect: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn(), magic: { userId: 'u', members: [], use: new Map(), tasks, onAdd } } as unknown as LiveDayProps
    render(<LiveDay {...props} />)
    const idea = screen.getByRole('button', { name: /Wash the car.*Symphony’s idea/ })
    await userEvent.click(idea)
    expect(screen.getByRole('dialog')).toHaveTextContent('You did this on 2 of the last few Saturdays.')
    await userEvent.click(screen.getByRole('button', { name: 'Put it on today' }))
    expect(onAdd).toHaveBeenCalledWith('Wash the car', { day: props.viewedDate, time: '09:00' })
    await userEvent.click(idea)
    await userEvent.click(screen.getByRole('button', { name: 'Stop suggesting this' }))
    expect(screen.queryByText('Wash the car')).toBeNull()
    localStorage.clear()
  })

  it('tells Symphony what Undo took off the draft, so it does not come back', async () => {
    const held: { now?: CanvasActivity } = {}
    const Probe = ({ onReady }: { onReady: (a: CanvasActivity) => void }) => { onReady(useCanvasActivity()); return null }
    const talk = { messages: [], send: vi.fn(), fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']
    const props = { talk, viewedDate: new Date(2027, 0, 9), isToday: false, items: [], todo: [], actionsFor: () => null, onSelect: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn() } as unknown as LiveDayProps
    render(<CanvasActivityProvider snapshot={{ tasks: [], goals: [] }} writers={{ deleteTask: vi.fn(), updateTask: vi.fn(), deleteGoal: vi.fn(), updateGoal: vi.fn() }} refetch={vi.fn()}><LiveDay {...props} /><Probe onReady={(a) => { held.now = a }} /></CanvasActivityProvider>)
    const dinner = { key: 'a', op: 'add' as const, title: 'Dinner with the neighbours', date: '2027-01-09', time: '18:00' }
    const walk = { key: 'b', op: 'add' as const, title: 'Morning walk', date: '2027-01-09', time: '08:00' }
    act(() => held.now!.setChangeSet({ key: 's1', title: '1 change', ops: [dinner] }))
    act(() => held.now!.setChangeSet({ key: 's2', title: '2 changes', ops: [dinner, walk] }))
    expect(document.querySelectorAll('.mgd-moment')).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(document.querySelectorAll('.mgd-moment')).toHaveLength(1)
    expect(held.now!.takeChangeCard()).toMatchObject({ state: 'pending', ops: [{ title: 'Dinner with the neighbours' }], undone: ['Morning walk'] })
  })

  it('reads a plain entry by itself, with no AI, and hands it to Symphony when asked', async () => {
    const held: { now?: CanvasActivity } = {}
    const Probe = ({ onReady }: { onReady: (a: CanvasActivity) => void }) => { onReady(useCanvasActivity()); return null }
    const day = new Date(2031, 0, 11), at = new Date(2031, 0, 11, 10)
    const items = [{ id: 'routine-r7', type: 'routine', title: 'Reading', startTime: at, endTime: null, completed: false, originalRoutine: { id: 'r7', name: 'Reading', show_on_day_grid: true } }] as unknown as TimelineItem[]
    const send = vi.fn(), plain = vi.fn()
    const tree = (messages: unknown[]) => {
      const talk = { messages, send, plain, fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']
      const props = { talk, viewedDate: day, isToday: false, items, todo: [], actionsFor: () => null, onSelect: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn() } as unknown as LiveDayProps
      return <CanvasActivityProvider snapshot={{ tasks: [], goals: [] }} writers={{ deleteTask: vi.fn(), updateTask: vi.fn(), deleteGoal: vi.fn(), updateGoal: vi.fn() }} refetch={vi.fn()}><LiveDay {...props} /><Probe onReady={(a) => { held.now = a }} /></CanvasActivityProvider>
    }
    const type = async (text: string) => {
      fireEvent.change(screen.getByLabelText('Talk to Symphony'), { target: { value: text } })
      await userEvent.click(screen.getByRole('button', { name: 'Send' }))
    }
    const { rerender } = render(tree([]))

    await type('Park walk 8am-930am')
    const reply = 'Added “Park walk” at 8:00 AM, until 9:30 AM.'
    expect(plain).toHaveBeenCalledWith('Park walk 8am-930am', reply)
    expect(send).not.toHaveBeenCalled()
    expect(held.now!.changeSet?.ops).toMatchObject([{ op: 'add', title: 'Park walk', date: '2031-01-11', time: '08:00', minutes: 90 }])
    rerender(tree([{ id: 'u1', role: 'user', content: 'Park walk 8am-930am', timestamp: at }, { id: 'a1', role: 'assistant', content: reply, timestamp: at }]))
    expect(screen.getByText('No AI used')).toBeInTheDocument()

    // A second plain entry joins the first on the same draft; Undo takes back only the second.
    await type('push reading to 11am')
    expect(held.now!.changeSet?.ops.map((o) => o.op)).toEqual(['add', 'routine_move'])
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(held.now!.changeSet?.ops.map((o) => o.op)).toEqual(['add'])

    // Anything that isn't plain is Symphony's, and the mark goes.
    await type('What can wait?')
    expect(send).toHaveBeenCalledWith('What can wait?')
    expect(screen.queryByText('No AI used')).toBeNull()

    // Ask Symphony instead: the entry comes back off the draft, and Symphony hears the same words.
    send.mockClear()
    await type('Food shopping')
    rerender(tree([{ id: 'u2', role: 'user', content: 'Food shopping', timestamp: at }, { id: 'a2', role: 'assistant', content: 'Added “Food shopping” for any time today.', timestamp: at }]))
    expect(held.now!.changeSet?.ops.map((o) => o.title)).toEqual(['Park walk', 'Food shopping'])
    await userEvent.click(screen.getByRole('button', { name: 'Ask Symphony instead' }))
    await waitFor(() => expect(send).toHaveBeenCalledWith('Food shopping'))
    expect(held.now!.changeSet?.ops.map((o) => o.title)).toEqual(['Park walk'])
    expect(held.now!.takeChangeCard()).toMatchObject({ state: 'pending', undone: ['Food shopping'] })
  })

  it('redraws as they talk, steps back one change, and saves only when told', async () => {
    render(<LiveDaySample />)
    expect(screen.getByRole('status')).toHaveTextContent('As planned now')
    expect(screen.queryByRole('button', { name: 'Keep it' })).toBeNull()
    expect(row('Leave for school pickup')).toHaveTextContent('Overlaps')

    await say('I will get them early', /Pickup moves/)
    expect(row('Leave for school pickup')).toHaveTextContent('4:15 PM')
    expect(row('Leave for school pickup')).toHaveTextContent('Moved from 5:15 PM')
    expect(screen.getByRole('status')).toHaveTextContent('Not saved yet')

    await say('An hour of guitar', /open after boxing/)
    await say('After lunch', /Moved to 12:45/)
    expect(row('Guitar')).toHaveTextContent('Moved from 11:00 AM')

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(row('Guitar')).toHaveTextContent('11')
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.queryByText('Guitar')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled()
    // The answer about the draft is over once it is kept.
    expect(screen.queryByText(/Moved to 12:45|Pickup moves/)).toBeNull()
    expect(screen.getByText('Saved.')).toBeInTheDocument()
    // Taking the save back says so: it no longer reads "Saved".
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('As planned now'))
    expect(screen.queryByText('Saved.')).toBeNull()
    expect(screen.getByText('Taken back. What should we change?')).toBeInTheDocument()
  })

  it('Start over puts the day back as planned', async () => {
    render(<LiveDaySample />)
    await say('I will get them early', /Pickup moves/)
    await say('An hour of guitar', /open after boxing/)
    await userEvent.click(screen.getByRole('button', { name: 'Start over' }))
    expect(screen.getByRole('status')).toHaveTextContent('As planned now')
    expect(row('Leave for school pickup')).toHaveTextContent('5:15 PM')
    expect(screen.getByText(/^Taken back/)).toBeInTheDocument()
  })
})

describe('LiveDay with a kid', () => {
  it('draws everyone’s day from one conversation, and says what reaches the tablet', async () => {
    render(<LiveDaySample family />)
    expect(within(row('Play outside')).getByRole('button')).toHaveAccessibleName(/Liam/)
    await say('Dinner at 7', /Dinner is 7:00 for both/)
    // Dinner is one moment for everyone in it.
    expect(within(screen.getByLabelText('The day')).getAllByText('Dinner')).toHaveLength(1)
    expect(screen.getByText(/Keep it also puts Liam’s changes on their tablet/)).toBeInTheDocument()
    await userEvent.click(within(row('Dinner')).getByRole('button'))
    expect(screen.getByRole('dialog', { name: 'Dinner' })).toHaveTextContent('I use my regular voice and clear my place.')
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))

    await say('Ana is here until 5', /Ana’s visit is in/)
    expect(row('Build something with Ana')).toBeInTheDocument()
    expect(screen.getByLabelText('Liam’s day', { selector: ':not(h2)' })).toHaveTextContent('Off the day: Reading, 4:00')
    expect(screen.getByLabelText('A note about Liam’s day')).toHaveTextContent('They never see this')
  })

  it('adds goals to one walk, and previews the minutes until Undo', async () => {
    const url = window.location.href
    window.history.replaceState(null, '', '?family&walk')
    try {
      render(<LiveDaySample family />)
      const walk = row('Family walk'), minutes = (who: string) => screen.getByRole('button', { name: new RegExp(`^${who[0]}?${who}`) })
      expect(walk).not.toHaveTextContent('Up to')
      await say('Give Liam two goals for the walk', /I added a goal/)
      expect(row('Family walk')).toBe(walk)
      expect(walk).toHaveTextContent('Up to 60 min')
      // Still the family's: everyone is on it.
      expect(within(walk).getByRole('button')).toHaveAccessibleName(/Dana and You and Mia and Liam/)
      await userEvent.click(within(walk).getByRole('button'))
      const sheet = within(screen.getByRole('dialog', { name: 'Family walk' }))
      expect(sheet.getByRole('region', { name: 'Liam, 9:00 AM' })).toHaveTextContent('Walk home')
      expect(sheet.getByText('Up to 20 min')).toBeTruthy()
      expect(sheet.getByRole('region', { name: 'Liam, 9:00 AM' })).toHaveTextContent('Plus: I pick the music at lunch.Up to 40 min')
      // Nothing that exists only on the draft is offered for immediate marking.
      expect(sheet.queryByRole('group', { name: /How did Liam/ })).toBeNull()
      await userEvent.click(sheet.getByRole('button', { name: 'Close' }))
      await say('He did the first hour on his own', /Liam earned 20/)
      expect(minutes('Liam')).toHaveTextContent('20 min')
      expect(minutes('Mia')).toHaveTextContent('0 min')
      expect(walk).toHaveTextContent('20 of 60 min')
      expect(row('Screen time')).toHaveTextContent('20 min')
      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(walk).toHaveTextContent('Up to 60 min')
      expect(row('Screen time')).toHaveTextContent('Earn it first')
      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(walk).not.toHaveTextContent('Up to')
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
    await userEvent.click(within(row('Family walk')).getByRole('button'))
    const back = within(screen.getByRole('region', { name: 'Liam, 9:00 AM' }))
    expect(back.getByText('Way back')).toBeInTheDocument()
    await userEvent.click(back.getByRole('button', { name: /With help/ }))
    expect(mark).toHaveBeenCalledWith('back', 10)
    expect(kids[0].mark).not.toHaveBeenCalled()
    expect(select).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Everything about it' }))
    expect(select).toHaveBeenCalledWith('event-one')
  })

  it('asks how an hour went when you tap a child, and each answer adds to screen time at once', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2027, 0, 5, 16, 20) })
    try {
      render(<LiveDaySample family />)
      await userEvent.click(screen.getByRole('button', { name: /^L?Liam/ }))
      const tray = within(screen.getByRole('region', { name: 'How Liam’s day is going' }))
      expect(tray.getByRole('status')).toHaveTextContent('20 minutes earned')
      // The path: what was earned and why, and when it is used.
      const path = within(tray.getByRole('list', { name: 'Liam’s path to screen time' }))
      expect(path.getByText('Build something').closest('li')).toHaveTextContent('+20 minYou did it on your own')
      expect(path.getByText('Screen time').closest('li')).toHaveTextContent('Use 20 min')
      await userEvent.click(tray.getByRole('button', { name: /On their own/ }))
      expect(tray.getByRole('status')).toHaveTextContent('40 minutes earned')
      expect(row('Screen time')).toHaveTextContent('40 min')
      // The next one that has begun, then a hard hour: nothing is lost.
      expect(tray.getByRole('heading')).toHaveTextContent('Reading')
      await userEvent.click(tray.getByRole('button', { name: /Hard hour/ }))
      expect(tray.getByRole('status')).toHaveTextContent('40 minutes earned')
      // Nothing that hasn't begun is asked about or can be marked.
      expect(tray.queryByRole('heading')).toBeNull()
      await userEvent.click(within(row('Play outside')).getByRole('button'))
      expect(screen.queryByRole('group', { name: 'How did Liam do?' })).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'Close' }))
      // Opening an hour again is how you correct it.
      await userEvent.click(within(row('Reading')).getByRole('button'))
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /With help/ }))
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

  it('moves as soon as a change is worked out, offers to keep it only when the answer is in, and goes back if it fails', () => {
    const items = [{ id: 'e', type: 'task', originalTask: { id: 'e' }, title: 'Lunch', startTime: new Date(2027, 0, 5, 12), endTime: new Date(2027, 0, 5, 13), completed: false }] as unknown as TimelineItem[]
    const arriving = { key: 'a', title: 'Tuesday', ops: [{ key: 'a-0', op: 'add', title: 'Sledding', date: '2027-01-05', time: '15:00' }] }
    const talk = (over: object) => ({ messages: [], send: vi.fn(), fresh: vi.fn(), busy: true, error: null, ...over }) as unknown as LiveDayProps['talk']
    const props = { viewedDate: new Date(2027, 0, 5), isToday: false, items, todo: [], onSelect: vi.fn(), onToggleDone: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn() } as unknown as LiveDayProps
    const { rerender } = render(<LiveDay {...props} talk={talk({})} />)
    expect(screen.queryByText('Sledding')).toBeNull()
    rerender(<LiveDay {...props} talk={talk({ arriving })} />)
    expect(screen.getAllByText('Sledding').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Keep it' })).toBeNull()
    rerender(<LiveDay {...props} talk={talk({ busy: false, error: 'The assistant connection dropped.' })} />)
    expect(screen.queryByText('Sledding')).toBeNull()
  })

  it('ideas are choices: a tap says which one, and nothing changes before that', async () => {
    const send = vi.fn()
    const messages = [{ id: 'u', role: 'user', content: 'Ideas for dinner?' }, { id: 'a', role: 'assistant', content: 'Building went well on Tuesday.\nIdea: Set the table together, worth 20.\n- **Idea:** Pick the music if the plate is cleared.' }]
    render(<LiveDay {...{ viewedDate: new Date(2027, 0, 5), isToday: false, items: [], todo: [], onSelect: vi.fn(), onToggleDone: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn() } as unknown as LiveDayProps} talk={{ messages, send, fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']} />)
    const ideas = within(screen.getByRole('list', { name: 'Ideas' })).getAllByRole('button')
    expect(ideas.map((b) => b.textContent)).toEqual(['Set the table together, worth 20.', 'Pick the music if the plate is cleared.'])
    expect(screen.getByText('Building went well on Tuesday.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Keep it' })).toBeNull()
    await userEvent.click(ideas[1])
    expect(send).toHaveBeenCalledWith('Let’s do this one: Pick the music if the plate is cleared.')
  })

  it('measures itself when the day arrives after it opens', () => {
    const see = vi.fn()
    vi.stubGlobal('ResizeObserver', class { observe = see; disconnect() {} })
    const talk = { messages: [], send: vi.fn(), fresh: vi.fn(), busy: false, error: null } as unknown as LiveDayProps['talk']
    const props = { talk, viewedDate: new Date(2027, 0, 5), isToday: false, items: [], todo: [], actionsFor: () => null, onSelect: vi.fn(), onDateChange: vi.fn(), onClose: vi.fn() } as unknown as LiveDayProps
    const { rerender, container } = render(<LiveDay {...props} />)
    rerender(<LiveDay {...props} items={[{ id: 'e', type: 'event', title: 'Lunch', startTime: new Date(2027, 0, 5, 12), endTime: new Date(2027, 0, 5, 13), completed: false } as unknown as TimelineItem]} />)
    expect(row('Lunch')).toBeInTheDocument()
    expect(see.mock.calls.some(([el]) => el === container.querySelector('.mgd'))).toBe(true)
    vi.unstubAllGlobals()
  })

  it('plays the day without changing anything', async () => {
    const { container } = render(<LiveDaySample family />)
    await userEvent.click(screen.getByRole('button', { name: 'Play the day' }))
    await waitFor(() => expect(container.querySelector('.mgd-clock')).toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }))
    await userEvent.click(screen.getByRole('button', { name: /^(Stop|Back to now)$/ }))
    expect(container.querySelector('.mgd-clock')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Keep it' })).toBeNull()
  })

  it('hands-free: what is said while it thinks goes next, and words to say are large', async () => {
    render(<LiveDaySample family />)
    act(() => mic.hear('Dinner at 7'))
    act(() => { mic.hear('and Ana'); mic.hear('is here') })
    await screen.findByText(/and Ana is here/, undefined, { timeout: 3000 })
    await screen.findByText(/Ana’s visit is in/, undefined, { timeout: 3000 })
    act(() => mic.hear('He is melting down'))
    expect(await screen.findByRole('heading', { name: /I’m right here/ }, { timeout: 3000 })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('heading', { name: /I’m right here/ })).toBeNull()
  })
})

describe('pulling a person’s line', () => {
  const box = (l: number, t: number, w: number, h: number) => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h, x: l, y: t, toJSON: () => ({}) }) as DOMRect
  const pull = (from: Element, x: number, y: number, type = 'mouse') => {
    fireEvent.pointerDown(from, { pointerId: 1, pointerType: type, button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(window, { pointerId: 1, pointerType: type, clientX: x, clientY: y })
  }
  const letGo = (x: number, y: number) => fireEvent.pointerUp(window, { pointerId: 1, clientX: x, clientY: y })
  const open = () => {
    render(<LiveDaySample family />)
    for (const el of document.querySelectorAll<HTMLElement>('.mgd-moment')) el.getBoundingClientRect = () => box(5000, 5000, 1, 1)
  }
  const joinable = () => [...document.querySelectorAll<HTMLElement>('.mgd-moment')].find((c) => !c.classList.contains('is-shut') && !c.querySelector('button')!.getAttribute('aria-label')!.includes('Mia'))!

  it('joins what it is let go on, and a plain press still shows one person', async () => {
    open()
    const name = screen.getByRole('button', { name: /^Mia/ })
    pull(name, 3000, 3000)
    const card = joinable()
    card.getBoundingClientRect = () => box(400, 400, 100, 60)
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 450, clientY: 430 })
    expect(card).toHaveClass('is-joining')
    letGo(450, 430)
    expect(document.querySelector(`[data-key="${card.dataset.key}"] button`)!.getAttribute('aria-label')).toContain('Mia')
    fireEvent.click(name)
    expect(name).toHaveAttribute('aria-pressed', 'false')
    await new Promise((r) => setTimeout(r, 80))
    fireEvent.click(name)
    expect(name).toHaveAttribute('aria-pressed', 'true')
  })
  it('a finger that moves at once is scrolling, and Escape lets go of a line', () => {
    open()
    const name = screen.getByRole('button', { name: /^Mia/ })
    pull(name, 200, 200, 'touch')
    expect(document.querySelector('.is-pulling')).toBeNull()
    letGo(200, 200)
    pull(name, 200, 200)
    expect(document.querySelector('.is-pulling')).not.toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(document.querySelector('.is-pulling')).toBeNull()
  })
  it('does the same from the card with a tap or the keyboard', async () => {
    open()
    pull(screen.getByRole('button', { name: /^Mia/ }), 3000, 3000)
    const key = joinable().dataset.key
    letGo(3000, 3000)
    const button = () => document.querySelector<HTMLElement>(`[data-key="${key}"] button`)!
    await userEvent.click(button())
    const mia = within(screen.getByRole('group', { name: /^Who is on/ })).getByRole('button', { name: 'Mia' })
    await userEvent.click(mia)
    expect(mia).toHaveAttribute('aria-pressed', 'true')
    expect(button().getAttribute('aria-label')).toContain('Mia')
    await userEvent.click(mia)
    expect(button().getAttribute('aria-label')).not.toContain('Mia')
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
