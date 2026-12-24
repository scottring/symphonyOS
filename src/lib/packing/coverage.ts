/** Can everything that travels be charged? Pure: no list, network or household
 *  facts. `null` always means "nobody has confirmed this" and is never guessed. */
export type Plug = string
type Known<T> = T | null
interface Thing { id: string; name: string }
export interface Device extends Thing { who: string; input: Known<Plug>; watts: Known<number>; travels: Known<boolean> }
/** `home`: it stays behind, so it can never cover a travelling device. */
export type Whereabouts = 'packed' | 'planned' | 'owned' | 'in-use' | 'home'
interface Gear extends Thing { carrier: string; where: Whereabouts }
/** `from` is the power end, `to` the device end. */
export interface Lead extends Gear { from: Known<Plug>; to: Known<Plug>; maxWatts: Known<number> }
/** `attached`: the port ends in its own cable, as on a laptop supply. */
export interface Port { plug: Known<Plug>; watts: Known<number>; attached?: boolean }
export interface Source extends Gear { wall: Known<Plug>; totalWatts: Known<number>; ports: Port[] }
/** Wall adapter: takes a supply's `from` plug, fits a `to` outlet. */
export interface Adapter extends Gear { from: Known<Plug>; to: Known<Plug> }
export interface ChargingKit {
  outlet: Known<Plug>; devices: Device[]; leads: Lead[]; sources: Source[]; adapters: Adapter[]
  /** Groups of device ids the family has agreed to charge one after another. */
  turns?: string[][]
}

export type Missing = 'lead' | 'port' | 'power' | 'adapter'
export interface Fact { about: string; fact: string; question: string; devices: string[] }
/** `pack`: we own it all but some is not in a bag. `check`: a fact is missing. */
export type Status = 'ready' | 'pack' | 'check' | 'short' | 'home'
export interface DeviceCoverage { device: Device; status: Status; uses: Gear[]; toPack: Gear[]; missing: Missing | null }
/** Counts are charging places: devices taking turns need one between them. */
export interface Shortage { kind: Missing; plug: Known<Plug>; required: number; packed: number; remaining: number; devices: string[] }
export interface Coverage {
  covered: boolean; devices: DeviceCoverage[]; shortages: Shortage[]
  shared: { item: Gear; devices: string[] }[]; unresolved: Fact[]; nextQuestion: string | null
}
type Ask = Omit<Fact, 'devices'>
interface Chain { device: Device; holder: string; lead: Lead | null; source: Source; port: number; adapter: Adapter | null; asks: Ask[] }
interface Plan { score: number; chains: Chain[] }
const RANK: Missing[] = ['lead', 'port', 'power', 'adapter']
const gearOf = (c: Chain): Gear[] => [c.lead, c.source, c.adapter].filter((g) => g !== null)
const unpacked = (c: Chain) => gearOf(c).filter((g) => g.where !== 'packed')
/** Two ends that match, or might: an unknown is asked about, never ruled out. */
const fits = (a: Known<Plug>, b: Known<Plug>) => a === null || b === null || a === b
const total = (list: Iterable<number>) => [...list].reduce((a, b) => a + b, 0)
const plain = (g: Gear | null) => g && { ...g, id: '', name: '', carrier: '' }
/** Covering more devices wins, then having it packed, then the fewest unknowns. */
const score = (c: Chain) => (c.asks.length ? 100 - 10 * Math.min(c.asks.length, 9) - unpacked(c).length : 1e6 - 1e3 * unpacked(c).length)

