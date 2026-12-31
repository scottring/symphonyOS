import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// Creative's sign stands in front of Home. Lifting a hovered building (its
// whole click area) put Home over that sign, so clicking Creative opened Home.
it('lifts only the signs, never a building’s click area', () => {
  const css = readFileSync('src/components/campus/campus.css', 'utf8')
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.replace(/\/\*[\s\S]*?\*\//g, '').trim(), body }))
  expect(rules.filter((r) => /\.sc-hit(:[^\s]*(\([^)]*\))?)?$/.test(r.sel) && r.body.includes('z-index'))).toEqual([])
  expect(rules.find((r) => r.sel === '.sc-hit span' && /z-index: 1/.test(r.body))).toBeTruthy()
})
