import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { WeekConversation, type WeekConversationProps } from './WeekConversation'
import { conflict, schedule } from '@/lib/week/askWeek'
import type { Block } from '../../../../supabase/functions/_shared/weekDraft'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: () => ({ abortSignal: () => Promise.resolve({ data: surface.value, error: null }) }),
    auth: { getSession: async () => ({ data: { session: { user: { id: 'a' }, access_token: 'fixture' } } }) },
  },
}))
const surface = { value: 'member' }
const block: Block = {
  title: 'Draft article',
  date: '2090-12-31',
  start: '10:00',
  minutes: 120,
  question: '',
  context: 'work',
}
const props: WeekConversationProps = {
  owner: 'a',
  storageKey: 'a-week',
  tasks: [],
  status: 'Calendar partial',
  spans: [],
  onSelect: vi.fn(),
  onSave: vi.fn(async () => true),
  days: [
    {
      key: block.date,
      date: new Date(2090, 11, 31),
      entries: [
        {
          kind: 'event',
          id: 'event-1',
          title: 'Dentist',
          time: new Date(2090, 11, 31, 9),
          end: new Date(2090, 11, 31, 10),
          completed: false,
        },
        { kind: 'routine', id: 'routine-1', title: 'Hidden', completed: false, onWeek: false },
      ],
      notes: [],
      available: [],
      foldedRoutines: [],
      dinners: [],
    },
  ],
}
const fetcher = vi.fn()
function send(value: string) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value } })
  fireEvent.click(screen.getByRole('button', { name: 'Send to planner' }))
}
async function open(expected = true) {
  fireEvent.click(screen.getByRole('button', { name: /Plan my week with AI|Review week draft/ }))
  if (expected) await screen.findByText('Planning with Claude')
}
beforeEach(() => {
  vi.clearAllMocks()
  surface.value = 'member'
  sessionStorage.clear()
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const request = JSON.parse(String(init.body))
    if (request.probe) return Promise.resolve(Response.json({ planner: 'week-draft-v1' }))
    return fetcher(url, init)
  })
  vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (this: HTMLDialogElement) {
    this.open = true
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
describe('Week conversation', () => {
  it('proposes from visible items, requests a revision, and saves only on explicit action', async () => {
    const v = render(<WeekConversation {...props} />)
    await open()
    fetcher.mockResolvedValueOnce(
      Response.json({ reply: 'Any noise?', blocks: [{ ...block, start: '09:30' }] }),
    )
    send('I need two hours before lunch')
    expect(await screen.findByText('Overlaps Dentist')).toBeInTheDocument()
    expect(screen.queryByText('Save private task')).toBeNull()
    expect(props.onSave).not.toHaveBeenCalled()
    const body = JSON.parse(fetcher.mock.calls[0][1].body)
    expect(body.mode).toBe('week-draft')
    expect(body.messages).toBeUndefined()
    expect(body.week.visible.join()).toContain('Dentist')
    expect(body.week.visible.join()).not.toContain('Hidden')
    fetcher.mockResolvedValueOnce(Response.json({ reply: 'How about ten?', blocks: [block] }))
    send('After the appointment')
    const save = await screen.findByText('Save private task')
    expect(JSON.parse(fetcher.mock.calls[1][1].body).week.draft[0].start).toBe('09:30')
    expect(props.onSave).not.toHaveBeenCalled()
    fireEvent.click(save)
    await screen.findByText(/Saved as a private task/)
    expect(props.onSave).toHaveBeenCalledWith(block, expect.any(String))
    v.unmount()
    render(<WeekConversation {...props} storageKey="b-week" owner="b" />)
    await open(false)
    expect(screen.queryByText('How about ten?')).toBeNull()

    await screen.findByText(/signing in again/)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it('keeps an unresolved block, draft and words when a correction fails', async () => {
    render(<WeekConversation {...props} />)
    await open()
    fetcher.mockResolvedValueOnce(
      Response.json({ reply: 'One check.', blocks: [{ ...block, question: 'Who has the kids?' }] }),
    )
    send('Help with the week')
    await screen.findByText('Who has the kids?')
    expect(screen.queryByText('Save private task')).toBeNull()
    fetcher.mockResolvedValueOnce(Response.json({ error: 'offline' }, { status: 502 }))
    send('Our plans changed')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('earlier draft'))
    expect(screen.getByRole('textbox')).toHaveValue('Our plans changed')
    expect(screen.getByText('Who has the kids?')).toBeInTheDocument()
    expect(props.onSave).not.toHaveBeenCalled()
  })
  it('blocks past, internal and calendar conflicts and allows adjoining blocks', () => {
    const { busy } = schedule(props.days, [], [], 'partial')
    const now = new Date(2090, 11, 31, 8)
    expect(conflict(block, [block], busy, now)).toBe('')
    expect(conflict(block, [block, { ...block, start: '11:59' }], busy, now)).toContain('Overlaps')
    expect(conflict(block, [block], busy, new Date(2091, 0, 1))).toContain('passed')
  })

  it('preserves protected family time through a revision, reload and Undo', async () => {
    const view = render(<WeekConversation {...props} />)
    await open()
    const protectedTime = { ...block, start: '14:00', context: 'personal', title: 'Kids', minutes: 240 }
    fetcher.mockResolvedValueOnce(Response.json({ reply: 'Keep this afternoon?', blocks: [protectedTime] }))
    send('Keep four hours free for the kids')
    fireEvent.click(await screen.findByText('Protect time'))
    view.unmount()
    render(<WeekConversation {...props} />)
    await open()
    expect(screen.getByText('Time protected')).toBeInTheDocument()
    fetcher.mockResolvedValueOnce(
      Response.json({ reply: 'Try later?', blocks: [{ ...block, start: '15:00' }] }),
    )
    send('It will be too noisy to write before lunch')
    await screen.findByText('Overlaps Kids')
    const pending = JSON.parse(fetcher.mock.calls[1][1].body).week
    expect(pending.visible[0]).toContain('PROTECTED')
    expect(pending.draft).toHaveLength(0)
    expect(screen.queryByText('Save private task')).toBeNull()
    fireEvent.click(screen.getByText('Undo draft change'))
    expect(screen.queryByText('Draft article')).toBeNull()
    expect(screen.getByText('Time protected')).toBeInTheDocument()
    expect(props.onSave).not.toHaveBeenCalled()
  })
  it('checks overnight commitments and dinner but leaves all-day notices as context', () => {
    const date = block.date
    const night = {
      id: 'night',
      title: 'Night shift',
      start_time: '2090-12-30T23:00:00',
      end_time: date + 'T11:00:00',
    }
    const closure = { ...night, title: 'School closed', all_day: true, end_time: '2091-01-02T00:00:00' }
    const dinner = { id: 'meal', title: 'Dinner', startTime: date + 'T18:00:00', endTime: date + 'T19:00:00' }
    const day = { ...props.days[0], entries: [], dinners: [{ event: dinner, label: 'Family dinner' }] }
    const { busy, visible } = schedule(
      [day],
      [],
      [night, closure].map((event) => ({ event, from: date, to: date, title: event.title })),
      'visible',
    )
    expect(visible.join()).toContain('School closed')
    expect(busy).toHaveLength(2)
    expect(conflict(block, [], busy, new Date(2089, 0))).toContain('Night shift')
    expect(conflict({ ...block, start: '17:00' }, [], busy, new Date(2089, 0))).toContain('Family dinner')
    expect(conflict({ ...block, start: '11:00' }, [], busy, new Date(2089, 0))).toBe('')
  })
  it('keeps the conversation local when only the device model is ready', async () => {
    const server = vi.fn(async () => Response.json({ error: 'messages is required' }, { status: 400 }))
    vi.stubGlobal('fetch', server)
    const prompt = vi.fn(async () => JSON.stringify({ reply: 'Try ten?', blocks: [block] }))
    const destroy = vi.fn()
    vi.stubGlobal('LanguageModel', {
      availability: async () => 'available',
      create: async () => ({ prompt, destroy }),
    })
    render(<WeekConversation {...props} />)
    await open(false)
    await screen.findByText('Planning with On-device AI')
    expect(screen.queryByRole('checkbox')).toBeNull()
    send('A difficult morning')
    await screen.findByText('Try ten?')
    expect(server).toHaveBeenCalledOnce()
    expect(JSON.stringify(server.mock.calls)).not.toContain('Dentist')
    expect(prompt).toHaveBeenCalledOnce()
    expect(destroy).toHaveBeenCalledOnce()
  })
  it('does not pretend to answer or start a model download if no provider is ready', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'unavailable' }, { status: 400 }))
    const create = vi.fn()
    vi.stubGlobal('LanguageModel', { availability: async () => 'downloadable', create })
    render(<WeekConversation {...props} />)
    await open(false)
    await screen.findByText('Retry connection')
    send('Help me')
    expect(screen.getByRole('textbox')).toHaveValue('Help me')
    expect(screen.getByRole('button', { name: 'Send to planner' })).toBeDisabled()
    expect(create).not.toHaveBeenCalled()
    expect(props.onSave).not.toHaveBeenCalled()
  })

  it.each([
    ['downloadable', 'Set up on-device AI'],
    ['downloading', 'Show download progress'],
  ])('requires a click for %s and keeps the week out of setup', async (state, action) => {
    const server = vi.fn(async () => Response.json({}, { status: 400 }))
    vi.stubGlobal('fetch', server)
    const availability = vi.fn().mockResolvedValueOnce(state).mockResolvedValue('available')
    const destroy = vi.fn()
    const prompt = vi.fn(async () => JSON.stringify({ reply: 'How about ten?', blocks: [block] }))
    let finish!: () => void
    const waiting = new Promise<void>((resolve) => { finish = resolve })
    const create = vi.fn(async ({ monitor }) => {
      monitor?.({ addEventListener: (_: string, cb: (e: { loaded: number }) => void) => cb({ loaded: 0.36 }) })
      await waiting
      return { prompt, destroy }
    })
    vi.stubGlobal('LanguageModel', { availability, create })
    render(<WeekConversation {...props} />)
    await open(false)
    const setup = await screen.findByRole('button', { name: action })
    send('Help me write')
    expect(create).not.toHaveBeenCalled()
    fireEvent.click(setup)
    await screen.findByText(/36%/)
    expect(JSON.stringify(create.mock.calls)).not.toMatch(/Dentist|Help me write/)
    expect(screen.getByRole('button', { name: 'Send to planner' })).toBeDisabled()
    finish()
    await screen.findByText('Planning with On-device AI')
    expect(screen.getByRole('textbox')).toHaveValue('Help me write')
    expect(prompt).not.toHaveBeenCalled()
    expect(destroy).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Send to planner' }))
    await screen.findByText('How about ten?')
    expect(server).toHaveBeenCalledOnce()
    expect(prompt).toHaveBeenCalledOnce()
    expect(props.onSave).not.toHaveBeenCalled()
  })

  it('handles unsupported browsers without offering setup', async () => {
    vi.stubGlobal('fetch', async () => Response.json({}, { status: 400 }))
    vi.stubGlobal('LanguageModel', undefined)
    render(<WeekConversation {...props} />)
    await open(false)
    await screen.findByText(/up-to-date Chrome/)
    expect(screen.queryByText('Set up on-device AI')).toBeNull()
    expect(screen.getByRole('button', { name: 'Send to planner' })).toBeDisabled()
  })

  it('checks membership again after setup before revealing the draft', async () => {
    vi.stubGlobal('fetch', async () => Response.json({}, { status: 400 }))
    sessionStorage.setItem(props.storageKey, JSON.stringify({
      turns: [{ role: 'assistant', text: 'private words' }], blocks: [block],
    }))
    vi.stubGlobal('LanguageModel', {
      availability: async () => 'downloadable',
      create: async () => ({ destroy: vi.fn() }),
    })
    render(<WeekConversation {...props} />)
    await open(false)
    const setup = await screen.findByText('Set up on-device AI')
    surface.value = 'display'
    fireEvent.click(setup)
    await screen.findByText('Open Week in your private Symphony account.')
    expect(screen.queryByText('private words')).toBeNull()
    expect(screen.queryByText(block.title)).toBeNull()
  })

  it('allows recovery from a failed download without losing the prompt', async () => {
    vi.stubGlobal('fetch', async () => Response.json({}, { status: 400 }))
    vi.stubGlobal('LanguageModel', {
      availability: async () => 'downloadable',
      create: async () => { throw new DOMException('failed', 'NotAllowedError') },
    })
    render(<WeekConversation {...props} />)
    await open(false)
    const setup = await screen.findByText('Set up on-device AI')
    send('Help me write')
    fireEvent.click(setup)
    await screen.findByText(/couldn’t finish setup/)
    fireEvent.click(screen.getByText('Retry connection'))
    await screen.findByText('Set up on-device AI')
    expect(screen.getByRole('textbox')).toHaveValue('Help me write')
  })

  it('refuses a paired display before reading the draft or contacting either model', async () => {
    surface.value = 'display'
    const availability = vi.fn()
    vi.stubGlobal('LanguageModel', { availability })
    sessionStorage.setItem(
      props.storageKey,
      JSON.stringify({ turns: [{ role: 'assistant', text: 'private words' }], blocks: [block] }),
    )
    render(<WeekConversation {...props} />)
    await open(false)
    await screen.findByText('Open Week in your private Symphony account.')
    expect(screen.queryByText('private words')).toBeNull()
    expect(screen.queryByText(block.title)).toBeNull()
    expect(availability).not.toHaveBeenCalled()
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('keeps a failed save available for a retry with the same id', async () => {
    const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    render(<WeekConversation {...props} onSave={onSave} />)
    await open()
    fetcher.mockResolvedValueOnce(Response.json({ reply: 'How about ten?', blocks: [block] }))
    send('Find time for my article')
    fireEvent.click(await screen.findByText('Save private task'))
    await screen.findByText(/Couldn’t confirm/)
    fireEvent.click(screen.getByText('Save private task'))
    await screen.findByText(/Saved as a private task/)
    expect(onSave.mock.calls[1][1]).toBe(onSave.mock.calls[0][1])
  })
})
