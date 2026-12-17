import { Suspense } from 'react'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lazyPrefetched, prefetchLazyParts } from './lazyWithRetry'

const page = (Part: ReturnType<typeof lazyPrefetched>) => (
  <Suspense fallback={<p>empty frame</p>}><Part /></Suspense>
)

describe('lazyPrefetched', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('draws a part that has already arrived at once, with no empty frame', async () => {
    const factory = vi.fn(async () => ({ default: () => <p>the week</p> }))
    const Part = lazyPrefetched(factory)
    prefetchLazyParts()
    await vi.runAllTimersAsync()
    expect(factory).toHaveBeenCalledTimes(1)

    render(page(Part))
    expect(screen.getByText('the week')).toBeInTheDocument()
    expect(screen.queryByText('empty frame')).toBeNull()
    expect(factory).toHaveBeenCalledTimes(1)
  })

  it('fetches a part opened before its turn', async () => {
    const Part = lazyPrefetched(async () => ({ default: () => <p>the task</p> }))
    await act(async () => { render(page(Part)) })
    expect(screen.getByText('the task')).toBeInTheDocument()
  })

  it('tries again on opening when the early fetch failed', async () => {
    const factory = vi.fn<() => Promise<{ default: () => React.ReactElement }>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ default: () => <p>the inbox</p> })
    const Part = lazyPrefetched(factory)
    prefetchLazyParts()
    await vi.runAllTimersAsync()
    await act(async () => { render(page(Part)) })
    expect(screen.getByText('the inbox')).toBeInTheDocument()
  })
})
