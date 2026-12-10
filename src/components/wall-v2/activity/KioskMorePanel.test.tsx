import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Plus } from 'lucide-react'
import { KioskMorePanel, type MoreTile } from './KioskDock'

const tiles = (n: number): MoreTile[] =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i}`, label: `Tile ${i}`, sub: 'A line under it', icon: Plus, onSelect: vi.fn() }))

const grid = (n: number) => {
  const { container } = render(<KioskMorePanel tiles={tiles(n)} onDone={vi.fn()} />)
  return container.querySelector('.kw-tiles') as HTMLElement
}

describe('KioskMorePanel: every tile reachable on the kitchen screen', () => {
  const restore: (() => void)[] = []
  afterEach(() => { restore.splice(0).forEach((r) => r()) })
  // jsdom has no layout: make the tile grid overflow its column.
  const overflowing = (content: number, box: number) => {
    for (const [prop, value] of [['scrollHeight', content], ['clientHeight', box]] as const) {
      const before = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop)
      Object.defineProperty(HTMLElement.prototype, prop, {
        configurable: true,
        get(this: HTMLElement) { return this.classList.contains('kw-tiles') ? value : 0 },
      })
      restore.push(() => { if (before) Object.defineProperty(HTMLElement.prototype, prop, before); else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[prop] })
    }
  }

  it('shows every tile', () => {
    expect(grid(16).querySelectorAll('.kw-tile')).toHaveLength(16)
  })
  it('keeps eight tiles at full size', () => {
    expect(grid(8).className).toBe('kw-tiles')
  })
  it('starts a ninth tile tight', () => {
    expect(grid(9)).toHaveClass('is-tight')
  })
  it('steps down to packed when the tiles still run past the column, and stops there', () => {
    overflowing(1200, 600)
    const el = grid(16)
    expect(el).toHaveClass('is-packed')
    expect(el).not.toHaveClass('is-dense')
  })
  it('stays put when the tiles already fit', () => {
    overflowing(600, 600)
    expect(grid(12)).toHaveClass('is-tight')
  })
  it('scrolls the tiles inside the column, with dense and packed steps in the stylesheet', async () => {
    const s = (await import('node:fs')).readFileSync('src/styles/kiosk-v1.css', 'utf8')
    const rule = (sel: string) => s.match(new RegExp(`${sel.replace(/[.*]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? ''
    expect(rule('.is-v1 .kw-more')).toMatch(/flex: 1 1 auto/)
    expect(rule('.is-v1 .kw-more')).toMatch(/min-height: 0/)
    expect(rule('.is-v1 .kw-tiles')).toMatch(/overflow-y: auto/)
    expect(rule('.is-v1 .kw-tiles')).toMatch(/min-height: 0/)
    expect(rule('.is-v1 .kw-more-over')).toMatch(/display: flex; flex-direction: column/)
    expect(s).toMatch(/\.kw-tiles\.is-dense \.kw-tile \{/)
    expect(s).toMatch(/\.kw-tiles\.is-packed \.kw-tile small \{ display: none; \}/)
  })
})
