// A kid's goals and prizes, changed by hand from the day page (Scott,
// 2027-01-02: "what happened to adjustable incentives"). One part opens at a
// time. Nothing is saved until Save. A part already marked stays as it was:
// its minutes are the kid's. Symphony's own draft is kept or undone first.

import { useEffect, useState } from 'react'
import { Check, ChevronDown, Plus, Trash2, TvMinimal } from 'lucide-react'
import { Link, useInRouterContext } from 'react-router-dom'
import {
  WORTHS, blockClock, changedBlocks, copyBlocks, extrasOf, newBlockId, planProblem, sortBlocks, starterBlocks, worthOf, addDays,
  type KidDay, type KidDayBlock, type KidDayDraft,
} from '@/lib/kids/kidDay'
import type { KidSave, LiveKidDay } from '@/lib/today/liveKids'

const NOTHING: KidDayDraft = { blocks: [], tomorrow: '', earnsFor: '', marks: {} }
const asDraft = (d: KidDay): KidDayDraft => ({ blocks: sortBlocks(d.blocks), tomorrow: d.tomorrow, earnsFor: d.earnsFor, marks: d.marks })
/** As it is kept: trimmed, and no reward on a part that can't earn one. */
const tidy = (b: KidDayBlock): KidDayBlock => ({ id: b.id, start: b.start, what: b.what.trim(), goal: b.goal.trim(), earns: b.earns, ...(b.earns ? extrasOf(b.worth, b.prize) : {}) })
const PROBLEM: Record<Exclude<KidSave, 'saved'>, string> = {
  failed: 'That didn’t save. Check the connection and try again.',
  changed: 'Someone changed or marked this plan while you had it open. Close this and open it again to see the newest.',
}

