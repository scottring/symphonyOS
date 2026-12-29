import type { Dispatch } from 'react'
import { BookOpen, ChefHat, Check, Minus, Plus } from 'lucide-react'
import { cookingSteps, isIngredientLine, scaledLine } from '@/lib/wall/activity/cookingModel'
import { DEFAULT_BASE_SERVES, MAX_SERVES, MIN_SERVES, servesFactor, type KioskEvent, type KioskState } from '@/lib/wall/activity/kioskActivity'
import type { KioskDinner } from './KioskStages'
import { useCookingRecipe } from './useCookingRecipe'
import './kitchenRecipe.css'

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
export function KitchenRecipe({ dinner: d, title, state, dispatch, start, browse, addMissing }: Props) {
  const { recipe, loading, error } = useCookingRecipe(d?.source ?? null)
  const base = d?.baseServes ?? DEFAULT_BASE_SERVES
  const resume = state.cooking && state.cooking.key === d?.key ? state.cooking : null
  const count = resume?.serves ?? state.serves ?? base
  const factor = servesFactor(count, base)
  const steps = cookingSteps(recipe?.instructions)
  const lines = recipe?.ingredients.some(s => s.trim()) ? recipe.ingredients : d?.ingredients ?? []
  const checkable = lines.filter(isIngredientLine)
  // The grocery proposal uses indices into the saved ingredients, never
  // those of a different or newly fetched list.
  const canCheck = !!d && checkable.length > 0 && d.ingredients.length === checkable.length &&
    checkable.every((line, i) => line === d.ingredients[i])
  const missing = checkable.filter((_, i) => !state.have.includes(i)).length
  const waiting = loading || d?.pending
  let index = -1
  return <article className="kr" aria-label="Full recipe">
    <header>
      <div>
        <h2>{title}</h2>
        {(d?.minutes || d?.cue) && <p>{[d.minutes && d.minutes + ' min', d.cue].filter(Boolean).join(' · ')}</p>}
      </div>
      {steps.length > 0 && d?.key ?
        <button type="button" className="kr-primary" onClick={start}><ChefHat />{resume ? 'Resume step ' + (resume.step + 1) : 'Start cooking'}</button> :
        <button type="button" className="kr-primary" onClick={browse}><BookOpen />Browse recipes</button>}
    </header>
    {waiting && !lines.length ? <p role="status">Loading the recipe…</p> :
      !lines.length && !steps.length ? <p role="status">{error ? 'The recipe couldn’t load.' : 'No recipe is linked to this dinner.'}</p> :
      <div className="kr-columns">
        <section aria-label="Ingredients">
          <div className="kr-heading">
            <h3>Ingredients</h3>
            {lines.length > 0 && <div className="kr-scale" role="group" aria-label="Servings">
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
  </article>
}
