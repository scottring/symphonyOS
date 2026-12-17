// Regression coverage for the "first/next item" preview picker
// (WallCalendar's tomorrowPreview).
//
// SECTIONS_ORDER lists 'allday' FIRST, which is right for rendering a whole
// day top-to-bottom but wrong for "what's the next thing": all-day events
// carry a midnight startTime, so walking SECTIONS_ORDER would preview an
// all-day event ("Trash day") ahead of a real timed morning commitment
// ("School run"). This is the test that would have caught that defect.

import { describe, it, expect } from 'vitest'
import { PREVIEW_SECTIONS } from './tomorrowPreview'

describe('PREVIEW_SECTIONS', () => {
  it('puts allday last and excludes unscheduled', () => {
    expect(PREVIEW_SECTIONS).toEqual([
      'earlyMorning', 'morning', 'afternoon', 'evening', 'night', 'allday',
    ])
  })
})
