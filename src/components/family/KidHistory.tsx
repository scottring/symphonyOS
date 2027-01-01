// What has happened, day by day (Scott, 2027-01-01): hours marked, deals and a
// grown-up's own line, kept without anyone writing it up. Presentational.

import { useState } from 'react'
import { addDays } from '@/lib/kids/kidDay'
import { OUTCOME_NAMES, dealMinutes, type HistoryDay } from '@/lib/kids/kidDeals'

const dayName = (ymd: string, today: string) => (ymd === today ? 'Today' : ymd === addDays(today, -1) ? 'Yesterday'
  : new Date(`${ymd}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }))

export interface KidHistoryProps {
  name: string
  today: string
  history: HistoryDay[]
  patterns: { well: string[]; hard: string[] }
  onNote: (day: string, note: string) => Promise<boolean>
}

function Note({ day, note, onNote }: { day: string; note: string; onNote: KidHistoryProps['onNote'] }) {
  const [text, setText] = useState<string | null>(null)
  const [state, setState] = useState<'saving' | 'failed' | null>(null)
  if (text === null) return note
    ? <div><p className="kd-note">{note}</p><button type="button" className="kd-note-add" onClick={() => setText(note)}>Edit note</button></div>
    : <button type="button" className="kd-note-add" onClick={() => setText('')}>Add a note</button>
  return (
    <form className="kd-note-form" onSubmit={(e) => {
      e.preventDefault()
      setState('saving')
      void onNote(day, text).catch(() => false).then((ok) => { setState(ok ? null : 'failed'); if (ok) setText(null) })
    }}>
      <textarea aria-label="Note" autoFocus rows={2} maxLength={500} placeholder="What helped, or what was going on" value={text} onChange={(e) => setText(e.target.value)} />
      {state === 'failed' && <p className="kd-problem" role="alert">That didn’t save. Check the connection and try again.</p>}
      <div><button type="submit" className="is-main" disabled={state === 'saving'}>Save note</button><button type="button" onClick={() => { setText(null); setState(null) }}>Cancel</button></div>
    </form>
  )
}

export function KidHistory({ name, today, history, patterns, onNote }: KidHistoryProps) {
  const closed = history.flatMap((h) => h.deals)
  const kept = closed.filter((d) => d.outcome !== 'not').length
  const days = history.some((h) => h.day === today) ? history : [{ day: today, hours: null, deals: [], note: '' }, ...history]
  return (
    <div className="kd kd-history">
      {closed.length > 0 && <p className="kd-sum"><b>{kept} of {closed.length}</b> {closed.length === 1 ? 'deal' : 'deals'} kept in the last 60 days</p>}
      {(patterns.well.length > 0 || patterns.hard.length > 0) ? (
        <dl>
          {patterns.well.length > 0 && <div><dt>Usually goes well</dt><dd>{patterns.well.join(', ')}</dd></div>}
          {patterns.hard.length > 0 && <div><dt>Usually harder</dt><dd>{patterns.hard.join(', ')}</dd></div>}
        </dl>
      ) : <p className="kd-quiet">Once something has happened three times, this says what usually goes well for {name} and what is harder.</p>}
      <ol>
        {days.map((h) => (
          <li key={h.day}>
            <h2>{dayName(h.day, today)}</h2>
            {h.hours && <p><b>{h.hours.minutes} min</b> over {h.hours.own + h.hours.reminded + h.hours.hard} {h.hours.own + h.hours.reminded + h.hours.hard === 1 ? 'hour' : 'hours'}: {[h.hours.own && `${h.hours.own} on their own`, h.hours.reminded && `${h.hours.reminded} with a reminder`, h.hours.hard && `${h.hours.hard} hard`].filter(Boolean).join(', ')}</p>}
            {h.deals.map((d) => <p key={d.id}><b>{d.title}</b> {OUTCOME_NAMES[d.outcome!]}{d.outcome !== 'not' && `, ${dealMinutes(d, d.outcome)} min`}</p>)}
            <Note day={h.day} note={h.note} onNote={onNote} />
          </li>
        ))}
      </ol>
      <p className="kd-quiet">Notes are for grown-ups. They never show on {name}’s tablet.</p>
    </div>
  )
}
