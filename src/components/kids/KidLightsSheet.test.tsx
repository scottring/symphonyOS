import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { KidRoomLights } from '@/hooks/useKidRoomLights'
import { KidLightsSheet } from './KidLightsSheet'

const ella = { id: 'light.ella_room', name: 'Ella room', on: true, unavailable: false, brightness: 70, rgb: [40, 90, 255] as [number, number, number], dims: true, colors: true, whites: true, reportedAt: new Date() }

function room(over: Partial<KidRoomLights> = {}): KidRoomLights {
  return { lights: [ella], quiet: false, change: vi.fn(), ...over }
}

describe('a kid’s own lights', () => {
  it('switches the light, sets how bright and picks a colour', () => {
    const r = room()
    render(<KidLightsSheet room={r} onClose={() => {}} />)
    expect(screen.getByRole('button', { name: /Ella room/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Medium' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Blue' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: /Ella room/ }))
    expect(r.change).toHaveBeenLastCalledWith('light.ella_room', { on: false })
    fireEvent.click(screen.getByRole('button', { name: 'Night light' }))
    expect(r.change).toHaveBeenLastCalledWith('light.ella_room', { on: true, brightness: 10 })
    fireEvent.click(screen.getByRole('button', { name: 'Purple' }))
    expect(r.change).toHaveBeenLastCalledWith('light.ella_room', { on: true, brightness: 70, color: 'purple' })
  })
  it('offers only the whites for a white bulb, and nothing for one that only switches', () => {
    render(<KidLightsSheet room={room({ lights: [{ ...ella, colors: false }, { ...ella, id: 'light.lamp', name: 'Lamp', dims: false, colors: false, whites: false }] })} onClose={() => {}} />)
    expect(screen.getAllByRole('button', { name: 'Cosy' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Red' })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Bright' })).toHaveLength(1)
  })
  it('says so and takes no taps when the kitchen screen isn’t answering', () => {
    render(<KidLightsSheet room={room({ quiet: true })} onClose={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('The lights aren’t answering right now')
    expect(screen.getByRole('button', { name: /Ella room/ })).toBeDisabled()
  })
})
