import { describe, expect, it } from 'vitest'
import { chargingCoverage, type Adapter, type ChargingKit, type Device, type Lead, type Source } from './coverage'

// Every household, device and place here is made up.
const device = (id: string, over: Partial<Device> = {}): Device => ({ id, name: id, who: 'Robin', input: 'usb-c', watts: 20, travels: true, ...over })
const lead = (id: string, over: Partial<Lead> = {}): Lead => ({ id, name: id, carrier: 'Robin', where: 'packed', from: 'usb-c', to: 'usb-c', maxWatts: 60, ...over })
const hub = (id: string, over: Partial<Source> = {}): Source => ({
  id, name: id, carrier: 'Robin', where: 'packed', wall: 'us', totalWatts: 60,
  ports: [{ plug: 'usb-c', watts: 30 }, { plug: 'usb-c', watts: 30 }], ...over,
})
const adapter = (id: string, over: Partial<Adapter> = {}): Adapter => ({ id, name: id, carrier: 'Robin', where: 'packed', from: 'us', to: 'uk', ...over })
const run = (kit: Partial<ChargingKit>) => chargingCoverage({ outlet: 'us', devices: [], leads: [], sources: [], adapters: [], ...kit })
const statuses = (kit: Partial<ChargingKit>) => run(kit).devices.map((d) => d.status)
const tablets = [device('tablet 1'), device('tablet 2', { who: 'Jo' })]

describe('two identical tablets', () => {
  const one = { devices: tablets, leads: [lead('cable')], sources: [hub('hub')] }

  it('never counts one cable twice', () => {
    const result = run(one)
    expect(result.covered).toBe(false)
    expect(result.devices.map((d) => d.status).sort()).toEqual(['ready', 'short'])
    expect(result.shortages).toEqual([expect.objectContaining({ kind: 'lead', plug: 'usb-c', required: 2, packed: 1, remaining: 1 })])
    expect(result.nextQuestion).toBeNull()
  })
  it('needs one cable when a tablet stays home', () => {
    expect(statuses({ ...one, devices: [tablets[0], { ...tablets[1], travels: false }] })).toEqual(['ready', 'home'])
  })
  it('accepts one cable only for the tablets that take turns', () => {
    const turns = [['tablet 1', 'tablet 2']]
    const result = run({ ...one, turns })
    expect(result.covered).toBe(true)
    expect(result.shared.map((s) => s.item.id)).toEqual(['cable', 'hub'])
    const third = run({ ...one, devices: [...tablets, device('reader')], turns })
    expect(third.shortages[0]).toMatchObject({ required: 2, remaining: 1 })
  })
  it('names the hub both depend on', () => {
    const result = run({ ...one, leads: [lead('a'), lead('b')] })
    expect(result.covered).toBe(true)
    expect(result.shared).toEqual([{ item: expect.objectContaining({ id: 'hub' }), devices: ['tablet 1', 'tablet 2'] }])
  })
  it('asks whether a tablet is coming only while there is a gap', () => {
    const devices = [tablets[0], { ...tablets[1], travels: null }]
    expect(run({ ...one, devices }).nextQuestion).toBe('Is tablet 2 coming?')
    expect(run({ ...one, devices, leads: [lead('a'), lead('b')] }).unresolved).toEqual([])
  })
})

describe('what fits', () => {
  const usbA = hub('old brick', { ports: [{ plug: 'usb-a', watts: 30 }] })
  it('rejects a cable that does not fit the device or the port', () => {
    expect(run({ devices: [device('phone')], leads: [lead('c', { to: 'micro' })], sources: [hub('hub')] }).devices[0].missing).toBe('lead')
    expect(run({ devices: [device('phone')], leads: [lead('c')], sources: [usbA] }).devices[0].missing).toBe('port')
  })
  it('asks about an unknown plug instead of ticking it', () => {
    const result = run({ devices: [device('watch', { input: 'puck', watts: 5 })], leads: [lead('watch puck', { to: 'puck', from: null })], sources: [hub('hub')] })
    expect(result.devices[0].status).toBe('check')
    expect(result.covered).toBe(false)
    expect(result.nextQuestion).toBe('Which plug is on the power end of watch puck?')
  })
  it('skips the question when known gear already covers it', () => {
    const result = run({ devices: [device('phone')], leads: [lead('mystery', { from: null }), lead('known')], sources: [hub('hub')] })
    expect(result).toMatchObject({ covered: true, unresolved: [], nextQuestion: null })
  })
  it('uses a supply with its own cable for the laptop alone', () => {
    const supply = hub('laptop supply', { totalWatts: 90, ports: [{ plug: 'barrel', watts: 90, attached: true }] })
    const laptop = device('laptop', { input: 'barrel', watts: 65 })
    expect(statuses({ devices: [laptop, device('phone')], leads: [lead('c')], sources: [supply] })).toEqual(['ready', 'short'])
  })
})

