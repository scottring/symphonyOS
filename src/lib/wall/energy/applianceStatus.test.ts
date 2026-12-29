import { describe, expect, it } from 'vitest'
import { applianceObserver, MAX_GAP } from './applianceStatus'

const start = new Date(2026, 0, 2, 8).getTime()
const power = (device: string, state: string) => ({
  entity_id: 'binary_sensor.' + device + '_power', state, attributes: {},
})
const min = 60_000

describe('Sense notifications', () => {
  it('stays quiet on startup and ignores non-appliances and similar names', () => {
    const observe = applianceObserver()
    expect(observe([power('dryer', 'off'), power('electric_vehicle', 'off'), power('dishwasher', 'off'),
      power('washer_motor', 'on'), power('heat', 'on'), power('tumble_dryer', 'on')], start)).toEqual([])
    expect(observe([power('dishwasher', 'on')], start).map(r => r.kind)).toEqual(['dishwasher'])
    expect(observe([power('washing_machine', 'on'), power('washer', 'on')], start)).toEqual([])
  })

  it.each([
    ['electric_vehicle', 'Car is charging', 2, 'Charging stopped'],
    ['dryer', 'Dryer is running', 5, 'Dryer likely finished'],
    ['washer', 'Washer is running', 10, 'Washer likely finished'],
    ['washing_machine', 'Washer is running', 10, 'Washer likely finished'],
    ['dishwasher', 'Dishwasher is running', 15, 'Dishwasher likely finished'],
  ] as const)('waits through pauses and retires the notice for %s', (id, live, delay, end) => {
    const observe = applianceObserver()
    const read = (minutes: number, state = 'off') => observe([power(id, state)], start + minutes * min)
    for (let t = 0; t < 2; t += .5) expect(read(t, 'on')[0].text).toBe(live)
    for (let t = 2; t < 2 + delay; t += .5) expect(read(t)).toEqual([])
    for (let t = 2 + delay; t < 32 + delay; t += .5) expect(read(t)[0].text).toBe(end)
    expect(read(32 + delay)).toEqual([])
  })

  it('keeps the original start on a short pause and cancels a finish on restart', () => {
    const observe = applianceObserver()
    const poll = (minutes: number, state: string) => observe([power('dryer', state)], start + minutes * min)
    const first = poll(0, 'on')
    poll(.5, 'on')
    poll(1, 'off')
    expect(poll(1.5, 'on')).toEqual(first)
    for (let t = 2; t < 7; t += .5) expect(poll(t, 'off')).toEqual([])
    expect(poll(7, 'off')[0].text).toMatch(/likely/)
    expect(poll(7.5, 'on')[0].text).toBe('Dryer is running')
    expect(poll(8, 'on')[0].note).not.toBe(first[0].note)
  })

  it('drops unavailable, missing, brief, and interrupted readings without announcing a finish', () => {
    for (const fault of ['unavailable', 'unknown', 'missing', 'gap', 'brief']) {
      const observe = applianceObserver()
      const on = power('electric_vehicle', 'on')
      observe([on], start)
      if (fault !== 'brief') {
        observe([on], start + 30_000)
        observe([on], start + min)
        if (fault !== 'gap') observe(fault === 'missing' ? [] : [power('electric_vehicle', fault)], start + min + 1000)
      }
      const off = start + (fault === 'gap' ? min + MAX_GAP + 1 : fault === 'brief' ? 15000 : min + 15000)
      for (let t = 0; t < 5 * min; t += 15000) expect(observe([power('electric_vehicle', 'off')], off + t)).toEqual([])
    }
  })
})