export function chargingCoverage(kit: ChargingKit): Coverage {
  const brought = <T extends Gear>(items: T[]) => items.filter((g) => g.where !== 'home')
  const [leads, sources, adapters] = [brought(kit.leads), brought(kit.sources), brought(kit.adapters)]
  const groupOf = (d: Device) => (kit.turns ?? []).findIndex((ids) => ids.includes(d.id))
  const holderOf = (d: Device) => (groupOf(d) < 0 ? 'device ' + d.id : 'turns ' + groupOf(d))
  const going = kit.devices.filter((d) => d.travels !== false)
  const slots = sources.flatMap((source) => source.ports.map((port, at) => ({ source, port, at, name: `port ${at + 1}` })))

  /** Every way to charge one device with what `used` leaves, or the furthest it got. */
  function options(device: Device, used: Chain[]) {
    const holder = holderOf(device)
    const chains = new Map<string, Chain>()
    let reached = 0
    const passes = (ok: boolean, stage: Missing) => { if (ok) reached = Math.max(reached, RANK.indexOf(stage)); return ok }
    const others = used.filter((c) => c.holder !== holder)
    for (const lead of [null, ...leads]) for (const { source, port, at, name } of slots) {
      if (!lead !== !!port.attached || (lead && others.some((c) => c.lead === lead))) continue
      const asks: Ask[] = []
      const ask = (value: unknown, t: Thing, fact: string, question: string) => { if (value === null) asks.push({ about: t.id, fact, question }) }
      const [end, plug] = lead ? [lead, lead.to] : [source, port.plug]
      const free = (!lead || fits(lead.from, port.plug)) && !others.some((c) => c.source === source && c.port === at)
      if (!passes(fits(device.input, plug), 'port') || !passes(free, 'power')) continue
      // Different holders draw at once; one holder's devices draw in turn.
      const onSource = used.filter((c) => c.source === source)
      const load = new Map([[holder, device.watts ?? 0]])
      for (const c of onSource) load.set(c.holder, Math.max(load.get(c.holder) ?? 0, c.device.watts ?? 0))
      const strong = Math.min(port.watts ?? Infinity, lead?.maxWatts ?? Infinity) >= (device.watts ?? 0)
      if (!passes(strong && total(load.values()) <= (source.totalWatts ?? Infinity), 'adapter')) continue
      ask(device.input, device, 'input', `Which plug does ${device.name} charge with?`)
      ask(plug, end, lead ? 'to' : name + ' plug', `Which plug is on the device end of ${end.name}?`)
      if (lead) ask(lead.from, lead, 'from', `Which plug is on the power end of ${lead.name}?`)
      if (lead) ask(port.plug, source, name + ' plug', `Which plug does ${name} on ${source.name} take?`)
      if (lead) ask(lead.maxWatts, lead, 'maxWatts', `How many watts can ${lead.name} carry?`)
      ask(port.watts, source, name + ' watts', `How many watts does ${name} on ${source.name} give?`)
      if (load.size > 1) ask(source.totalWatts, source, 'totalWatts', `How many watts does ${source.name} give in total?`)
      for (const d of [device, ...(load.size > 1 ? onSource.map((c) => c.device) : [])]) ask(d.watts, d, 'watts', `How many watts does ${d.name} need?`)
      ask(source.wall, source, 'wall', `Which wall plug does ${source.name} have?`)
      ask(kit.outlet, { id: 'destination', name: '' }, 'outlet', 'Which wall outlets does the place you are staying have?')
      const spare = onSource.length ? [onSource[0].adapter] : fits(source.wall, kit.outlet) ? [null] : adapters.filter((a) => !used.some((c) => c.adapter === a))
      for (const adapter of spare) {
        if (adapter && !(fits(adapter.from, source.wall) && fits(adapter.to, kit.outlet))) continue
        const chain: Chain = { device, holder, lead, source, port: at, adapter, asks: [...asks] }
        if (adapter && (adapter.from === null || adapter.to === null)) chain.asks.push({ about: adapter.id, fact: 'fit', question: `Does ${adapter.name} fit ${source.name} and a ${kit.outlet} outlet?` })
        // Interchangeable gear is tried once, which keeps the search small.
        const same = JSON.stringify([used.some((c) => c.lead === lead) ? lead?.id : plain(lead), onSource.length ? source.id : plain(source), onSource.some((c) => c.port === at) ? at : port, plain(adapter)])
        if (!chains.has(same)) chains.set(same, chain)
      }
    }
    return { chains: [...chains.values()].sort((a, b) => score(b) - score(a)), missing: RANK[reached] }
  }

  // The most the remaining devices could score, so the search can stop early.
  const alone = going.map((d) => options(d, []).chains.slice(0, 1).reduce((_, c) => score(c), 0))
  const places = kit.turns?.length ? Infinity : Math.min(slots.length, leads.length + slots.filter((s) => s.port.attached).length)
  const most = (at: number, taken: number) => total(alone.slice(at).sort((a, b) => b - a).slice(0, places - taken))
  const seen = new Map<string, Plan>()
  function best(at: number, used: Chain[]): Plan {
    if (at === going.length) return { score: 0, chains: [] }
    // Every fully packed path needs either a packed lead or a captive cable.
    // A remaining path with unpacked gear can score at most 999000.
    const freePacked = leads.filter(l => l.where === 'packed' && !used.some(c => c.lead === l)).length
      + slots.filter(s => s.port.attached && !used.some(c => c.source === s.source && c.port === s.at)).length
    const count = Math.min(going.length - at, places - used.length)
    const ceiling = kit.turns?.length ? Infinity : count * 1e6 - Math.max(0, count - freePacked) * 1000
    // Only what is taken matters, not who has it, unless they share by turns.
    const held = (c: Chain) => (groupOf(c.device) < 0 ? '' : c.holder)
    const key = JSON.stringify([at, used.flatMap((c) => [c.lead?.id + held(c), c.source.id + '#' + c.port + held(c) + ':' + (c.device.watts ?? c.device.id), c.adapter?.id + '@' + c.source.id]).sort()])
    const known = seen.get(key)
    if (known) return known
    let plan: Plan = { score: -1, chains: [] }
    for (const chain of options(going[at], used).chains) {
      if (plan.score >= Math.min(ceiling, most(at, used.length), score(chain) + most(at + 1, used.length + 1))) break
      const rest = best(at + 1, [...used, chain])
      if (score(chain) + rest.score > plan.score) plan = { score: score(chain) + rest.score, chains: [chain, ...rest.chains] }
    }
    const without = plan.score < Math.min(ceiling, most(at + 1, used.length)) ? best(at + 1, used) : plan
    if (without.score > plan.score) plan = without
    seen.set(key, plan)
    return plan
  }
  const { chains } = best(0, [])
  const devices = kit.devices.map((device): DeviceCoverage => {
    const chain = chains.find((c) => c.device === device)
    const none = { device, uses: [], toPack: [], missing: null }
    if (device.travels === false) return { ...none, status: 'home' }
    if (!chain) return { ...none, status: 'short', missing: options(device, chains).missing }
    const toPack = unpacked(chain)
    return { device, status: chain.asks.length ? 'check' : toPack.length ? 'pack' : 'ready', uses: gearOf(chain), toPack, missing: null }
  })
  const count = (list: DeviceCoverage[]) => new Set(list.map((d) => holderOf(d.device))).size
  const shortages: Shortage[] = []
  for (const { device, missing } of devices) {
    if (!missing || shortages.some((s) => s.kind === missing && s.plug === device.input)) continue
    const alike = devices.filter((d) => d.status !== 'home' && d.device.input === device.input)
    const short = alike.filter((d) => d.missing === missing)
    shortages.push({ kind: missing, plug: device.input, required: count(alike), packed: count(alike.filter((d) => d.status === 'ready')), remaining: count(short), devices: short.map((d) => d.device.id) })
  }
  const covered = devices.every((d) => d.status === 'ready' || d.status === 'home')
  // Whether something is coming only matters while the plan has a gap.
  const doubts = going.filter((d) => !covered && d.travels === null)
  const facts = new Map<string, Fact>(doubts.map((d) => [d.id, { about: d.id, fact: 'travels', question: `Is ${d.name} coming?`, devices: [d.id] }]))
  for (const { asks, device } of chains) for (const ask of asks) {
    const key = JSON.stringify([ask.about, ask.fact])
    facts.set(key, { ...ask, devices: [...new Set([...(facts.get(key)?.devices ?? []), device.id])] })
  }
  const unresolved = [...facts.values()]
  const shared = [...new Set(chains.flatMap(gearOf))].map((item) => ({ item, devices: chains.filter((c) => gearOf(c).includes(item)).map((c) => c.device.id) }))
    .filter((s) => s.devices.length > 1)
  const next = [...unresolved].sort((a, b) => b.devices.length - a.devices.length)[0]
  return { covered, devices, shortages, shared, unresolved, nextQuestion: next?.question ?? null }
}
