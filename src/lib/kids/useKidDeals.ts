// Reading and saving deals and a day's note (kid_deals, kid_day_notes). The
// database decides who may: grown-ups read and write; the kid's own tablet
// reads that kid's deals and can only agree. See 20270101170000_kid_deals.sql.

import { supabase as defaultSupabase } from '@/lib/supabase'
import { addDays } from './kidDay'
import { readDeals, type DealDraft, type DealOutcome, type KidDeal } from './kidDeals'
import { usePolled } from './useKidDay'

const COLS = 'id, day, title, promises, always_ok, worth, earns_for, agreed_at, outcome, words_at'
const ok = (what: string, error: { message: string } | null) => { if (error) console.error(`${what} refused:`, error.message); return !error }

export async function readKidDeals(memberId: string, today: string, back: number, supabase = defaultSupabase): Promise<KidDeal[] | null> {
  const { data, error } = await supabase.from('kid_deals').select(COLS).eq('family_member_id', memberId)
    .gte('day', addDays(today, -back)).lte('day', addDays(today, 1)).order('day', { ascending: false }).order('words_at', { ascending: false })
  return ok('kid_deals read', error) ? readDeals(data ?? []) : null
}

export async function saveKidDeal(memberId: string, ownerId: string, d: DealDraft, supabase = defaultSupabase): Promise<boolean> {
  const words = { day: d.day, title: d.title, promises: d.promises, always_ok: d.alwaysOk, worth: d.worth, earns_for: d.earnsFor }
  const { error } = d.id
    ? await supabase.from('kid_deals').update(words).eq('id', d.id)
    : await supabase.from('kid_deals').insert({ ...words, user_id: ownerId, family_member_id: memberId })
  return ok('kid_deals save', error)
}

/** How it went; null takes the answer back. */
export async function closeKidDeal(id: string, outcome: DealOutcome | null, supabase = defaultSupabase): Promise<boolean> {
  const { error } = await supabase.from('kid_deals').update({ outcome, closed_at: outcome ? new Date().toISOString() : null }).eq('id', id)
  return ok('kid_deals close', error)
}

export async function removeKidDeal(id: string, supabase = defaultSupabase): Promise<boolean> {
  const { error } = await supabase.from('kid_deals').delete().eq('id', id)
  return ok('kid_deals remove', error)
}

/** False when the deal changed since it was on screen. */
export async function agreeKidDeal(d: Pick<KidDeal, 'id' | 'wordsAt'>, supabase = defaultSupabase): Promise<boolean> {
  const { data, error } = await supabase.rpc('agree_kid_deal', { p_id: d.id, p_words_at: d.wordsAt })
  return ok('agree_kid_deal', error) && data === true
}

export async function readKidNotes(memberId: string, today: string, back: number, supabase = defaultSupabase): Promise<Record<string, string> | null> {
  const { data, error } = await supabase.from('kid_day_notes').select('day, note').eq('family_member_id', memberId).gte('day', addDays(today, -back))
  return ok('kid_day_notes read', error) ? Object.fromEntries((data ?? []).map((r) => [String(r.day), String(r.note)])) : null
}

/** An empty note removes it. */
export async function saveKidNote(memberId: string, ownerId: string, day: string, note: string, supabase = defaultSupabase): Promise<boolean> {
  const text = note.trim().slice(0, 500)
  const { error } = text
    ? await supabase.from('kid_day_notes').upsert({ user_id: ownerId, family_member_id: memberId, day, note: text, updated_at: new Date().toISOString() }, { onConflict: 'family_member_id,day' })
    : await supabase.from('kid_day_notes').delete().eq('family_member_id', memberId).eq('day', day)
  return ok('kid_day_notes save', error)
}

const NO_DEALS: KidDeal[] = []
export function useKidDeals(memberId: string | null, today: string, back: number, everyMs: number) {
  const { value: deals, ...rest } = usePolled(memberId && `deals|${memberId}|${today}|${back}`, () => readKidDeals(memberId!, today, back), NO_DEALS, everyMs)
  return { deals, ...rest }
}
const NO_NOTES: Record<string, string> = {}
export function useKidNotes(memberId: string | null, today: string, back: number, everyMs: number) {
  const { value: notes, ...rest } = usePolled(memberId && `notes|${memberId}|${today}|${back}`, () => readKidNotes(memberId!, today, back), NO_NOTES, everyMs)
  return { notes, ...rest }
}
