import { expect, it } from 'vitest'
import { phase, trainReport } from './tripPhase'
it('changes stages on Eastern time across midnight', () => {
  expect(
    ['24T21:07', '24T21:08', '24T23:58', '27T04:59', '27T05:00'].map((t) =>
      phase(Date.parse('2026-12-' + t + 'Z'))
    ),
  ).toEqual([0, 1, 2, 2, 3])
})
it('ignores stale reports, other dates and missing runs', () => {
  const updatedAt = '2026-12-24T21:12Z', now = Date.parse(updatedAt)
  const run = {
    trainNum: '176',
    updatedAt,
    stations: ['BAL', 'NYP'].map((code) => ({
      code,
      schDep: updatedAt,
      dep: updatedAt,
      arr: updatedAt,
      status: 'Departed',
    })),
  }
  expect(trainReport({ '176': [run] }, false, now)).toContain('4:12 PM')
  expect(trainReport({ '176': [run] }, false, now + 960000)).toMatch(
    /No recent/,
  )
  expect(trainReport({ '176': [run] }, true, now)).toMatch(/No live listing/)
  run.stations[0].schDep = '2026-12-23T21:12Z'
  expect(trainReport({ '176': [run] }, false, now)).toMatch(/No recent/)
})

import {hotelAddress} from './tripPhase'
it('isolates the street address from private reservation details',()=>{
 expect(hotelAddress('Hotel\n123 Example St, New York, NY 10001\nConfirmation 123456')).toBe('123 Example St, New York, NY 10001')
 expect(hotelAddress('123 Example St, New York, NY 10001 Confirmation 123456')).toBeUndefined()
})

import { stationSuggestion } from './tripPhase'
it('replaces draft station times but keeps a confirmed ride',()=>{
 expect(stationSuggestion(24,'Leave for the station','Ride still open · choose a ride under Prepare.')).toBe(true)
 expect(stationSuggestion(24,'Be at Baltimore Penn','Suggested buffer before departure.')).toBe(true)
 expect(stationSuggestion(24,'Leave for the station','Uber confirmed')).toBe(false)
})

it('distinguishes no listing from an unavailable feed',()=>{
 expect(trainReport({},false,Date.now())).toContain('No live listing yet')
})
