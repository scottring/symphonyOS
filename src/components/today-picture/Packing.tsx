import { PackingPrint } from './PackingPrint'
import { Wardrobe, useWardrobe } from './Wardrobe'
import { nycTrip } from './nycTrip'
import { clothes } from '@/lib/packing/outfits'
import { powerTopic, tripPower } from '@/lib/packing/tripPower'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { useLists } from '@/hooks/useLists'
import { useAuth } from '@/hooks/useAuth'
import { added, assigned, checked, renamed, proposed, removed, undo, type Change } from '@/lib/packing/changes'
import { hear, matching } from '@/lib/packing/conversation'
import { packingAssistant, type AskHermes } from '@/lib/packing/hermes'
import { isFamilyPackingList, isGear, previousPackingList, readRow, writeRow, type PackingRow, type StoredRow } from '@/lib/packing/rows'
import { loadPackingRows, savePackingChange, sendPackingRows, type Saved } from '@/lib/packing/store'
import './packing.css'

type Person = { id: string; name: string }

const EACH = ['Phone + charger', 'Tablet or laptop + charger', 'Headphones + charging cable if wireless']
const SHARED = ['Rain jackets', 'Comfortable shoes', 'Warm layers', 'Clothes for each day', 'IDs', 'Snacks for the journey']
const NOBODY = 'nobody'
const REFRESH_MS = 10_000
const TURNS_KEPT = 12

/** A plain starting point. Never one household's own names or gear. */
function starter(names: string[]): StoredRow[] {
  return [...names.flatMap((who) => EACH.map((item) => writeRow(who, item))), ...SHARED.map((item) => writeRow('', item))]
    .map((row, i) => ({ ...row, id: crypto.randomUUID(), completed: false, sort_order: i }))
}

