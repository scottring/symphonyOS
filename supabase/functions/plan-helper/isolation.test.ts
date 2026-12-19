// Suggestions wait in plan_suggestions until the person keeps one. Nothing in
// Today, Week, the wall or any count may read that table, so no code outside
// this function (and the allowance list in _shared/aiUsage.ts) names it.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..', '..')
const ALLOWED = [join('supabase', 'functions', 'plan-helper') + sep, join('supabase', 'functions', '_shared', 'aiUsage')]
const CODE = /\.(ts|tsx|js|jsx|mjs)$/

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name.startsWith('.')) return []
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : CODE.test(name) ? [path] : []
  })
}

describe('plan_suggestions stays inside the helper', () => {
  it('is named nowhere in src/ or the other edge functions', () => {
    const offenders = [join(ROOT, 'src'), join(ROOT, 'supabase', 'functions')]
      .flatMap(files)
      .map((f) => relative(ROOT, f))
      .filter((f) => !ALLOWED.some((a) => f.startsWith(a)))
      .filter((f) => readFileSync(join(ROOT, f), 'utf8').includes('plan_suggestions'))
    expect(offenders).toEqual([])
  })
})
