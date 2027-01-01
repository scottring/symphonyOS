import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { TimelineItem } from '@/types/timeline'
import type { FamilyMember } from '@/types/family'
import { ScheduleActionsProvider, type ScheduleActionsValue } from '@/contexts/ScheduleActionsContext'
import { CardActions } from './CardActions'

const members = [{ id: 'm1', name: 'Alex', initials: 'A', color: 'teal' }, { id: 'm2', name: 'Sam', initials: 'S', color: 'blue' }] as FamilyMember[]
const today = new Date(2027, 0, 4)
const thing = (over: Partial<TimelineItem>) => ({ startTime: null, endTime: null, completed: false, ...over }) as TimelineItem
const task = thing({ id: 'task-t1', type: 'task', title: 'Return the books', originalTask: { id: 't1', title: 'Return the books', bucket: 'timed', scheduledFor: today, isAllDay: true } as TimelineItem['originalTask'] })
const routine = thing({ id: 'routine-r1', type: 'routine', title: 'Feed the cat', originalRoutine: { id: 'r1', name: 'Feed the cat' } as TimelineItem['originalRoutine'] })
const event = thing({ id: 'event-g1', type: 'event', title: 'Lunch with Robin', originalEvent: { google_event_id: 'g1' } as TimelineItem['originalEvent'] })

function setup(item: TimelineItem, day = today, over: Partial<ScheduleActionsValue> = {}) {
  const ctx = {
    onToggleTask: vi.fn(), onToggleWaiting: vi.fn(), onUpdateTask: vi.fn(), onPushTask: vi.fn(), onDeleteTask: vi.fn(), onAssignTaskAll: vi.fn(),
    onAssignEventAll: vi.fn(), onAssignRoutineAll: vi.fn(), onSkipRoutine: vi.fn(), onMoveRoutineToDay: vi.fn(async () => true), onUpdateRoutine: vi.fn(),
    onUpdateEventContext: vi.fn(), onSkipEvent: vi.fn(), onRegisterUndo: vi.fn(), projects: [], contacts: [], lists: [], familyMembers: members, ...over,
  }
  const onOpen = vi.fn(), around = vi.fn()
  render(<ScheduleActionsProvider value={ctx as unknown as ScheduleActionsValue}><div onClick={around}><CardActions item={item} people={['m1']} day={day} onOpen={onOpen} /></div></ScheduleActionsProvider>)
  return { ctx, onOpen, around }
}
const click = (name: RegExp | string, role = 'button') => fireEvent.click(screen.getByRole(role, { name }))

describe('CardActions', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2027, 0, 4, 9)) })
  afterEach(() => vi.useRealTimers())

  it('assigns, sets the area and defers a task, without opening the card', async () => {
    const { ctx, around } = setup(task)
    click(/^Assign Return the books/)
    click(/Sam/, 'menuitemcheckbox')
    expect(ctx.onAssignTaskAll).toHaveBeenCalledWith('t1', ['m1', 'm2'])
    click('Set space'); click('Work')
    expect(ctx.onUpdateTask).toHaveBeenCalledWith('t1', { context: 'work' })
    click('Defer Return the books'); click(/^Tomorrow/, 'menuitem')
    expect(ctx.onPushTask).toHaveBeenCalledWith('t1', new Date(2027, 0, 5))
    await waitFor(() => expect(ctx.onRegisterUndo).toHaveBeenCalledWith(expect.stringMatching(/^Deferred to/), expect.any(Function)))
    expect(around).not.toHaveBeenCalled()
  })

  it('can defer with no day, and undo puts the day back', async () => {
    const { ctx } = setup(task)
    click('Defer Return the books'); click('Later', 'menuitem')
    expect(ctx.onPushTask).toHaveBeenCalledWith('t1', 'someday')
    await waitFor(() => expect(ctx.onRegisterUndo).toHaveBeenCalled())
    ctx.onRegisterUndo.mock.calls[0][1]()
    expect(ctx.onUpdateTask).toHaveBeenCalledWith('t1', expect.objectContaining({ bucket: 'timed', scheduledFor: today }))
  })

  it('offers no undo when nothing was written', async () => {
    const { ctx } = setup(task, today, { onPushTask: vi.fn(async () => false) })
    click('Defer Return the books'); click(/^Tomorrow/, 'menuitem')
    await Promise.resolve(); await Promise.resolve()
    expect(ctx.onRegisterUndo).not.toHaveBeenCalled()
  })

  it('on a later day, never offers to defer to an earlier one', () => {
    const { ctx } = setup(task, new Date(2027, 0, 12))
    click('Defer Return the books')
    expect(screen.queryByRole('menuitem', { name: /^Tomorrow/ })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: /weekend/ })).toBeNull()
    expect(screen.getByRole('menuitem', { name: 'Later' })).toBeTruthy()
    click(/^Next day/)
    expect(ctx.onPushTask).toHaveBeenCalledWith('t1', new Date(2027, 0, 13))
  })

  it('moves or skips one time of a routine', () => {
    const { ctx } = setup(routine)
    click('Defer Feed the cat'); click(/Skip this time/, 'menuitem')
    expect(ctx.onSkipRoutine).toHaveBeenCalledWith('r1')
    click('Defer Feed the cat'); click(/^Tomorrow/, 'menuitem')
    expect(ctx.onMoveRoutineToDay).toHaveBeenCalledWith('r1', new Date(2027, 0, 5))
  })

  it('deletes only after a second press', () => {
    const { ctx } = setup(task)
    click('More for Return the books'); click('Delete', 'menuitem')
    expect(ctx.onDeleteTask).not.toHaveBeenCalled()
    click('Delete for good?', 'menuitem')
    expect(ctx.onDeleteTask).toHaveBeenCalledWith('t1')
  })

  it('an appointment has people, area and skip, and never a delete', () => {
    const { ctx, onOpen } = setup(event)
    expect(screen.queryByRole('button', { name: /^Defer/ })).toBeNull()
    click('More for Lunch with Robin')
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull()
    click('Open or change the time', 'menuitem')
    expect(onOpen).toHaveBeenCalledWith('event-g1')
    click('More for Lunch with Robin'); click('Skip this time', 'menuitem')
    expect(ctx.onSkipEvent).toHaveBeenCalledWith('g1')
  })

  it('draws nothing for a planned meal', () => {
    setup(thing({ id: 'event-meal:1', type: 'event', title: 'Dinner', originalEvent: {} as TimelineItem['originalEvent'] }))
    expect(screen.queryByRole('group')).toBeNull()
  })
})
