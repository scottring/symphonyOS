import { describe, expect, it } from 'vitest'
import { placeFromReply, placeQuestion, PLACE_MODEL, sharingFromReply, similarPast } from './placeGuess.ts'

const reply = (text: string) => ({ content: [{ type: 'text', text }] })

describe('placeGuess', () => {
  it('asks over the town as it comes when nobody changed it', () => {
    const { places, body } = placeQuestion('call the lawyer', [])
    expect(places.law).toBe('Administrative: Legal')
    expect(body.model).toBe(PLACE_MODEL)
    expect(String(body.system)).toContain('law: Administrative: Legal')
    expect(body.messages).toEqual([{ role: 'user', content: 'call the lawyer' }])
    expect(String(body.system)).toContain('A trip, vacation, hotel or visit out of town is travel')
  })

  it("uses the person's own names and leaves out rooms they switched off", () => {
    const rows = [{ household_id: null, choices: { rooms: { law: { name: 'Lawyers' }, music: { off: true } } } }]
    const { places, body } = placeQuestion('x', rows)
    expect(places.law).toBe('Administrative: Lawyers')
    expect(places.music).toBeUndefined()
    expect(String(body.system)).not.toContain('music:')
  })

  it('takes only a room id that is on their map', () => {
    const { places } = placeQuestion('x', [{ household_id: null, choices: { rooms: { music: { off: true } } } }])
    expect(placeFromReply(reply('law'), places)).toBe('law')
    expect(placeFromReply(reply(' Law.\n'), places)).toBe('law')
    expect(placeFromReply(reply('none'), places)).toBeNull()
    expect(placeFromReply(reply('music'), places)).toBeNull()
    expect(placeFromReply(reply('the kitchen'), places)).toBeNull()
    expect(placeFromReply(null, places)).toBeNull()
  })

  it('says who sees it, and presents stay personal', () => {
    const { places } = placeQuestion('x', [])
    expect(placeFromReply(reply('fly family'), places)).toBe('fly')
    expect(sharingFromReply(reply('fly family'), 'fly')).toBe('family')
    expect(sharingFromReply(reply('none work'), null)).toBe('work')
    expect(sharingFromReply(reply('gifts family'), 'gifts')).toBe('personal')
    expect(sharingFromReply(reply('law'), 'law')).toBeNull()
    expect(sharingFromReply(reply('law everyone'), 'law')).toBeNull()
  })

  it('keeps a long title short', () => {
    const { body } = placeQuestion('a'.repeat(1000), [])
    expect((body.messages as { content: string }[])[0].content).toHaveLength(300)
  })
})

describe('learning from what they filed before', () => {
  const places = placeQuestion('x', []).places
  const history = [
    { title: 'Lunch with Mom and Gary', place: 'host', context: 'family' },
    { title: 'Call YVS Law about the contract', place: 'law', context: 'work' },
    { title: 'Book flights to Denver', place: 'fly', context: 'family' },
    { title: 'Dinner with Gary', place: null, context: 'family' },
    { title: 'Old thing in a room they no longer have', place: 'nowhere', context: null },
  ]

  it('puts the most alike first and leaves out what tells nothing', () => {
    const lines = similarPast('coffee with Gary', history, places)
    expect(lines[0]).toBe('"Lunch with Mom and Gary" -> host family')
    expect(lines[1]).toBe('"Dinner with Gary" -> none family')
    expect(lines.join('\n')).not.toContain('Old thing')
  })

  it('tells the model their habit and what they told Symphony', () => {
    const { body } = placeQuestion('call the lawyer', [], { history, known: '- Gary is family' })
    expect(String(body.system)).toContain('What this person has told Symphony (follow it):\n- Gary is family')
    expect(String(body.system)).toContain('"Call YVS Law about the contract" -> law work')
  })

  it('asks as before with nothing learned', () => {
    expect(String(placeQuestion('x', []).body.system)).not.toContain('filed things like it')
  })
})
