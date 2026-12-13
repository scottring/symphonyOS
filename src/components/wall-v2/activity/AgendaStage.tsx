// Everything on today, or the weekend (Scott, 2026-10-18: "all items for
// today/this weekend … an option on the main screen, and the items shown need
// to have a check circle"). The dock's Today button opens it; Today · This
// weekend switch in place from the top band (AgendaViews), so the lists get
// the stage's full height. Two columns, compact (Scott, 2026-10-18): Today
// is on the clock beside anytime, the weekend's unfinished anytime things
// under today's; the weekend is a column a day. Every task and routine, on any of those days,
// leads with a check that ticks it off or back on; an event keeps a blank of
// the same width so the times line up. Less scrolling ("as little as
// possible"): one line a row, and done things fold to one line at the foot.
// A day that still overflows turns pages inside its column (Scott,
// 2026-11-10: no scrolling on the wall).
//
// Presentation only: the Shell owns the data and the writes.

import { useState, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react'
import type { FamilyMember } from '@/types/family'
import { datesLabel, type AgendaDay, type AgendaRow, type AgendaView } from '@/lib/wall/wallAgenda'
import { KioskPaged } from './KioskPaged'

export interface AgendaStageProps {
  view: AgendaView
  days: Record<AgendaView, AgendaDay[]>
  /** "Sometime this weekend": the weekend's work with no day, once for both
   *  days, as the Week page has it. */
  sometime?: AgendaRow[]
  /** Every day the wall holds, today first (Scott, 2026-12-13: the kiosk's
   *  day page "only shows the current day"). Today's view steps through it. */
  week?: AgendaDay[]
  /** The day stepped to (its label), or null back on today. */
  onDay?: (label: string | null) => void
  /** Day (days past today) the Today view opens on; Home's "Tomorrow ›". */
  initialOffset?: number
  /** From This weekend, › steps on to the first day after it (Scott,
   *  2026-12-13: on a weekend the day page had no way to other days). */
  onStepPastWeekend?: (offset: number) => void
  members: FamilyMember[]
  onSetDone: (row: AgendaRow, done: boolean) => void
  onTapRow: (id: string) => void
}

const VIEWS: { view: AgendaView; label: string }[] = [
  { view: 'today', label: 'Today' },
  { view: 'weekend', label: 'This weekend' },
]

/** "4:15p" / "6p" → "4:15" / "6:00", as the side column writes times. */
const tlTime = (t: string) => {
  const m = t.match(/^(\d{1,2})(?::(\d{2}))?/)
  return m ? `${m[1]}:${m[2] ?? '00'}` : t
}

/** Done things and events that are over fold into one line at the foot of
 *  the list (less scrolling); a tap opens them, to untick one. A row ticked
 *  here stays put until the wall refetches. */
const folds = (r: AgendaRow) => r.done || (r.past && r.kind === 'event')

function Rows({ rows, p, flipped, flip, anytime }: {
  rows: AgendaRow[]; p: AgendaStageProps; flipped: ReadonlyMap<string, boolean>
  flip: (r: AgendaRow, done: boolean) => void; anytime?: boolean
}) {
  const [open, setOpen] = useState(false)
  const folded = rows.filter(folds)
  const shown = open ? rows : rows.filter((r) => !folds(r))
  return <>{shown.map((r) => {
    const done = flipped.get(r.id) ?? r.done
    const who = r.sub ?? (r.owners.map((id) => p.members.find((m) => m.id === id)?.name).filter(Boolean).join(' & ') || null)
    return (
      <div key={r.id} className={`kw-tl-row ka-row ${anytime ? 'is-anytime' : ''} ${done ? 'is-done' : ''} ${r.past && !done && r.kind === 'event' ? 'is-past' : ''}`}>
        {r.checkable ? (
          <button type="button" className={`kw-tl-ck ${done ? 'is-done' : ''}`} aria-pressed={done}
            aria-label={done ? `Mark ${r.title} not done` : `Mark ${r.title} done`} onClick={() => flip(r, !done)}>
            <span aria-hidden="true">{done && <Check />}</span>
          </button>
        ) : <span className="kw-tl-ck" aria-hidden="true" />}
        <button type="button" className="kw-tl" onClick={() => p.onTapRow(r.id)}>
          <span className="kw-tl-t">{r.time && !anytime ? tlTime(r.time) : ''}</span>
          <span className="kw-tl-w"><span>{r.title}</span>{who && <span className="kw-tl-by">{who}</span>}</span>
        </button>
      </div>
    )
  })}
  {folded.length > 0 && (
    <button type="button" className="ka-fold" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
      <Check aria-hidden="true" /><span>{anytime ? 'Done' : 'Done and earlier'} · {folded.length}</span>
      {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
    </button>
  )}</>
}

/** Today · This weekend, in the top band while the stage is open. */
export function AgendaViews({ view, onView }: { view: AgendaView; onView: (view: AgendaView) => void }) {
  return (
    <div className="ka-views" role="group" aria-label="Show">
      {VIEWS.map((v) => (
        <button key={v.view} type="button" aria-pressed={view === v.view} onClick={() => onView(v.view)}>{v.label}</button>
      ))}
    </div>
  )
}

function AllDay({ titles }: { titles: string[] }) {
  if (!titles.length) return null
  return <ul className="ka-allday" aria-label="All day">{titles.map((t, i) => <li key={`${t}-${i}`}>{t}</li>)}</ul>
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** ‹ Monday, Dec 14 › over the Today view: steps a day at a time through the
 *  week the wall holds; the date itself goes back to today. */
function DayStepper({ label, onPrev, onNext, onToday }: {
  label: string; onPrev: (() => void) | null; onNext: (() => void) | null; onToday: (() => void) | null
}) {
  return (
    <div className="ka-step" role="group" aria-label="Day">
      <button type="button" className="ka-step-arrow" aria-label="Previous day" onClick={onPrev ?? undefined} disabled={!onPrev}><ChevronLeft aria-hidden="true" /></button>
      <button type="button" className="ka-step-day" onClick={onToday ?? undefined} disabled={!onToday} aria-label={onToday ? `${label}. Back to today` : label}>{label}</button>
      <button type="button" className="ka-step-arrow" aria-label="Next day" onClick={onNext ?? undefined} disabled={!onNext}><ChevronRight aria-hidden="true" /></button>
    </div>
  )
}

export function AgendaStage(p: AgendaStageProps) {
  // A check fills at once; the wall's refetch then agrees.
  const [flipped, setFlipped] = useState<ReadonlyMap<string, boolean>>(new Map())
  // How many days past today the Today view is showing. The stage opens on
  // today every time (it remounts), so the wall never stays on another day.
  const [offset, setOffset] = useState(p.initialOffset ?? 0)
  const flip = (r: AgendaRow, done: boolean) => {
    setFlipped((m) => new Map(m).set(r.id, done))
    p.onSetDone(r, done)
  }
  const days = p.days[p.view]
  const week = p.week ?? []
  const stepping = p.view === 'today' && week.length > 1
  const shownOffset = stepping ? Math.min(offset, week.length - 1) : 0
  const other = shownOffset > 0 ? week[shownOffset] : null
  const go = (n: number) => { setOffset(n); p.onDay?.(n > 0 ? week[n].label : null) }
  // This weekend's › : the first day the wall holds after the weekend.
  const lastWeekend = p.view === 'weekend' && days.length ? days[days.length - 1].date : null
  const afterWeekend = lastWeekend ? week.findIndex((d) => dayStart(d.date) > dayStart(lastWeekend)) : -1
  const col = (lab: string, body: ReactNode, key: string) => (
    <section key={key} className="ka-col" aria-label={lab}>
      <p className="kw-eyebrow ka-lab">{lab}</p>
      <KioskPaged outerClassName="ka-list" className="ka-list-box" resetKey={`${p.view}-${shownOffset}`} label={`${lab}: pages`}>{body}</KioskPaged>
    </section>
  )
  const empty = (text: string) => <p className="kw-quiet ka-empty">{text}</p>

  let cols: ReactNode[]
  if (other) {
    // Another day: just that day, as Today draws it, without today's extras.
    cols = [
      col('On the clock', <><AllDay titles={other.allDay} />{other.timed.length ? <Rows rows={other.timed} p={p} flipped={flipped} flip={flip} /> : empty('Nothing on the clock.')}</>, 'timed'),
      col('Anytime', other.anytime.length ? <Rows rows={other.anytime} p={p} flipped={flipped} flip={flip} anytime /> : empty('Nothing else planned.'), 'anytime'),
    ]
  } else if (p.view === 'today') {
    const d = days[0]
    // The weekend's anytime things still to do wait under today's (Scott,
    // 2026-10-18): "see unfinished anytime this weekend items on the today view".
    const later = p.days.weekend.filter((w) => !w.isToday)
    const sometime = (p.sometime ?? []).filter((r) => !r.done)
    const weekendDays = p.days.weekend.map((w) => w.date)
    cols = d ? [
      col('On the clock', <><AllDay titles={d.allDay} />{d.timed.length ? <Rows rows={d.timed} p={p} flipped={flipped} flip={flip} /> : empty('Nothing on the clock today.')}</>, 'timed'),
      col('Anytime today', (
        <>
          {d.anytime.length ? <Rows rows={d.anytime} p={p} flipped={flipped} flip={flip} anytime /> : empty('Nothing else today.')}
          {sometime.length > 0 && <p className="kw-eyebrow ka-lab is-gap">Sometime this weekend · {datesLabel(weekendDays)}</p>}
          <Rows rows={sometime} p={p} flipped={flipped} flip={flip} anytime />
          {later.map((w) => {
            const soon = w.anytime.filter((r) => !r.done)
            return soon.length > 0 && (
              <div key={w.key} className="ka-soon">
                <p className="kw-eyebrow ka-lab is-gap">Anytime · {w.label}</p>
                <Rows rows={soon} p={p} flipped={flipped} flip={flip} anytime />
              </div>
            )
          })}
        </>
      ), 'anytime'),
    ] : [col('Today', empty('Nothing on today.'), 'none')]
  } else {
    const sometime = p.sometime ?? []
    const sometimeCol = col('Sometime this weekend', (
      <>
        <p className="kw-quiet ka-hint">{days.length > 1 ? 'once for both days' : 'once for the weekend'}</p>
        {sometime.length ? <Rows rows={sometime} p={p} flipped={flipped} flip={flip} anytime /> : empty('Nothing waiting for the weekend.')}
      </>
    ), 'sometime')
    cols = days.length ? [...days.map((d) => col(d.label, (
      <>
        <AllDay titles={d.allDay} />
        <Rows rows={d.timed} p={p} flipped={flipped} flip={flip} />
        {d.anytime.length > 0 && <p className="kw-eyebrow ka-lab is-gap">Anytime</p>}
        <Rows rows={d.anytime} p={p} flipped={flipped} flip={flip} anytime />
        {!d.allDay.length && !d.timed.length && !d.anytime.length && empty('Nothing planned yet.')}
      </>
    ), d.key)), sometimeCol] : [col('This weekend', empty('Nothing planned yet.'), 'none'), sometimeCol]
  }

  return (
    <div className="ka-stage">
      {p.view === 'weekend' && afterWeekend > 0 && p.onStepPastWeekend && (
        <DayStepper label="This weekend" onPrev={null} onToday={null}
          onNext={() => p.onStepPastWeekend!(afterWeekend)} />
      )}
      {stepping && (
        <DayStepper
          label={week[shownOffset].label}
          onPrev={shownOffset > 0 ? () => go(shownOffset - 1) : null}
          onNext={shownOffset < week.length - 1 ? () => go(shownOffset + 1) : null}
          onToday={shownOffset > 0 ? () => go(0) : null}
        />
      )}
      <div className="ka-cols" key={shownOffset}>
        {cols.flatMap((c, i) => (i ? [<div key={`rule-${i}`} className="ka-rule" aria-hidden="true" />, c] : [c]))}
      </div>
    </div>
  )
}
