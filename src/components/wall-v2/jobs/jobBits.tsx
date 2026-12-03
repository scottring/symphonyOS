// Small pieces the jobs screens share: a kid's face in the jobs' style, and
// the light tint of their colour a kid's panel sits on.
import type { FamilyMember } from '@/types/family'

export function KidFace({ member }: { member: Pick<FamilyMember, 'name' | 'initials' | 'color'> }) {
  return (
    <span className="kj-face" style={{ background: member.color || undefined }} aria-hidden="true">
      {(member.initials || member.name).slice(0, 1)}
    </span>
  )
}
