import { useCallback, useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Car,
  Footprints,
  Hotel,
  Ticket,
  TrainFront,
} from 'lucide-react'
import {
  PlacesAutocomplete,
  type PlaceSelection,
} from '../location/PlacesAutocomplete'
import {
  formatDistance,
  formatDuration,
  useDirections,
} from '@/hooks/useDirections'
import type { DirectionsContext } from '@/types/directions'
import { PackingBoard } from './Packing'
import { ArrivalWeather } from './ArrivalWeather'
import { nycTrip as trip } from './nycTrip'
import './trip-morning.css'

/** Kept on this device, per person. */
function useKept<T>(key: string, first: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? JSON.parse(raw) as T : first
    } catch {
      return first
    }
  })
  const keep = (next: T) => {
    setValue(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch { /* this visit only */ }
  }
  return [value, keep] as const
}

function HotelRoute(
  { place, clear }: { place: PlaceSelection; clear: () => void },
) {
  const { calculateRoute, buildMapsUrl, isCalculating, result, error } =
    useDirections()
  const route: DirectionsContext = {
    origin: {
      id: 'moynihan',
      name: 'Moynihan Train Hall',
      address: 'Moynihan Train Hall, New York, NY',
      order: 0,
    },
    destination: { ...place, id: place.placeId, order: 1 },
    travelMode: 'walking',
    stops: [],
  }
  return (
    <>
      <h3>{place.name}</h3>
      <p>{place.address}</p>
      <div className='nyActions'>
        <a
          className='nyGold'
          href={buildMapsUrl(route) + (place.placeId
            ? '&destination_place_id=' + encodeURIComponent(place.placeId)
            : '')}
          target='_blank'
          rel='noreferrer'
        >
          <Footprints />Walk from Moynihan ↗
        </a>
        {!result && !error && (
          <button
            disabled={isCalculating}
            onClick={() => void calculateRoute(route)}
          >
            {isCalculating ? 'Checking…' : 'Preview walk'}
          </button>
        )}
        <button onClick={clear}>Change hotel</button>
      </div>
      <p role='status'>
        {result
          ? formatDuration(result.duration) + ' · ' +
            formatDistance(result.distance)
          : error
          ? 'Open Google Maps for walking time and distance.'
          : ''}
      </p>
    </>
  )
}

import { phase, stages, trainReport } from './tripPhase'
import { accountTrips } from '../campus/tripSync'
import {
  dayLabel,
  parseTrip,
  type Trip as Plan,
  tripKey,
} from '../campus/itinerary'
import { supabase } from '@/lib/supabase'
import { Link } from 'react-router-dom'
function clock(minutes: number) {
  const hour = Math.floor(minutes / 60)
  return (hour % 12 || 12) + ':' + String(minutes % 60).padStart(2, '0') +
    (hour >= 12 ? ' PM' : ' AM')
}

function StationTiming(
  { storageKey, back }: { storageKey: string; back: boolean },
) {
  const departure = back ? 904 : trip.departs
  const [minutes, setMinutes] = useKept(storageKey, 20)
  return (
    <>
      <h3 aria-live='polite'>
        {back ? 'Moynihan' : 'Baltimore Penn'} by{' '}
        <span style={{ whiteSpace: 'nowrap' }}>
          {clock(departure - minutes)}
        </span>
      </h3>
      <div className='nyTiming'>
        <span>Station buffer</span>
        <div role='group' aria-label='Station buffer'>
          <button
            type='button'
            aria-label='Five minutes less at Penn'
            disabled={minutes <= 5}
            onClick={() => setMinutes(minutes - 5)}
          >
            −
          </button>
          <output>{minutes} min</output>
          <button
            type='button'
            aria-label='Five minutes more at Penn'
            disabled={minutes >= 120}
            onClick={() => setMinutes(minutes + 5)}
          >
            +
          </button>
        </div>
      </div>
      <p>Allow extra time for the ride to the station.</p>
    </>
  )
}

