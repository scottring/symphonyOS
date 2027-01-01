import { useLists } from '@/hooks/useLists'
import { packingNavigation, travelDayPath } from '../today-picture/tripNavigation'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AppMenuContext, type AppMenuValue } from '../layout/appMenuContext'
import { PhoneDock } from '../layout/PhoneDock'
import { useMobile } from '@/hooks/useMobile'
import { filterInboxTasksForLayers } from '@/lib/today/domainFilter'
import { supabase } from '@/lib/supabase'
import { useDomain } from '@/hooks/useDomain'
import { useSupabaseTasks } from '@/hooks/useSupabaseTasks'
import { readTown } from '@/hooks/useTown'
import { townMap } from '@/lib/town/places'
import { campusPlaces } from './places'
import { CampusMap, PlaceList } from './CampusMap'
import { Travel } from './Travel'
import { accountTrips } from './tripSync'
import './campus.css'

const travelStore = accountTrips(supabase)

function TravelPage(props: React.ComponentProps<typeof Travel>) {
  const { lists } = useLists()
  const { nyc } = packingNavigation(lists, new URLSearchParams())
  return <Travel key={props.userId} {...props} travelDay={nyc ? travelDayPath : undefined} />
}

export default function Campus({ userId }: { userId: string }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const isMobile = useMobile()
  const { layers } = useDomain()
  const store = useSupabaseTasks()
  const { tasks, userId: owner, loadError: error, loading } = store
  const actions = { ...store, layers }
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
  const [moved, setMoved] = useState<Record<string, { from: string | null; to: string | null }>>({})
  const places = campusPlaces(
    map.buildings,
    status
      ? []
      : tasks.map((task) => {
          const change = moved[task.id]
          return change && change.from === task.place ? { ...task, place: change.to } : task
        }),
    userId,
    layers,
    now,
  )
  async function move(id: string, from: string | null, to: string | null) {
    if (owner !== userId || status) throw Error('Unavailable')
    // No title, dates, assignments or permissions in this patch. A stale
    // sheet (including Undo) cannot overwrite another device's correction.
    const q = supabase.from('tasks').update({ place: to }).eq('id', id).eq('user_id', userId)
    const result = await (from === null ? q.is('place', null) : q.eq('place', from)).select('id,place').single()
    if (result.error || result.data?.id !== id || result.data.place !== to) throw Error('Changed')
    setMoved((old) => ({ ...old, [id]: { from: tasks.find((task) => task.id === id)?.place ?? null, to } }))
  }
  // The same menu as everywhere. The add box and the conversation live in the
  // shell, which these two pages stand outside, so Add opens on Today.
  const inboxCount = useMemo(
    () => (owner === userId ? filterInboxTasksForLayers(tasks, layers).filter((t) => t.bucket === 'inbox' && !t.completed).length : 0),
    [tasks, layers, owner, userId],
  )
  const menu = useMemo<AppMenuValue>(
    () => ({ inboxCount, discussionsUnread: 0, onAdd: () => navigate('/today', { state: { quickAdd: true } }) }),
    [inboxCount, navigate],
  )
  const page = (body: ReactNode) => (
    <AppMenuContext.Provider value={menu}>
      {body}
      {isMobile && <PhoneDock />}
    </AppMenuContext.Provider>
  )
  const station = places.find((p) => p.id === 'station')
  if (pathname.replace(/\/$/, '') === '/travel') {
    return page(
      <TravelPage
        store={travelStore}
        userId={userId}
        tasks={
          status ||
          (station ? (
            <section className="sc-card">
              <PlaceList actions={actions} place={station} places={places} move={move} />
            </section>
          ) : null)
        }
      />,
    )
  }
  return page(<CampusMap actions={actions} move={move} now={now} places={places} status={status} />)
}
