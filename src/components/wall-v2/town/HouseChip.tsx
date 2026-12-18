// The house on the kitchen wall's Home: small, in the bottom bar's empty
// stretch, beside Today, Dinner, School and To do and never in their place.
// A lit room has something this week; the words say which. A tap opens the
// whole house (HouseStage). Presentation only.
import { ChevronRight } from 'lucide-react'
import { PAINTED, boxStyle } from '@/lib/town/places'
import { hotPlaces, isHot, type TownNote } from '@/lib/town/townNotes'

const HOME = PAINTED.find((b) => b.id === 'home')!
const NAMES = 3

export function HouseChip({ notes, onOpen }: { notes: TownNote[]; onOpen: () => void }) {
  const lit = new Set(notes.filter(isHot).map((n) => n.place))
  const places = hotPlaces(notes)
  const words = places.length
    ? places.slice(0, NAMES).join(', ') + (places.length > NAMES ? ` and ${places.length - NAMES} more` : '')
    : 'All the lights are off'
  return (
    <button type="button" className="kt-chip" onClick={onOpen} aria-label={`The house. ${places.length ? `Next 7 days: ${words}` : words}`}>
      <span className="kt-mini" aria-hidden="true">
        <img src="/town/house-off.jpg" alt="" />
        {HOME.rooms.filter((r) => lit.has(r.id)).map((r) => {
          const s = boxStyle(r.light, HOME.outline)
          return <span key={r.id} className="kt-light" style={s}><img src="/town/house-lit.jpg" alt="" style={litImage(r.light)} /></span>
        })}
      </span>
      <span className="kt-chip-words"><b>The house</b><span>{words}</span></span>
      <ChevronRight aria-hidden="true" />
    </button>
  )
}

/** The lit picture, moved so this room's part of it fills the room. */
function litImage([x, y, w, h]: readonly [number, number, number, number]) {
  const [ox, oy, ow, oh] = HOME.outline
  return { width: `${(ow / w) * 100}%`, height: `${(oh / h) * 100}%`, left: `${(-(x - ox) / w) * 100}%`, top: `${(-(y - oy) / h) * 100}%` }
}
