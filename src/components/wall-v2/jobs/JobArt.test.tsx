import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { JobArt, ComicArtView } from './JobArt'
import type { JobPicture } from '@/lib/wall/jobs/wallJobs'
import type { ComicArt } from '@/lib/wall/jobs/jobComics'

const pictures: JobPicture[] = ['jax', 'bookbag', 'backpack', 'plate', 'clothes', 'bedtime', 'bed', 'broom', 'table']
const comics: ComicArt[] = ['probiotic', 'half-pill', 'cup', 'water']

describe('JobArt', () => {
  it.each(pictures)('%s is one picture with a name', (p) => {
    render(<JobArt picture={p} />)
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/\w/)
  })
  it.each(comics)('comic art %s is one picture with a name', (a) => {
    render(<ComicArtView art={a} />)
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/\w/)
  })
})