function readJson<T>(key: string | undefined, fallback: T): T {
  try {
    const raw = key && localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch { return fallback }
}

/** The signed-in person's packing list for a trip: the family's shared list if
 *  there is one, otherwise a draft on this device that can become it. */
export function TripPacking({ members, listTitle, draftId }: { members: Person[]; listTitle: string; draftId: string }) {
  const { user } = useAuth()
  const { lists, loading, error, addList } = useLists()
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState('')
  // Made, but its items have not all arrived. Kept so a retry fills this list
  // rather than making a second one.
  const [unfilled, setUnfilled] = useState<string | null>(null)
  const list = lists.find((l) => isFamilyPackingList(l) && l.title === listTitle)
  const previous = previousPackingList(lists, list?.id)
  if (!user) return <PackingBoard members={members} title={listTitle} />
  const draftKey = `packing-draft:${draftId}:${user.id}`
  if (loading) return <p>Checking family lists…</p>
  if (list && !sending && !unfilled) {
    return <PackingBoard key={list.id} members={members} title={list.title} listId={list.id} userId={user.id} previousListId={previous?.id} draftKey={draftKey} />
  }

  async function share(rows: StoredRow[]) {
    if (!user) return
    setSending(true)
    setProblem('')
    try {
      let target = unfilled
      if (!target) {
        // Someone else may have shared one since this page loaded.
        const { data, error: failure } = await supabase.from('lists').select('id').eq('title', listTitle).eq('visibility', 'family').limit(1)
        if (failure) throw failure
        if (data.length) {
          setProblem('The family already has this list. Reload to open it. Your draft is still on this device.')
          return
        }
        const made = await addList({ title: listTitle, visibility: 'family', category: 'travel' })
        if (!made) throw new Error('not created')
        target = made.id
        setUnfilled(target)
      }
      if (await sendPackingRows(target, user.id, rows)) setUnfilled(null)
      else setProblem('The list was made, but its items have not arrived. Your draft is safe here. Try sharing again.')
    } catch {
      setProblem('Could not share. Your draft is still on this device.')
    } finally { setSending(false) }
  }

  return <>
    <PackingBoard key={user.id} members={members} title={listTitle} userId={user.id} draftKey={draftKey}
      previousListId={previous?.id} disabled={sending} onShare={error ? undefined : share} />
    {(problem || error) && <p role="alert">{problem || 'Could not check the family’s lists. This is your draft on this device.'}</p>}
  </>
}

export function PackingBoard({ repackKey, journey, wall=false, members, title, listId, userId, draftKey, previousListId, onShare, disabled = false, askHermes: customAsk, frame = (items) => items }: {
  members: Person[]
  title: string
  listId?: string
  userId?: string
  draftKey?: string
  previousListId?: string
  onShare?: (rows: StoredRow[]) => Promise<void>
  disabled?: boolean
  repackKey?:string
  journey?:string
  wall?:boolean
  askHermes?: AskHermes
  /** Holds the items, e.g. in pages on the kitchen screen. `view` changes when
   *  another person's items are shown. */
  frame?: (items: ReactNode, view: string) => ReactNode
}) {
  const askHermes = useMemo(() => customAsk ?? packingAssistant(listId), [customAsk,listId])
  const names = useMemo(() => [...new Set(members.map((m) => m.name))], [members])
  const [stored, setStored] = useState<StoredRow[]>(() => (listId ? [] : readJson(draftKey, null) ?? starter(names)))
  const rows = useMemo(() => stored.map((r) => readRow(r, names)), [stored, names])
  // Sharing was cut off before this person's draft arrived: let them bring it in.
  const [waiting] = useState<StoredRow[]>(() => (listId ? readJson(draftKey, []) : []))
  const power = useMemo(() => tripPower(rows), [rows])
  const [charging, focusPower] = useState(() => typeof location !== 'undefined' && new URLSearchParams(location.search).get('packing') === 'charging')
  const focused = charging && power.gear.length > 0
  const visible = focused ? power.gear : rows
  const [person, setPerson] = useState('')
  const nyc = title === nycTrip.packingTitle
  const days = useWardrobe(nyc)
  const [returned,setReturned]=useState<Record<string,string>>({})
  useEffect(()=>{setReturned(readJson(repackKey,{})??{})},[repackKey])
  const [prep,showPrep] = useState(nyc && typeof location !== 'undefined' && new URLSearchParams(location.search).get('packing') === 'clothes')
  const [spares,setSpares] = useState<Record<string,boolean>>({})
  const extra = (name:string) => spares[name] ?? /^kaleb$/i.test(name)
  const [editing,setEditing]=useState('')
  const [line, setLine] = useState('')
  const [reply, setReply] = useState('What else do you need?')
  const [ideas, setIdeas] = useState<string[]>([])
  const [offer, setOffer] = useState<{ changes: Change[]; fromHermes: boolean } | null>(null)
  const [lastSaved, setLastSaved] = useState<Change[]>([])
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)
  const [thinking, setThinking] = useState(false)
  const [state, setState] = useState<'loading' | 'ready' | 'gone'>(listId ? 'loading' : 'ready')
  const [previousGear, setPreviousGear] = useState<string[]>([])
  const talkKey = userId && listId ? `packing-talk:${listId}:${userId}` : undefined
  const [firstTalk] = useState<string[]>(() => readJson(talkKey, []))
  const talk = useRef(firstTalk)
  const reading = useRef(0)
  const writing = useRef(false)

  const refresh = useCallback(async () => {
    if (!listId || writing.current) return
    const turn = ++reading.current
    try {
      const next = await loadPackingRows(listId)
      if (reading.current !== turn) return
      setStored(next ?? [])
      setState(next ? 'ready' : 'gone')
      setProblem((p) => (p === OFFLINE ? '' : p))
    } catch {
      if (reading.current === turn) setProblem(OFFLINE)
    }
  }, [listId])

  useEffect(() => {
    if (!listId) return
    const look = () => { if (!document.hidden) void refresh() }
    look()
    const timer = setInterval(look, REFRESH_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      reading.current++
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [listId, refresh])

  useEffect(() => {
    if (!previousListId || !askHermes) return
    let live = true
    void supabase.from('list_items').select('text').eq('list_id', previousListId).then(({ data }) => {
      if (live) setPreviousGear((data ?? []).map((r) => String(r.text)).filter(isGear).slice(0, 40))
    })
    return () => { live = false }
  }, [previousListId, askHermes])

  function remember(...turns: string[]) {
    talk.current = [...talk.current, ...turns].slice(-TURNS_KEPT)
    try { if (talkKey) localStorage.setItem(talkKey, JSON.stringify(talk.current)) } catch { /* this visit only */ }
  }

  /** Saves each step and reports exactly what happened. True when all saved. */
  async function save(changes: Change[], done: string, canUndo = true) {
    if (saving || disabled || state !== 'ready' || !changes.length) return false
    setSaving(true)
    writing.current = true
    reading.current++
    setProblem('')
    const kept: Change[] = []
    let result: Saved = 'saved'
    let next = stored
    for (const change of changes) {
      if (listId && userId) result = await savePackingChange(listId, userId, change)
      if (result !== 'saved') break
      kept.push(change)
      next = step(next, change)
    }
    if (!listId && draftKey) {
      try { localStorage.setItem(draftKey, JSON.stringify(next)) } catch { result = 'failed' }
    }
    setStored(next)
    writing.current = false
    setSaving(false)
    setLastSaved(canUndo ? kept : [])
    if (result === 'saved') {
      setReply(done)
      setOffer(null)
      setIdeas([])
      return true
    }
    const part = kept.length ? `Saved ${kept.length} of ${changes.length}. ` : ''
    setProblem(part + (result === 'moved' ? 'Someone else just changed that item, so it was left alone. This is the latest list.' : 'Could not save. Nothing else was changed. Try again.'))
    if (kept.length) setOffer((o) => o && { ...o, changes: changes.slice(kept.length) })
    if (result === 'moved') { setOffer(null); void refresh() }
    return false
  }

  async function add(items: string[], who: string) {
    if (focused && items.some(item=>!powerTopic.test(item))) focusPower(false)
    const changes = added(items, who, rows)
    if (!changes.length) { setReply('Already on the list.'); return true }
    if (person && person !== who) setPerson('')
    return save(changes, changes.length === 1 ? sentence(changes[0]) : `Added ${changes.length} items${who ? ' for ' + who : ''}.`)
  }

  async function ask(question: string, fallback: string[]) {
    if (thinking || saving) return
    setOffer(null)
    if (!wall && powerTopic.test(question)) { showPrep(false); focusPower(true) }
    if (!askHermes) {
      if (fallback.length) { setIdeas(fallback); setReply(`Would you like to add ${fallback.join(' and ')}?`); setLine('') }
      else setReply(`I didn’t save that. Name an item to add it, or say “packed rain jackets”, “remove snacks” or “add socks for ${names[0] ?? 'Sam'}”.`)
      return
    }
    setThinking(true)
    setReply('Thinking…')
    try {
      const answer = await askHermes(question, {
        trip: title, person: person === NOBODY ? '' : person, people: names, rows, previousGear: previousGear.filter(g=>!(/fire/i.test(g)&&rows.some(r=>/alexa tablet/i.test(r.item)))), history: talk.current,
        chargingCheck: power.summary, journey: nyc ? JSON.stringify({returnChecks:repackKey?rows.map(r=>({item:r.stored.text,repacked:returned[r.id]===r.stored.text})):undefined,journey: journey || 'Dec 24 train 176 Baltimore Penn 4:08 PM to Moynihan 6:58 PM. Return Dec 27 train 87 at 3:04 PM Eastern.',activities:'3-hour train, lots of walking in Manhattan Dec 24–27. Wear hoodie over 1–2 layers.',forecastF:days.length?days:'Unavailable',wet:'peak hourly precipitation probability (%)',suggestionsOnly:clothes(days,1).map(s=>s.item),pairsIncludingWorn:names.map(n=>[n,extra(n)?6:5]),spares:'Second spare tentative unless on list. Saved quantities take priority.'}) : journey,
      })
      const changes = proposed(answer.changes, rows, names)
      setReply(answer.source ? answer.source + ' · ' + answer.reply : answer.reply)
      setOffer(changes.length ? { changes, fromHermes: true } : null)
      remember('Family: ' + question, 'You: ' + answer.reply + (changes.length ? ' [Proposed: ' + changes.map((c) => c.label).join('; ') + ']' : ''))
      setLine('')
    } catch {
      setIdeas(fallback)
      setReply('Hermes isn’t answering. Nothing was changed, and your words are still here. You can add, tick and assign items as usual.')
    } finally { setThinking(false) }
  }

  async function submit() {
    const words = line.trim()
    if (!words || saving || thinking) return
    setOffer(null)
    setIdeas([])
    const heard = hear(words, names, person === NOBODY ? '' : person)
    if (heard.kind === 'ask') return ask(words, heard.ideas)
    if (heard.kind === 'add') { if (await add(heard.items, heard.who)) setLine(''); return }
    // Resolve each noun separately. Never silently skip part of a command or
    // check a whole kit when the person mentioned just one component.
    const matches = heard.items.map((item) => matching(rows, [item], heard.who))
    const uncertain = matches.some((group, i) => group.length === 0 || (group.length > 1 && heard.kind !== 'remove') ||
      group[0].item.trim().toLowerCase() !== heard.items[i].trim().toLowerCase())
    if (uncertain) {
      if (askHermes) return ask(words, [])
      setReply('I couldn’t match each item exactly. Tap the individual items or use their full names.')
      return
    }
    const found = [...new Set(matches.flat())]
    if (heard.kind === 'remove') {
      setOffer({ changes: found.map(removed), fromHermes: false })
      setReply(found.length > 1 ? 'Remove all of these?' : 'Remove this?')
      setLine('')
      return
    }
    const changes = found.filter((r) => r.completed !== (heard.kind === 'check')).map((r) => checked(r, heard.kind === 'check'))
    if (!changes.length) { setReply(heard.kind === 'check' ? 'Already packed.' : 'That isn’t packed yet.'); setLine(''); return }
    if (await save(changes, changes.map((c) => c.label).join('. ') + '.')) setLine('')
  }

  async function accept() {
    if (!offer) return
    const { changes, fromHermes } = offer
    if (await save(changes, changes.length === 1 ? sentence(changes[0]) : `Saved ${changes.length} changes.`) && fromHermes) remember('[The family accepted that proposal.]')
  }

  function decline() {
    if (offer?.fromHermes) remember('[The family declined that proposal.]')
    setOffer(null)
    setReply('Left as it was.')
  }

  async function takeBack() {
    if (await save([...lastSaved].reverse().map(undo), 'Undone.', false)) remember('[The family undid the last change.]')
  }

  const pick = (who: string) => {
    setPerson(who)
    setOffer(null)
    setIdeas([])
    setReply(who === NOBODY ? 'Nobody has these yet.' : who ? `New items go to ${who}.` : 'What else do you need?')
  }

  const holders = [...new Set([...names, ...rows.map((r) => r.who)])].filter(Boolean)
  const [adding,startAdding]=useState<string|null>(null)
  const drag = useRef<{id:string; x:number; y:number; pointer:number; moved:boolean}|null>(null)
  const [target,setTarget]=useState<string|null>(null)
  const [moving,setMoving]=useState('')
  function destination(x:number,y:number,root:HTMLElement) {
    const el=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-pack-to]')
    return el && root.closest('.nyPack')?.contains(el) ? el.dataset.packTo??null : null
  }
  function cancelDrag(){
    drag.current=null
    setMoving('')
    setTarget(null)
  }
  function dragProps(row:PackingRow){
    return {
      onPointerDown(e:React.PointerEvent<HTMLElement>){
        if(e.button!==0||!e.isPrimary||saving||thinking||disabled)return
        e.currentTarget.dataset.dragged='no'
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current={id:row.id,x:e.clientX,y:e.clientY,pointer:e.pointerId,moved:false}
      },
      onPointerMove(e:React.PointerEvent<HTMLElement>){
        const d=drag.current
        if(!d||d.pointer!==e.pointerId||(!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<8))return
        d.moved=true
        e.currentTarget.dataset.dragged='yes'
        setMoving(d.id)
        setTarget(destination(e.clientX,e.clientY,e.currentTarget))
      },
      onPointerUp(e:React.PointerEvent<HTMLElement>){
        const d=drag.current
        if(!d||d.pointer!==e.pointerId)return
        cancelDrag()
        if(!d.moved)return
        const to=destination(e.clientX,e.clientY,e.currentTarget)
        if(to===null||to===row.who||(!holders.includes(to)&&to!==''))return
        const change=assigned(row,to,rows)
        setEditing('')
        void save([change],change.label+'.')
      },
      onLostPointerCapture:cancelDrag,
      onPointerCancel:cancelDrag,
    }
  }
  const groups = [...holders, '']
    .filter((who) => !person || (person === NOBODY ? !who : who === person))
    .map((who) => ({ who, rows: visible.filter((r) => r.who === who).sort((a,b)=>focused?Number(a.completed)-Number(b.completed):0) }))
    .filter((g) => g.rows.length || ((wall || nyc) && !focused && (visible.length>0 || !waiting.length)))
  const left = (list: PackingRow[]) => list.filter((r) => !r.completed).length
  const filters = [{ key: '', label: 'Everyone', rows: visible }, ...holders.map((who) => ({ key: who, label: who, rows: visible.filter((r) => r.who === who).sort((a,b)=>focused?Number(a.completed)-Number(b.completed):0) })),
    { key: NOBODY, label: 'Unassigned', rows: visible.filter((r) => !r.who) }]

  if (state === 'gone') return <div className="nyPack"><h3>{title}</h3><p role="alert">This list has been removed or is no longer shared with you.</p></div>

  return <div className="nyPack">
    <small>PACKING · {rows.length - left(rows)} / {rows.length} PACKED</small>
    <h3>{title}</h3>
    <p className="npScope">{listId ? 'Shared with family · Kitchen list' : draftKey ? 'Private draft on this device' : 'Preview · Changes last until reload'}</p>
    <fieldset disabled={thinking || saving || disabled || state !== 'ready'}>
      {repackKey && <details open><summary>Repack for home · {rows.filter(r=>returned[r.id]!==r.stored.text).length} left on this device</summary>
        <p>These checks leave the family’s original list intact.</p>
        {rows.map(r=><div className="npRow" key={r.id}><label><input type="checkbox" checked={returned[r.id]===r.stored.text} onChange={e=>{
          const next={...returned,[r.id]:e.target.checked?r.stored.text:''}
          setReturned(next)
          try{localStorage.setItem(repackKey,JSON.stringify(next))}catch{setProblem('Return checks are only available until reload.')}
        }}/>{r.stored.text}</label></div>)}
      </details>}
      {nyc && <button type="button" className="prepToggle"  aria-expanded={prep} onClick={()=>{showPrep(!prep);focusPower(false);if(!prep&&(!person||person===NOBODY))pick(names[0]??'')}}>{prep?'← All packing':'What to pack'}</button>}
      {!prep && power.gear.length>0 && <div className="npPower">
        <button type="button" aria-expanded={focused} onClick={()=>{focusPower(!focused);setPerson('')}}>
          <span>{focused?'← All packing':'Charging check'}</span>
          <span>{left(power.gear)} of {power.gear.length} left</span>
        </button>
        {focused && <div className="npReadout">
          <h4>{left(power.gear)?'Charging gear':'Equipment checked off'}</h4>
          <progress aria-label="Electronics packed" value={power.summary.packedRows} max={power.gear.length}/>
          {power.hubs.map(h=><p key={h.id}>{h.completed?'✓ ':''}{h.who} · {h.item}</p>)}
          {power.summary.listedHubPorts!==null && <p>{power.summary.possibleHubDemand} devices may need the hub · {power.summary.listedHubPorts} hub ports listed. Check plug types and shared wattage.</p>}
          <details className="npChecks">
            <summary>Check cables and plugs · {power.kits.length} devices</summary>
            {power.kits.map(k=><div key={k.row.id}>
              <span>{k.row.who || 'Anyone'} · {k.row.item.split('+')[0]}</span>
              {k.cable && k.check==='Check connector' ?
                <select aria-label={'Confirm plug for '+k.row.who+' '+k.row.item} value="" onChange={e=>{
                  if(!e.target.value||!k.cable)return
                  setOffer({fromHermes:false,changes:[renamed(k.cable,k.cable.item+' ('+e.target.value+')')]})
                  setReply('Save this detail to the shared list?')
                }}>
                  <option value="">Check plug</option>
                  {(/watch/i.test(k.row.item)?['USB-A','USB-C']:/macbook/i.test(k.row.item)?['USB-C','MagSafe']:['USB-C','Lightning','Micro-USB']).map(v=><option key={v}>{v}</option>)}
                </select> : <span>{k.check}</span>}
            </div>)}
          </details>
          {askHermes && <button type="button" disabled={thinking} onClick={()=>void ask('Can we charge everyone’s devices at once? Use the current list, name the most important gap and ask one useful question. Do not change the list.', [])}>Ask Hermes about charging</button>}
        </div>}
      </div>}
      <div className="npNames"  role="group" aria-label="Show">
        {filters.map((f) => <button key={f.key} data-pack-to={f.key===NOBODY?'':f.key||undefined} data-over={target===(f.key===NOBODY?'':f.key||undefined)} type="button"  aria-pressed={person === f.key} onClick={() => pick(f.key)}>{f.label} · {left(f.rows)}</button>)}
      </div>
      <PackingPrint title={title} rows={rows} owners={holders} returned={repackKey ? returned : undefined} />
      {nyc && askHermes && <button type="button" onClick={()=>void ask('What is still missing for '+(person && person!==NOBODY?person:'the family')+'? Prioritize the next action given the journey, weather and current list. Respect prior corrections. Propose only missing items.',[])}>What’s missing?</button>}
      {prep && <Wardrobe days={days} who={person===NOBODY?'':person} rows={rows} save={save} extra={extra(person)} toggle={()=>setSpares({...spares,[person]:!extra(person)})}/>}
      <div className="npSay">
        <p role="status">{saving ? 'Saving…' : reply}</p>
        {lastSaved.length > 0 && !saving && !offer && <button type="button" onClick={() => void takeBack()}>Undo</button>}
      </div>
      {offer && <div className="npOffer" role="group" aria-label="Proposed changes">
        <ul>{offer.changes.map((c) => <li key={(c.before ?? c.after)?.id}>{c.label}</li>)}</ul>
        <button type="button" className="npGo" onClick={() => void accept()}>{offer.changes.every((c) => !c.after) ? (listId ? 'Remove for everyone' : 'Remove') : offer.changes.length > 1 ? 'Make these changes' : 'Make this change'}</button>
        <button type="button" onClick={decline}>Not now</button>
      </div>}
      {ideas.length > 0 && <button type="button" onClick={() => void add(ideas, person === NOBODY ? '' : person)}>Add {ideas.join(' · ')}</button>}
      <form onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <input type="text" aria-label="Packing conversation" maxLength={250} value={line} readOnly={thinking} onChange={(e) => setLine(e.target.value)}
          placeholder={person && person !== NOBODY ? 'Add for ' + person : askHermes ? 'Ask or add an item' : 'Add an item'} />
        {askHermes && <button type="button" disabled={!line.trim() || thinking} onClick={()=>void ask(line.trim(),[])}>Ask Hermes</button>}
        <button disabled={!line.trim() || thinking}>{thinking ? '…' : 'Send'}</button>
      </form>
      {state === 'loading' ? <p>Loading packing list…</p> : !groups.length ? <><p>Nothing here yet.</p>
        {!rows.length && waiting.length > 0 && <button type="button" onClick={() => void save(waiting.map((r) => ({ before: null, after: r, label: 'Add ' + r.text })), 'Your draft is on the family list.')}>Bring in my draft · {waiting.length} items</button>}</> : !prep && frame(groups.map((g) => <section data-pack-to={g.who} data-over={target===g.who} key={g.who || NOBODY} aria-label={g.who || 'Unassigned'}>
        <h4>{g.who || (wall?'Shared':'Unassigned')}<span>{!g.rows.length?'Drop here':left(g.rows) ? left(g.rows) + ' left' : 'All packed'}</span>
          <button type="button" aria-label={'Add item to '+(g.who||'Shared')} aria-expanded={adding===g.who} onClick={()=>startAdding(adding===g.who?null:g.who)}>{adding===g.who?'×':'+'}</button></h4>
        {adding===g.who&&<form className="personEntry" onSubmit={async e=>{
          e.preventDefault()
          const value=String(new FormData(e.currentTarget).get('item')??'').trim()
          if(value && await add([value],g.who))startAdding(null)
        }}>
          <input name="item" autoFocus required maxLength={180} aria-label={'New item for '+(g.who||'Shared')} placeholder={'Add for '+(g.who||'everyone')} onKeyDown={e=>{if(e.key==='Escape')startAdding(null)}}/>
          <button type="submit">Add</button>
        </form>}
        {g.rows.map((r) => <div className="npRow" data-moving={moving===r.id} key={r.id}>
          <label><input type="checkbox" checked={r.completed} onChange={() => { const c = checked(r, !r.completed); void save([c], c.label + '.') }} /><span className="packGrip" title="Drag to a person or Shared" {...dragProps(r)} onClick={e=>{if(e.detail && e.currentTarget.dataset.dragged==='yes')e.preventDefault()}}>{r.item}</span></label>
          {wall&&<button type="button" aria-label={'Options for '+r.item} aria-expanded={editing===r.id} onClick={()=>setEditing(editing===r.id?'':r.id)}>···</button>}
          {(!wall||editing===r.id)&&<><select aria-label={'Who packs ' + r.item} value={r.who} onChange={(e) => { const c = assigned(r, e.target.value, rows); void save([c], c.label + '.') }}>
            <option value="">Anyone</option>{holders.map((n) => <option key={n}>{n}</option>)}
          </select>
          <button type="button" aria-label={'Remove ' + r.item} onClick={() => void save([removed(r)], 'Removed ' + r.item + '.')}>{wall?'Remove':'×'}</button></>}
        </div>)}
      </section>), person)}
      {onShare && <button type="button" className="npShare" onClick={() => void onShare(stored)}>Share list with family &amp; kitchen</button>}
    </fieldset>
    {problem && <p role="alert">{problem}</p>}
  </div>
}

const OFFLINE = 'Can’t reach the family list. This may be out of date.'

function step(rows: StoredRow[], { before, after }: Change) {
  if (!before) return after ? [...rows, after] : rows
  return after ? rows.map((r) => (r.id === before.id ? after : r)) : rows.filter((r) => r.id !== before.id)
}

function sentence(change: Change) {
  return change.label.replace(/^Add /, 'Added ').replace(/^Remove /, 'Removed ').replace(/^Change /, 'Changed ') + '.'
}