describe('power', () => {
  const two = { devices: tablets, leads: [lead('a'), lead('b')] }
  it('counts what the hub gives at once, and lets turns fix it', () => {
    const weak = { ...two, sources: [hub('hub', { totalWatts: 30 })] }
    expect(run(weak).shortages[0]).toMatchObject({ kind: 'power', remaining: 1 })
    expect(run({ ...weak, turns: [['tablet 1', 'tablet 2']] }).covered).toBe(true)
  })
  it('asks for a shared limit only when it is shared', () => {
    const sources = [hub('hub', { totalWatts: null })]
    expect(run({ ...two, sources }).nextQuestion).toBe('How many watts does hub give in total?')
    expect(run({ ...two, devices: [tablets[0]], sources }).covered).toBe(true)
  })
  it('rejects a port or cable too weak for the device', () => {
    const laptop = [device('laptop', { watts: 65 })]
    expect(run({ devices: laptop, leads: [lead('c', { maxWatts: 100 })], sources: [hub('hub')] }).devices[0].missing).toBe('power')
    const strong = [hub('big', { totalWatts: 100, ports: [{ plug: 'usb-c', watts: 100 }] })]
    expect(run({ devices: laptop, leads: [lead('c')], sources: strong }).devices[0].missing).toBe('power')
  })
  it('gives the strong port to the device that needs it', () => {
    const sources = [hub('hub', { totalWatts: 100, ports: [{ plug: 'usb-c', watts: 65 }, { plug: 'usb-c', watts: 20 }] })]
    expect(statuses({ devices: [device('phone'), device('laptop', { watts: 60 })], leads: [lead('a'), lead('b')], sources })).toEqual(['ready', 'ready'])
  })
})

describe('kits and what stays home', () => {
  it('never lets a packed part complete a kit', () => {
    const [phone] = run({ devices: [device('phone')], leads: [lead('cable', { where: 'in-use' })], sources: [hub('hub')] }).devices
    expect(phone).toMatchObject({ status: 'pack', toPack: [{ id: 'cable' }] })
    expect(statuses({ devices: [device('phone')], sources: [hub('hub')] })).toEqual(['short'])
  })
  it('prefers packed gear to gear still in a drawer', () => {
    expect(statuses({ devices: [device('phone')], leads: [lead('a', { where: 'owned' }), lead('b')], sources: [hub('hub')] })).toEqual(['ready'])
  })
  it('leaves out a tablet that became a kiosk, and its cable', () => {
    const kiosk = device('hall kiosk', { travels: false })
    const result = run({ devices: [kiosk, device('tablet')], leads: [lead('kiosk cable', { where: 'home' })], sources: [hub('hub')] })
    expect(result.devices.map((d) => d.status)).toEqual(['home', 'short'])
    expect(result.shortages[0]).toMatchObject({ required: 1, remaining: 1, devices: ['tablet'] })
  })
})

describe('another household, abroad', () => {
  const trip = { outlet: 'uk', devices: [device('e-reader', { who: 'Priya', input: 'micro', watts: 10 }), device('camera', { who: 'Tomas', watts: 15 })], leads: [lead('m', { to: 'micro' }), lead('c')], sources: [hub('cube')] }
  it('needs one wall adapter for the hub, not one per device', () => {
    expect(run(trip).devices.map((d) => d.missing)).toEqual(['adapter', 'adapter'])
    expect(run({ ...trip, adapters: [adapter('uk adapter')] }).covered).toBe(true)
    expect(run({ ...trip, adapters: [adapter('eu adapter', { to: 'eu' })] }).covered).toBe(false)
  })
  it('asks once about an unknown adapter or outlet', () => {
    const result = run({ ...trip, adapters: [adapter('drawer adapter', { to: null })] })
    expect(result.devices.map((d) => d.status)).toEqual(['check', 'check'])
    expect(result.unresolved).toEqual([expect.objectContaining({ about: 'drawer adapter', devices: ['e-reader', 'camera'] })])
    expect(run({ ...trip, outlet: null }).unresolved).toHaveLength(1)
  })
  it.each([['all packed', 9], ['nothing packed', 0], ['half packed', 5]] as const)('stays quick with a full bag, %s', (_, packed) => {
    const where = (i: number) => (i < packed ? 'packed' : 'owned')
    const kit = {
      devices: Array.from({ length: 12 }, (_, i) => device('d' + i, { watts: 5 + (i % 4) })),
      leads: Array.from({ length: 9 }, (_, i) => lead('c' + i, { maxWatts: 50 + i, where: where(i) })),
      sources: [1, 2, 3, 4, 5].map((i) => hub('h' + i, { totalWatts: 60 + i })),
    }
    const before = structuredClone(kit)
    const start = performance.now()
    expect(run(kit).shortages[0]).toMatchObject({ kind: 'lead', required: 12, packed, remaining: 3 })
    expect(performance.now() - start).toBeLessThan(2000)
    expect(kit).toEqual(before)
  }, 60_000)
})
