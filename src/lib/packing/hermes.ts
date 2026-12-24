import { supabase } from '@/lib/supabase'
import type { PackingRow } from './rows'

export interface HermesAnswer { source?: 'Hermes' | 'Symphony'; reply: string; changes: unknown }
export type AskHermes = (question: string, context: {
  journey?: string; trip: string; person: string; people: string[]; rows: PackingRow[]; previousGear: string[]; history: string[]; chargingCheck?: unknown
}) => Promise<HermesAnswer>


export function packingAssistant(listId?: string): AskHermes | undefined {
  if (!listId || import.meta.env.MODE === 'test') return undefined
  return async (question, {person, people, rows, previousGear, history, journey, chargingCheck}) => {
    const {data,error} = await supabase.functions.invoke('packing-hermes', {
      body: {listId, question, person, people, previousTripGear: previousGear, history, journey, chargingCheck,
        list: rows.map((r, i) => ({ ref: i + 1, who: r.who, item: r.item, packed: r.completed }))},
      signal: AbortSignal.timeout(60000)
    })
    if (error || typeof data?.reply !== 'string') throw Error('Packing assistant unavailable')
    return data
  }
}
