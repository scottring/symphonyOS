import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useDomain } from '@/hooks/useDomain'
import { useSupabaseTasks } from '@/hooks/useSupabaseTasks'
import { readTown } from '@/hooks/useTown'
import { townMap } from '@/lib/town/places'
import { campusPlaces } from './places'
import { CampusMap, PlaceList } from './CampusMap'
import { Travel } from './Travel'
import './campus.css'

export default function Campus({ userId }: { userId: string }) {
  const { pathname } = useLocation()
  const { layers } = useDomain()
  const { tasks, userId: owner, error, loading } = useSupabaseTasks()
  const [map, setMap] = useState(() => townMap())
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let mounted = true
    void readTown()
      .then((next) => {
        if (mounted && next) setMap(next)
      })
      .catch(() => {})
    const tick = () => setNow(new Date())
    const timer = window.setInterval(tick, 60000)
    window.addEventListener('focus', tick)
    return () => {
      mounted = false
      clearInterval(timer)
      window.removeEventListener('focus', tick)
    }
  }, [])
  const status = error ? 'Tasks unavailable' : loading || owner !== userId ? 'Checking your places…' : ''
  const places = campusPlaces(map.buildings, status ? [] : tasks, userId, layers, now)
  const station = places.find((p) => p.id === 'station')
  if (pathname.replace(/\/$/, '') === '/travel') {
    return (
      <Travel
        userId={userId}
        tasks={
          status ||
          (station && station.rows.length > 0 ? (
            <details className="sc-card">
              <summary>Travel tasks · {station.rows.length}</summary>
              <PlaceList place={station} />
            </details>
          ) : null)
        }
      />
    )
  }
  return <CampusMap now={now} places={places} status={status} />
}
