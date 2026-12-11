// In-page probe: what on the kitchen wall is out of reach? Runs inside the
// page (page.evaluate), so it uses only the DOM.
//
// - clipped: a box that hides (overflow hidden/clip) more than a sliver of
//   content below or right of its edge, with no pager beside it.
// - offscreen: visible text or a control whose box lies past the screen's
//   edge and that no scrolling box can bring back.
// - scrolls: a box that scrolls; fine on the wall only inside the drag
//   scroll root (data-drag-scroll), since the touch frame sends mouse events.
export interface ProbeHit { kind: 'clipped' | 'offscreen' | 'scrolls-no-drag'; what: string; hidden: number; text: string }

export function probeOverflow(): ProbeHit[] {
  const hits: ProbeHit[] = []
  const styles = new Map<Element, CSSStyleDeclaration>()
  const cs = (el: Element) => { let v = styles.get(el); if (!v) { v = getComputedStyle(el); styles.set(el, v) } return v }
  const W = window.innerWidth, H = window.innerHeight
  const SLACK = 8
  const desc = (el: Element) => {
    const c = (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean).slice(0, 4).join('.')
    const lab = el.getAttribute('aria-label')
    return `${el.tagName.toLowerCase()}${c ? '.' + c : ''}${lab ? `[${lab}]` : ''}`
  }
  const visible = (el: Element) => {
    const s = cs(el)
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false
    const r = el.getBoundingClientRect()
    return r.width > 1 && r.height > 1
  }
  const scroller = (el: Element | null): HTMLElement | null => {
    for (let n = el?.parentElement ?? null; n; n = n.parentElement) {
      const s = cs(n)
      if (/(auto|scroll)/.test(s.overflowY) || /(auto|scroll)/.test(s.overflowX)) return n
    }
    return null
  }
  const dragRoot = (el: Element) => !!el.closest('[data-drag-scroll], .kiosk-canvas')
  const leafText = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)

  const all = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter((e) => !e.closest('svg'))
  const started = performance.now()
  for (const el of all) {
    if (performance.now() - started > 20_000) { hits.push({ kind: 'clipped', what: 'probe stopped early (slow page)', hidden: 0, text: '' }); break }
    if (!visible(el)) continue
    const s = cs(el)
    const r = el.getBoundingClientRect()
    // Single-line ellipsis truncation is a design choice, not lost content.
    const nowrap = s.whiteSpace === 'nowrap' || s.textOverflow === 'ellipsis' || /line-clamp/.test(el.className.toString()) || s.webkitLineClamp !== 'none'
    const hidesY = /(hidden|clip)/.test(s.overflowY)
    const scrollsY = /(auto|scroll)/.test(s.overflowY)
    if (hidesY && !nowrap && el.scrollHeight - el.clientHeight > SLACK && el.clientHeight > 40) {
      const paged = el.classList.contains('kp-box') && !!el.parentElement?.querySelector(':scope > .kp-pager')
      // Is something real below the fold of this box?
      const below = Array.from(el.querySelectorAll('*')).slice(0, 600).some((c) => {
        if (!visible(c) || c.children.length > 0 && !(c instanceof HTMLButtonElement)) return false
        const cr = c.getBoundingClientRect()
        return cr.top >= r.bottom - 2 && (leafText(c).length > 0 || c instanceof HTMLButtonElement || c instanceof HTMLInputElement)
      })
      if (!paged && below) hits.push({ kind: 'clipped', what: desc(el), hidden: Math.round(el.scrollHeight - el.clientHeight), text: leafText(el) })
    }
    if (scrollsY && el.scrollHeight - el.clientHeight > SLACK && !dragRoot(el)) {
      hits.push({ kind: 'scrolls-no-drag', what: desc(el), hidden: Math.round(el.scrollHeight - el.clientHeight), text: leafText(el) })
    }
    // Leaves (text or controls) past the screen edge with no scroller to reach them.
    const isLeaf = el.children.length === 0 || el instanceof HTMLButtonElement || el instanceof HTMLInputElement
    if (isLeaf && (r.top >= H - 2 || r.left >= W - 2 || r.bottom > H + SLACK) && (leafText(el) || el instanceof HTMLButtonElement)) {
      const sc = scroller(el)
      if (!sc || sc === document.documentElement || sc === document.body) {
        // Not clipped by an ancestor that hides it? (then 'clipped' covers it)
        let hiddenBy = false
        for (let n = el.parentElement; n; n = n.parentElement) {
          const ns = cs(n)
          if (/(hidden|clip)/.test(ns.overflowY) && n.getBoundingClientRect().bottom < r.top + 1) { hiddenBy = true; break }
        }
        if (!hiddenBy) hits.push({ kind: 'offscreen', what: desc(el), hidden: Math.round(r.bottom - H), text: leafText(el) })
      }
    }
  }
  // One line per box, not per leaf.
  const seen = new Set<string>()
  return hits.filter((h) => { const k = `${h.kind}|${h.what}|${h.text}`; if (seen.has(k)) return false; seen.add(k); return true })
}
