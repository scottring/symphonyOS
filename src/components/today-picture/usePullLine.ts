// src/components/today-picture/usePullLine.ts
//
// Pulling a person's line on the magic timeline (Scott, 2027-01-02: "drag the
// timeline of individuals into an activity"). Take hold of a line, or of the
// name it starts from, and let go on a card: they join it. Take it right beside
// a card they are on and pull it away: they leave. A mouse pulls at once; a
// finger on a line holds a moment first, so the page still scrolls.

import { useCallback, useEffect, useRef, useState, type PointerEvent as Press, type RefObject } from 'react'

export interface Pull {
  /** Whose line: an index into the people. */
  who: number
  /** The card it was taken hold of beside, if any. */
  from?: string
  /** The card under it. */
  over?: string
  /** Far enough from that card, and on no other, to leave it. */
  away: boolean
  /** In the window, and in the drawing. */
  x: number
  y: number
  px: number
  py: number
}

const HOLD_MS = 280, START = 5, SLIP = 10
/** Near enough to a card counts as on it. */
const NEAR = 22, AWAY = 26

const gap = (r: DOMRect, x: number, y: number) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))

export function usePullLine({ root, board, scroller, upright, off, onDrop }: {
  root: RefObject<HTMLElement | null>
  /** What the lines are drawn on. */
  board: RefObject<HTMLElement | null>
  /** What scrolls when the line is held near an edge. */
  scroller: () => HTMLElement | null | undefined
  /** Time runs down the page (a phone). */
  upright: boolean
  off?: boolean
  onDrop: (pull: Pull) => void
}) {
  const [pull, setPull] = useState<Pull | null>(null)
  const now = useRef<Pull | null>(null), stop = useRef<(() => void) | null>(null), pulled = useRef(false)
  const drop = useRef(onDrop)
  useEffect(() => { drop.current = onDrop })
  const show = (p: Pull | null) => { now.current = p; setPull(p) }

  const at = useCallback((who: number, from: string | undefined, x: number, y: number): Pull => {
    const cards = [...board.current?.querySelectorAll<HTMLElement>('[data-key]') ?? []].map((el) => ({ key: el.dataset.key!, far: gap(el.getBoundingClientRect(), x, y) }))
    const near = cards.filter((c) => c.far <= NEAR).sort((a, b) => a.far - b.far)[0]
    const box = board.current?.getBoundingClientRect()
    return { who, from, over: near?.key, away: !!from && !near && (cards.find((c) => c.key === from)?.far ?? 0) > AWAY, x, y, px: x - (box?.left ?? 0), py: y - (box?.top ?? 0) }
  }, [board])

  // A finger that holds a line no longer scrolls the page. The listener has to
  // be there before the touch begins, and may not be passive.
  useEffect(() => {
    const el = root.current
    if (!el) return
    const still = (e: Event) => { if (now.current) e.preventDefault() }
    el.addEventListener('touchmove', still, { passive: false })
    el.addEventListener('contextmenu', still)
    return () => { el.removeEventListener('touchmove', still); el.removeEventListener('contextmenu', still) }
  }, [root])
  useEffect(() => () => stop.current?.(), [])

  const hold = (e: Press<Element>, who: number, from?: string) => {
    if (off || e.button !== 0 || stop.current) return
    pulled.current = false
    const id = e.pointerId, x0 = e.clientX, y0 = e.clientY, quick = e.pointerType === 'mouse'
    let x = x0, y = y0, edge = 0
    const begin = () => { pulled.current = true; show(at(who, from, x, y)); edge = window.setInterval(creep, 24) }
    // Held near the edge, the day runs along under it.
    const creep = () => {
      const el = scroller(), r = el?.getBoundingClientRect()
      if (!el || !r) return
      const [p, lo, hi] = upright ? [y, r.top, r.bottom] : [x, r.left + 120, r.right], by = p < lo + 54 ? -9 : p > hi - 54 ? 9 : 0
      if (!by) return
      if (upright) el.scrollTop += by; else el.scrollLeft += by
      show(at(who, from, x, y))
    }
    const wait = quick ? 0 : window.setTimeout(begin, HOLD_MS)
    const end = () => {
      window.clearTimeout(wait); window.clearInterval(edge)
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', quit); window.removeEventListener('keydown', key, true)
      stop.current = null; show(null)
      // The click that ends a pull comes right after it; later ones are real.
      window.setTimeout(() => { pulled.current = false }, 60)
    }
    const move = (m: PointerEvent) => {
      if (m.pointerId !== id) return
      x = m.clientX; y = m.clientY
      const far = Math.hypot(x - x0, y - y0)
      if (now.current) { m.preventDefault(); show(at(who, from, x, y)) } else if (quick) { if (far > START) begin() } else if (far > SLIP) end()
    }
    const up = (u: PointerEvent) => {
      if (u.pointerId !== id) return
      const last = now.current && at(who, from, u.clientX, u.clientY)
      end()
      if (last) drop.current(last)
    }
    const quit = (q: PointerEvent) => { if (q.pointerId === id) end() }
    const key = (k: KeyboardEvent) => { if (k.key === 'Escape' && now.current) { k.stopPropagation(); end() } }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', quit); window.addEventListener('keydown', key, true)
    stop.current = end
  }
  /** The click that ends a pull is not a tap. */
  const wasPull = () => pulled.current
  return { pull, hold, wasPull }
}
