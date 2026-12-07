import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { WallTodayRow } from '@/lib/wall/wallMomentsModel'
import type { FamilyMember } from '@/types/family'
import { WallDayPath } from './WallDayPath'

const at = (h: number, m = 0) => new Date(2026, 11, 4, h, m)

function row(over: Partial<WallTodayRow> & Pick<WallTodayRow, 'id' | 'title'>): WallTodayRow {
  return { kind: 'event', time: '', end: null, sub: null, owners: [], past: false, now: false, ...over }
}

const iris = { id: 'm-iris', name: 'Iris Kaufman', color: 'teal' } as unknown as FamilyMember

describe('WallDayPath', () => {
  it('puts each timed thing on the path with its time; the name and who are for the ear', () => {
    render(<WallDayPath now={at(16, 20)} showNow members={[iris]} onTapRow={() => {}} rows={[
      row({ id: 'event-g', title: 'Grampappa', time: '4:00 PM', startsAt: at(16).getTime(), past: true }),
      row({ id: 'event-f', title: 'Flight to Boston', time: '5:10 PM', startsAt: at(17, 10).getTime(), owners: ['m-iris'], now: true }),
      row({ id: 'task-x', title: 'Anytime thing', time: '' }),
    ]} />)
    const flight = screen.getByRole('button', { name: 'Flight to Boston, 5:10 PM, Iris' })
    expect(flight).toHaveTextContent('5:10')
    expect(flight).toHaveClass('is-now')
    expect(screen.getByRole('button', { name: /Grampappa/ })).toHaveClass('is-past')
    // Untimed things are not stops.
    expect(screen.queryByRole('button', { name: /Anytime thing/ })).not.toBeInTheDocument()
    // Only the time is drawn: the words live on the sheet below.
    expect(flight).not.toHaveTextContent('Flight')
    expect(document.querySelector('.kp-now')).not.toBeNull()
  })

  it('opens a stop’s row when tapped', async () => {
    const onTapRow = vi.fn()
    render(<WallDayPath now={at(9)} showNow={false} members={[]} onTapRow={onTapRow} rows={[
      row({ id: 'event-g', title: 'Grampappa', time: '4:00 PM', startsAt: at(16).getTime() }),
    ]} />)
    await userEvent.click(screen.getByRole('button', { name: /Grampappa/ }))
    expect(onTapRow).toHaveBeenCalledWith('event-g')
    expect(document.querySelector('.kp-now')).toBeNull()
  })

  it('a day with nothing on the clock keeps its sun; a blank night draws nothing', () => {
    const { container, unmount } = render(<WallDayPath now={at(9)} showNow members={[]} onTapRow={() => {}} rows={[]} />)
    expect(container.querySelector('.kp-now')).not.toBeNull()
    unmount()
    const night = render(<WallDayPath now={at(21)} showNow={false} members={[]} onTapRow={() => {}} rows={[]} />)
    expect(night.container).toBeEmptyDOMElement()
  })
})
