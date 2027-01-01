// The one menu on a phone: Today, Week, +, Inbox, More, on every page.
import { useCallback, useRef, useState, type ButtonHTMLAttributes } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { CalendarDays, Inbox, MoreHorizontal, Plus, Sun } from 'lucide-react'
import { connectedDestination } from '@/lib/planning/connectedDestination'
import { MoreSheet } from './MoreSheet'
import { currentPage } from './moreDestinations'
import { useAppMenu } from './appMenuContext'
import '@/styles/one-look.css'

export function PhoneDock({ hidden = false, addProps, addLabel = 'Add' }: {
  /** The keyboard has the foot of the screen: the dock steps aside. */
  hidden?: boolean
  /** Press and hold to talk, when voice is on. */
  addProps?: ButtonHTMLAttributes<HTMLButtonElement>
  addLabel?: string
}) {
  const { pathname } = useLocation()
  const { inboxCount, onAdd } = useAppMenu()
  const [open, setOpen] = useState(false)
  const more = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => { setOpen(false); more.current?.focus() }, [])
  const here = open ? '' : currentPage(pathname)?.route
  const tab = (route: string, label: string, Icon: typeof Sun, count = 0) => (
    <Link className="phone-dock-tab" to={connectedDestination(route, '')} onClick={() => setOpen(false)}
      aria-current={here === route ? 'page' : undefined} aria-label={count ? `${label}, ${count} ${count === 1 ? 'item' : 'items'}` : undefined}>
      <Icon aria-hidden="true" /><span>{label}</span>
      {count > 0 && <span className="phone-dock-badge" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
    </Link>
  )
  return (
    <>
      <MoreSheet isOpen={open} onClose={close} />
      {!hidden && (
        <nav className="phone-dock" aria-label="Main">
          <div className="phone-dock-row">
            {tab('/today', 'Today', Sun)}
            {tab('/week', 'Week', CalendarDays)}
            <div className="phone-dock-add-slot">
              <button type="button" className="phone-dock-add" onClick={onAdd} aria-label={addLabel} {...addProps}><Plus aria-hidden="true" /></button>
            </div>
            {tab('/inbox', 'Inbox', Inbox, inboxCount)}
            <button type="button" ref={more} className="phone-dock-tab" onClick={() => setOpen((o) => !o)}
              aria-haspopup="dialog" aria-expanded={open}>
              <MoreHorizontal aria-hidden="true" /><span>More</span>
            </button>
          </div>
        </nav>
      )}
    </>
  )
}
