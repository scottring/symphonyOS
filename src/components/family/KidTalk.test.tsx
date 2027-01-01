import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDLE_MS, PAUSE_MS, STUCK_MS } from '@/hooks/useHandsFree'
import { NO_DRAFT, type TalkSaved } from '@/lib/kids/kidTalk'
import { ASK_MS, KidTalk, type KidTalkProps } from './KidTalk'

class Rec {
  static all: Rec[] = []
  static get last() { return Rec.all.at(-1)! }
  onresult: ((e: unknown) => void) | null = null
  onerror: ((e: unknown) => void) | null = null
  onend: (() => void) | null = null
  start = vi.fn(); stop = vi.fn(); abort = vi.fn()
  constructor() { Rec.all.push(this) }
  hear(words: string, isFinal = true) { act(() => this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: words }], { isFinal })] })) }
}
const saved: TalkSaved = { today: '2027-01-02', deals: [], days: [{ day: '2027-01-02', earnsFor: '2027-01-02', tomorrow: '', marks: {}, blocks: [{ id: 'a', start: '12:00', what: 'Lunch', goal: '', earns: true }] }] }
const later = { reply: 'Lunch moves to 12:30. Put it on his tablet?', day: { when: 'today', blocks: [{ id: 'a', start: '12:30', what: 'Lunch', goal: '', earns: true }] } }
function show(over: Partial<KidTalkProps> = {}) {
  const p = { onAsk: vi.fn().mockResolvedValue(later), onSave: vi.fn().mockResolvedValue(NO_DRAFT), ...over }
  render(<KidTalk name="Liam" room="kroom" now={new Date(2027, 0, 2, 11, 30)} saved={saved} {...p} />)
  return p
}
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const open = () => fireEvent.click(screen.getByRole('button', { name: 'Start talking' }))

