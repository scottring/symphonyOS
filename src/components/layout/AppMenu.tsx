// The one menu (Scott approved the pictures 2027-01-01). The same bar in the
// same place on every page: Today, Week, Inbox, Later, Campus, More, and Add.
// It replaced four: the picture pages' pill and ☰, the white top bar, the
// Campus's own, and the phone's different list.
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { connectedDestination } from '@/lib/planning/connectedDestination'
import { DomainSwitcher } from '@/components/domain/DomainSwitcher'
import { HeaderPeopleFilter } from './HeaderPeopleFilter'
import { BackButton } from './BackButton'
import { MorePanel } from './MorePanel'
import { PAGES, currentPage, isUnderMore } from './moreDestinations'
import { useAppMenu } from './appMenuContext'
import '@/styles/one-look.css'

/** A picker opened from the panel draws itself on <body>; using it is not
 *  leaving the panel. */
const inPicker = (t: EventTarget | null) => t instanceof Element && !!t.closest('[role="menu"], [role="dialog"], [role="listbox"], [data-menu-popover]')

export function AppMenu() {
  const { pathname, search } = useLocation()
  const { inboxCount, discussionsUnread, onAdd, filtered } = useAppMenu()
  const [open, setOpen] = useState(false)
  const bar = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const page = currentPage(pathname)

  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => {
    if (!open) return
    const outside = (e: Event) => { if (!bar.current?.contains(e.target as Node) && !inPicker(e.target)) setOpen(false) }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || inPicker(document.activeElement)) return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])

  return (
    <div className="am-bar" ref={bar}>
      {!page && <BackButton />}
      <nav className="am-pill" aria-label="Main navigation">
        {PAGES.map(({ label, route }) => {
          const count = route === '/inbox' ? inboxCount : 0
          return (
            <Link key={route} to={connectedDestination(route, search)} aria-current={page?.route === route ? 'page' : undefined}
              data-guide-anchor={route === '/inbox' ? 'inbox' : undefined}
              aria-label={count ? `${label}, ${count} ${count === 1 ? 'item' : 'items'}` : undefined}>
              {label}{count > 0 && <span className="am-count">{count > 99 ? '99+' : count}</span>}
            </Link>
          )
        })}
        <button type="button" ref={trigger} aria-expanded={open} aria-controls="app-menu-more" className={isUnderMore(pathname) ? 'is-here' : undefined}
          aria-label={discussionsUnread ? `More, ${discussionsUnread} waiting on you` : undefined}
          onClick={() => setOpen((o) => !o)}>
          More{discussionsUnread > 0 && <span className="am-dot" aria-hidden="true" />}
        </button>
      </nav>
      <div className="am-right">
        {/* A page that is hiding something says so; otherwise these live in More. */}
        {filtered && !open && <div className="am-filters"><HeaderPeopleFilter /><DomainSwitcher /></div>}
        <button type="button" className="am-add" onClick={onAdd}><Plus size={18} aria-hidden="true" />Add</button>
      </div>
      {open && <div id="app-menu-more" className="am-panel"><MorePanel onClose={() => setOpen(false)} returnFocus={trigger.current} /></div>}
    </div>
  )
}
