import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { FamilyMember } from '@/types/family'
import { townNotes } from '@/lib/town/townNotes'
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
})
