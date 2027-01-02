import { describe, expect, it } from 'vitest'
import { activityIcon } from './activityIcon'

const icon = (t: string) => activityIcon(t).icon

describe('activityIcon', () => {
  it('gives the things on an ordinary day a drawing each', () => {
    const day = ['Breakfast', 'Leave for school pickup', 'Boxing', 'Lunch', 'Call with Robin', 'Snack', 'Reading', 'Play outside', 'Skating lessons', 'Screen time', 'Dinner', 'Shower', 'Brush teeth', 'Pajamas', 'Bed', 'Build something', 'Free play', 'Family walk', 'Math project', 'Guitar', 'Dentist', 'Tidy bedrooms']
    const drawn = day.map(icon)
    expect(new Set(drawn).size).toBe(day.length)
    expect(drawn).not.toContain('📌')
  })

  it.each([
    ['Shower, then tidy my room', '🚿'],
    ['Call Ann for her birthday', '📞'],
    ['Lunch and play at Ana’s', '🥪'],
    ['Feed the cat', '🐾'],
    ['Play outside', '🚲'],
    ['Outside time', '🚲'],
    ['Play at Ben’s', '👋'],
    ['Go to Ben’s', '👋'],
    ['Home and calm time', '🛋️'],
    ['Home from school', '🚌'],
    ['Public skate', '⛸️'],
    ['Pick up kids at school → ice skating by 4:30', '🚌'],
    ['Into bed, read until lights out', '🛏️'],
    ['Make dinner', '🍝'],
    ['Follow-up appointment', '🩺'],
    ['Follow up with neurology', '🩺'],
    ['Follow up with the lawyer', '📌'],
    ['Check in with Robin', '📌'],
    ['Book dentist appointment', '🦷'],
    ['Return the library books', '📦'],
    ['Put the library book in the backpack', '📚'],
    ['Walk the dog', '🐾'],
    ['Feed the fish', '🐟'],
    ['Water plants', '🪴'],
    ['Renovate the upstairs', '🔧'],
  ])('%s', (title, drawing) => { expect(icon(title)).toBe(drawing) })

  it('does not read a word inside another word', () => {
    expect(icon('Education plans')).toBe('📌')
    expect(icon('Carpet sample')).toBe('📌')
    expect(icon('Start the thing')).toBe('📌')
  })
})
