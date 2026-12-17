import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PanelChoices } from './PanelChoices'

const h = vi.hoisted(() => ({ rows: [] as unknown[] }))
vi.mock('@/hooks/useChoices', () => ({ useGoalChoices: () => ({ rows: h.rows }) }))
vi.mock('./ChoicesSection', () => ({ ChoicesSection: ({ goal }: { goal: { id: string } }) => <p>Choices of {goal.id}</p> }))
vi.mock('./GoalLogSection', () => ({ GoalLogSection: ({ goalContext }: { goalContext: string }) => <p>Log, {goalContext}</p> }))

describe('PanelChoices', () => {
  it('shows a task’s comparisons and their log, so the contractors are still one tap away', () => {
    h.rows = [{}]
    render(<PanelChoices task={{ id: 't1', context: 'family' }} />)
    expect(screen.getByText('Choices of t1')).toBeInTheDocument()
    expect(screen.getByText('Log, family')).toBeInTheDocument()
  })
  it('is absent where nothing is compared', () => {
    h.rows = []
    const { container } = render(<PanelChoices task={{ id: 't1' }} />)
    expect(container).toBeEmptyDOMElement()
  })
})
