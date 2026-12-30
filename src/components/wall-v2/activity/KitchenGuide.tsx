import { useEffect, useRef, useState } from 'react'
import { myDisplay } from '@/lib/display/pairing'
import { supabase } from '@/lib/supabase'
import { lookup, boardAnswer, parseGuide, type Board, type Place } from '@/lib/wall/activity/guide'
import { guideChannel, guideCode, receiveGuide } from '@/lib/wall/activity/transferGuide'
import './guide.css'

function Receive({ save }: { save: (places: Place[]) => void }) {
  const [notice, setNotice] = useState('Connecting…')
  const [code] = useState(guideCode)
  const saveRef = useRef(save)
  useEffect(() => { saveRef.current = save })
  useEffect(() => {
    let live = true
    let room: ReturnType<typeof supabase.channel> | undefined
    const stop = () => {
      if (!live) return
      live = false
      if (room) void supabase.removeChannel(room)
    }
    const expires = window.setTimeout(() => { stop(); setNotice('Code expired. Close setup and try again.') }, 180000)
    void guideChannel(code).then(name => {
      if (!live) return
      room = supabase.channel(name)
      room.on('broadcast', { event: 'guide' }, async ({payload}) => {
        try {
          const rows = await receiveGuide(code, payload)
          if (!rows || !live) return
          stop()
          saveRef.current(rows)
        } catch { /* Untrusted or malformed packet */ }
      }).subscribe(status => {
        if (live) setNotice(status === 'SUBSCRIBED' ? code.match(/.{4}/g)!.join(' ') : 'Waiting for a connection…')
      })
    }).catch(() => { if (live) setNotice('Transfer unavailable. Choose a map file instead.') })
    return () => { window.clearTimeout(expires); stop() }
  }, [code])
  return <section><h2>Connect a map</h2><p>On your phone, open the private kitchen guide and choose Send to wall. Enter this code within three minutes.</p>
    <strong className="kg-code">{notice}</strong>
    <p>Or choose the exported map file here.</p>
    <input aria-label="Map file" type="file" accept=".json" onChange={async e => {
      try {
        const file = e.target.files?.[0]
        if (!file) return
        if (file.size <= 90000) {
          const rows = parseGuide(JSON.parse(await file.text()))
          if (rows) { save(rows); return }
        }
      } catch { /* keep current map */ }
      setNotice('Could not read this map. Choose an exported map file.')
    }} />
  </section>
}

