import { DayViewButton } from '../campus/NewYorkDay'
import { preferDayView } from '../campus/newYorkRoute'
import { hotelAddress, stationSuggestion } from './tripPhase'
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
import { Link, useLocation } from 'react-router-dom'
function clock(minutes: number) {
  const hour = Math.floor(minutes / 60)
  return (hour % 12 || 12) + ':' + String(minutes % 60).padStart(2, '0') +
    (hour >= 12 ? ' PM' : ' AM')
}

function StationTiming(
  { storageKey, back }: { storageKey: string; back: boolean },
) {
  const departure = back ? 904 : trip.departs
  const [ride, setRide] = useKept(storageKey + ':journey', back ? 25 : 15)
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
      <label>Travel time including pickup
        <select value={ride} onChange={e=>setRide(Number(e.target.value))}>
          {Array.from({length:24},(_,i)=>(i+1)*5).map(m=><option key={m} value={m}>{m} min</option>)}
        </select>
      </label>
      <p>Leave by <strong>{clock(departure-minutes-ride)}</strong> · estimate, excludes live traffic.</p>
      {!back && <p>For a scheduled ride, choose Reserve in Uber and confirm the pickup time there.</p>}
    </>
  )
}

export function TripMorning(
  { members = [], userId, listId, previous, wall }:  {
    members?: { id: string; name: string }[]
    userId: string
    listId: string
    previous?: string
    wall?: { close: () => void; packing: () => void }
  },
) {
  const sharedScreen = !!wall
  const { hash, search: query } = useLocation()
  const [showDayFirst] = useState(() => !hash && !sharedScreen && preferDayView(query))
  useEffect(() => {
    if (!sharedScreen && hash === '#family-packing') {
      document.getElementById('family-packing')?.scrollIntoView?.({block:'start'})
    }
  }, [hash, sharedScreen])
  const kept = (sharedScreen ? 'wall-trip:' : 'trip:') + trip.id + ':' + (userId ?? 'preview')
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
  const [manualDay,selectDay] = useState(false)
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
    if (sharedScreen) return () => clearInterval(timer)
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
  }, [userId, sharedScreen])
  useEffect(() => {
    let active = true
    const check = () =>
      fetch('https://api-v3.amtraker.com/v3/trains/' + (back ? '87' : '176'), {
        signal: AbortSignal.timeout(9000),
      })
        .then((r) => {
          if (!r.ok) throw Error('Train feed unavailable')
          return r.json()
        }).then((data) => {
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
  const easternDay=Number(new Date(now).toLocaleString('en-US',{day:'numeric',timeZone:'America/New_York'}))
  useEffect(()=>{
    if (!manualDay && chosen===null && easternDay>=24 && easternDay<=27) setDay(easternDay)
  },[chosen,easternDay,manualDay])
  const station = back
    ? 'Moynihan Train Hall, New York, NY'
    : 'Baltimore Penn Station, 1500 N Charles St, Baltimore, MD'
  const addressLine=hotelAddress(plan?.hotel??'')
  const [changing,changeHotel]=useState(false)
  const destination=place??(!changing&&addressLine?{name:'Hotel',address:addressLine,placeId:''}:null)
  const hotel = (
    <article>
      <small>
        <Hotel /> HOTEL
      </small>
      {destination ? <HotelRoute place={destination} clear={() => {changeHotel(true);setPlace(null)}} /> : (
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

      {!wall && <>
       {plan?.hotel && <details><summary>Private hotel details &amp; confirmation</summary><p style={{whiteSpace:'pre-line'}}>{plan.hotel}</p></details>}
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
        href='https://outlook.live.com/mail/0/'
        target='_blank'
        rel='noreferrer'
      >
        Open Outlook · search Priceline ↗
      </a></>}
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
      {!sharedScreen && plan && <DayViewButton trip={plan} date={'2026-12-' + day}
        initial={showDayFirst && !manualDay && chosen === null && stage === 2 && !hash} />}
      <div className='nyActions'>
        {[24, 25, 26, 27].map((d) => (
          <button
            key={d}
            aria-pressed={day === d}
            onClick={() => {selectDay(true);setDay(d)}}
          >
            {['Thu', 'Fri', 'Sat', 'Sun'][d - 24]} {d}
          </button>
        ))}
      </div>
      {day === 24 && !plan?.schedule.some(s=>s.day===dayLabel('2026-12-24') && /Amtrak 176/i.test(s.title)) && <p>4:08 PM · Train 176 to New York</p>}
      {plan?.schedule.filter((s) => s.day === dayLabel('2026-12-' + day)).map((
        s,
        i,
      ) => (
        <p key={i}>
          {stationSuggestion(day,s.title,s.details) ? 'See adjustable station timing · ' : s.time+' · '}{s.title}
          <br />
          {s.details}
        </p>
      ))}
      {day === 27 && !plan?.schedule.some(s=>s.day===dayLabel('2026-12-27') && /Amtrak 87/i.test(s.title)) && <p>3:04 PM · Train 87 to Baltimore</p>}

      {(day===25||day===26)&&<details open={day===26}>
        <summary>Weekend ideas · check availability</summary>
        {day===26&&<p><a href="https://www.broadway.com/shows/the-lion-king/event/21762463/12-26-2026/1400/" target="_blank" rel="noreferrer">The Lion King · Saturday 2 PM ↗</a><br/>Minskoff Theatre · Check four seats together and total price before booking.</p>}
        <p><a href="https://bryantpark.org/activities/the-rink" target="_blank" rel="noreferrer">Bryant Park skating ↗</a> · Check sessions and skate rental. Bring gloves.</p>
        <p><a href="https://www.juniorscheesecake.com/pages/45th-st-nyc" target="_blank" rel="noreferrer">Junior’s · Broadway at 45th ↗</a> · A meal near the theater. Check holiday hours.</p>
      </details>}
      <h3>Explore nearby</h3>
      <div className='nyActions'>
        {['Restaurants', 'Family activities', 'Broadway theaters'].map((q) => (
          <a
            key={q}
            target='_blank'
            rel='noreferrer'
            href={'https://www.google.com/maps/search/?api=1&query=' +
              encodeURIComponent(
                q + ' near ' + (destination?.address || 'Midtown Manhattan'),
              )}
          >
            {q} ↗
          </a>
        ))}
      </div>
    </article>
  )
  return (
    <section id='travel-day' className='nyTrip' aria-label='New York trip'>
      <div className='nyHero'>
        {wall ? <nav className="nyActions">
          <button onClick={wall.close}>‹ Kitchen</button>
          <button className="nyGold" onClick={wall.packing}>Family packing &amp; Hermes →</button>
        </nav> : <nav className='nyActions' aria-label='Trip navigation'>
        <Link to='/today'>‹ Today</Link>
        <Link to='/travel'>Private itinerary</Link>
        <a className='nyGold' href='#family-packing'>Packing list ↓</a></nav>}
        <small>DECEMBER 24 – 27 · 2026</small>
        <h2>New York</h2>
        <div className='nyActions'>
          {stages.map((label, i) => (
            <button
              key={i}
              aria-pressed={stage === i}
              onClick={() => {
                selectDay(false)
                choose(i === current ? null : i)
                if (i === 3) setDay(27)
                if (i < 2) setDay(24)
                if (i === 2) {
                  setDay(current === 2 ? easternDay : 25)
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
              {!wall && <a
                className='nyGold'
                href={'https://mail.google.com/mail/u/0/#search/from%3Aamtrak.com+subject%3Aeticket+'+(back?'%7B12%2F24%2F2026+12%2F27%2F2026%7D':'12%2F24%2F2026')}
                target='_blank'
                rel='noreferrer'
              >
                <Ticket />Find eTicket
              </a>}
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
           {stage === 0 && <>{travel}
            <article><small>BEFORE LEAVING</small>
              {['Save train tickets offline and bring IDs','Test downloaded movies and headphones on both Alexa tablets','Keep rain gear, dinner and water handy','Count bags, check stove and lock up'].map((label,i)=><Check key={i} label={label} storageKey={kept+':leave'+i}/>)}
            </article></>}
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
                  'Check the safe and look under beds for tablets and headphones',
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
      {wall ? <div className='nyActions' style={{padding:'0 4%'}}><button className='nyGold' onClick={wall.packing}>Open family packing →</button></div> : <article id='family-packing' className='nyPacking'>
        <a href="#travel-day">↑ Travel Day</a>
        <PackingBoard
          journey={stages[stage] +
            '. Scheduled Eastern times: Dec 24 train 176 Baltimore Penn 4:08 PM to Moynihan 6:58 PM. Dec 27 train 87 Moynihan to Baltimore 3:04 PM. ' +
            report}
          members={members}
          listId={listId}
          userId={userId}
          title={trip.packingTitle}
          previousListId={previous}
          repackKey={back ? kept+':repack' : undefined}
        />
      </article>}
      {stage === 0 && (
        <div className='nyGrid'>
          <div>{hotel}</div>
          <div>{agenda}</div>
        </div>
      )}
      <footer>
        Travel times, manual hotel entry and departure and checkout checks stay on this device.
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
