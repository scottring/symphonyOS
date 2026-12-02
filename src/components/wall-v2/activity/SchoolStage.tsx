// School on the kitchen wall (spec 2026-12-02 §6; mockup School.dc.html):
// the day's digest sorted for a glance — what goes in the bag tomorrow, each
// kid's homework, what the teachers said (four to a page, a tap opens the
// details in place) and what's coming up. The earlier days are pills.
// Replaces the digest's card pages (DigestStage, 2026-11-10).
//
// Presentation only: the Shell reads the digests (useSchoolDigests).

import { useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import type { FamilyMember } from '@/types/family'
import { dayLabel, type SchoolDigest } from '@/lib/schoolDigest/schoolDigests'
import { pageOf } from '@/lib/wall/activity/wallBoard'
import { nextSchoolDay, schoolPage } from '@/lib/wall/school/schoolPage'
import type { V1Kid } from './KioskHomeV1'

const NOTES_PER_PAGE = 3
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function Face({ member }: { member: FamilyMember | undefined }) {
  if (!member) return null
  return <span className="ks-face" style={{ background: member.color || undefined }} aria-label={member.name.split(' ')[0]}>{(member.initials || member.name).slice(0, 1)}</span>
}

export function SchoolStage({ digests, kids, now }: { digests: SchoolDigest[]; kids: V1Kid[]; now: Date }) {
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<number | null>(null)
  const today = ymd(now)
  const shown = digests.find((d) => d.id === pickedId) ?? digests[0] ?? null
  const s = schoolPage({ digest: shown, kids, now })
  const member = (id: string | null) => kids.find((k) => k.member.id === id)?.member
  const notes = pageOf(s.teachers, NOTES_PER_PAGE, page)
  const morning = nextSchoolDay(now).toLocaleDateString('en-US', { weekday: 'long' })
  return (
    <div className="ks-stage">
      <div className="kd-head">
        <p className="kw-eyebrow">{shown ? `From ${dayLabel(shown, today) === 'Today' ? 'today’s' : `${shown.label}’s`} digest` : 'School'}</p>
        {digests.length > 1 && (
          <div className="kd-days" role="group" aria-label="Day">
            {digests.slice(0, 5).map((d) => (
              <button key={d.id} type="button" aria-pressed={d.id === shown?.id} onClick={() => { setPickedId(d.id); setPage(0); setOpen(null) }}>
                {dayLabel(d, today)}
              </button>
            ))}
          </div>
        )}
      </div>

      {s.bring.length > 0 && (
        <section className="ks-bring" aria-label="Bring tomorrow">
          <div className="ks-bring-h"><span className="ks-lab">Bring tomorrow</span><b>{morning} morning</b></div>
          <ul>{s.bring.map((b, i) => <li key={i}><Face member={member(b.kidId)} />{b.text}</li>)}</ul>
        </section>
      )}

      <div className={`ks-kids ${s.homework.length === 1 ? 'is-one' : ''}`}>
        {s.homework.map((h) => {
          const first = h.member.name.split(' ')[0]
          return (
            <section key={h.member.id} className="ks-card ks-kid" aria-label={`${first}’s homework`}>
              <div className="ks-kid-h"><Face member={h.member} /><b>{first}</b><span className="ks-lab">Homework</span></div>
              {h.items.length === 0
                ? <p className="ks-none">No homework</p>
                : h.items.map((w) => (
                  <div key={w.id} className="ks-hw"><span className="ks-hw-t">{w.title}</span><span className={`ks-due ${w.soon ? 'is-soon' : ''}`}>{w.due}</span></div>
                ))}
              {h.more > 0 && <p className="ks-more">+{h.more} more</p>}
            </section>
          )
        })}
      </div>

      {!shown
        ? <p className="kw-quiet kd-empty">No school digest kept yet. Each day’s 5pm digest shows here once it’s emailed.</p>
        : (
          <div className="ks-foot">
            <section className="ks-teachers" aria-label="From the teachers">
              <div className="ks-row-h">
                <span className="ks-lab">From the teachers</span>
                {notes.pages > 1 && (
                  <nav className="ks-pager" aria-label="Pages">
                    <button type="button" disabled={notes.page === 0} onClick={() => { setPage(notes.page - 1); setOpen(null) }}><ChevronLeft aria-hidden="true" />Previous</button>
                    <span>Page {notes.page + 1} of {notes.pages}</span>
                    <button type="button" disabled={notes.page === notes.pages - 1} onClick={() => { setPage(notes.page + 1); setOpen(null) }}>Next<ChevronRight aria-hidden="true" /></button>
                  </nav>
                )}
              </div>
              {s.teachers.length === 0 && <p className="ks-none">Nothing new that day.</p>}
              {notes.items.map((n, i) => {
                const key = notes.page * NOTES_PER_PAGE + i
                const isOpen = open === key
                return (
                  <button key={key} type="button" className="ks-note" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                    <span className="ks-src">{n.source}</span>
                    <Face member={member(n.kidId)} />
                    <span className="ks-note-words"><span className="ks-note-t">{n.title}</span>{isOpen && n.details && <span className="ks-note-d">{n.details}</span>}</span>
                    {n.details && <ChevronDown aria-hidden="true" className={isOpen ? 'is-open' : ''} />}
                  </button>
                )
              })}
            </section>
            {s.comingUp.length > 0 && (
              <section className="ks-coming" aria-label="Coming up">
                <div className="ks-row-h"><span className="ks-lab">Coming up</span></div>
                {s.comingUp.map((c, i) => <div key={i} className="ks-up"><span className="ks-up-w">{c.when}</span><span className="ks-up-t">{c.title}</span></div>)}
              </section>
            )}
          </div>
        )}
    </div>
  )
}
