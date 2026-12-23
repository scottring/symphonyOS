import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom'
import { useState, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

function passthrough({ children }: { children: ReactNode }) { return children }
vi.mock('@/contexts/ListsContext', () => ({ ListsProvider: passthrough }))
vi.mock('@/contexts/NotesContext', () => ({ NotesProvider: passthrough }))
vi.mock('@/contexts/GoalsContext', () => ({ GoalsProvider: passthrough }))
vi.mock('@/hooks/useScratchpadHidden', () => ({ useScratchpadHidden: () => ({ hidden: true, setHidden: vi.fn() }) }))
vi.mock('./InboxViewContainer', () => ({ InboxViewContainer: () => null }))
vi.mock('./TaskViewRoute', () => ({ TaskViewRoute: () => null }))
vi.mock('./LaterPage', () => ({ LaterPage: () => <p>Later page</p> }))
vi.mock('./HomeViewContainer', () => ({ HomeViewContainer: ({ fixedView }: { fixedView?: string }) => {
  const [date, setDate] = useState('current day')
  const navigate = useNavigate()
  return <><p>{fixedView ?? 'today'}: {date}</p><button onClick={() => setDate('week Sunday')}>Browse week</button><button onClick={() => navigate('/today')}>Today destination</button></>
} }))

import { TasksApp } from './TasksApp'

describe('TasksApp horizon navigation', () => {
  it('starts Today fresh instead of inheriting the browsed Week date', () => {
    render(<MemoryRouter initialEntries={['/week']}><TasksApp /></MemoryRouter>)
    fireEvent.click(screen.getByText('Browse week'))
    expect(screen.getByText('week: week Sunday')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Today destination'))
    expect(screen.getByText('today: current day')).toBeInTheDocument()
  })

  it.each([[390, 'today: current day'], [1150, 'Campus map']] as const)('opens the appropriate view at %dpx', (width, label) => {
    vi.stubGlobal('innerWidth', width)
    vi.stubGlobal('innerHeight', 825)
    try {
      render(<MemoryRouter initialEntries={['/']}><Routes>
        <Route path="/campus" element={<div>Campus map</div>} />
        <Route path="/*" element={<TasksApp />} />
      </Routes></MemoryRouter>)
      expect(screen.getByText(label)).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it.each(['/later', '/someday', '/month', '/season', '/year', '/goals', '/goals/abc'])('%s opens Later, so old links still land somewhere', (path) => {
    render(<MemoryRouter initialEntries={[path]}><TasksApp /></MemoryRouter>)
    expect(screen.getByText('Later page')).toBeInTheDocument()
  })

  it('a link to Today still opens Today', () => {
    render(<MemoryRouter initialEntries={['/today']}><TasksApp /></MemoryRouter>)
    expect(screen.getByText('today: current day')).toBeInTheDocument()
  })
})
