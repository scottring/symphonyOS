// The whole house on the kitchen wall: its rooms with their notes, and the
// list of what's in the one that's open, each ticked off where it stands.
// The other buildings show beside it when the family has something there.
// Presentation only: the Shell owns the notes and the writes.
import { useMemo, useState } from 'react'
import { ArrowLeft, CalendarClock, Check } from 'lucide-react'
import type { FamilyMember } from '@/types/family'
import { CLOSE_UP, PAINTED, boxStyle, placeLabel, whereIs } from '@/lib/town/places'
import { useTown } from '@/hooks/useTown'
import { inBuilding, isHot, type TownNote } from '@/lib/town/townNotes'

export interface HouseStageProps {
  /** The building it opens on; Home unless the town was tapped elsewhere. */
  start?: string
  notes: TownNote[]
  members: FamilyMember[]
  onDone: (id: string, title: string) => void
  onUndo: (id: string, title: string) => void
  /** Opens the move sheet for a task (Tomorrow, a week, Later): what isn't
   *  getting done today goes somewhere, from the wall too (Scott, 2026-12-18). */
  onMove?: (id: string) => void
}

const PICTURE = [0, 0, CLOSE_UP.w, CLOSE_UP.h] as const
/** These stand in the town, but what's in them is never shown on the wall. */
const PRIVATE: Record<string, string> = { clinic: 'Health things stay on phones and computers, not here.', bank: 'Bills and papers stay on phones and computers, not here.', stacks: 'Work stays on phones and computers, not here.' }
const PAINTED_NAME = Object.fromEntries(PAINTED.map((b) => [b.id, b.name]))
const KEPT_OFF = 'These stay on phones and computers, not here.'
const GROUPS = [{ id: 'today', name: 'Today' }, { id: 'week', name: 'Next 7 days' }, { id: 'later', name: 'Later' }] as const
const groupOf = (n: TownNote) => (n.when === 'none' ? 'later' : n.when)

const when = (n: TownNote) =>
  n.scheduledFor && n.when !== 'none'
    ? `${n.late ? 'from ' : ''}${n.scheduledFor.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}`
    : null

export function HouseStage({ start = 'home', notes, members, onDone, onUndo, onMove }: HouseStageProps) {
  const town = useTown()
  const [buildingId, setBuilding] = useState(start)
  const [roomId, setRoom] = useState<string | null>(null)
  // Ticked here: the row stays, struck through, until the house is left, so
  // it can be taken back even after the wall has re-read its list.
  const [ticked, setTicked] = useState<ReadonlyMap<string, TownNote>>(new Map())
  const all = useMemo(() => [...notes, ...[...ticked.values()].filter((t) => !notes.some((n) => n.id === t.id))], [notes, ticked])
  const open = all.filter((n) => !ticked.has(n.id))
  const building = town.buildings.find((b) => b.id === buildingId) ?? town.buildings[0]
  const room = building.rooms.find((r) => r.id === roomId) ?? null
  const buildings = town.buildings.filter((b) => b.id === 'home' || b.id === buildingId || inBuilding(all, b.id).length)
    .sort((a, b) => Number(b.id === 'home') - Number(a.id === 'home'))
  const here = all.filter((n) => (room ? n.place === room.id : whereIs(n.place)?.building.id === building.id))
  const go = (id: string) => { setBuilding(id); setRoom(null) }
  const flip = (n: TownNote) => {
    const was = ticked.has(n.id)
    setTicked((m) => { const next = new Map(m); if (was) next.delete(n.id); else next.set(n.id, n); return next })
    if (was) onUndo(n.id, n.title); else onDone(n.id, n.title)
  }

  return (
    <div className="kt-house">
      <section className="kt-left" aria-label={building.name}>
        {buildings.length > 1 && (
          <div className="kt-tabs" role="group" aria-label="Places">
            {buildings.map((b) => {
              const n = inBuilding(open, b.id).filter(isHot).length
              return <button key={b.id} type="button" aria-pressed={b.id === buildingId} onClick={() => go(b.id)}>{b.name}{n > 0 && <i>{n}</i>}</button>
            })}
          </div>
        )}
        <div className="kt-picture">
          <img src={`/town/in-${building.id}.jpg`} alt="" />
          {building.rooms.map((r) => {
            const mine = open.filter((n) => n.place === r.id)
            const hot = mine.filter(isHot).length
            return (
              <button key={r.id} type="button" data-room={r.id} className={`kt-room${r.id === roomId ? ' is-open' : ''}`} style={boxStyle(r.inside, PICTURE)} aria-pressed={r.id === roomId}
                onClick={() => setRoom(r.id === roomId ? null : r.id)} aria-label={`${r.name}, ${mine.length ? `${mine.length} to do` : 'nothing to do'}`}>
                {mine.length > 0 && <span className={`kt-note${hot ? '' : ' is-later'}`} aria-hidden="true">{mine.length}</span>}
                <span className="kt-room-name" aria-hidden="true">{r.name}</span>
              </button>
            )
          })}
        </div>
      </section>
      <section className="kt-side" aria-label={room?.name ?? building.name}>
        <div className="kt-head">
          <h2>{room?.name ?? building.name}</h2>
          {room && <button type="button" onClick={() => setRoom(null)}><ArrowLeft aria-hidden="true" />{building.id === 'home' ? 'All rooms' : building.name}</button>}
        </div>
        <div className="kt-lists">
          {GROUPS.map((g) => {
            const rows = here.filter((n) => groupOf(n) === g.id)
            if (!rows.length) return null
            return (
              <div key={g.id}>
                <h3>{g.name}</h3>
                <ul>{rows.map((n) => {
                  const done = ticked.has(n.id)
                  const who = n.owners.map((id) => members.find((m) => m.id === id)?.name.split(' ')[0]).filter(Boolean).join(' and ')
                  const note = done ? 'Done, tap to undo' : [room ? null : building.id === 'home' ? placeLabel(n.place) : whereIs(n.place)?.room.name, g.id === 'today' && !n.late ? null : when(n), who].filter(Boolean).join(', ')
                  return (
                    <li key={n.id}>
                      <button type="button" className={done ? 'is-done' : ''} aria-pressed={done} aria-label={done ? `${n.title}, done. Tap to undo` : `Mark ${n.title} done`} onClick={() => flip(n)}>
                        <span className="kt-check" aria-hidden="true">{done && <Check strokeWidth={3} />}</span>
                        <span><b>{n.title}</b>{note && <small>{note}</small>}</span>
                      </button>
                      {onMove && !done && (
                        <button type="button" className="kt-move" aria-label={`Move ${n.title} to another day`} onClick={() => onMove(n.id)}>
                          <CalendarClock aria-hidden="true" /><span>Move</span>
                        </button>
                      )}
                    </li>
                  )
                })}</ul>
              </div>
            )
          })}
          {!here.length && <p>{town.offWall.has(building.id) ? (building.name === PAINTED_NAME[building.id] && PRIVATE[building.id]) || KEPT_OFF : (room ? 'Nothing here.' : 'Nothing for the family here right now.')}</p>}
        </div>
      </section>
    </div>
  )
}
