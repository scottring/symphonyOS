import { describe, it, expect, vi, afterEach } from 'vitest'
import { htmlToPlainText, stripHtml } from './htmlUtils'

afterEach(() => vi.restoreAllMocks())

// Review 2026-10-04: notes come from other people, agents and email. Parsing
// them through a live-document element loads <img> and runs onerror; an inert
// DOMParser document does not.
describe('notes as text', () => {

  it('never parses notes in the live document', () => {
    const create = vi.spyOn(document, 'createElement')
    htmlToPlainText('<img src="x" onerror="window.__pwned = 1"><p>hi</p>')
    stripHtml('<img src="x" onerror="window.__pwned = 1">hi')
    expect(create).not.toHaveBeenCalled()
  })
})
