import { useState, type ReactNode } from 'react'
import { roomFor, roomCrop } from '@/lib/today/roomPicture'

/** The room of the town this belongs to, across the top of the details, with
 *  the way out and the rest of its menu on it (Scott approved 2027-01-01). */
function RoomStrip({ room, onClose, menu }: { room: string; onClose: () => void; menu?: ReactNode }) {
  const c = roomCrop(room)
  return (
    <div className="dt-pic">
      <div className="dt-pic-art" aria-hidden="true">
        <img src={c.src} alt="" draggable={false} style={{ width: `${100 / Math.max(c.w, 0.34)}%`, transform: `translate(-${c.cx * 100}%, -${c.cy * 100}%)` }} />
      </div>
      <button type="button" className="dt-close" onClick={onClose} aria-label="Close details"><span className="dt-close-wide">Close</span><span className="dt-close-phone">‹ Back</span></button>
      {menu}
    </div>
  )
}

interface PanelHeaderProps {
  /** What kind of thing this is — "Task", "Event", "Routine" — said above the
   *  title, so every panel opens by naming what you're looking at. */
  kind?: string
  title: string
  onTitleChange: (next: string) => void
  onClose: () => void
  /** What the picture goes by, when the title alone isn't enough. */
  about?: Partial<Parameters<typeof roomFor>[0]>
  /** The ••• menu, on the picture. */
  menu?: ReactNode
  /** One quiet line under the title: where it came from. */
  source?: ReactNode
}

export function PanelHeader({ kind, title, onTitleChange, onClose, about, menu, source }: PanelHeaderProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(title)

  function commit() {
    setEditing(false)
    if (draft.trim() && draft !== title) onTitleChange(draft.trim())
  }

  return (
    <div>
      <RoomStrip room={roomFor({ title, context: null, type: kind === 'Event' ? 'event' : kind === 'Routine' ? 'routine' : 'task', ...about } as Parameters<typeof roomFor>[0])} onClose={onClose} menu={menu} />
      {kind && kind !== 'Task' && <p className="dt-kind">{kind}</p>}
      {editing ? (
        <textarea
          autoFocus
          aria-label="Title"
          value={draft}
          rows={2}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
            // Escape cancels the edit; consumed so the panel itself stays open.
            if (e.key === 'Escape') { e.preventDefault(); setDraft(title); setEditing(false) }
          }}
          className="dt-title is-editing"
        />
      ) : (
        <button type="button" onClick={() => { setDraft(title); setEditing(true) }} className="dt-title">{title}</button>
      )}
      {source && <p className="dt-source">{source}</p>}
    </div>
  )
}
