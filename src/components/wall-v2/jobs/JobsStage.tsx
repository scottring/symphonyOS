// A: the Jobs board (spec 2026-12-02 §3). Each kid's jobs today as cartoon
// cards in a panel of their colour, and the weekly jobs under their day.
// Guidance, not tracking: no ticks — a card with a how-to comic opens it,
// the others are pictures to look at.
//
// Presentation only: the Shell builds the jobs (wallJobs).
import type { WallJob, WallJobsModel } from '@/lib/wall/jobs/wallJobs'
import { comicFor, type JobComic } from '@/lib/wall/jobs/jobComics'
import { JobArt } from './JobArt'
import { KidFace } from './jobBits'
import { kidTint } from './kidTint'

const PER_KID = 4

export interface JobsStageProps {
  jobs: WallJobsModel
  onOpenComic: (id: JobComic['id']) => void
  /** "+N more": the kid's own day page. */
  onOpenKid: (memberId: string) => void
}

function JobCard({ job, onOpenComic }: { job: WallJob; onOpenComic: JobsStageProps['onOpenComic'] }) {
  const comic = comicFor(job)
  const body = (
    <>
      <span className="kj-job-art"><JobArt picture={job.picture} /></span>
      <span className="kj-job-t">{job.title}</span>
      <span className="kj-job-w">{job.when}</span>
    </>
  )
  return comic
    ? <button type="button" className="kj-card kj-job" onClick={() => onOpenComic(comic.id)} aria-label={`${job.title}, ${job.when}: see how`}>{body}</button>
    : <div className="kj-card kj-job">{body}</div>
}

export function JobsStage({ jobs, onOpenComic, onOpenKid }: JobsStageProps) {
  return (
    <div className="kj-board">
      <div className={`kj-panels ${jobs.kids.length === 1 ? 'is-one' : ''}`}>
        {jobs.kids.map(({ member, jobs: mine }) => {
          const first = member.name.split(' ')[0]
          const extra = mine.length - PER_KID
          return (
            <section key={member.id} className="kj-panel" style={kidTint(member)} aria-label={`${first}’s jobs`}>
              <div className="kj-kid">
                <KidFace member={member} /><h2>{first}</h2>
                {extra > 0 && <button type="button" className="kj-card kj-more" onClick={() => onOpenKid(member.id)}>+{extra} more</button>}
              </div>
              {mine.length === 0
                ? <p className="kj-none">Nothing today</p>
                : (
                  <div className="kj-grid">
                    {mine.slice(0, PER_KID).map((j) => <JobCard key={j.id} job={j} onOpenComic={onOpenComic} />)}
                  </div>
                )}
            </section>
          )
        })}
      </div>
      {jobs.week.length > 0 && (
        <div className="kj-week" aria-label="This week">
          {jobs.week.map((w) => (
            <div key={w.day} className="kj-week-i">
              <span className="kj-week-art"><JobArt picture={w.picture} /></span>
              <span className="kj-week-t"><b>{w.day}</b> · {w.titles.join(' · ')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
