// B: a job's how-to comic (spec 2026-12-02 §5) — Jax's breakfast or dinner,
// numbered panels with big captions, and "Read it to me" where the wall can
// speak (the listener's voice). Back is the dock's.
import { Volume2 } from 'lucide-react'
import type { JobComic } from '@/lib/wall/jobs/jobComics'
import { ComicArtView } from './JobArt'

const TINTS = ['#ffe3dd', '#fff4d6', '#dcecfb', '#dff3ea']

/** What Read it to me says: the title, then each step by number. */
export function comicSpeech(comic: JobComic): string {
  return `${comic.title}. ${comic.panels.map((p, i) => `${i + 1}, ${p.caption}.`).join(' ')}`
}

export function JobComicStage({ comic, readAloud }: { comic: JobComic; readAloud?: (text: string) => void }) {
  return (
    <div className="kj-comic">
      <div className="kj-comic-head">
        <h2>{comic.title}</h2>
        {readAloud && (
          <button type="button" className="kj-read" onClick={() => readAloud(comicSpeech(comic))}>
            <Volume2 aria-hidden="true" />Read it to me
          </button>
        )}
      </div>
      <div className={`kj-strip ${comic.panels.length <= 2 ? 'is-two' : ''}`}>
        {comic.panels.map((p, i) => (
          <figure key={p.art} className="kj-card kj-panel-fig" style={{ background: TINTS[i % TINTS.length] }}>
            <span className="kj-num" aria-hidden="true">{i + 1}</span>
            <span className="kj-panel-art"><ComicArtView art={p.art} /></span>
            <figcaption>{p.caption}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  )
}
