// The server side of the kids' room lights (migration
// 20261210190000_kid_room_lights). Every write is a checked function: a
// kid's tablet can ask only for its own lights, and only the kitchen wall
// (or a grown-up) reports them or carries asks out.

import { supabase } from '@/lib/supabase'
import type { LightAsk, LightColor, RoomLight } from './kidLights'

export interface ReportedLight extends RoomLight { reportedAt: Date }

interface Row {
  entity_id: string; name: string; is_on: boolean; unavailable: boolean; brightness: number | null; rgb: number[] | null
  dims: boolean; colors: boolean; whites: boolean; reported_at: string
}

/** The lights this session may see: a kid's tablet gets only its own. */
export async function listRoomLights(): Promise<ReportedLight[]> {
  const { data, error } = await supabase.from('home_lights')
    .select('entity_id, name, is_on, unavailable, brightness, rgb, dims, colors, whites, reported_at').order('name')
  if (error || !data) throw new Error('Could not read the lights')
  return (data as Row[]).map((r) => ({
    id: r.entity_id, name: r.name, on: r.is_on, unavailable: r.unavailable, brightness: r.brightness,
    rgb: Array.isArray(r.rgb) && r.rgb.length === 3 ? (r.rgb as [number, number, number]) : null,
    dims: r.dims, colors: r.colors, whites: r.whites, reportedAt: new Date(r.reported_at),
  }))
}

export async function askLightChange(entityId: string, change: { on: boolean; brightness?: number | null; color?: LightColor | null }): Promise<boolean> {
  const { error } = await supabase.rpc('request_light_change', {
    p_entity_id: entityId, p_on: change.on, p_brightness: change.brightness ?? null, p_color: change.color ?? null,
  })
  return !error
}

/** The kitchen wall: what Home Assistant says now. */
export async function reportRoomLights(lights: RoomLight[]): Promise<boolean> {
  const { error } = await supabase.rpc('report_home_lights', {
    p_lights: lights.map((l) => ({
      id: l.id, name: l.name, on: l.on, unavailable: l.unavailable, brightness: l.brightness, rgb: l.rgb,
      dims: l.dims, colors: l.colors, whites: l.whites,
    })),
  })
  return !error
}

/** The kitchen wall: the asks waiting, each checked again by the server. */
export async function takeLightAsks(): Promise<LightAsk[]> {
  const { data, error } = await supabase.rpc('take_light_commands')
  if (error || !Array.isArray(data)) return []
  return data as LightAsk[]
}

/** Owner or admin: which lights a kid's tablet may change. */
export async function setDisplayLights(displayId: string, entityIds: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase.rpc('set_display_lights', { p_display_id: displayId, p_entity_ids: entityIds })
  return error ? { ok: false, error: error.message || 'Could not save the lights' } : { ok: true }
}

/** The kitchen wall hears a new ask at once (the server shows the wall only
 *  its own household's asks). Returns the unsubscribe. */
export function onNewLightAsk(cb: () => void): () => void {
  const channel = supabase.channel('home-light-asks')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'home_light_commands' }, () => cb())
    .subscribe()
  return () => { void supabase.removeChannel(channel) }
}
