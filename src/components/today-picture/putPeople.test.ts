import { describe, expect, it, vi } from 'vitest'
import type { TimelineItem } from '@/types/timeline'
import type { Routine } from '@/types/actionable'
import { putPeople, showRoutine } from './putPeople'

const writers = () => ({ onAssignTaskAll: vi.fn(), onAssignEventAll: vi.fn(), onAssignRoutineAll: vi.fn(), onRegisterUndo: vi.fn<(m: string, undo: () => void) => void>() })

describe('putPeople', () => {
  it('leaves a task’s Undo to the writer that makes its own', () => {
    const w = writers()
    putPeople(w, { id: 'task-t', type: 'task', originalTask: { id: 't' } } as TimelineItem, ['a', 'b'], ['a'], 'B joined')
    expect(w.onAssignTaskAll).toHaveBeenCalledWith('t', ['a', 'b'])
    expect(w.onRegisterUndo).not.toHaveBeenCalled()
  })
  it.each([['event', 'event-g1', 'onAssignEventAll', 'g1'], ['routine', 'routine-r1#2', 'onAssignRoutineAll', 'r1']] as const)('puts a %s back as it was on Undo', (type, id, writer, bare) => {
    const w = writers()
    putPeople(w, { id, type } as TimelineItem, ['a', 'b'], ['a'], 'B joined')
    expect(w[writer]).toHaveBeenLastCalledWith(bare, ['a', 'b'])
    expect(w.onRegisterUndo.mock.calls[0][0]).toBe('B joined')
    w.onRegisterUndo.mock.calls[0][1]()
    expect(w[writer]).toHaveBeenLastCalledWith(bare, ['a'])
  })
})

describe('showRoutine', () => {
  it('keeps it on the timeline for good, and Undo puts both switches back', () => {
    const w = { onUpdateRoutine: vi.fn(), onRegisterUndo: vi.fn<(m: string, undo: () => void) => void>() }
    showRoutine(w, { id: 'r', name: 'Water plants', show_on_timeline: false } as Routine, true)
    expect(w.onUpdateRoutine).toHaveBeenCalledWith('r', { show_on_timeline: true, show_on_day_grid: true })
    w.onRegisterUndo.mock.calls[0][1]()
    expect(w.onUpdateRoutine).toHaveBeenLastCalledWith('r', { show_on_timeline: false, show_on_day_grid: false })
  })
})
