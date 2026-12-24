import { createPortal } from 'react-dom'
import { Printer } from 'lucide-react'
import type { PackingRow } from '@/lib/packing/rows'
import './packing-print.css'

export function PackingPrint({ title, rows, owners, returned }: {
  title: string
  rows: PackingRow[]
  owners: string[]
  returned?: Record<string, string>
}) {
  if (!rows.length) return null
  return <>
    <button type="button" className="npPrint" onClick={() => window.print()}>
      <Printer size={18} aria-hidden /> Print all
    </button>
    {createPortal(<div className="packingPaper">
      <h1>{returned ? 'Repack for home · ' : ''}{title}</h1>
      <div className="paperGroups">
        {[...owners, ''].map(owner => {
          const items = rows.filter(row => row.who === owner)
          if (!items.length) return null
          return <section key={owner}>
            <h2>{owner || 'Shared'}</h2>
            {items.map(row => {
              const done = returned ? returned[row.id] === row.stored.text : row.completed
              return <div className="paperItem" key={row.id}><b>{done ? 'X' : ''}</b>{row.item}</div>
            })}
          </section>
        })}
      </div>
    </div>, document.body)}
  </>
}
