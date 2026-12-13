import { describe, it, expect } from 'vitest';
import { ownersOf, boardOwnersOf } from './wallLanes';
import { HOUSEHOLD_ID } from './wallEventAttribution';
import type { TimelineItem } from '@/types/timeline';
import type { FamilyMember } from '@/types/family';

const member = (id: string, name: string): FamilyMember =>
  ({ id, name, initials: name.slice(0, 2).toUpperCase() }) as FamilyMember;
const SCOTT = member('s', 'Scott');
const IRIS = member('i', 'Iris');

const item = (o: Partial<TimelineItem>): TimelineItem =>
  ({ id: 'x', type: 'event', title: 'thing', startTime: null, endTime: null, completed: false, ...o }) as TimelineItem;

describe('ownersOf', () => {
  it('drops an unassigned task: a chore never speaks for a person', () => {
    expect(ownersOf(item({ type: 'task', title: 'Wash bookbags' }), [SCOTT])).toEqual([]);
  });

  it('carries every owner of a shared routine', () => {
    expect(ownersOf(item({ type: 'routine', owners: ['s', 'i'], assignedTo: 's' }), [SCOTT, IRIS])).toEqual(['s', 'i']);
  });
});

describe('boardOwnersOf', () => {
  it('gives an unassigned task to the household instead of dropping it', () => {
    expect(boardOwnersOf(item({ type: 'task', title: 'Wash bookbags' }), [SCOTT])).toEqual([HOUSEHOLD_ID]);
  });

  it('leaves an assigned task with the person it belongs to', () => {
    expect(boardOwnersOf(item({ type: 'task', title: 'Reference calls', assignedTo: 's' }), [SCOTT])).toEqual(['s']);
  });

  it('still drops an event that attribution deliberately excluded', () => {
    const holiday = item({
      type: 'event', title: 'Thanksgiving', allDay: true,
      originalEvent: { calendar_id: 'en.usa#holiday@group.v.calendar.google.com' },
    } as Partial<TimelineItem>);
    expect(boardOwnersOf(holiday, [SCOTT])).toEqual([]);
  });
});
