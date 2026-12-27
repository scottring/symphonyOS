import { useState } from 'react'
import { Copy } from 'lucide-react'
import { Sheet } from './Sheet'
import { dayLabel, orderedStops, type Trip } from './itinerary'

export function CopyDay({ trip, date }: { trip: Trip; date: string }) {
  const [preview, setPreview] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  function open() {
    setMessage('')
    setPreview([dayLabel(date), ...orderedStops(trip, date).map(s =>
      (s.time || 'Flexible') + ' · ' + s.title
    )].join('\n'))
  }
  async function copy() {
    if (preview === null) return
    try {
      await navigator.clipboard.writeText(preview)
      setMessage('Copied. Paste into a message to share this snapshot.')
    } catch {
      setMessage('Select the text above and copy it manually.')
    }
  }
  return <>
    <button className="sc-cta" type="button" onClick={open}><Copy size={16} /> Copy day</button>
    {preview !== null && <Sheet title="Copy this day" close={() => setPreview(null)}>
      <div className="sentry-block">
        <p>Check the times and titles for private details. Edits here only change this copy.</p>
        <textarea aria-label="Text to copy" rows={8} style={{ width: '100%' }} value={preview}
          onChange={e => { setPreview(e.target.value); setMessage('') }} />
        <button className="sc-cta" type="button" onClick={copy} disabled={!preview.trim()}>Copy text</button>
        <p role="status">{message || 'Nothing is sent. Later changes won’t update this copy.'}</p>
      </div>
    </Sheet>}
  </>
}
