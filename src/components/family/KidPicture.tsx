import type { CSSProperties } from 'react'
import { roomFrame } from '@/lib/kids/kidPicture'

/** One room of the painted town, filling whatever frame it is put in. */
export function KidPicture({ room, className = '' }: { room: string; className?: string }) {
  const f = roomFrame(room)
  return <span className={`kd-pic ${className}`} aria-hidden="true">
    <img src={f.src} alt="" style={{ '--w': f.w, '--h': f.h, transform: `translate(${-f.cx * 100}%, ${-f.cy * 100}%)` } as CSSProperties} />
  </span>
}
