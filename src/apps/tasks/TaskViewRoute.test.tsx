import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { TaskViewRoute } from './TaskViewRoute'

function Where() {
  const { pathname, search } = useLocation()
  return <p data-testid="where">{pathname + search}</p>
}

describe('an old link to one task', () => {
  it.each(['/task/t1', '/tasks-new/task/t1'])('%s opens its details beside Today', (url) => {
    render(
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/today" element={<Where />} />
          <Route path="/task/:taskId" element={<TaskViewRoute />} />
          <Route path="/tasks-new/task/:taskId" element={<TaskViewRoute />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByTestId('where')).toHaveTextContent('/today?detail=task:t1')
  })
})
