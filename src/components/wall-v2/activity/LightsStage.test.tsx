import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { HomeLights } from '@/hooks/useHomeLights'
import { LightsStage } from './LightsStage'

function home(over: Partial<HomeLights> = {}): HomeLights {
  return {
    status: 'ready',
    lights: [
      { id: 'light.ella', name: 'Ella’s room', on: true, unavailable: false, brightness: 40 },
      { id: 'light.kaleb', name: 'Kaleb’s room', on: false, unavailable: false, brightness: null },
      { id: 'light.hall', name: 'Hall', on: false, unavailable: true, brightness: null },
    ],
    scenes: [{ id: 'scene.bedtime', name: 'Bedtime' }],
    connect: vi.fn(), toggle: vi.fn(async () => {}), runScene: vi.fn(async () => {}), allOff: vi.fn(async () => {}),
    room: [], callService: vi.fn(async () => {}),
    ...over,
  }
}

describe('the wall’s Lights', () => {
  it('a tile per bulb says on or off and switches it with a tap', () => {
    const h = home()
    render(<LightsStage home={h} />)
    const ella = screen.getByRole('button', { name: 'Ella’s room: on' })
    expect(ella).toHaveAttribute('aria-pressed', 'true')
    expect(ella).toHaveTextContent('On · 40%')
    fireEvent.click(screen.getByRole('button', { name: 'Kaleb’s room: off' }))
    expect(h.toggle).toHaveBeenCalledWith('light.kaleb')
    expect(screen.getByRole('button', { name: 'Hall: not reachable' })).toBeDisabled()
  })

  it('scenes and all off are one tap each; all off only while something is on', () => {
    const h = home()
    const { rerender } = render(<LightsStage home={h} />)
    fireEvent.click(screen.getByRole('button', { name: 'Bedtime' }))
    expect(h.runScene).toHaveBeenCalledWith('scene.bedtime')
    fireEvent.click(screen.getByRole('button', { name: 'All off' }))
    expect(h.allOff).toHaveBeenCalled()
    rerender(<LightsStage home={home({ lights: [{ id: 'light.kaleb', name: 'Kaleb’s room', on: false, unavailable: false, brightness: null }] })} />)
    expect(screen.queryByRole('button', { name: 'All off' })).toBeNull()
  })

  it('before it’s connected, one button connects the wall', () => {
    const h = home({ status: 'signed-out' })
    render(<LightsStage home={h} />)
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(h.connect).toHaveBeenCalled()
  })

  it('says so plainly when Home Assistant isn’t answering', () => {
    render(<LightsStage home={home({ status: 'error' })} />)
    expect(screen.getByText('The lights aren’t answering')).toBeInTheDocument()
  })
})
