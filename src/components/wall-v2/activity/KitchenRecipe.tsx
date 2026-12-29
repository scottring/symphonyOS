import { useRef, useState, useLayoutEffect, type Dispatch } from 'react'
import { BookOpen, ChevronLeft, ChevronRight, ChefHat, Check, Minus, Plus } from 'lucide-react'
import { cookingSteps, isIngredientLine, scaledLine } from '@/lib/wall/activity/cookingModel'
import { DEFAULT_BASE_SERVES, MAX_SERVES, MIN_SERVES, servesFactor, type KioskEvent, type KioskState } from '@/lib/wall/activity/kioskActivity'
import type { KioskDinner } from './KioskStages'
import { useCookingRecipe } from './useCookingRecipe'
import { localDateKey, type MealDayRecipe } from '@/lib/mealDayRecipes'
import './kitchenRecipe.css'

export interface DinnerMenu {
  days: MealDayRecipe[]
  loading: boolean
  failed: boolean
}

interface Props {
  dinner: KioskDinner | null
  title: string
  state: KioskState
  dispatch: Dispatch<KioskEvent>
  start: () => void
  browse: () => void
  addMissing: () => void
}

// Reading a recipe never starts or resets a cooking session.
export function KitchenRecipe({ today, menu, ...props }: Props & { today: Date; menu?: DinnerMenu }) {
  const tonight = localDateKey(today)
  const [picked, pick] = useState<{ anchor: string; day: string } | null>(null)
  const days = (menu?.days ?? []).filter(d => d.dateKey !== tonight)
  const selected = picked?.anchor === tonight ? days.find(d => d.dateKey === picked.day) : undefined
  const key = selected?.dateKey ?? tonight
  const rail = useRef<HTMLDivElement>(null)
  const options = [...days, { dateKey: tonight, date: today, title: props.title }]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
  const index = options.findIndex(d => d.dateKey === key)
  const select = (i: number) => pick({ anchor: tonight, day: options[i].dateKey })
  useLayoutEffect(() => {
    const el = rail.current
    const active = el?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (el && active) el.scrollLeft = active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2
  }, [key, index, options.length])
  const other: KioskDinner | null = selected ? {
    title: selected.title, key: null, timeLabel: null, minutes: null, cue: null, imageUrl: null,
    ingredients: selected.ingredients, baseServes: DEFAULT_BASE_SERVES, hasRecipe: !!selected.instructions.length,
    source: selected.instructions.length ? { inline: selected } :
      selected.sourceUrl ? { url: selected.sourceUrl } :
        selected.recipeId ? { recipeId: selected.recipeId } : { inline: selected },
  } : null
  return <article className="kr" aria-label="Full recipe">
    {options.length > 1 && <nav aria-label="Dinner dates" className="kr-dates">
      <button type="button" aria-label="Previous dinner" disabled={!index} onClick={() => select(index - 1)}><ChevronLeft /></button>
      <div ref={rail}>
        {options.map((day, i) => <button key={day.dateKey} type="button" aria-pressed={key === day.dateKey}
          onClick={() => select(i)}>
          <b>{day.dateKey === tonight ? 'Tonight' : day.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</b>
          <span>{day.title}</span>
        </button>)}
      </div>
      <button type="button" aria-label="Next dinner" disabled={index === options.length - 1} onClick={() => select(index + 1)}><ChevronRight /></button>
    </nav>}
    {menu?.failed ? <small role="status">Dinner list couldn’t refresh.</small> :
      menu?.loading && options.length === 1 ? <small role="status">Loading dinners…</small> : null}
    <RecipeBody {...props} key={key + (other?.title ?? props.dinner?.key ?? '')} dinner={other ?? props.dinner}
      title={other?.title ?? props.title} back={other ? () => pick(null) : undefined} />
  </article>
}

function RecipeBody({ dinner: d, title, state, dispatch, start, browse, addMissing, back }: Props & { back?: () => void }) {
  const { recipe, loading, error } = useCookingRecipe(d?.source ?? null)
  const base = d?.baseServes ?? DEFAULT_BASE_SERVES
  const resume = state.cooking && state.cooking.key === d?.key ? state.cooking : null
  const count = back ? base : resume?.serves ?? state.serves ?? base
  const factor = servesFactor(count, base)
  const steps = cookingSteps(recipe?.instructions)
  const lines = recipe?.ingredients.some(s => s.trim()) ? recipe.ingredients : d?.ingredients ?? []
  const checkable = lines.filter(isIngredientLine)
  // The grocery proposal uses indices into the saved ingredients, never
  // those of a different or newly fetched list.
  const canCheck = !back && !!d && checkable.length > 0 && d.ingredients.length === checkable.length &&
    checkable.every((line, i) => line === d.ingredients[i])
  const missing = checkable.filter((_, i) => !state.have.includes(i)).length
  const waiting = loading || d?.pending
  let index = -1
  return <>
    <header aria-live="polite">
      <div>
        <h2>{title}</h2>
        {(d?.minutes || d?.cue) && <p>{[d.minutes && d.minutes + ' min', d.cue].filter(Boolean).join(' · ')}</p>}
      </div>
      {back ? <button type="button" className="kr-primary" onClick={back}>Back to tonight</button> : steps.length > 0 && d?.key ?
        <button type="button" className="kr-primary" onClick={start}><ChefHat />{resume ? 'Resume step ' + (resume.step + 1) : 'Start cooking'}</button> :
        <button type="button" className="kr-primary" onClick={browse}><BookOpen />Browse recipes</button>}
    </header>
    {waiting && !lines.length ? <p role="status">Loading the recipe…</p> :
      !lines.length && !steps.length ? <p role="status">{error ? 'The recipe couldn’t load.' : 'No recipe is linked to this dinner.'}</p> :
      <div className="kr-columns">
        <section aria-label="Ingredients">
          <div className="kr-heading">
            <h3>Ingredients</h3>
            {!back && lines.length > 0 && <div className="kr-scale" role="group" aria-label="Servings">
              {!resume && <button disabled={count <= MIN_SERVES} aria-label="Fewer servings" onClick={() => dispatch({ type: 'SET_SERVES', serves: count - 1 })}><Minus /></button>}
              <span>{count === base ? 'As written' : '×' + Number(factor.toFixed(2))}</span>
              {!resume && <button disabled={count >= MAX_SERVES} aria-label="More servings" onClick={() => dispatch({ type: 'SET_SERVES', serves: count + 1 })}><Plus /></button>}
            </div>}
          </div>
          <div className="kr-scroll" tabIndex={0} aria-label="Ingredient list">
            {!lines.length && <p>No ingredient list saved.</p>}
            <ul>{lines.map((line, i) => {
              if (!line.trim()) return null
              if (!isIngredientLine(line)) return <li key={i}><strong>{line}</strong></li>
              const n = ++index
              const checked = state.have.includes(n)
              const text = scaledLine(line, factor).text
              return <li key={i}>{canCheck ?
                <button className="kr-item" aria-pressed={checked} onClick={() => dispatch({ type: 'TOGGLE_HAVE', index: n })}>
                  <span>{checked && <Check />}</span>{text}
                </button> : text}</li>
            })}</ul>
          </div>
          {canCheck && <button className="kr-shopping" onClick={addMissing} disabled={!missing}>{missing ? 'Review missing ingredients (' + missing + ')' : 'All ingredients checked'}</button>}
        </section>
        <section aria-label="Directions">
          <div className="kr-heading"><h3>Directions</h3><span>{steps.length > 0 && steps.length + (steps.length === 1 ? ' step' : ' steps')}</span></div>
          <div className="kr-scroll" tabIndex={0} aria-label="All steps">
            {!steps.length && <p role="status">{waiting ? 'Loading directions…' : error ? 'The directions couldn’t load.' : 'No directions saved.'}</p>}
            <ol>{steps.map((step, i) => <li key={i} aria-current={resume?.step === i ? 'step' : undefined}><b>{i + 1}</b><span>{step}</span></li>)}</ol>
          </div>
        </section>
      </div>}
  </>
}
