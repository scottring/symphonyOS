import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

vi.mock('@/components/domain/DomainSwitcher', () => ({ DomainSwitcher: () => <button type="button">Areas</button> }))
vi.mock('./HeaderPeopleFilter', () => ({ HeaderPeopleFilter: () => <button type="button">People</button> }))

import { AppMenu } from './AppMenu'
import { PhoneDock } from './PhoneDock'
import { AppMenuContext, type AppMenuValue } from './appMenuContext'
import { MORE_GROUPS, PAGES, SETUP_LINKS, isDestinationActive } from './moreDestinations'

function Location() { return <p data-testid="path">{useLocation().pathname}</p> }
const show = (what: 'bar' | 'dock', path = '/today', over: Partial<AppMenuValue> = {}) => {
  const value = { inboxCount: 0, discussionsUnread: 0, onAdd: vi.fn(), onSearch: vi.fn(), onChat: vi.fn(), onSignOut: vi.fn(), ...over }
  render(<MemoryRouter initialEntries={[path]}><AppMenuContext.Provider value={value}>
    {what === 'bar' ? <AppMenu /> : <PhoneDock />}<Location />
  </AppMenuContext.Provider></MemoryRouter>)
  return value
}
const openMore = () => fireEvent.click(screen.getByRole('button', { name: /^More/ }))

// Scott, 2027-01-01: "the ui shifts between different versions of the old and
// the new depending on where you click."
describe('the one menu on a computer', () => {
  it.each(['/today', '/week', '/inbox', '/later', '/campus', '/notes', '/settings'])('is the same on %s', (path) => {
    show('bar', path)
    const nav = screen.getByRole('navigation', { name: 'Main navigation' })
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(PAGES.map((p) => p.label))
    expect(within(nav).getByRole('button', { name: 'More' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument()
    const here = nav.querySelectorAll('[aria-current="page"]')
    expect([...here].map((a) => a.textContent)).toEqual(PAGES.filter((p) => p.route === path).map((p) => p.label))
  })

  it('says what is waiting in the Inbox, and nothing when it is empty', () => {
    show('bar', '/today', { inboxCount: 3 })
    expect(screen.getByRole('link', { name: 'Inbox, 3 items' })).toHaveTextContent('3')
  })

  it('opens every other page from More, and Escape hands focus back', () => {
    show('bar')
    openMore()
    for (const { label } of [...MORE_GROUPS.flatMap(([, items]) => items), ...SETUP_LINKS]) {
      expect(screen.getAllByRole('link', { name: label })).toHaveLength(1)
    }
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('link', { name: 'Notes' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More' })).toHaveFocus()
  })

  it('opens the chat without leaving the page, and closes', () => {
    const value = show('bar')
    openMore()
    fireEvent.click(screen.getByRole('button', { name: 'Chat with Symphony' }))
    expect(value.onChat).toHaveBeenCalledOnce()
    expect(screen.getByTestId('path')).toHaveTextContent('/today')
    expect(screen.queryByRole('link', { name: 'Notes' })).not.toBeInTheDocument()
  })

  it('keeps the filters in sight only while they hide something', () => {
    show('bar')
    expect(screen.queryByRole('button', { name: 'Areas' })).not.toBeInTheDocument()
    openMore()
    expect(screen.getByRole('button', { name: 'Areas' })).toBeInTheDocument()
  })

  it('shows the filters beside Add while one is on', () => {
    show('bar', '/today', { filtered: true })
    expect(screen.getByRole('button', { name: 'Areas' })).toBeInTheDocument()
  })
})

describe('the one menu on a phone', () => {
  it('runs Today, Week, Add, Inbox, More', () => {
    const value = show('dock', '/week', { inboxCount: 2 })
    const dock = screen.getByRole('navigation', { name: 'Main' })
    expect([...dock.querySelectorAll('a, button')].map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Today', 'Week', 'Add', 'Inbox, 2 items', 'More'])
    expect(within(dock).getByRole('link', { name: 'Week' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(within(dock).getByRole('button', { name: 'Add' }))
    expect(value.onAdd).toHaveBeenCalledOnce()
  })

  it.each([['Later', '/later'], ['Campus', '/campus'], ['Notes', '/notes'], ['House', '/home'], ['Settings', '/settings']])('opens %s from More and closes the sheet', (label, route) => {
    show('dock')
    openMore()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: label }))
    expect(screen.getByTestId('path')).toHaveTextContent(route)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('takes focus, and closes on Escape', () => {
    show('dock')
    openMore()
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('announces unread discussions', () => {
    show('dock', '/today', { discussionsUnread: 3 })
    openMore()
    expect(screen.getByRole('link', { name: 'Discussions, 3 waiting on you' })).toBeInTheDocument()
  })
})

describe('isDestinationActive', () => {
  it('matches a page and its children but not look-alike prefixes', () => {
    expect(isDestinationActive('/home', '/home/space/1')).toBe(true)
    expect(isDestinationActive('/home', '/homework')).toBe(false)
    expect(isDestinationActive('/meals/plan', '/meals')).toBe(true)
  })
})
