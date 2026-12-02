import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { JOB_COMICS } from '@/lib/wall/jobs/jobComics'
import { JobComicStage } from './JobComicStage'

describe('JobComicStage: a job’s steps as comic panels', () => {
  it('breakfast: four numbered panels with their captions', () => {
    render(<JobComicStage comic={JOB_COMICS['jax-breakfast']} />)
    expect(screen.getByRole('heading', { name: 'Jax’s breakfast' })).toBeInTheDocument()
    expect(screen.getAllByRole('figure')).toHaveLength(4)
    for (const c of ['One big brown soft pill', 'Half a little white pill', 'One cup of food', 'Water bowl full']) expect(screen.getByText(c)).toBeInTheDocument()
  })

  it('dinner: two panels', () => {
    render(<JobComicStage comic={JOB_COMICS['jax-dinner']} />)
    expect(screen.getAllByRole('figure')).toHaveLength(2)
  })

  it('Read it to me only where the wall can speak, and reads the steps once', () => {
    const { rerender } = render(<JobComicStage comic={JOB_COMICS['jax-breakfast']} />)
    expect(screen.queryByRole('button', { name: /Read it to me/ })).toBeNull()
    const readAloud = vi.fn()
    rerender(<JobComicStage comic={JOB_COMICS['jax-breakfast']} readAloud={readAloud} />)
    fireEvent.click(screen.getByRole('button', { name: /Read it to me/ }))
    expect(readAloud).toHaveBeenCalledTimes(1)
    expect(readAloud.mock.calls[0][0]).toContain('Half a little white pill')
    expect(readAloud.mock.calls[0][0]).toMatch(/^Jax’s breakfast\. 1, One big brown soft pill\. 2, /)
  })
})
