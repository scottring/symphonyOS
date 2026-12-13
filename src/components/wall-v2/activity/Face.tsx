import type { FamilyMember } from '@/types/family'

/** A person: their colour and initial, the same everywhere on the wall. */
export function Face({ member, size = 'md' }: { member: Pick<FamilyMember, 'name' | 'initials' | 'color'> | undefined; size?: 'xs' | 'sm' | 'md' | 'lg' }) {
  if (!member) return null
  return (
    <span className={`kv-face is-${size}`} style={{ background: member.color || undefined }} aria-hidden="true">
      {(member.initials || member.name.slice(0, 1)).slice(0, 1)}
    </span>
  )
}
