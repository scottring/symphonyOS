import { useLayoutEffect, useRef } from 'react'
import { Map } from 'lucide-react'
import { isMeal, planTime, type KitchenDay } from '@/lib/wall/activity/kitchenDay'

export function FamilyPlan({ day, now, showTasks, showTown }: {
  day: KitchenDay; now: Date; showTasks: () => void; showTown: () => void
}) {
  const minute = now.getHours() * 60 + now.getMinutes()
  const steps = day.items.filter(x => !x.parallel && !isMeal(x))
  const index = steps.findIndex(x => x.time + x.len > minute)
  const live = index >= 0 && steps[index].time <= minute
  const next = live ? index + 1 : index
  const list = useRef<HTMLOListElement>(null)
  useLayoutEffect(() => {
    const box = list.current
    if (!box) return
    const row = box.children[index] as HTMLElement | undefined
    box.scrollTop = row ? row.offsetTop : box.scrollHeight
  }, [index, day.revision])
  return (
    <section className="fb family-plan" aria-label="Family plan">
      <header>
        <h2>Our day</h2>
        <button type="button" onClick={showTasks}>Family to-dos</button>
        <button type="button" className="fb-town" onClick={showTown}><Map aria-hidden />Town</button>
      </header>
      <ol ref={list} aria-label="Today's activities">
        {steps.map((row, i) => {
          const active = i === index && live
          return <li key={row.time} aria-current={active ? 'step' : undefined} data-past={row.time + row.len <= minute}>
            <div><b>{active ? 'Now' : i === next ? 'Next' : ''}</b>
              <time>{active ? 'Until ' + planTime(row.time + row.len) : planTime(row.time)}</time>
            </div>
            <strong>{row.name.replace(/ until \d{1,2}:\d{2}$/i, '')}</strong>
          </li>
        })}
      </ol>
    </section>
  )
}
