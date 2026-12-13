import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { FamilyMember } from '@/types/family'
import type { SchoolDigest } from '@/lib/schoolDigest/schoolDigests'
import type { V1Kid } from './kioskHomeTypes'
import { SchoolStage } from './SchoolStage'

const ella = { id: 'ella', name: 'Ella', initials: 'E', color: 'teal' } as FamilyMember
const kids: V1Kid[] = [{ member: ella, special: null, tomorrowSpecial: null, bag: [], morning: [], after: [] }]
const now = new Date(2026, 11, 2, 16, 20)
const digest = (id: string, date: string, label: string, sections: SchoolDigest['sections']): SchoolDigest => ({ id, date, label, sections, toDoCount: 0, createdAt: new Date() })
const notes = (n: number) => [{ source: 'ClassDojo', toDo: [], goodToKnow: Array.from({ length: n }, (_, i) => `Note ${i + 1}`), chatter: '' }]

describe('SchoolStage', () => {
  it('no digest yet says so', () => {
    render(<SchoolStage digests={[]} kids={kids} now={now} />)
    expect(screen.getByText(/No school digest kept yet/)).toBeInTheDocument()
  })

  it('no Bring tomorrow band when nothing goes in the bag', () => {
    render(<SchoolStage digests={[digest('d', '2026-12-02', 'Wed, Dec 2', notes(1))]} kids={kids} now={now} />)
    expect(screen.queryByRole('region', { name: 'Bring tomorrow' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Ella’s homework' })).toHaveTextContent('No homework')
  })

  it('the bag band names the morning and the kid', () => {
    render(<SchoolStage digests={[]} kids={[{ ...kids[0], tomorrowBag: ['Library book'] }]} now={now} />)
    expect(screen.getByRole('region', { name: 'Bring tomorrow' })).toHaveTextContent('Thursday morning')
    expect(screen.getByRole('region', { name: 'Bring tomorrow' })).toHaveTextContent('Library book')
  })

  it('teacher notes page four at a time; a note opens its details in place', () => {
    const d = digest('d', '2026-12-02', 'Wed, Dec 2', [{ source: 'ClassDojo', toDo: [{ title: 'Send tissues', details: 'Any brand' }], goodToKnow: ['A', 'B', 'C', 'D', 'E'], chatter: '' }])
    render(<SchoolStage digests={[d]} kids={kids} now={now} />)
    const t = screen.getByRole('region', { name: 'From the teachers' })
    expect(within(t).getByText('Page 1 of 2')).toBeInTheDocument()
    const note = within(t).getByRole('button', { name: /Send tissues/ })
    expect(within(t).queryByText('Any brand')).toBeNull()
    fireEvent.click(note)
    expect(note).toHaveAttribute('aria-expanded', 'true')
    expect(within(t).getByText('Any brand')).toBeInTheDocument()
    fireEvent.click(within(t).getByRole('button', { name: /Next/ }))
    expect(within(t).getByText('Page 2 of 2')).toBeInTheDocument()
  })

  it('the earlier days are pills', () => {
    render(<SchoolStage digests={[digest('d2', '2026-12-02', 'Wed, Dec 2', notes(1)), digest('d1', '2026-12-01', 'Tue, Dec 1', [{ source: 'ClassDojo', toDo: [], goodToKnow: ['Old news'], chatter: '' }])]} kids={kids} now={now} />)
    fireEvent.click(within(screen.getByRole('group', { name: 'Day' })).getByRole('button', { name: /Yesterday|Tue/ }))
    expect(screen.getByText('Old news')).toBeInTheDocument()
  })
})
