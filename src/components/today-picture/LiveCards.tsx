import type { ReactNode } from 'react'
import type { LiveCard } from '@/lib/today/liveDay'
import { roomCrop } from '@/lib/today/roomPicture'
import { formatTimeLong } from '@/lib/timeUtils'

export function Picture({ room }: { room: string }) {
  const c = roomCrop(room)
  return <span className="ld-pic" aria-hidden="true">
    <img src={c.src} alt="" style={{ ['--w' as string]: `${100 / c.w}%`, transform: `translate(-${c.cx * 100}%, -${c.cy * 100}%)` }} />
  </span>
}

export function Card({ card, actions, onSelect }: { card: LiveCard; actions?: ReactNode; onSelect: (id: string) => void }) {
  const words = <>
      <span className="ld-title">{card.title}</span>
      {card.detail && <span className="ld-detail">{card.detail}</span>}
      {card.tag && <span className="ld-tag">{card.tag}</span>}
  </>
  const cls = `ld-card${card.small ? ' is-small' : ''}`
  return <li data-key={card.key} className={`ld-row${card.kid ? ' is-kid' : ''}${card.tone ? ` is-${card.tone}` : ''}${card.done ? ' is-done' : ''}`}>
    <span className="ld-time">{formatTimeLong(card.start)}</span>
    <div className={cls}>
      {!card.small && <Picture room={card.room} />}
      <div className="ld-text">
        {card.itemId
          ? <button type="button" className="ld-open" onClick={() => onSelect(card.itemId!)}>{words}</button>
          : words}
        {actions}
      </div>
    </div>
  </li>
}
