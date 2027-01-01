// Everything that is not in the bar: the same columns on a computer (a paper
// panel under the bar) and a phone (the More sheet).
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { connectedDestination } from '@/lib/planning/connectedDestination'
import { requestPlanFromPaper } from '@/lib/planFromPaperSignal'
import { DomainSwitcher } from '@/components/domain/DomainSwitcher'
import { HeaderPeopleFilter } from './HeaderPeopleFilter'
import { HelpDialogs } from './HelpDialogs'
import { MORE_GROUPS, PAGES, SETUP_LINKS, isDestinationActive, type MoreDestination } from './moreDestinations'
import { useAppMenu } from './appMenuContext'

const PHONE_PAGES = PAGES.filter((p) => p.route === '/later' || p.route === '/campus')

export function MorePanel({ phone = false, onClose, returnFocus }: {
  phone?: boolean
  onClose: () => void
  /** Help and shortcuts hand focus back here. */
  returnFocus?: HTMLElement | null
}) {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const { discussionsUnread, onSearch, onChat, onSignOut } = useAppMenu()
  const [dialog, setDialog] = useState<'shortcuts' | 'help' | null>(null)
  const then = (act?: () => void) => act && (() => { onClose(); act() })

  const link = ({ label, route }: MoreDestination) => {
    const waiting = route === '/discussions' ? discussionsUnread : 0
    return (
      <Link key={route} to={connectedDestination(route, search)} onClick={onClose}
        aria-current={isDestinationActive(route, pathname) ? 'page' : undefined}
        aria-label={waiting ? `${label}, ${waiting} waiting on you` : undefined}>
        {label}{waiting > 0 && <span className="am-count">{waiting}</span>}
      </Link>
    )
  }
  const groups: [string, MoreDestination[]][] = phone ? [['Pages', PHONE_PAGES], ...MORE_GROUPS] : MORE_GROUPS

  return (
    <>
      <div className="am-groups">
        {groups.map(([group, items]) => (
          <div key={group} role="group" aria-label={group} className="am-group">
            <h3 aria-hidden="true">{group}</h3>
            {items.map(link)}
            {group === 'Go and do' && (
              <button type="button" onClick={then(() => { if (!requestPlanFromPaper()) navigate(connectedDestination('/today', search)) })}>Plan from paper</button>
            )}
          </div>
        ))}
      </div>
      <div className="am-foot am-showing">
        <span>Showing</span><HeaderPeopleFilter /><DomainSwitcher />
      </div>
      <div className="am-foot">
        {onSearch && <button type="button" onClick={then(onSearch)}>Search</button>}
        {onChat && <button type="button" onClick={then(onChat)}>Chat with Symphony</button>}
        {SETUP_LINKS.map(link)}
        {!phone && <button type="button" onClick={() => setDialog('shortcuts')}>Keyboard shortcuts</button>}
        <button type="button" onClick={() => setDialog('help')}>Help</button>
        {onSignOut && <button type="button" onClick={then(onSignOut)}>Sign out</button>}
      </div>
      <HelpDialogs open={dialog} onClose={() => { setDialog(null); onClose() }} returnFocus={returnFocus} />
    </>
  )
}