export function TripMorning(
  { members = [], userId, listId, previous }: {
    members?: { id: string; name: string }[]
    userId: string
    listId: string
    previous?: string
  },
) {
  const kept = 'trip:' + trip.id + ':' + (userId ?? 'preview')
  const { searchPlaces, getPlaceDetails, placesError } = useDirections()
  const [searched, setSearched] = useState(false)
  const search = useCallback((s: string) => {
    setSearched(true)
    return searchPlaces(s + ', New York, NY')
  }, [searchPlaces])
  const [place, setPlace] = useKept<PlaceSelection | null>(
    kept + ':hotel',
    null,
  )

  const [now, tick] = useState(Date.now)
  const [chosen, choose] = useState<number | null>(null)
  const current = phase(now), stage = chosen ?? current, back = stage === 3
  const [report, update] = useState('Checking train…')
  const [plan, show] = useState<Plan | null>(null)
  const [confirmation, saveCode] = useKept(kept + ':confirmation', '')
  const [day, setDay] = useState(() =>
    Math.min(
      27,
      Math.max(
        24,
        Number(
          new Date().toLocaleString('en-US', {
            day: 'numeric',
            timeZone: 'America/New_York',
          }),
        ),
      ),
    )
  )
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000)
    let active = true
    function accept(t: Plan | null) {
      if (active && t?.first === '2026-12-24' && t.last === '2026-12-27') {
        show(t)
      }
    }
    try {
      accept(parseTrip(localStorage.getItem(tripKey(userId)) || ''))
    } catch { /* no local itinerary */ }
    void accountTrips(supabase).load(userId).then((r) =>
      accept(r?.plan ?? null)
    ).catch(() => {})
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [userId])
  useEffect(() => {
    let active = true
    const check = () =>
      fetch('https://api-v3.amtraker.com/v3/trains/' + (back ? '87' : '176'), {
        signal: AbortSignal.timeout(9000),
      })
        .then((r) => r.json()).then((data) => {
          if (active) update(trainReport(data, back, Date.now()))
        })
        .catch(() => {
          if (active) update('Live report unavailable. Check Amtrak.')
        })
    update('Checking train…')
    void check()
    const timer = setInterval(check, 120000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [back])
  const station = back
    ? 'Moynihan Train Hall, New York, NY'
    : 'Baltimore Penn Station, 1500 N Charles St, Baltimore, MD'
  const hotel = (
    <article>
      <small>
        <Hotel /> HOTEL
      </small>
      {place ? <HotelRoute place={place} clear={() => setPlace(null)} /> : (
        <>
          <h3>From Moynihan to your hotel</h3>
          <p>Choose your hotel for walking directions.</p>
          <PlacesAutocomplete
            onSearch={search}
            onGetDetails={getPlaceDetails}
            onClear={() => setPlace(null)}
            onSelect={setPlace}
            error={searched && placesError
              ? 'Try again or enter an address below.'
              : null}
            focusOnMount={false}
            placeholder='Find your hotel in New York'
          />
          <details>
            <summary>Enter an address instead</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const address = String(
                  new FormData(e.currentTarget).get('address'),
                ).trim()
                if (address) setPlace({ name: 'Hotel', address, placeId: '' })
              }}
            >
              <input
                required
                name='address'
                placeholder='Street, city and state'
                aria-label='Hotel address'
              />
              <button>Use</button>
            </form>
          </details>
        </>
      )}

      {plan?.hotel && <p>{plan.hotel}</p>}
      <details>
        <summary>
          {confirmation
            ? 'Show reservation number'
            : 'Keep reservation number on this device'}
        </summary>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            saveCode(
              String(new FormData(e.currentTarget).get('ref') ?? '').trim(),
            )
          }}
        >
          <input
            aria-label='Reservation number'
            name='ref'
            defaultValue={confirmation}
            autoComplete='off'
          />
          <button>Save</button>
        </form>
        {confirmation && <p>Saved on this device · {confirmation}</p>}
      </details>
      <a
        href='https://mail.google.com/mail/u/0/#search/hotel+New+York+confirmation'
        target='_blank'
        rel='noreferrer'
      >
        Find booking in Gmail ↗
      </a>
    </article>
  )
  const travel = (
    <article>
      <small>
        <Car /> TO THE STATION
      </small>
      <StationTiming
        key={station}
        storageKey={kept + ':station' + (back ? 'Return' : '')}
        back={back}
      />
      <div className='nyActions'>
        <a
          className='nyGold'
          href={'https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff%5Bformatted_address%5D=' +
            encodeURIComponent(station)}
          target='_blank'
          rel='noreferrer'
        >
          Open Uber ↗
        </a>
        <a
          href={'https://www.google.com/maps/dir/?api=1&destination=' +
            encodeURIComponent(station) + '&travelmode=' +
            (back ? 'walking' : 'driving')}
          target='_blank'
          rel='noreferrer'
        >
          {back ? 'Walk to Moynihan' : 'Drive to Penn'} ↗
        </a>
      </div>
    </article>
  )
  const agenda = (
    <article>
      <small>ITINERARY</small>
      <div className='nyActions'>
        {[24, 25, 26, 27].map((d) => (
          <button
            key={d}
            aria-pressed={day === d}
            onClick={() => setDay(d)}
          >
            {['Thu', 'Fri', 'Sat', 'Sun'][d - 24]} {d}
          </button>
        ))}
      </div>
      {day === 24 && <p>4:08 PM · Train 176 to New York</p>}
      {plan?.schedule.filter((s) => s.day === dayLabel('2026-12-' + day)).map((
        s,
        i,
      ) => (
        <p key={i}>
          {s.time} · {s.title}
          <br />
          {s.details}
        </p>
      ))}
      {day === 27 && <p>3:04 PM · Train 87 to Baltimore</p>}
      <Link to='/travel'>Edit private itinerary →</Link>
      <h3>Explore nearby</h3>
      <div className='nyActions'>
        {['Restaurants', 'Family activities', 'Broadway theaters'].map((q) => (
          <a
            key={q}
            target='_blank'
            rel='noreferrer'
            href={'https://www.google.com/maps/search/?api=1&query=' +
              encodeURIComponent(
                q + ' near ' + (place?.address || 'Midtown Manhattan'),
              )}
          >
            {q} ↗
          </a>
        ))}
      </div>
    </article>
  )
  return (
    <section className='nyTrip' aria-label='New York trip'>
      <div className='nyHero'>
        <Link to='/today'>← Today</Link>
        <a style={{ float: 'right' }} href='#family-packing'>
          Packing & Hermes ↓
        </a>
        <small>DECEMBER 24 – 27 · 2026</small>
        <h2>New York</h2>
        <div className='nyActions'>
          {stages.map((label, i) => (
            <button
              key={i}
              aria-pressed={stage === i}
              onClick={() => {
                choose(i === current ? null : i)
                if (i === 3) setDay(27)
                if (i < 2) setDay(24)
                if (i === 2) {
                  setDay(current === 2 ? new Date().getDate() : 25)
                }
              }}
            >
              {label}
              {current === i ? ' · Now' : ''}
            </button>
          ))}
        </div>
        {stage !== 2 && (
          <>
            <div className='nyRail'>
              <div>
                <strong>{back ? '3:04 PM' : '4:08 PM'}</strong>
                {back ? 'Moynihan Train Hall' : 'Baltimore Penn'}
              </div>
              <span>
                <TrainFront size={20} />
              </span>
              <div>
                <strong>{back ? 'Baltimore' : '6:58 PM'}</strong>
                {back ? 'Penn Station' : 'Moynihan Train Hall'}
              </div>
            </div>
            <p>
              Amtrak {back ? '87 · Sun 27' : '176 · Thu 24'}{' '}
              · Scheduled, Eastern time<br />
              {report}
            </p>
            <div className='nyActions'>
              <a
                className='nyGold'
                href='https://mail.google.com/mail/u/0/#search/from%3Aamtrak.com+subject%3Aeticket+12%2F24%2F2026'
                target='_blank'
                rel='noreferrer'
              >
                <Ticket />Find eTicket
              </a>
              <a
                href='https://www.amtrak.com/track-your-train.html'
                target='_blank'
                rel='noreferrer'
              >
                Track on Amtrak <ArrowUpRight />
              </a>
            </div>
          </>
        )}
      </div>
      <div className='nyGrid'>
        <div>
          {stage === 0 && travel}
          {stage === 1 && hotel}
          {stage === 2 && agenda}
          {back && (
            <>
              <article>
                <small>CHECKOUT</small>
                <h3>Before leaving the room</h3>
                {[
                  'Check drawers and bathroom',
                  'Collect plugs, watch pucks and cables',
                  'Count bags and return keys',
                ].map((s, i) => (
                  <Check
                    key={i}
                    label={s}
                    storageKey={kept + ':checkout' + i}
                  />
                ))}
              </article>
              {travel}
            </>
          )}
          {stage !== 1 && stage !== 0 && hotel}
        </div>
        <div>
          {stage !== 2 && stage !== 0 && agenda}
          <ArrivalWeather
            key={stage < 2 ? 24 : back ? 27 : day}
            arrival={{
              ...trip.arrival,
              date: '2026-12-' + (stage < 2 ? 24 : back ? 27 : day),
              hour: stage < 2 ? 19 : 13,
            }}
          />
        </div>
      </div>
      <article id='family-packing' className='nyPacking'>
        <PackingBoard
          journey={stages[stage] +
            '. Scheduled Eastern times: Dec 24 train 176 Baltimore Penn 4:08 PM to Moynihan 6:58 PM. Dec 27 train 87 Moynihan to Baltimore 3:04 PM. ' +
            report}
          members={members}
          listId={listId}
          userId={userId}
          title={trip.packingTitle}
          previousListId={previous}
        />
      </article>
      {stage === 0 && (
        <div className='nyGrid'>
          <div>{hotel}</div>
          <div>{agenda}</div>
        </div>
      )}
      <footer>
        Station buffer, hotel entry and checkout checks stay on this device.
        Packing is shared with the family.
      </footer>
    </section>
  )
}
function Check({ storageKey, label }: { storageKey: string; label: string }) {
  const [done, set] = useKept(storageKey, false)
  return (
    <label>
      <input
        type='checkbox'
        checked={done}
        onChange={(e) => set(e.target.checked)}
      />
      {label}
    </label>
  )
}
