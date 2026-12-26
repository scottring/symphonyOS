import { DayViewButton } from './NewYorkDay'
import { isNewYork, newYorkDate, preferDayView } from './newYorkRoute'
import { useState, type ReactNode, type FormEvent } from 'react'
import { TripConnection } from './TripConnection'
import { marker, markerKey, type AccountTrips } from './tripSync'
import { PlaceNavigation } from '../layout/PageLinks'
import { Link, useLocation } from 'react-router-dom'
import { Check, ClipboardPaste, Copy, Pencil, Plus } from 'lucide-react'
import { localYmd } from '@/lib/cadence/config'
import { Sheet } from './Sheet'
import { dates, dayLabel, keepChecks, minutes, parseTrip, tripKey, writeTrip, type Trip } from './itinerary'

function read(user: string) {
  try {
    const raw = localStorage.getItem(tripKey(user))
    return { raw, trip: raw === null ? null : parseTrip(raw), failed: false }
  } catch {
    return { raw: null, trip: null, failed: true }
  }
}
function startDay(t: Trip | null) {
  const today = t && isNewYork(t) ? newYorkDate() : localYmd(new Date())
  return t && today >= t.first && today <= t.last ? today : 'Prepare'
}
type Editor =
  | 'Start a trip'
  | 'Paste itinerary'
  | 'Where to stay'
  | 'Plan a stop'
  | 'Packing item'
  | 'Trip idea'
  | 'Remove trip'
  | 'Copy itinerary'

