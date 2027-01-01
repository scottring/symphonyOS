import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// Rows fold by the width of their own column. Sized by the page, the open
// details panel left titles one letter to a line (Scott, 2027-01-01).
it('the to-do list is the container its rows answer to', () => {
  expect(readFileSync('src/styles/today-kiosk.css', 'utf8')).toMatch(/\.tk-list \{[^}]*container-type: inline-size/)
})
