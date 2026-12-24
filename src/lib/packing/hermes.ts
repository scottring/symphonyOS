import type { PackingRow } from './rows'

export interface HermesAnswer { reply: string; changes: unknown }
export type AskHermes = (question: string, context: {
  trip: string; person: string; people: string[]; rows: PackingRow[]; previousGear: string[]; history: string[]; chargingCheck?: unknown
}) => Promise<HermesAnswer>

/** Hermes runs on this Mac behind the dev server only. Elsewhere the panel
 *  keeps to its own commands and says so. */
export const localHermes: AskHermes | undefined =
  import.meta.env.DEV && typeof location !== 'undefined' && location.hostname === '127.0.0.1' && import.meta.env.MODE !== 'test'
    ? async (question, { trip, person, people, rows, previousGear, history, chargingCheck }) => {
        const response = await fetch('/packing-hermes', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(50_000),
          body: JSON.stringify({
            question, trip, person, people, previousTripGear: previousGear, history, chargingCheck,
            list: rows.map((r, i) => ({ ref: i + 1, who: r.who, item: r.item, packed: r.completed })),
          }),
        })
        if (!response.ok) throw new Error('Hermes ' + response.status)
        return response.json() as Promise<HermesAnswer>
      }
    : undefined
