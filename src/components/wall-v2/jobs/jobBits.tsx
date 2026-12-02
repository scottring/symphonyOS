// Small pieces the jobs screens share: a kid's face in the jobs' style, and
// the light tint of their colour a kid's panel sits on.
import type { CSSProperties } from 'react'
import type { FamilyMember } from '@/types/family'

/** A kid's colour mixed light, for their panel (the stored colour, so the
 *  same kid is the same colour everywhere on the wall). */
export function kidTint(member: Pick<FamilyMember, 'color'>, amount = 22): CSSProperties {
  return { background: `color-mix(in srgb, ${member.color || '#9aa5a1'} ${amount}%, #fffdf9)` }
}

export function KidFace({ member }: { member: Pick<FamilyMember, 'name' | 'initials' | 'color'> }) {
  return (
    <span className="kj-face" style={{ background: member.color || undefined }} aria-hidden="true">
      {(member.initials || member.name).slice(0, 1)}
    </span>
  )
}
