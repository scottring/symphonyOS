import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { FamilyMember } from '@/types/family'
import type { WallJob, WallJobsModel } from '@/lib/wall/jobs/wallJobs'
import { JobsStage } from './JobsStage'

const ella = { id: 'ella', name: 'Ella', initials: 'EL', color: 'teal' } as FamilyMember
const kaleb = { id: 'kaleb', name: 'Kaleb', initials: 'KA', color: 'orange' } as FamilyMember
const job = (id: string, over: Partial<WallJob> = {}): WallJob =>
  ({ id, parentId: null, title: id, picture: 'bed', kidIds: ['ella'], time: null, when: 'Before school', minutes: null, ...over })

function model(ellaJobs: WallJob[], kalebJobs: WallJob[] = []): WallJobsModel {
  return {
    kids: [{ member: ella, jobs: ellaJobs }, { member: kaleb, jobs: kalebJobs }],
    week: [{ day: 'Saturday', picture: 'broom', titles: ['Tidy together'] }],
  }
}

describe('JobsStage: each kid’s jobs as pictures', () => {
  it('one panel per kid, each job a picture with its title and when', () => {
    render(<JobsStage jobs={model([job('Make your bed')], [job('Jax’s dinner', { picture: 'jax', time: '18:00', when: '6:00', minutes: 1080, kidIds: ['kaleb'] })])} onOpenComic={vi.fn()} onOpenKid={vi.fn()} />)
    const e = screen.getByRole('region', { name: 'Ella’s jobs' })
    expect(within(e).getByText('Make your bed')).toBeInTheDocument()
    expect(within(e).getByText('Before school')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Kaleb’s jobs' })).getByText('6:00')).toBeInTheDocument()
  })

  it('a Jax card opens its meal’s comic', () => {
    const onOpenComic = vi.fn()
    render(<JobsStage jobs={model([job('Jax’s breakfast', { picture: 'jax', time: '07:00', when: '7:00', minutes: 420 })])} onOpenComic={onOpenComic} onOpenKid={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Jax’s breakfast/ }))
    expect(onOpenComic).toHaveBeenCalledWith('jax-breakfast')
  })

  it('more than four: four cards and the rest on the kid’s day', () => {
    const onOpenKid = vi.fn()
    render(<JobsStage jobs={model(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => job(id)))} onOpenComic={vi.fn()} onOpenKid={onOpenKid} />)
    const e = screen.getByRole('region', { name: 'Ella’s jobs' })
    expect(within(e).getAllByRole('img')).toHaveLength(4)
    fireEvent.click(within(e).getByRole('button', { name: '+2 more' }))
    expect(onOpenKid).toHaveBeenCalledWith('ella')
  })

  it('guidance, not tracking: no checkboxes, nothing done', () => {
    render(<JobsStage jobs={model([job('Make your bed')])} onOpenComic={vi.fn()} onOpenKid={vi.fn()} />)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByText(/done/i)).toBeNull()
  })

  it('a kid with none says so; the week strip names the day', () => {
    render(<JobsStage jobs={model([job('Make your bed')], [])} onOpenComic={vi.fn()} onOpenKid={vi.fn()} />)
    expect(within(screen.getByRole('region', { name: 'Kaleb’s jobs' })).getByText('Nothing today')).toBeInTheDocument()
    expect(screen.getByText('Saturday')).toBeInTheDocument()
    expect(screen.getByText(/Tidy together/)).toBeInTheDocument()
  })
})
