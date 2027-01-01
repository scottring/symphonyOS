import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('@/components/reference/ReferenceListsContext', () => ({ useReferenceLists: () => null }))

vi.mock('@/components/domain/DomainSwitcher', () => ({ DomainSwitcher: () => <button type="button">Layers</button> }))

const { PlanNavigation, usePlanDestination } = await import('./PlanNavigation')

afterEach(cleanup)

describe('PlanNavigation', () => {
  it('leaves the pages to the one menu on a computer', () => {
    const { container } = render(<MemoryRouter initialEntries={['/week']}><PlanNavigation /></MemoryRouter>)
    expect(container).toBeEmptyDOMElement()
  })

  it('switches pages on a phone from the title menu', () => {
    render(<MemoryRouter initialEntries={['/later']}><PlanNavigation mobile /></MemoryRouter>)
    expect(screen.queryByRole('navigation', { name: 'Pages' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Later. Switch page' }))
    const items = screen.getAllByRole('menuitemradio')
    expect(items.map((i) => i.querySelector('strong')?.textContent)).toEqual(['Today', 'Week', 'Later'])
    expect(screen.getByRole('menuitemradio', { name: /^Later/ })).toHaveAttribute('aria-checked', 'true')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})

describe('usePlanDestination — Today is one click away', () => {
  function Probe() {
    return <span data-testid="destination">{usePlanDestination()}</span>
  }

  it('points at Today from a page outside the planner', () => {
    render(<MemoryRouter initialEntries={['/routines']}><Probe /></MemoryRouter>)
    expect(screen.getByTestId('destination')).toHaveTextContent('/today')
  })

  it('still points at Today after a visit to another page (S1-11)', () => {
    // The old behaviour remembered the last horizon in localStorage, so once
    // you had opened another page, "Planner" took you back to it and Today cost a
    // second click for the rest of the session.
    render(<MemoryRouter initialEntries={['/later']}><Probe /></MemoryRouter>)
    cleanup()
    render(<MemoryRouter initialEntries={['/inbox']}><Probe /></MemoryRouter>)
    expect(screen.getByTestId('destination')).toHaveTextContent('/today')
  })

  it('reads as "you are here" while you are on a planner page', () => {
    render(<MemoryRouter initialEntries={['/week']}><Probe /></MemoryRouter>)
    expect(screen.getByTestId('destination')).toHaveTextContent('/week')
  })
})
