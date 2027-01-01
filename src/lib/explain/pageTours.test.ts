import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PAGE_TOURS, tourFor } from './pageTours'
import { PAGE_GUIDES } from './pageGuides'

// happy-dom lays nothing out: anything not marked hidden gets a box.
const realRect = Element.prototype.getBoundingClientRect
beforeAll(() => {
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const off = this.closest('[hidden]')
    return (off ? { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 } : { left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40, x: 0, y: 0 }) as DOMRect
  }
})
afterAll(() => { Element.prototype.getBoundingClientRect = realRect })

const titles = () => tourFor('week').map((s) => s.title)

// Scott, 2026-10-13: twice a Symphony-written note described a part that was
// not on screen ("Still to place", "Mark week planned") and pointed at the
// nearest thing instead. The page's own tour shows a note only on its part.
describe('page-written tours', () => {
  it('shows only the parts on screen, each note on the part it is about', () => {
    document.body.innerHTML = `<div data-explain-root>
      <section aria-labelledby="d"><h2 id="d">The days</h2></section>
      <section aria-labelledby="l" hidden><h2 id="l">This week's list</h2></section>
    </div>`
    expect(tourFor('week').map((s) => s.targets)).toEqual([['region:The days']])
    document.querySelector('[hidden]')!.removeAttribute('hidden')
    expect(titles()).toEqual(['The days', 'This week’s list'])
  })

  // 2027-01-01: the older Today and Week are gone; nothing describes them.
  it('never describes a part of the older Today or Week', () => {
    const words = ['week', 'today'].flatMap((p) => [PAGE_GUIDES[p], ...PAGE_TOURS[p].map((t) => t.text)]).join(' ')
    for (const gone of [/classic/i, /drag/i, /deck/i, /Plan this week/, /⋯/, /Calendar clear/, /press F/, /hours are still open/, /Show opens/]) expect(words).not.toMatch(gone)
  })

  it('nothing it explains is a goal, or a Month, Season or Year page', () => {
    expect(Object.keys(PAGE_GUIDES)).not.toEqual(expect.arrayContaining(['month']))
    const words = [...Object.values(PAGE_GUIDES), ...Object.values(PAGE_TOURS).flat().map((x) => x.text)].join(' ')
    expect(words).not.toMatch(/goal|season|next month/i)
  })

  it('never shows the same part twice, and a page without a tour gets none', () => {
    document.body.innerHTML = `<div data-explain-root><div data-explain="page-title">Oct</div><div data-explain="page-title">Oct again</div></div>`
    expect(tourFor('inbox').map((s) => s.title)).toEqual(['Inbox'])
    document.body.innerHTML = '<div data-explain-root><section aria-label="Inbox">captures</section></div>'
    expect(tourFor('inbox')).toEqual([])
  })

  it('every page Symphony can explain has a tour, and every tour fits the guide', () => {
    for (const page of Object.keys(PAGE_GUIDES)) expect(PAGE_TOURS[page]?.length, page).toBeGreaterThan(0)
    for (const parts of Object.values(PAGE_TOURS)) {
      expect(parts.length).toBeLessThanOrEqual(6)
      for (const p of parts) expect(p.title && p.text).toBeTruthy()
    }
  })
})
