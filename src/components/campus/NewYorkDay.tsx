import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, BedDouble, ChevronDown, Map, Navigation, Ticket, TrainFront, X } from 'lucide-react'
import { dates, type Trip } from './itinerary'
import { map, isNewYork, dayRows, stopsForDay, newYorkDate } from './newYorkRoute'
import { hotelAddress } from '../today-picture/tripPhase'
import './new-york-day.css'

export function NewYorkDay({ trip, date, close, fromToday }: { trip: Trip; date: string; close?: () => void; fromToday?: boolean }) {
  const days = dates(trip)
  const rows = dayRows(stopsForDay(trip, date))
  const hotel = hotelAddress(trip.hotel)
  const [skip, setSkip] = useState<Set<string>>(() => new Set())
  const [simple, setSimple] = useState(false)
  const day = new Date(date + 'T12:00Z').toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })
  return (
    <div className={'nyGuide sentry-block' + (simple ? ' compact' : '')}>
      <header className="guideHero">
        <div className="guideToolbar">
          <b>
            <img src="/symphony-logo.png" alt="" />
            Symphony
          </b>
          {close && (
            <button onClick={close}>
              {fromToday ? 'Today' : 'Full trip'} <X size={17} aria-hidden />
            </button>
          )}
        </div>
        <div>
          <div className="guideKicker">
            Day {days.indexOf(date) + 1} of {days.length} &nbsp; / &nbsp; {day}
          </div>
          <h1>New York</h1>
        </div>
      </header>
      <div className="guideBody">
        <div className="guideBar">
          <h2>{day.split(',')[0]}’s route</h2>
          <button aria-pressed={simple} onClick={() => setSimple(!simple)}>
            {simple ? 'Show photos' : 'List view'}
          </button>
        </div>
        <ol aria-label="Itinerary in New York local time">
          {rows.map((row, index) => {
            const id = JSON.stringify([row.time, row.title, index])
            const skipped = skip.has(id)
            return (
              <li key={id} className={row.train ? 'guideRide' : undefined}>
                <div className="guideTime">
                  <time>{row.time || 'Flexible'}</time>
                  {row.status && <span data-state={row.status}>{skipped ? 'Skipped' : row.status}</span>}
                  {row.status === 'Flexible' && (
                    <button
                      aria-pressed={skipped}
                      onClick={() => {
                        const updated = new Set(skip)
                        if (skipped) updated.delete(id)
                        else updated.add(id)
                        setSkip(updated)
                      }}
                    >
                      {skipped ? 'Restore' : 'Skip'}
                    </button>
                  )}
                </div>
                {!skipped && (
                  <div className={row.photo === undefined ? 'guideLeg' : 'guideCard'}>
                    {row.photo !== undefined && (
                      <img className="guidePhoto" src={'/travel/ny-' + row.photo + '.webp'} alt="" />
                    )}
                    <div className="guideInfo">
                      <h3>
                        {row.train && <TrainFront size={17} />}
                        {row.title}
                      </h3>
                      {row.where && <strong>{row.where}</strong>}
                      {row.note && <p>{row.note}</p>}
                      {(row.tickets || row.route) && (
                        <div className="guideLinks">
                          {row.tickets && (
                            <a href={row.tickets} target="_blank" rel="noreferrer">
                              <Ticket size={17} />
                              Tickets
                            </a>
                          )}
                          {row.route && (
                            <a href={row.route} target="_blank" rel="noreferrer">
                              <Navigation size={16} />
                              Directions
                            </a>
                          )}
                        </div>
                      )}
                      {row.original && (
                        <details>
                          <summary>
                            Stop notes <ChevronDown size={15} />
                          </summary>
                          <p>{row.original}</p>
                        </details>
                      )}
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
        {hotel && (
          <a className="guideHotel" href={map(hotel.split(',')[0])} target="_blank" rel="noreferrer">
            <BedDouble size={22} />
            <span>
              Back to the hotel<small>{hotel.split(',')[0]}</small>
            </span>
            <ArrowUpRight size={19} />
          </a>
        )}
        <footer>
          New York local time · Travel times are estimates.
          <br />
          Illustrative scenes ·{' '}
          {close ? (
            <button onClick={close}>{fromToday ? 'Back to Today' : 'Back to full trip'}</button>
          ) : (
            <a href="https://app.symphony-os.com/travel">Open Symphony Travel</a>
          )}
        </footer>
      </div>
    </div>
  )
}

export function DayViewButton({
  trip,
  date,
  initial = false,
  fromToday,
}: {
  trip: Trip
  date: string
  initial?: boolean
  fromToday?: boolean
}) {
  const [open, setOpen] = useState(
    () => initial && date === newYorkDate() && !!stopsForDay(trip, date).length,
  )
  const trigger = useRef<HTMLButtonElement>(null)
  if (!isNewYork(trip) || !dates(trip).includes(date) || !stopsForDay(trip, date).length) return null
  const close = () => {
    setOpen(false)
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="guideLaunch"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Map size={17} />
        Day view
      </button>
      {open &&
        createPortal(
          <dialog
            onClose={close}
            ref={(node) => {
              if (node && !node.open) node.showModal()
            }}
            className="guideDialog sentry-block"
            aria-label="New York day view"
          >
            <NewYorkDay key={date} trip={trip} date={date} close={close} fromToday={fromToday} />
          </dialog>,
          document.body,
        )}
    </>
  )
}
