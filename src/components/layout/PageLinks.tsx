import { Link } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import { MORE_GROUPS } from './moreDestinations'
import './page-links.css'

export const pages = ['today','week','later','campus'] as const
type Page = typeof pages[number] | 'travel'

export function PageLinks({ current }: { current: Page }) {
  return <>{pages.map(id => <Link key={id} to={'/'+id} className={current === id ? 'is-on' : undefined}
    aria-current={current === id ? 'page' : undefined}>{id[0].toUpperCase()+id.slice(1)}</Link>)}</>
}

export function SecondaryLinks({ current }: { current: Page }) {
  return <>
    {MORE_GROUPS.map(([group, entries]) => {
      const items = entries.filter(item => item.route !== '/campus' && item.route !== '/'+current)
      return items.length ? <div key={group} className="pageLinksGroup">
        {items.map(item => <Link key={item.route} to={item.route}>{item.label}</Link>)}
      </div> : null
    })}
    <Link to="/settings">Settings</Link>
  </>
}

export function PlaceNavigation({ current }: { current: 'campus'|'travel' }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (event: Event) => {
      if (ref.current && !ref.current.contains(event.target as Node)) ref.current.open=false
    }
    document.addEventListener('pointerdown',close)
    document.addEventListener('focusin',close)
    return () => {
      document.removeEventListener('pointerdown',close)
      document.removeEventListener('focusin',close)
    }
  },[])
  return <div className="placeLinks">
    <nav aria-label="Pages"><PageLinks current={current}/></nav>
    <details ref={ref} onKeyDown={event => {
      if(event.key==='Escape' && ref.current) {
        ref.current.open=false
        ref.current.querySelector('summary')?.focus()
      }
    }}>
      <summary>More</summary>
      <div className="placeDrop">
        <Link to="/inbox">Inbox</Link>
        <SecondaryLinks current={current}/>
      </div>
    </details>
  </div>
}
