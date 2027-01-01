import { describe, expect, it } from 'vitest'
import { townMap } from '@/lib/town/places'
import { kidBedroom, partRoom, roomFrame } from './kidPicture'

describe('the picture for a part of a kid’s day', () => {
  it.each([
    ['Shower, then tidy my room', 'ubath'], ['Throw the ball outside', 'yard'], ['Build something', 'make'], ['Screens, up to 1 hour', 'tv'],
    ['Tidy my room', 'living'], ['Pajamas and a book', 'eroom'], ['Game or book, then pajamas', 'living'], ['Dinner', 'kitchen'], ['Cylburn with a friend', 'pals'], ['Something new', 'living'],
  ])('%s', (what, room) => { expect(partRoom(what, 'eroom')).toBe(room) })
  it('uses the bedroom a family named after the kid, else one each', () => {
    const named = townMap({ rooms: { eroom: { name: 'Liam’s room' } } })
    expect(kidBedroom('Liam', 0, named)).toBe('eroom')
    expect([0, 1, 2].map((n) => kidBedroom('Mia', n, townMap()))).toEqual(['kroom', 'eroom', 'kroom'])
  })
  it('falls back to a room that exists', () => { expect(roomFrame('gone')).toEqual(roomFrame('living')) })
})
