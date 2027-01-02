import { describe, expect, it, vi } from 'vitest'
import type { TimelineItem } from '@/types/timeline'
import { putPeople } from './putPeople'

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
