import { describe, it, expect } from 'vitest'
import { JOB_COMICS, comicFor } from './jobComics'

describe('Jax’s comics', () => {
  it('breakfast: the two pills, the cup of food, the water', () => {
    const c = JOB_COMICS['jax-breakfast']
    expect(c.title).toBe('Jax’s breakfast')
    expect(c.panels).toEqual([
      { art: 'probiotic', caption: 'One big brown soft pill' },
      { art: 'half-pill', caption: 'Half a little white pill' },
      { art: 'cup', caption: 'One cup of food' },
      { art: 'water', caption: 'Water bowl full' },
    ])
  })

  it('dinner: just the cup of food and the water', () => {
    const c = JOB_COMICS['jax-dinner']
    expect(c.title).toBe('Jax’s dinner')
    expect(c.panels.map((p) => p.art)).toEqual(['cup', 'water'])
    expect(c.panels.map((p) => p.caption)).toEqual(['One cup of food', 'Water bowl full'])
  })

  it('a Jax job opens its meal’s comic by the time; nothing else has one', () => {
    expect(comicFor({ picture: 'jax', minutes: 420 })?.id).toBe('jax-breakfast')
    expect(comicFor({ picture: 'jax', minutes: 1080 })?.id).toBe('jax-dinner')
    expect(comicFor({ picture: 'jax', minutes: null })).toBeNull()
    expect(comicFor({ picture: 'bed', minutes: 420 })).toBeNull()
  })
})
