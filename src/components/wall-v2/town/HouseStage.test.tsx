import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { FamilyMember } from '@/types/family'
import { townNotes } from '@/lib/town/townNotes'
import type { OverviewRow } from '@/lib/wall/activity/overview'
import { HouseChip } from './HouseChip'
import { HouseStage } from './HouseStage'

const now = new Date(2026, 11, 16, 9)
const members = [{ id: 'sk', name: 'Scott' }] as FamilyMember[]
const notes = townNotes([
  { id: '1', title: 'Defrost the freezer', place: 'kitchen', scheduledFor: new Date(2026, 11, 16), assignedTo: 'sk' },
  { id: '2', title: 'Rake the leaves', place: 'yard' },
  { id: '3', title: 'Winter boots', place: 'wear', scheduledFor: new Date(2026, 11, 18) },
], now)

describe('the house on the kitchen wall', () => {
  it('says which places have something this week, and opens', () => {
    const onOpen = vi.fn()
    const { container } = render(<HouseChip notes={notes} onOpen={onOpen} />)
    fireEvent.click(screen.getByRole('button', { name: 'The house. Next 7 days: Kitchen, Shops and restaurants' }))
    expect(onOpen).toHaveBeenCalled()
    expect(container.querySelectorAll('.kt-light')).toHaveLength(1)
  })
  it('opens a room, ticks a thing off and takes it back', () => {
    const onDone = vi.fn(), onUndo = vi.fn()
    const { rerender } = render(<HouseStage notes={notes} members={members} onDone={onDone} onUndo={onUndo} />)
    expect(screen.getByText('Rake the leaves')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Kitchen, 1 to do' }))
    expect(screen.queryByText('Rake the leaves')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Mark Defrost the freezer done' }))
    expect(onDone).toHaveBeenCalledWith('1', 'Defrost the freezer')
    // The wall has re-read its list without it: the row keeps its place.
    rerender(<HouseStage notes={notes.filter((n) => n.id !== '1')} members={members} onDone={onDone} onUndo={onUndo} />)
    fireEvent.click(screen.getByRole('button', { name: /Defrost the freezer, done/ }))
    expect(onUndo).toHaveBeenCalledWith('1', 'Defrost the freezer')
  })
  it('moves a thing to another day, and a ticked one has no move (Scott, 2026-12-18)', () => {
    const onMove = vi.fn(), onDone = vi.fn()
    render(<HouseStage notes={notes} members={members} onDone={onDone} onUndo={vi.fn()} onMove={onMove} />)
    fireEvent.click(screen.getByRole('button', { name: 'Move Rake the leaves to another day' }))
    expect(onMove).toHaveBeenCalledWith('2')
    fireEvent.click(screen.getByRole('button', { name: 'Mark Rake the leaves done' }))
    expect(screen.queryByRole('button', { name: 'Move Rake the leaves to another day' })).toBeNull()
  })
  it('says where private things are when that building is opened from the town', () => {
    render(<HouseStage start="bank" notes={notes} members={members} onDone={vi.fn()} onUndo={vi.fn()} />)
    expect(screen.getByText(/stay on phones and computers/)).toBeTruthy()
  })
  it('goes to another building the family has something in', () => {
    render(<HouseStage notes={notes} members={members} onDone={vi.fn()} onUndo={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /^Administrative/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Shops/ }))
    expect(screen.getByText('Winter boots')).toBeTruthy()
  })
  describe('today’s to-dos, timed ones first (they left the Overview’s strip, 2026-12-19)', () => {
    const t = (key: string, title: string, o: Partial<OverviewRow> = {}): OverviewRow => ({ key, title, time: null, note: null, late: false, owners: [], ids: [key], open: null, ...o })
    const rows = [t('task-prius', 'Get the Prius washed', { note: 'Was due Tuesday', late: true, owners: ['sk'] }), t('task-gift', 'Wrap the gift'), t('routine-r', 'Puzzles', { ids: ['routine-r', 'routine-s'] }), t('task-1', 'Defrost the freezer')]
    const todo = (o = {}) => ({ rows, night: false, onDone: vi.fn(), onUndo: vi.fn(), onPush: vi.fn(), ...o })
    it('lists them on the whole house, each ticked where it stands and moved, and a placed one only once', () => {
      const td = todo(), onMove = vi.fn()
      render(<HouseStage notes={notes} members={members} onDone={vi.fn()} onUndo={vi.fn()} onMove={onMove} todo={td} />)
      expect(screen.getByRole('heading', { name: 'To do' })).toBeTruthy()
      expect(screen.getByText('Was due Tuesday, Scott')).toBeTruthy()
      expect(screen.getAllByText('Defrost the freezer')).toHaveLength(1)
      fireEvent.click(screen.getByRole('button', { name: 'Mark Puzzles done' }))
      expect(td.onDone.mock.calls).toEqual([['routine-r', 'Puzzles'], ['routine-s', undefined]])
      fireEvent.click(screen.getByRole('button', { name: 'Puzzles, done. Tap to undo' }))
      expect(td.onUndo).toHaveBeenCalledTimes(2)
      fireEvent.click(screen.getByRole('button', { name: 'Move Get the Prius washed to another day' }))
      expect(onMove).toHaveBeenCalledWith('prius')
      expect(screen.queryByRole('button', { name: 'Move Puzzles to another day' })).toBeNull()
      // By day, nothing is put off.
      expect(screen.queryByText(/Not tonight/)).toBeNull()
    })
    it('shows a timed routine and a timed task at their time, and ticking works (Scott, 2026-12-19)', () => {
      const td = todo({ rows: [t('routine-w', 'Weekend wake up', { time: null, note: 'Was 7:30' }), t('task-call', 'Call grandma', { time: '6:30' }), t('routine-t', 'Tidy together', { time: '7:15', ids: ['routine-t', 'routine-u'] })] }), onMove = vi.fn()
      render(<HouseStage notes={notes} members={members} onDone={vi.fn()} onUndo={vi.fn()} onMove={onMove} todo={td} />)
      expect(screen.getByText('Was 7:30')).toBeTruthy()
      expect(screen.getByText('6:30')).toBeTruthy()
      expect(screen.getByText('7:15')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Mark Tidy together done' }))
      expect(td.onDone.mock.calls).toEqual([['routine-t', 'Tidy together'], ['routine-u', undefined]])
      fireEvent.click(screen.getByRole('button', { name: 'Move Call grandma to another day' }))
      expect(onMove).toHaveBeenCalledWith('call')
      expect(screen.queryByRole('button', { name: 'Move Tidy together to another day' })).toBeNull()
    })
    it('keeps them to the whole house: a room shows its own', () => {
      render(<HouseStage notes={notes} members={members} onDone={vi.fn()} onUndo={vi.fn()} todo={todo()} />)
      fireEvent.click(screen.getByRole('button', { name: 'Kitchen, 1 to do' }))
      expect(screen.queryByRole('heading', { name: 'To do' })).toBeNull()
      expect(screen.getByText('Defrost the freezer')).toBeTruthy()
    })
    it('at night, what is left goes to tomorrow in two taps (Scott, 2026-12-18)', () => {
      const td = todo({ night: true })
      render(<HouseStage notes={notes} members={members} onDone={vi.fn()} onUndo={vi.fn()} todo={td} />)
      fireEvent.click(screen.getByRole('button', { name: 'Mark Wrap the gift done' }))
      fireEvent.click(screen.getByRole('button', { name: /Not tonight: move all 2 to tomorrow/ }))
      expect(td.onPush).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: /Tap again to move all 2 to tomorrow/ }))
      expect(td.onPush.mock.calls).toEqual([['task-prius'], ['task-1']])
    })
  })
})
