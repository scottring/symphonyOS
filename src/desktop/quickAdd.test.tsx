// The floating Quick Add and the main window, talking over a pretend Mac shell.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'

const insertInboxTask = vi.hoisted(() => vi.fn(async () => true))
vi.mock('./captureInsert', () => ({ insertInboxTask }))
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false }) }))

import { QuickAddPage } from './QuickAddPage'
import { useQuickAddHost, type Said } from './useQuickAddHost'
import { ANSWER_WITHIN_MS } from './quickAddLink'

const sent: Array<[string, unknown]> = []
let ears: Map<string, Set<(e: { payload: unknown }) => void>>
const emit = async (event: string, payload?: unknown) => {
  // Through JSON, as the real shell does it: a Date arrives as text.
  const p = payload === undefined ? undefined : JSON.parse(JSON.stringify(payload))
  sent.push([event, p])
  ears.get(event)?.forEach((fn) => fn({ payload: p }))
}
const shown = () => act(async () => { await emit('quickadd:shown', null) })

beforeEach(() => {
  sent.length = 0
  ears = new Map()
  insertInboxTask.mockClear()
  window.__TAURI__ = { event: { emit, listen: async (event, cb) => {
    if (!ears.has(event)) ears.set(event, new Set())
    ears.get(event)!.add(cb)
    return () => { ears.get(event)?.delete(cb) }
  } } }
})
afterEach(() => { delete window.__TAURI__; vi.useRealTimers() })

function Main({ rich = vi.fn(async () => {}), go = vi.fn(), fail = false, act: onAction = vi.fn() }: { rich?: (...a: never[]) => unknown; go?: (g: unknown) => void; fail?: boolean; act?: () => void }) {
  const [said, setSaid] = useState<Said | null>(null)
  useQuickAddHost({
    names: { projects: [], contacts: [], familyMembers: [{ id: 'm1', name: 'Ella' }], calendars: { '': 'Home' } },
    save: {
      add: async (title: string) => { if (fail) throw new Error('no'); setSaid({ message: `Added to Inbox: ${title}`, actions: [{ label: 'Go to inbox', onClick: vi.fn() }, { label: 'Today', onClick: onAction }] }) },
      rich, note: vi.fn(), scratchpad: vi.fn(async () => true), events: vi.fn(async () => true),
    },
    said,
    onGo: go,
  })
  return null
}
const box = () => screen.getByRole('textbox')
const type = (text: string) => fireEvent.change(box(), { target: { value: text } })
const enter = () => act(async () => { fireEvent.keyDown(box(), { key: 'Enter' }) })
const start = (main: React.ReactNode = <Main />) => render(<MemoryRouter>{main}<QuickAddPage /></MemoryRouter>)

describe('floating Quick Add', () => {
  it('shows nothing until the shortcut, then only the box', async () => {
    start()
    expect(screen.queryByRole('dialog')).toBeNull()
    await shown()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('saves through the main window and says where it went', async () => {
    const onAction = vi.fn()
    start(<Main act={onAction} />)
    await shown()
    type('milk')
    await enter()
    expect(await screen.findByText('Added to Inbox: milk')).toBeInTheDocument()
    expect(insertInboxTask).not.toHaveBeenCalled()
    // "Today" acts in place; the box stays.
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(onAction).toHaveBeenCalled()
    expect(sent.some(([e]) => e === 'quickadd:open-main')).toBe(false)
    // "Go to inbox" goes to Symphony.
    fireEvent.click(screen.getByRole('button', { name: 'Go to inbox' }))
    expect(sent.some(([e]) => e === 'quickadd:open-main')).toBe(true)
  })

  it('hands dates over as dates', async () => {
    const rich = vi.fn(async (data: { scheduledFor?: Date }) => { void data })
    start(<Main rich={rich} />)
    await shown()
    type('call the vet tomorrow 2pm')
    await enter()
    await waitFor(() => expect(rich).toHaveBeenCalled())
    expect(rich.mock.calls[0][0].scheduledFor).toBeInstanceOf(Date)
    expect(rich.mock.calls[0][0].scheduledFor!.getHours()).toBe(14)
  })

  it('puts the words in the Inbox if Symphony never answers', async () => {
    start(null)
    await shown()
    type('milk')
    vi.useFakeTimers()
    await enter()
    await act(async () => { await vi.advanceTimersByTimeAsync(ANSWER_WITHIN_MS + 10) })
    expect(insertInboxTask).toHaveBeenCalledWith('u1', 'milk')
    expect(screen.getByTestId('quick-add-said')).toHaveTextContent('went to your Inbox')
  })

  it('ignores a request it wakes up to late, so nothing is added twice', async () => {
    const rich = vi.fn()
    start(<Main rich={rich} />)
    await act(async () => { await emit('quickadd:do', { id: 'x', at: Date.now() - ANSWER_WITHIN_MS, kind: 'rich', args: [{ title: 'old' }] }) })
    expect(rich).not.toHaveBeenCalled()
  })

  it('says so when a save fails, and keeps the words', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    start(<Main fail />)
    await shown()
    type('milk')
    await enter()
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved: “milk”')
    expect(insertInboxTask).not.toHaveBeenCalled()
  })

  it('takes a search to Symphony with the words', async () => {
    const go = vi.fn()
    start(<Main go={go} />)
    await shown()
    type('dentist')
    fireEvent.click(screen.getByRole('button', { name: /Find “dentist”/ }))
    expect(go).toHaveBeenCalledWith({ what: 'find', text: 'dentist' })
    expect(sent.some(([e]) => e === 'quickadd:open-main')).toBe(true)
  })

  it('goes when you click away from it empty, and stays with words in it', async () => {
    start()
    await shown()
    vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    vi.useFakeTimers()
    type('half a thought')
    fireEvent.blur(window)
    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
    expect(sent.some(([e]) => e === 'quickadd:close')).toBe(false)
    type('')
    fireEvent.blur(window)
    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
    expect(sent.some(([e]) => e === 'quickadd:close')).toBe(true)
  })
})
