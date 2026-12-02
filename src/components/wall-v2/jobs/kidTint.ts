import type { CSSProperties } from 'react'
import type { FamilyMember } from '@/types/family'

/** A kid's colour mixed light, for their panel (the stored colour, so the
 *  same kid is the same colour everywhere on the wall). */
export function kidTint(member: Pick<FamilyMember, 'color'>, amount = 22): CSSProperties {
  return { background: `color-mix(in srgb, ${member.color || '#9aa5a1'} ${amount}%, #fffdf9)` }
}