export function KitchenGuide({ viewer, board, close }: { viewer?: string; board: Board; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [map, setMap] = useState<Place[]>([])
  const [storage, setStorage] = useState('')
  const [notice, setNotice] = useState('')
  const [keys, setKeys] = useState(false)
  const [setup, setSetup] = useState(false)
  const [q, setQ] = useState('')
  const [zone, setZone] = useState('')
  const [picked, pick] = useState<Place>()
  const closeRef = useRef(close)
  useEffect(() => { closeRef.current = close })
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    let timer: number
    const refresh = () => { window.clearTimeout(timer); timer = window.setTimeout(() => closeRef.current(), 240000) }
    refresh()
    const events = ['pointerdown','keydown','scroll']
    events.forEach(e => node.addEventListener(e, refresh, true))
    return () => { events.forEach(e => node.removeEventListener(e, refresh, true)); window.clearTimeout(timer); node.close() }
  }, [])
  useEffect(() => {
    if (!viewer || viewer === 'sample-kitchen') return
    let active = true
    void myDisplay().then(d => {
      if (!active || !d || d.familyMemberId || d.layout) return
      const key = 'kitchen-map:' + d.householdId + ':' + d.id + ':' + viewer
      setStorage(key)
      try { setMap(parseGuide(JSON.parse(localStorage.getItem(key) || 'null')) || []) }
      catch { setNotice('Map unavailable in this browser.') }
    }).catch(() => { if (active) setNotice('Reconnect the display to load your map.') })
    return () => { active = false }
  }, [viewer])
  const rows = map
  const answer = boardAnswer(q, board)
  const hits = q.trim() ? lookup(rows,q) : rows.filter(x => x.zone === zone)
  const current = picked || hits[0]
  const select = (area = '', query = '') => { setZone(area); setQ(query); pick(undefined); setKeys(false); setSetup(false) }
  const type = (value: string) => { setQ(value.slice(0,120)); pick(undefined); setZone(''); setSetup(false) }
  return <dialog ref={ref} className="kg" aria-label="Kitchen guide" onCancel={close}>
    <div className="kg-body">
      <header><button onClick={close}>← Home</button><b>Kitchen guide</b>
        {storage && <button onClick={() => { select(); setSetup(!setup) }}>{setup ? 'Cancel' : map.length ? 'Update map' : 'Connect map'}</button>}
      </header>
      {notice && <p role="status">{notice}</p>}
      {setup ? <Receive save={places => {
        try { localStorage.setItem(storage, JSON.stringify(places)); setNotice('Map saved on this display.') }
        catch { setNotice('Map available until you close this guide. Storage unavailable.') }
        setMap(places); select()
      }} /> : <>
        <form onSubmit={e => { e.preventDefault(); setKeys(false); (document.activeElement as HTMLElement)?.blur() }}>
          <input value={q} inputMode="none" aria-label="Ask the kitchen" placeholder="Where does it go?" autoComplete="off" maxLength={120}
            onFocus={() => setKeys(true)} onClick={() => setKeys(true)} onChange={e => type(e.target.value)} />
          {(q || zone) && <button type="button" onClick={() => select()}>Clear</button>}
          <button type="submit">Ask</button>
        </form>
        {keys && <div className="kg-keys">
          {['1234567890','qwertyuiop','asdfghjkl','zxcvbnm'].map(line => <div key={line}>
            {[...line].map(ch => <button key={ch} onClick={() => type(q+ch)}>{ch}</button>)}
          </div>)}
          <div><button onClick={() => type(q.slice(0,-1))}>Delete</button><button onClick={() => type(q+' ')}>Space</button>
            <button onClick={() => setKeys(false)}>Done</button></div>
        </div>}
        <div className="kg-read" key={q+zone}>
          {!q.trim() && !zone ? <>
            <h2>What do you need?</h2>
            <div className="kg-grid">
              {['What’s next?', 'What’s for dinner?'].map(s => <button key={s} onClick={() => select('',s)}>{s}</button>)}
              {[...new Set(rows.map(r => r.zone))].map(s => <button key={s} onClick={() => select(s)}>{s}</button>)}
            </div>
            {!map.length && <p>Ask about today or dinner. Connect your map for the full guide.</p>}
          </> : answer ? <h2>{answer}</h2> : current ? <div className="kg-detail">
            <section aria-live="polite"><small>{current.status} · {current.zone}</small><h2>{current.bank} · {current.slot}</h2><p>{current.items}</p>
              {hits.length > 1 && <div className="kg-options">{hits.map((r,i) => <button key={i} aria-pressed={current === r} onClick={() => { pick(r); setKeys(false); ref.current?.querySelector('.kg-read')?.scrollTo?.(0,0) }}>{r.bank} · {r.slot}</button>)}</div>}
            </section>
            <div><small>{current.bank}</small><div className="kg-stack">{rows.filter(r=>r.zone===current.zone && r.bank===current.bank).map((r,i) =>
              <button key={i} aria-pressed={current===r} onClick={()=>{pick(r);setKeys(false)}}>{r.slot}</button>)}</div>
              <button onClick={()=>select(current.zone)}>All of {current.zone}</button></div>
          </div> : <section><h2>I don’t have that answer.</h2><p>{map.length ? 'Try a shorter item name or browse a section.' : 'The household map isn’t connected yet.'}</p><button onClick={()=>select()}>Browse guide</button></section>}
        </div>
      </>}
    </div>
  </dialog>
}
