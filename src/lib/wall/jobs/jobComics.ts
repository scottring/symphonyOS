// How-to comics for the jobs that have steps (spec §5). Only Jax's meals for
// now (Scott, 2026-12-02): breakfast is the probiotic, half the anti-anxiety
// pill, a cup of food and a full water bowl; dinner is the food and the water.
// Code data, not rows: another comic is one entry here and its drawings.

import type { WallJob } from './wallJobs'

export type ComicArt = 'probiotic' | 'half-pill' | 'cup' | 'water'

export interface JobComic {
  id: 'jax-breakfast' | 'jax-dinner'
  title: string
  panels: { art: ComicArt; caption: string }[]
}

const FOOD = { art: 'cup', caption: 'One cup of food' } as const
const WATER = { art: 'water', caption: 'Water bowl full' } as const

export const JOB_COMICS: Record<JobComic['id'], JobComic> = {
  'jax-breakfast': {
    id: 'jax-breakfast',
    title: 'Jax’s breakfast',
    panels: [
      { art: 'probiotic', caption: 'One big brown soft pill' },
      { art: 'half-pill', caption: 'Half a little white pill' },
      FOOD,
      WATER,
    ],
  },
  'jax-dinner': { id: 'jax-dinner', title: 'Jax’s dinner', panels: [FOOD, WATER] },
}

/** The comic a job opens: a Jax job's meal, by its time (before noon is breakfast). */
export function comicFor(job: Pick<WallJob, 'picture' | 'minutes'>): JobComic | null {
  if (job.picture !== 'jax' || job.minutes == null) return null
  return JOB_COMICS[job.minutes < 720 ? 'jax-breakfast' : 'jax-dinner']
}

/** What Read it to me says: the title, then each step by number. */
export function comicSpeech(comic: JobComic): string {
  return `${comic.title}. ${comic.panels.map((p, i) => `${i + 1}, ${p.caption}.`).join(' ')}`
}
