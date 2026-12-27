import { renderHook, waitFor } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { useTravelTime } from './useTravelTime'
import { getHomeLocation } from '@/lib/homeLocation'

vi.mock('@/lib/homeLocation', () => ({ getHomeLocation: vi.fn(async () => ({ address: 'Home' })) }))
vi.mock('@/lib/travelTime', () => ({
  isTravelDestination: () => true,
  getTravelEstimate: async () => ({ durationSeconds: 1200 }),
  formatTravelEstimate: () => '20 min drive',
  formatTravelDuration: () => '20 min',
}))

it('does not estimate a drive from home for the train itself, but keeps station pickups', async () => {
  const { result, rerender } = renderHook((title: string) =>
    useTravelTime({ type: 'event', title, location: 'Station' }), { initialProps: 'Train to Baltimore MD' })
  expect(getHomeLocation).not.toHaveBeenCalled()
  expect(result.current).toBeNull()
  rerender('Pick up at station')
  await waitFor(() => expect(result.current).toBe('20 min drive'))
  rerender('Amtrak 87')
  expect(result.current).toBeNull()
})