export function Travel({ userId, tasks, store, travelDay }: { travelDay?: string; userId: string; tasks?: ReactNode; store?: AccountTrips }) {
  const { search } = useLocation()
  const [showDayFirst, setShowDayFirst] = useState(() => preferDayView(search))
  const [saved, setSaved] = useState(() => read(userId))
  const { trip: t } = saved
  let linked = false
  try {
    linked = !!store && !!marker(userId)
  } catch {
    /* preserve bad metadata for recovery */
  }
  const scope = linked ? 'on all your synced devices' : 'in this browser'
  const privacy = linked
    ? 'Changes sync privately to your Symphony account.'
    : 'Saved in this browser until you choose to sync. Use a personal device.'
  const [day, pick] = useState(() => startDay(t))
  const selectDay = (value: string) => {
    setShowDayFirst(false)
    pick(value)
  }
  const [edit, setEdit] = useState<{ kind: Editor; index?: number } | null>(null)
  const [message, warn] = useState('')
  const open = (kind: Editor, index?: number) => {
    warn('')
    setShowDayFirst(false)
    setEdit({ kind, index })
  }
  const close = () => {
    setEdit(null)
    warn('')
  }
  const index = edit?.index
  const kind = edit?.kind
  const isStop = kind === 'Plan a stop'
  const item = index === undefined || isStop ? undefined : t?.list[index]
  const stop = index === undefined || !isStop ? undefined : t?.schedule[index]
  const days = t ? dates(t) : []
  const prep = t?.list.filter((r) => r.group !== 'Ideas') ?? []
  const groups = [...new Set(prep.map((r) => r.group))]
  const schedule =
    t?.schedule
      .map((s, i) => ({ ...s, i }))
      .filter((s) => day !== 'Prepare' && day !== 'Ideas' && s.day === dayLabel(day))
      .sort((a, b) => minutes(a.time) - minutes(b.time)) ?? []
  function save(next: Trip | null, reset = false) {
    try {
      const base = store && marker(userId)
      if (base && localStorage.getItem(tripKey(userId)) === saved.raw && (next === null || base.removing)) {
        localStorage.setItem(markerKey(userId), JSON.stringify({ ...base, removing: next === null }))
      }
      const raw = writeTrip(localStorage, userId, saved.raw, next)
      setSaved({ trip: raw ? parseTrip(raw) : null, raw, failed: false })
      if (reset) pick(startDay(next))
      close()
    } catch (e) {
      warn(
        e instanceof Error && e.message === 'changed'
          ? 'This trip changed in another tab. Reload before editing.'
          : 'Couldn’t save. Check the dates, size and browser storage. Your last saved copy is unchanged.',
      )
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const get = (k: string) => String(data.get(k) ?? '').trim()
    const title = get('title'),
      details = get('details')
    if (kind === 'Remove trip') return save(null, true)
    if (kind === 'Paste itinerary') {
      try {
        return save(keepChecks(parseTrip(get('copy')), t), true)
      } catch {
        return warn('Paste a complete Symphony itinerary, including both braces. Nothing was changed.')
      }
    }
    if (kind === 'Start a trip') {
      const first = get('first'),
        last = get('last')
      if (first > last || Date.parse(last) - Date.parse(first) >= 90 * 86400000)
        return warn('Choose a trip of 1 to 90 days.')
      return save(
        {
          format: 'symphony-trip-1',
          title,
          first,
          last,
          hotel: get('hotel'),
          when: new Date().toISOString(),
          schedule: [],
          list: [],
        },
        true,
      )
    }
    if (!t) return
    if (kind === 'Where to stay') return save({ ...t, hotel: get('hotel') })
    if (!title) return warn('Please enter a name.')
    if (isStop) {
      const row = { day: dayLabel(day), time: get('time'), title, details }
      return save({
        ...t,
        schedule: index === undefined ? [...t.schedule, row] : t.schedule.map((v, i) => (i === index ? row : v)),
      })
    }
    const row = {
      id: item?.id ?? crypto.randomUUID(),
      title,
      details,
      group: kind === 'Trip idea' ? 'Ideas' : get('group') || 'Packing',
      done: item?.done ?? false,
    }
    if (kind !== 'Trip idea' && row.group === 'Ideas') return warn('Choose a packing group other than Ideas.')
    save({ ...t, list: index === undefined ? [...t.list, row] : t.list.map((v, i) => (i === index ? row : v)) })
  }
  function rows(group: string) {
    return t?.list.map(
      (row, i) =>
        row.group === group && (
          <div className="sc-row" key={row.id}>
            {group !== 'Ideas' && (
              <button
                className="sc-check"
                aria-label={row.title}
                role="checkbox"
                aria-checked={row.done}
                onClick={() => save({ ...t, list: t.list.map((r) => (r === row ? { ...r, done: !r.done } : r)) })}
              >
                <span>{row.done && <Check size={16} />}</span>
              </button>
            )}
            <button className="sc-edit" onClick={() => open(group === 'Ideas' ? 'Trip idea' : 'Packing item', i)}>
              <span>
                {row.title}
                <small>{row.details}</small>
              </span>
              <Pencil size={15} />
            </button>
          </div>
        ),
    )
  }
  const notice = message && <p role="alert">{message}</p>
  const tools = (
    <div className="sc-tools">
      <button onClick={() => open('Start a trip')}>
        <Plus size={17} />
        Start a trip
      </button>
      <button onClick={() => open('Paste itinerary')}>
        <ClipboardPaste size={17} />
        Paste itinerary
      </button>
      {t && (
        <>
          <button onClick={() => open('Copy itinerary')}>
            <Copy size={16} />
            Copy itinerary
          </button>
          <button onClick={() => open('Remove trip')}>Remove trip</button>
        </>
      )}
    </div>
  )
  return (
    <main className="sc-base sc-travel sentry-block">
      <div className="sc-wrap">
        <div style={{padding:"12px 0"}}><PlaceNavigation current="travel"/></div>
        <div className="sc-banner">
          <p>Travel</p>
          <h1>{t?.title || 'Where to next?'}</h1>
          {t && (
            <p>
              {dayLabel(t.first)} – {dayLabel(t.last)}, {t.last.slice(0, 4)}
            </p>
          )}
          {travelDay && <Link className="sc-cta" to={travelDay}>New York · Travel Day & packing →</Link>}
        </div>
        {store && !saved.failed && (
          <TripConnection
            user={userId}
            raw={saved.raw}
            trip={t}
            store={store}
            paused={!!edit}
            accept={(trip, raw) => {
              setSaved({ trip, raw, failed: false })
              if (!t || !trip || trip.first !== t.first || trip.last !== t.last) pick(startDay(trip))
              warn('')
            }}
          />
        )}
        {!edit && notice}
        {!t ? (
          <section className="sc-card">
            {saved.failed ? (
              <p role="alert">Can’t open this browser’s travel storage. Your saved copy hasn’t been changed.</p>
            ) : (
              <>
                <h2>Plan your next trip</h2>
                <p>Keep your packing list, daily plans and ideas together.</p>
                {tools}
                {!store && <small>{privacy}</small>}
              </>
            )}
          </section>
        ) : (
          <>
            <nav aria-label="Itinerary">
              {['Prepare', ...days, 'Ideas'].map((d) => (
                <button aria-pressed={day === d} key={d} onClick={() => selectDay(d)}>
                  {d.includes('-') ? dayLabel(d, true) : d}
                </button>
              ))}
            </nav>
            <div className="sc-columns">
              <section className="sc-card" aria-live="polite">
                {day === 'Prepare' ? (
                  <>
                    <header>
                      <h2>Getting ready</h2>
                      <button onClick={() => open('Packing item')}>
                        <Plus size={18} />
                        Add item
                      </button>
                    </header>
                    {prep.length ? (
                      <p>
                        {prep.filter((r) => r.done).length} of {prep.length} ready
                      </p>
                    ) : (
                      <p>Start with the ride to the station, a bag or a last check before leaving.</p>
                    )}
                    {groups.map((group) => (
                      <section key={group}>
                        <h3>{group}</h3>
                        {rows(group)}
                      </section>
                    ))}
                  </>
                ) : day === 'Ideas' ? (
                  <>
                    <header>
                      <h2>What we’d like to do</h2>
                      <button onClick={() => open('Trip idea')}>
                        <Plus size={18} />
                        Add idea
                      </button>
                    </header>
                    <p>Ideas stay off the schedule until you plan a stop.</p>
                    {rows('Ideas')}
                  </>
                ) : (
                  <>
                    <header>
                      <h2>{dayLabel(day)}</h2>
                      <DayViewButton trip={t} date={day} initial={showDayFirst} />
                      <button onClick={() => open('Plan a stop')}>
                        <Plus size={18} />
                        Add stop
                      </button>
                    </header>
                    {schedule.length === 0 && <p>This day is open.</p>}
                    {schedule.map((s) => (
                      <button className="sc-stop" key={s.i} onClick={() => open('Plan a stop', s.i)}>
                        <time>{s.time || 'Flexible'}</time>
                        <span>
                          <strong>{s.title}</strong>
                          <small>{s.details}</small>
                        </span>
                        <Pencil size={15} />
                      </button>
                    ))}
                  </>
                )}
              </section>
              <aside>
                {day === 'Prepare' && t.schedule.length > 0 && (
                  <section className="sc-card">
                    <h2>Day by day</h2>
                    {days.map((d) => {
                      const first = t.schedule
                        .filter((s) => s.day === dayLabel(d))
                        .sort((a, b) => minutes(a.time) - minutes(b.time))[0]
                      return (
                        first && (
                          <button className="sc-stop" key={d} onClick={() => selectDay(d)}>
                            <time>{dayLabel(d, true)}</time>
                            <span>{first.title}</span>
                          </button>
                        )
                      )
                    })}
                  </section>
                )}
                <section className="sc-card">
                  <header>
                    <h2>Where to stay</h2>
                    <button onClick={() => open('Where to stay')}>{t.hotel ? 'Edit' : 'Add stay'}</button>
                  </header>
                  {t.hotel && <p className="sc-details">{t.hotel}</p>}
                </section>
                {tasks}
                <details className="sc-card">
                  <summary>Manage trip</summary>
                  {tools}
                  {!store && <small>{privacy}</small>}
                </details>
              </aside>
            </div>
          </>
        )}
        {!t && tasks}
        {edit && (
          <Sheet title={edit.kind} close={close}>
            {kind === 'Copy itinerary' && t ? (
              <>
                <p>Anyone with this copy can read the plan. Paste only on a trusted device.</p>
                <textarea
                  readOnly
                  onFocus={(e) => e.target.select()}
                  aria-label="Itinerary"
                  value={JSON.stringify(t)}
                />
                <button
                  className="sc-cta"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(JSON.stringify(t))
                      warn('Copied.')
                    } catch {
                      warn('Select the text above and copy it manually.')
                    }
                  }}
                >
                  Copy
                </button>
                {notice}
              </>
            ) : (
              <form onSubmit={submit}>
                {(kind === 'Start a trip' || kind === 'Paste itinerary') && (
                  <>
                    <p>{privacy}</p>
                    {t && (
                      <label>
                        <input type="checkbox" required /> Replace {t.title} {scope}, including my edits.
                      </label>
                    )}
                  </>
                )}
                {kind === 'Remove trip' ? (
                  <p>
                    Remove {t?.title} and all its plans {scope}? This cannot be undone.
                  </p>
                ) : kind === 'Paste itinerary' ? (
                  <>
                    <p>On your Mac, open Travel → Tickets &amp; hotel → Copy itinerary for iPhone.</p>
                    <textarea
                      required
                      aria-label="Paste itinerary"
                      maxLength={512000}
                      placeholder="Paste here"
                      name="copy"
                    />
                  </>
                ) : (
                  <>
                    {kind !== 'Where to stay' && (
                      <label>
                        {kind === 'Start a trip' ? 'Destination' : 'Name'}
                        <input name="title" required maxLength={300} defaultValue={item?.title ?? stop?.title} />
                      </label>
                    )}
                    {kind === 'Start a trip' && (
                      <>
                        <label>
                          First day
                          <input type="date" required name="first" />
                        </label>
                        <label>
                          Last day
                          <input type="date" required name="last" />
                        </label>
                      </>
                    )}
                    {kind === 'Start a trip' || kind === 'Where to stay' ? (
                      <label>
                        Hotel and address
                        <textarea
                          maxLength={16000}
                          name="hotel"
                          defaultValue={kind === 'Where to stay' ? t?.hotel : ''}
                        />
                      </label>
                    ) : (
                      <>
                        {isStop && (
                          <label>
                            Local time
                            <input name="time" placeholder="10:30 AM" maxLength={80} defaultValue={stop?.time} />
                          </label>
                        )}
                        {kind === 'Packing item' && (
                          <label>
                            Bag or group
                            <input
                              name="group"
                              list="sc-groups"
                              defaultValue={item?.group ?? 'Packing'}
                              maxLength={80}
                            />
                            <datalist id="sc-groups">
                              {groups.map((g) => (
                                <option key={g}>{g}</option>
                              ))}
                            </datalist>
                          </label>
                        )}
                        <label>
                          Details
                          <textarea
                            name="details"
                            maxLength={16000}
                            defaultValue={item?.details ?? stop?.details}
                          />
                        </label>
                      </>
                    )}
                  </>
                )}
                {notice}
                <button className="sc-cta" type="submit">
                  {kind === 'Remove trip' ? 'Remove trip' : 'Save'}
                </button>
                {index !== undefined && t && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Remove this entry?'))
                        save(
                          isStop
                            ? { ...t, schedule: t.schedule.filter((_, i) => i !== index) }
                            : { ...t, list: t.list.filter((_, i) => i !== index) },
                        )
                    }}
                  >
                    Remove entry
                  </button>
                )}
              </form>
            )}
          </Sheet>
        )}
      </div>
    </main>
  )
}
