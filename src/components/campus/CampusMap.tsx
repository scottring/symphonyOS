import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Briefcase,
  ChevronRight,
  GraduationCap,
  HeartPulse,
  House,
  Landmark,
  Plane,
  Search,
  ShoppingBag,
  Trees,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { Place } from './places'

// Room coordinates use the 1200 × 800 drawing. The 1290 × 940 wall
// asset has 70 px of additional sky above the scaled drawing.
const vertical = (value: number, offset = 0) => (((value * 1290) / 1200 + offset) / 940) * 100 + '%'

const icons: Record<string, LucideIcon> = {
  station: Plane,
  friends: Users,
  school: GraduationCap,
  clinic: HeartPulse,
  bank: Landmark,
  park: Trees,
  home: House,
  stacks: Briefcase,
  shops: ShoppingBag,
}
const links = [
  ['Campus', '/campus'],
  ['Today', '/today'],
  ['This week', '/week'],
  ['Later', '/later'],
  ['Routines', '/routines'],
  ['Lists', '/lists'],
]
const resources: Record<string, string[]> = {
  school: ['School digest', '/school-digest'],
  home: ['Household', '/home'],
  friends: ['Contacts', '/contacts'],
  shops: ['Lists', '/lists'],
  bank: ['Documents', '/documents'],
  stacks: ['Notes', '/notes'],
  clinic: ['Routines', '/routines'],
  park: ['This week', '/week'],
}

export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      className="sc-sheet sc-base"
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button onClick={close} aria-label="Close">
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}

export function PlaceList({ place }: { place: Place }) {
  return (
    <div className="sc-list">
      {place.rows.map((row) => (
        <Link key={row.id} to={'/task/' + encodeURIComponent(row.id)}>
          <span>
            <strong>{row.title}</strong>
            <small>
              {[row.room, row.date?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </span>
          <ChevronRight size={18} />
        </Link>
      ))}
    </div>
  )
}

export function CampusMap({ places, now, status }: { places: Place[]; now: Date; status: string }) {
  const [selection, select] = useState('')
  const [query, search] = useState('')
  const navigate = useNavigate()
  const place = places.find((p) => p.id === selection)
  const open = (id: string) => (id === 'station' ? navigate('/travel') : select(id))
  const close = () => {
    select('')
    search('')
  }
  const count = places.filter((p) => p.active).length
  const number = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][count]
  const headline = !count
    ? 'Your campus'
    : count === 1
      ? 'One place needs you today'
      : number + ' places need you today'
  const matches = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase())
  const results = places.filter((p) =>
    [p.name, ...p.rooms.map((r) => r.name), ...p.rows.map((r) => r.title)].some(matches),
  )
  return (
    <main className="sc-base sc-campus sentry-block">
      <div className="sc-canvas">
        <div className="sc-sky">
          <nav aria-label="Symphony">
            {links.map(([label, to]) => (
              <Link to={to} key={to} aria-current={to === '/campus' ? 'page' : undefined}>
                {label}
              </Link>
            ))}
          </nav>
          <Link className="sc-logo" to="/today" aria-label="Symphony home">
            <img src="/symphony-logo.png" alt="" />
          </Link>
          <h1 aria-live="polite">{status || headline}</h1>
          <p>{now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        </div>
        <div className="sc-land">
          <img className="sc-paint" src="/town/wall-off.jpg" alt="" />
          {places.map((p) => {
            const [x, y, w, h] = p.outline
            const Icon = icons[p.id]
            return (
              <button
                key={p.id}
                className={'sc-hit' + (p.active ? ' sc-active' : '')}
                aria-label={p.name + (p.active ? ', needs attention today' : '')}
                onClick={() => open(p.id)}
                style={{
                  left: x / 12 + '%',
                  top: vertical(y, 70),
                  width: w / 12 + '%',
                  height: vertical(h),
                }}
              >
                <span>
                  <Icon />
                  <b>{p.name}</b>
                </span>
              </button>
            )
          })}
        </div>
        <button className="sc-find" onClick={() => select('search')}>
          <Search size={21} />
          Find a place or task
          <ChevronRight size={20} />
        </button>
      </div>
      <div className="sc-directory">
        {places.map((p) => {
          const Icon = icons[p.id]
          return (
            <button key={p.id} onClick={() => open(p.id)}>
              <Icon size={19} />
              {p.name}
              {p.active && <i aria-label="Today" />}
            </button>
          )
        })}
      </div>
      {selection === 'search' && (
        <Sheet title="Find on campus" close={close}>
          <input
            autoFocus
            aria-label="Find on campus"
            placeholder="Try Travel or Kitchen"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div className="sc-list">
            {results.map((p) => (
              <button key={p.id} onClick={() => open(p.id)}>
                <span>
                  {p.name}
                  <small>
                    {query.trim()
                      ? [...p.rooms.map((r) => r.name), ...p.rows.map((r) => r.title)]
                          .filter(matches)
                          .slice(0, 2)
                          .join(' · ')
                      : ''}
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
            {!results.length && <p>No matching places or open tasks.</p>}
          </div>
        </Sheet>
      )}
      {place && (
        <Sheet title={place.name} close={close}>
          <img className="sc-inside" src={'/town/in-' + place.id + '.jpg'} alt="" />
          {place.id === 'home' && (
            <details>
              <summary>What belongs here?</summary>
              <p>
                Use Home for the house itself, like fixing a switch. Work you do at home belongs with the project,
                even if you do it at the kitchen table.
              </p>
            </details>
          )}
          {status ||
            (place.rows.length ? <PlaceList place={place} /> : <p>No open tasks here in your current view.</p>)}
          {resources[place.id] && (
            <Link className="sc-cta" to={resources[place.id][1]}>
              {resources[place.id][0]} <ChevronRight size={18} />
            </Link>
          )}
        </Sheet>
      )}
    </main>
  )
}
