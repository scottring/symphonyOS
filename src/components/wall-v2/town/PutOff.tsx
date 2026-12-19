// At night, what's left can be put off in one go so the lights really go
// out (Scott, 2026-12-18: "I'm obviously not going to get that done
// tonight"). The first tap asks, the second moves them. It stands under the
// to-dos, wherever they are (the House's To do, since 2026-12-19).
import { useEffect, useState } from 'react'
import { Moon } from 'lucide-react'
import { taskIds } from '@/lib/wall/activity/overview'

export function PutOff({ rows, onPush }: { rows: { ids: string[] }[]; onPush: (id: string) => void }) {
  const [sure, setSure] = useState(false)
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 5000); return () => clearTimeout(t) }, [sure])
  if (!rows.length) return null
  const n = rows.length
  const words = n === 1 ? 'it' : `all ${n}`
  return (
    <button type="button" className={`th-putoff${sure ? ' is-sure' : ''}`}
      onClick={() => { if (!sure) { setSure(true); return } setSure(false); rows.forEach((r) => taskIds(r).forEach((id) => onPush(id))) }}>
      <Moon aria-hidden="true" />{sure ? `Tap again to move ${words} to tomorrow` : `Not tonight: move ${words} to tomorrow`}
    </button>
  )
}
