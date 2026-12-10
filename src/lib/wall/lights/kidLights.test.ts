import { describe, expect, it } from 'vitest'
import type { HaState } from './homeAssistant'
import { isStale, nearestColor, nearestStep, roomLights, serviceFor, type RoomLight } from './kidLights'

const st = (entity_id: string, state: string, attributes: HaState['attributes'] = {}): HaState => ({ entity_id, state, attributes })

describe('the lights the wall reports for the kids', () => {
  it('reads brightness, colour and what each bulb can do, lights only', () => {
    const got = roomLights([
      st('light.ella_room', 'on', { friendly_name: 'Ella room', brightness: 128, rgb_color: [255, 0, 0], supported_color_modes: ['xy', 'color_temp'] }),
      st('light.porch', 'off', { supported_color_modes: ['onoff'] }),
      st('switch.fan', 'on'),
      st('light.Bad-Id', 'on'),
    ])
    expect(got.map((l) => l.id)).toEqual(['light.ella_room', 'light.porch'])
    expect(got[0]).toMatchObject({ name: 'Ella room', on: true, brightness: 50, rgb: [255, 0, 0], dims: true, colors: true, whites: true })
    expect(got[1]).toMatchObject({ name: 'porch', on: false, brightness: null, rgb: null, dims: false, colors: false, whites: false })
  })
})

describe('what an ask turns into for Home Assistant', () => {
  const color: RoomLight = { id: 'light.ella_room', name: 'Ella', on: false, unavailable: false, brightness: null, rgb: null, dims: true, colors: true, whites: true }
  const white: RoomLight = { ...color, id: 'light.lamp', colors: false }
  const plain: RoomLight = { ...color, id: 'light.plain', dims: false, colors: false, whites: false }
  const ask = (entity_id: string, over: Partial<{ is_on: boolean; brightness: number | null; color: string | null }> = {}) =>
    ({ id: 'x', entity_id, is_on: true, brightness: null, color: null, ...over })

  it('turns off', () => {
    expect(serviceFor(ask('light.ella_room', { is_on: false }), [color])).toEqual({ name: 'turn_off', data: { entity_id: 'light.ella_room' } })
  })
  it('sends a colour as rgb and a white as a colour temperature', () => {
    expect(serviceFor(ask('light.ella_room', { brightness: 40, color: 'blue' }), [color])?.data).toEqual({ entity_id: 'light.ella_room', brightness_pct: 40, rgb_color: [40, 90, 255] })
    expect(serviceFor(ask('light.ella_room', { color: 'warm' }), [color])?.data).toEqual({ entity_id: 'light.ella_room', color_temp_kelvin: 2700 })
    expect(serviceFor(ask('light.lamp', { color: 'daylight' }), [white])?.data).toEqual({ entity_id: 'light.lamp', color_temp_kelvin: 5000 })
  })
  it('leaves out what the bulb cannot do', () => {
    expect(serviceFor(ask('light.lamp', { color: 'red' }), [white])?.data).toEqual({ entity_id: 'light.lamp' })
    expect(serviceFor(ask('light.plain', { brightness: 40, color: 'red' }), [plain])?.data).toEqual({ entity_id: 'light.plain' })
  })
  it('carries out nothing for a light Home Assistant does not have', () => {
    expect(serviceFor(ask('light.kitchen'), [color])).toBeNull()
    expect(serviceFor(ask('switch.door'), [color])).toBeNull()
  })
})

describe('the tablet', () => {
  it('says the lights are quiet when the wall has not reported for three minutes', () => {
    const now = Date.parse('2026-12-10T20:00:00Z')
    expect(isStale(new Date(now - 60_000), now)).toBe(false)
    expect(isStale(new Date(now - 4 * 60_000), now)).toBe(true)
    expect(isStale(null, now)).toBe(true)
  })
  it('shows the nearest swatch and brightness step picked', () => {
    expect(nearestColor([40, 92, 250])).toBe('blue')
    expect(nearestColor([10, 10, 10])).toBeNull()
    expect(nearestStep(45)).toBe(40)
    expect(nearestStep(null)).toBeNull()
  })
})