export function KidPlanEdit({ kid, ymd, today, now, at, drafting, onDirty, onDone }: {
  kid: LiveKidDay
  ymd: string
  today: string
  now: Date
  /** The part to open first. */
  at?: string
  /** Symphony has changes to this plan waiting. */
  drafting: boolean
  onDirty: (dirty: boolean) => void
  onDone: (said: string) => void
}) {
  // What was saved when it opened: a save is checked against this.
  const [base] = useState<KidDayDraft | null>(() => (kid.plan ? asDraft(kid.plan) : null))
  const [draft, setDraft] = useState<KidDayDraft>(() => base ?? { ...NOTHING, earnsFor: ymd })
  const [open, setOpen] = useState<string | null>(at ?? null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const inRouter = useInRouterContext()
  const was = base ?? NOTHING
  const dirty = draft.blocks.length !== was.blocks.length || changedBlocks(was, draft).size > 0
  useEffect(() => { onDirty(dirty) }, [dirty, onDirty])

  const last = kid.near?.filter((d) => d.day < ymd && d.blocks.length > 0).sort((a, b) => b.day.localeCompare(a.day))[0]
  const begin = (blocks: KidDayBlock[], earnsFor = ymd) => { setDraft({ ...NOTHING, blocks: sortBlocks(blocks), earnsFor }); setProblem(null) }
  const change = (id: string, patch: Partial<KidDayBlock>) => { setDraft((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) })); setProblem(null) }
  const add = () => {
    const taken = new Set(draft.blocks.map((b) => b.start)), end = sortBlocks(draft.blocks).at(-1)?.start ?? '08:00'
    let h = Math.min(23, Number(end.slice(0, 2)) + 1)
    while (h > 0 && taken.has(`${String(h).padStart(2, '0')}:00`)) h--
    const b: KidDayBlock = { id: newBlockId(), start: `${String(h).padStart(2, '0')}:00`, what: '', goal: '', earns: true }
    setDraft((d) => ({ ...d, blocks: [...d.blocks, b] })); setOpen(b.id); setProblem(null)
  }
  const save = async () => {
    if (saving) return
    const next = { ...draft, blocks: sortBlocks(draft.blocks.map((b) => (b.id in was.marks ? b : tidy(b)))) }
    const wrong = planProblem(next.blocks)
    if (wrong) { setProblem(wrong); setOpen(next.blocks.find((b) => !b.what || !b.start)?.id ?? open); return }
    setSaving(true)
    const went = await kid.save!(next, base).catch((): KidSave => 'failed')
    setSaving(false)
    if (went === 'saved') onDone(`${kid.name}’s plan is saved.`)
    else setProblem(PROBLEM[went])
  }

  const href = (view: string) => `/family/day?kid=${encodeURIComponent(kid.id)}&view=${view}`
  const more = <p className="mgd-plan-more">{([['deals', 'Deals'], ['history', 'Past days']] as const).map(([v, words]) => (inRouter ? <Link key={v} to={href(v)}>{words}</Link> : <a key={v} href={href(v)}>{words}</a>))}</p>

  if (drafting) return <><h2 id="mgd-heading">{kid.name}’s goals and prizes</h2><p>Symphony has changes to this plan waiting. Press Keep it or Undo first, then change the plan here.</p></>
  return <>
    <h2 id="mgd-heading">{kid.name}’s goals and prizes</h2>
    {draft.blocks.length === 0 ? <>
      <p>Start from one of these, then change anything.</p>
      <div className="mgd-plan-start">
        {last && <button type="button" onClick={() => begin(copyBlocks(last), last.earnsFor === last.day ? ymd : addDays(ymd, 1))}><b>Same as the day before</b><small>{sortBlocks(last.blocks).slice(0, 3).map((b) => b.what).join(', ')}…</small></button>}
        <button type="button" onClick={() => begin(starterBlocks('long', ymd === today ? now : null))}><b>A day at home</b><small>Hour by hour until 5:00. Minutes are for the same day.</small></button>
        <button type="button" onClick={() => begin(starterBlocks('evening', ymd === today ? now : null), addDays(ymd, 1))}><b>An evening after an outing</b><small>Minutes are for the next day.</small></button>
        <button type="button" onClick={add}><b>Empty</b><small>Add each part yourself.</small></button>
      </div>
    </> : <>
      <p>Tap a part to change what earns it, the minutes or the prize.</p>
      <ol className="mgd-plan">{draft.blocks.map((b) => {
        const mark = was.marks[b.id], on = open === b.id && mark === undefined, name = b.what || 'New part'
        const row = <><time>{blockClock(b.start)}</time><span><b>{name}</b>{!on && b.goal && <small>{b.goal}</small>}{!on && b.earns && b.prize && <small className="mgd-prize">Plus: {b.prize}</small>}</span>
          <em>{mark !== undefined ? <><Check aria-hidden="true" />{mark} min</> : b.earns ? `${worthOf(b)} min` : '—'}</em></>
        return <li key={b.id} className={on ? 'is-open' : undefined}>
          {mark !== undefined ? <div className="mgd-plan-row is-marked">{row}</div>
            : <button type="button" className="mgd-plan-row" aria-expanded={on} onClick={() => setOpen(on ? null : b.id)}>{row}<ChevronDown aria-hidden="true" /></button>}
          {on && <div className="mgd-plan-form" role="group" aria-label={`Change ${name}`}>
            <label>What happens<input type="text" maxLength={80} value={b.what} onChange={(e) => change(b.id, { what: e.target.value })} /></label>
            <label>What earns it, in {kid.name}’s words<input type="text" maxLength={140} placeholder="I come in when it’s time." value={b.goal} onChange={(e) => change(b.id, { goal: e.target.value })} /></label>
            <div className="mgd-plan-worth" role="group" aria-label="Minutes of screen time"><span>Minutes</span>
              <button type="button" aria-pressed={!b.earns} onClick={() => change(b.id, { earns: false })}>None</button>
              {WORTHS.map((w) => <button key={w} type="button" aria-pressed={b.earns && worthOf(b) === w} onClick={() => change(b.id, { earns: true, worth: w === 20 ? undefined : w })}>{w}</button>)}
            </div>
            {b.earns && <label>A prize too, if you like<input type="text" maxLength={80} placeholder="I pick the music at dinner." value={b.prize ?? ''} onChange={(e) => change(b.id, { prize: e.target.value })} /></label>}
            <div className="mgd-plan-last"><label>Starts<input type="time" value={b.start} onChange={(e) => change(b.id, { start: e.target.value })} /></label>
              <button type="button" onClick={() => { setDraft((d) => ({ ...d, blocks: d.blocks.filter((x) => x.id !== b.id) })); setOpen(null) }}><Trash2 aria-hidden="true" />Remove</button></div>
          </div>}
        </li>
      })}</ol>
      <button type="button" className="mgd-plan-add" disabled={draft.blocks.length >= 24} onClick={add}><Plus aria-hidden="true" />Add a part</button>
      {draft.blocks.some((b) => b.id in was.marks) && <p className="mgd-credit"><TvMinimal aria-hidden="true" />Parts with a check are already earned, so they stay.</p>}
      {problem && <p className="mgd-error" role="alert">{problem}</p>}
      {dirty && <div className="mgd-do mgd-plan-save"><button type="button" className="is-main" disabled={saving} onClick={() => void save()}><Check aria-hidden="true" />{saving ? 'Saving…' : 'Save'}</button></div>}
    </>}
    {more}
  </>
}
