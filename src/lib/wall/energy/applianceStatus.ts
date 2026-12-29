// Read-only, in-memory observations from the wall's existing Home Assistant poll.
import type { HaState, HouseWarning } from '@/lib/wall/lights/homeAssistant'

const minute = 60_000
export const MAX_GAP = 45_000
const devices = [
  { kind: 'washer', name: 'Washer', ids: ['washer', 'washing_machine', 'clothes_washer'], quiet: 10 },
  { kind: 'dryer', name: 'Dryer', ids: ['dryer'], quiet: 5 },
  { kind: 'dishwasher', name: 'Dishwasher', ids: ['dishwasher'], quiet: 15 },
  { kind: 'ev', name: 'Car', ids: ['electric_vehicle'], quiet: 2 },
] as const

type Cycle = { started: number; quietSince?: number }
const clock = (at: number) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

/** One observer per polling session. An initial off reading never means finished.
 * Forget a cycle if the connection breaks or if a particular sensor disappears. */
export function applianceObserver() {
  const cycles = new Map<string, Cycle>()
  let previous = 0
  return (states: HaState[], now: number): HouseWarning[] => {
    if (now < previous || now - previous > MAX_GAP) cycles.clear()
    previous = now
    const notices: HouseWarning[] = []
    for (const { kind, name, ids, quiet } of devices) {
      const matches = states.filter(s => ids.some(id => s.entity_id === 'binary_sensor.' + id + '_power'))
      const sensor = matches[0]
      if (matches.length !== 1 || !['on', 'off'].includes(sensor.state)) {
        for (const id of ids) cycles.delete('binary_sensor.' + id + '_power')
        continue
      }
      const id = sensor.entity_id
      const cycle = cycles.get(id)
      const ev = kind === 'ev'
      if (sensor.state === 'on') {
        const changed = Date.parse(sensor.last_changed ?? '')
        const start = Number.isFinite(changed) && changed <= now ? changed : now
        const resume = cycle && (cycle.quietSince == null || now - cycle.quietSince < quiet * minute)
        const started = resume ? cycle.started : start
        cycles.set(id, { started })
        notices.push({ id, kind, text: ev ? 'Car is charging' : name + ' is running', note: 'Since ' + clock(started) })
      } else if (cycle) {
        cycle.quietSince ??= now
        const idle = now - cycle.quietSince
        if (cycle.quietSince - cycle.started < minute || idle >= (quiet + 30) * minute) {
          cycles.delete(id)
        } else if (idle >= quiet * minute) {
          notices.push({ id, kind, text: ev ? 'Charging stopped' : name + ' likely finished', note: 'Power stopped at ' + clock(cycle.quietSince) })
        }
      }
    }
    return notices
  }
}
