import { it, expect } from 'vitest'
import { openingView } from './openingView'

it('opens Campus on a roomy screen and Today on compact displays', () => {
  expect(openingView(390, 844)).toBe('/today')
  expect(openingView(844, 390)).toBe('/today')
  expect(openingView(600, 520)).toBe('/campus')
  expect(openingView(1320, 860)).toBe('/campus')
})
