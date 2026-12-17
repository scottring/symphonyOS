import { describe, it, expect } from 'vitest'
import { sharedWithNames } from './sharedWith'

// Scott is the household creator: his seed row has no auth_user_id, only
// user_id + is_full_user. Iris has her own login. Kids have neither.
const members = [
  { name: 'Scott', user_id: 'u1', auth_user_id: null, is_full_user: true },
  { name: 'Iris', user_id: 'u1', auth_user_id: 'u2', is_full_user: false },
  { name: 'Liam', user_id: 'u1', auth_user_id: null, is_full_user: false },
]

describe('sharedWithNames', () => {
  it('names the other login-holding members on a compound thread', () => {
    expect(sharedWithNames(members, 'u1', 'compound')).toEqual(['Iris'])
  })

  it('excludes the viewer when the viewer is the linked member', () => {
    expect(sharedWithNames(members, 'u2', 'couple')).toEqual(['Scott'])
  })

  it('never names kids or guests', () => {
    expect(sharedWithNames(members, 'u1', 'compound')).not.toContain('Liam')
  })

  it('is empty on an individual thread', () => {
    expect(sharedWithNames(members, 'u1', 'individual')).toEqual([])
  })
})
