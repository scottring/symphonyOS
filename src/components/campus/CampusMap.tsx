import { useState } from 'react'
import { Sheet } from './Sheet'
import { TaskPanel, type CampusActions } from './TaskPanel'
import { usePanel } from './usePanel'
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
  Plus,
  ArrowUpRight,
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

type Move = (id: string, from: string | null, to: string | null) => Promise<void>
export function PlaceList({
  place,
  places,
  move,
  actions,
}: {
  place: Place
  places: Place[]
  move?: Move
  actions?: CampusActions
}) {
  const [panel, openTask, closeTask] = usePanel('task')
  const [finished, setFinished] = useState('')
  const [recent, setRecent] = useState('')
  function show(id: string) {
    warn('')
    setSelected('')
    setRecent('')
    setFinished('')
    remember(null)
    openTask(id)
  }
  async function reopen() {
    if (!actions || busy) return
    setBusy(true)
    warn('')
    try {
      const task = actions.tasks.find((t) => t.id === finished)
      if (!task || (task.completed && !(await actions.toggleTask(finished)))) throw Error()
      setFinished('')
    } catch {
      warn('Couldn’t reopen this task. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [warning, warn] = useState('')
  const [undo, remember] = useState<{ id: string; from: string; to: string | null; label: string } | null>(null)
  const rooms = places.flatMap((p) => p.rooms.map((r) => ({ ...r, building: p.name })))
  async function change(id: string, from: string | null, to: string | null, restore = false) {
    if (!move || busy) return
    setBusy(true)
    warn('')
    try {
      await move(id, from, to)
      setSelected('')
      const room = rooms.find((r) => r.id === to)
      remember(
        restore
          ? null
          : {
              id,
              from: from!,
              to,
              label: room
                ? 'Moved to ' + room.building + ' → ' + room.name
                : 'Unfiled. The task is still on your list.',
            },
      )
    } catch {
      warn('Couldn’t verify this move. Refresh to check the current place.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {actions && (
        <>
          <div className="sc-task-bar">
            <h3>
              {place.id === 'station' ? 'Travel tasks' : 'Tasks'} <span>{place.rows.length}</span>
            </h3>
            <button className="sc-cta" disabled={busy} onClick={() => show('new')}>
              <Plus size={18} /> Add task
            </button>
          </div>
          {panel && (
            <TaskPanel
              key={panel}
              id={panel}
              place={place}
              actions={actions}
              close={closeTask}
              finish={setFinished}
              saved={setRecent}
            />
          )}
          {finished && (
            <div className="sc-moved" role="status">
              Task completed
              <button disabled={busy} onClick={reopen}>
                Reopen
              </button>
            </div>
          )}
        </>
      )}
      {undo && (
        <div className="sc-moved" role="status">
          {undo.label}
          <button disabled={busy} onClick={() => change(undo.id, undo.to, undo.from, true)}>
            Undo
          </button>
        </div>
      )}
      {warning && <p role="alert">{warning}</p>}
      {!place.rows.length && !undo && !finished && <p>No open tasks here in your current view.</p>}
      <div className="sc-list">
        {place.rows
          .slice()
          .sort((a, b) => Number(b.id === recent) - Number(a.id === recent))
          .map((row) => {
            const rink = rooms.find((r) => r.id === 'rink' && r.id !== row.from && /\bhockey\b/i.test(row.title))
            return (
              <div key={row.id} className="sc-place-item">
                <button className="sc-open-task" disabled={busy} onClick={() => show(row.id)}>
                  <span>
                    <strong>{row.title}</strong>
                    {recent === row.id && (
                      <span role="status" className="sc-saved">
                        Saved
                      </span>
                    )}
                    <small>
                      {[
                        row.room,
                        row.date &&
                          row.dateLabel + row.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                  <ChevronRight size={18} />
                </button>
                {move && (
                  <button
                    className="sc-correct"
                    disabled={busy}
                    aria-label={'Wrong place? ' + row.title}
                    aria-expanded={selected === row.id}
                    onClick={() => {
                      setFinished('')
                      warn('')
                      setSelected(selected === row.id ? '' : row.id)
                    }}
                  >
                    {selected === row.id ? 'Cancel' : 'Wrong place?'}
                  </button>
                )}
                {selected === row.id && (
                  <div className="sc-choice">
                    {rink && (
                      <button className="sc-cta" disabled={busy} onClick={() => change(row.id, row.from, rink.id)}>
                        Move to {rink.name}
                      </button>
                    )}
                    <select
                      aria-label="Move to another room"
                      disabled={busy}
                      value=""
                      onChange={(e) => {
                        if (e.target.value) void change(row.id, row.from, e.target.value)
                      }}
                    >
                      <option value="">Choose a room…</option>
                      {places.map((p) => (
                        <optgroup key={p.id} label={p.name}>
                          {p.rooms.map((r) => (
                            <option key={r.id} disabled={row.from === r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <button disabled={busy} onClick={() => change(row.id, row.from, null)}>
                      Leave unfiled
                    </button>
                  </div>
                )}
              </div>
            )
          })}
      </div>
    </>
  )
}
export function CampusMap({
  places,
  now,
  status,
  move,
  actions,
}: {
  actions?: CampusActions
  move?: Move
  places: Place[]
  now: Date
  status: string
}) {
  const [selection, select, back] = usePanel('place')
  const [query, search] = useState('')
  const navigate = useNavigate()
  const place = places.find((p) => p.id === selection)
  const open = (id: string) => (id === 'station' ? navigate('/travel') : select(id))
  const close = () => {
    back()
    if (selection === 'search') search('')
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
          {status || <PlaceList actions={actions} place={place} places={places} move={move} />}
          {resources[place.id] && (
            <Link
              className="sc-resource"
              to={resources[place.id][1]}
              target="_blank"
              rel="noopener"
              title="Open in a new tab"
            >
              Open {resources[place.id][0]} <ArrowUpRight size={16} />
            </Link>
          )}
        </Sheet>
      )}
    </main>
  )
}