beforeEach(() => { vi.useFakeTimers(); Rec.all = []; vi.stubGlobal('SpeechRecognition', Rec) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('KidTalk, hands-free', () => {
  it('one tap, then a whole turn and a yes with no more taps', async () => {
    const p = show(); open()
    Rec.last.hear('push lunch back')
    await wait(PAUSE_MS - 200); expect(p.onAsk).not.toHaveBeenCalled()
    Rec.last.hear('half an hour')
    await wait(PAUSE_MS)
    expect(p.onAsk.mock.calls[0][0]).toEqual([{ role: 'user', content: 'push lunch back half an hour' }])
    expect(screen.getByText('12:30')).toBeTruthy()
    expect(p.onSave).not.toHaveBeenCalled()
    p.onAsk.mockResolvedValue({ reply: 'Ok.', save: true })
    Rec.last.hear('yes'); await wait(PAUSE_MS)
    expect(p.onSave).toHaveBeenCalledOnce()
    expect(screen.getByText('Saved. It’s on Liam’s tablet.')).toBeTruthy()
    expect(Rec.all).toHaveLength(1)
  })
  it('keeps what is said while it is thinking for the next turn', async () => {
    let answer: (v: unknown) => void = () => {}
    const p = show({ onAsk: vi.fn().mockImplementationOnce(() => new Promise((r) => { answer = r })).mockResolvedValue({ reply: 'Got it.' }) }); open()
    Rec.last.hear('he did great at breakfast'); await wait(PAUSE_MS)
    Rec.last.hear('and he got dressed'); await wait(PAUSE_MS)
    expect(p.onAsk).toHaveBeenCalledTimes(1)
    await act(async () => answer({ reply: 'Nice.' }))
    expect(vi.mocked(p.onAsk).mock.calls[1][0].at(-1)?.content).toBe('and he got dressed')
  })
  it('takes the iPhone app’s words after an ordinary pause', async () => {
    vi.stubGlobal('SpeechRecognition', Object.assign(Rec, { symphonyApp: true }))
    const p = show(); open()
    Rec.last.hear('he is melting down', false); await wait(PAUSE_MS)
    expect(p.onAsk).toHaveBeenCalledOnce()
    delete (Rec as { symphonyApp?: boolean }).symphonyApp
  })
  it('sends words a browser never finishes, once', async () => {
    const p = show(); open()
    Rec.last.hear('he is melting down', false); await wait(STUCK_MS)
    expect(p.onAsk).toHaveBeenCalledOnce()
    expect(Rec.last.abort).toHaveBeenCalled()
  })
  it('stays open when the browser closes it, and stops for a refusal, “stop listening” or a long quiet', async () => {
    const p = show(); open()
    act(() => Rec.last.onend?.()); await wait(200); expect(Rec.last.start).toHaveBeenCalledTimes(2)
    act(() => Rec.last.onerror?.({ error: 'not-allowed' }))
    expect(screen.getByRole('alert').textContent).toMatch(/microphone is off/)
    open(); Rec.last.hear('okay stop listening'); await wait(PAUSE_MS)
    expect(screen.getByRole('button', { name: 'Start talking' })).toBeTruthy()
    open(); await wait(IDLE_MS)
    expect(screen.getByRole('alert').textContent).toMatch(/few quiet minutes/)
    expect(p.onAsk).not.toHaveBeenCalled()
  })
  it('closes the microphone when the page goes', () => {
    const { unmount } = render(<KidTalk name="Liam" room="kroom" now={new Date()} saved={saved} onAsk={vi.fn()} onSave={vi.fn()} />)
    open(); unmount()
    expect(Rec.last.abort).toHaveBeenCalled()
  })
})

it('says when it did not save, and keeps it on screen', async () => {
  const p = show({ onSave: vi.fn().mockImplementation(async (d) => d) })
  fireEvent.click(screen.getByRole('button', { name: 'He’s melting down.' })); await wait(0)
  fireEvent.click(screen.getByRole('button', { name: 'Yes, put it on Liam’s tablet' })); await wait(0)
  expect(p.onSave).toHaveBeenCalledOnce()
  expect(screen.getByRole('alert').textContent).toMatch(/didn’t all save/)
  expect(screen.queryByText(/^Saved/)).toBeNull()
  expect(screen.getByText('12:30')).toBeTruthy()
})
it('gives the words back when it could not be reached', async () => {
  show({ onAsk: vi.fn().mockResolvedValue(null) })
  fireEvent.click(screen.getByRole('button', { name: 'He’s melting down.' })); await wait(0)
  expect((screen.getByLabelText('Or type to Symphony') as HTMLTextAreaElement).value).toBe('He’s melting down.')
})
it('stops waiting for an answer that never comes', async () => {
  show({ onAsk: vi.fn(() => new Promise(() => {})) })
  fireEvent.click(screen.getByRole('button', { name: 'He’s melting down.' })); await wait(ASK_MS)
  expect(screen.getByRole('alert').textContent).toMatch(/didn’t go through/)
  expect(screen.queryByText('Thinking…')).toBeNull()
})

it('puts words for the kid alone on the screen, then gives the day back', async () => {
  show({ children: <p>The day</p>, onAsk: vi.fn().mockResolvedValue({ reply: 'Stay close.', say_to_child: 'I’m right here.' }) })
  expect(screen.getByText('The day').parentElement).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'He’s melting down.' })); await wait(0)
  expect(screen.getByRole('heading', { name: 'I’m right here.' })).toBeTruthy()
  expect(screen.getByText('The day').parentElement).not.toBeVisible()
  expect(within(screen.getByRole('list', { name: 'Conversation' })).getAllByRole('listitem')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Back to the day' }))
  expect(screen.getByText('The day').parentElement).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'I’m right here.' })).toBeNull()
})
it('shows a drawn change in place of the day, says what it was, and counts it', async () => {
  const onState = vi.fn()
  show({ children: <p>The day</p>, onState })
  fireEvent.click(screen.getByRole('button', { name: 'He’s melting down.' })); await wait(0)
  expect(screen.getByText('Was Noon')).toBeTruthy()
  expect(screen.getByText('The day').parentElement).not.toBeVisible()
  expect(onState).toHaveBeenLastCalledWith(1, false)
})
it('closes the microphone when the day is changed by hand', () => {
  const p = { name: 'Liam', room: 'kroom', now: new Date(), saved, onAsk: vi.fn(), onSave: vi.fn() }
  const { rerender } = render(<KidTalk {...p} />)
  open(); rerender(<KidTalk {...p} away />)
  expect(Rec.last.onend).toBeNull()
})
