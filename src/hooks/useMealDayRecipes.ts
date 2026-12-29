// Loads the ±1 week of meal-plan days the kiosk recipe viewer pages through.
//
// Deliberately NOT built on useMealPlan: that hook CREATES a meal_plans row for
// any week it's pointed at, opens a realtime channel per instance, and only
// covers one week. Paging needs three weeks, read-only, and only while the
// viewer is actually open — so this is a plain gated fetch.
//
// Three small queries (plans → entries → the referenced recipes), all RLS-scoped
// like every other client read, and none of them run until `enabled` is true.

import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import {
  buildMealDayRecipes,
  weekStartsCovering,
  type MealDayPlan,
  type MealDayRecipe,
} from '@/lib/mealDayRecipes'
import {
  dbMealPlanEntryToMealPlanEntry,
  dbRecipeToRecipe,
  type DbMealPlan,
  type DbMealPlanEntry,
  type DbRecipe,
  type MealSlot,
  type Recipe,
} from '@/types/meal-planner'

/** The household's meal plans for these weeks (stored week_start strings),
 *  their entries, and the recipes they use. Read-only: three RLS-scoped
 *  queries, never creating a plan. */
export async function fetchMealPlans(weeks: string[]): Promise<{ plans: MealDayPlan[]; recipes: Recipe[] } | { error: string }> {
  // A thrown failure (offline, a dropped request) comes back as an error too,
  // never as an unhandled rejection from a page's effect.
  try { return await queryMealPlans(weeks) } catch (e) { return { error: e instanceof Error ? e.message : 'Meal plan didn’t load' } }
}

async function queryMealPlans(weeks: string[]): Promise<{ plans: MealDayPlan[]; recipes: Recipe[] } | { error: string }> {
  const { data: planRows, error: planErr } = await supabase
    .from('meal_plans').select('*')
    .in('week_start', weeks)
    .order('created_at', { ascending: true })
  if (planErr) return { error: planErr.message }
  const rows = (planRows ?? []) as DbMealPlan[]
  if (rows.length === 0) return { plans: [], recipes: [] }

  // Ordered by created_at because a day can hold more than one dinner entry
  // (a main plus a side salad). Oldest-first makes the pick deterministic
  // across loads, and seeding writes the main dish first.
  const { data: entryRows, error: entryErr } = await supabase
    .from('meal_plan_entries').select('*')
    .in('meal_plan_id', rows.map((r) => r.id))
    .order('created_at', { ascending: true })
  if (entryErr) return { error: entryErr.message }

  const entries = (entryRows ?? []) as DbMealPlanEntry[]
  const byPlan = new Map<string, DbMealPlanEntry[]>()
  for (const e of entries) {
    const list = byPlan.get(e.meal_plan_id)
    if (list) list.push(e)
    else byPlan.set(e.meal_plan_id, [e])
  }

  const recipeIds = [...new Set(entries.map((e) => e.recipe_id).filter((id): id is string => !!id))]
  let recipes: Recipe[] = []
  if (recipeIds.length > 0) {
    const { data: recipeRows, error: recipeErr } = await supabase
      .from('recipes').select('*').in('id', recipeIds)
    if (recipeErr) return { error: recipeErr.message }
    recipes = ((recipeRows ?? []) as DbRecipe[]).map(dbRecipeToRecipe)
  }

  // week_start is carried through as the stored string, never as a Date —
  // `new Date('2026-08-02')` is UTC midnight and reads back as Aug 1 here.
  return {
    plans: rows.map((r) => ({
      weekStartIso: r.week_start,
      entries: (byPlan.get(r.id) ?? []).map(dbMealPlanEntryToMealPlanEntry),
      createdAt: new Date(r.created_at),
    })),
    recipes,
  }
}

interface UseMealDayRecipesResult {
  menu: MealDayRecipe[]
  days: MealDayRecipe[]
  loading: boolean
  error: string | null
}

export function useMealDayRecipes(
  centerDate: Date,
  slot: MealSlot,
  enabled: boolean,
): UseMealDayRecipesResult {
  const [plans, setPlans] = useState<MealDayPlan[]>([])
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Stable string key — a Date identity would refetch on every clock tick.
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (!enabled || slot !== 'dinner') return
    const again = () => setRefresh(v => v + 1)
    const visible = () => { if (!document.hidden) again() }
    const timer = window.setInterval(visible, 300000)
    window.addEventListener('symphony-plan-updated', again)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('symphony-plan-updated', again)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [enabled, slot])
  const weekStarts = useMemo(() => weekStartsCovering(centerDate), [centerDate])
  const weekStartsKey = weekStarts.join(',')

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      const r = await fetchMealPlans(weekStartsKey.split(','))
      if (cancelled) return
      if ('error' in r) { setError(r.error); setLoading(false); return }
      setPlans(r.plans)
      setRecipes(r.recipes)
      setLoading(false)
    }
    void load()
    return () => { cancelled = true }
  }, [enabled, weekStartsKey, refresh])

  const days = useMemo(
    () => (enabled ? buildMealDayRecipes({ plans, recipes, centerDate, slot }) : []),
    [enabled, plans, recipes, centerDate, slot],
  )

  // The paired display may browse shared dinners, including title-only nights.
  // Keep the legacy recipe viewer and its recipe-only paging intact.
  const menu = useMemo(() => {
    if (!enabled || slot !== 'dinner') return []
    const shared = plans.map(p => ({ ...p, entries: p.entries.filter(e => !e.forMemberId) }))
    return buildMealDayRecipes({ plans: shared, recipes, centerDate, slot, includeTitleOnly: true })
  }, [enabled, plans, recipes, centerDate, slot])
  return { days, menu, loading, error }
}
