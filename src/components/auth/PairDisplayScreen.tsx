import { useEffect, useRef, useState } from 'react'
import { Delete, Monitor } from 'lucide-react'
import { claimPairingCode } from '@/lib/display/pairing'
import { pairKitchenWall } from '@/lib/display/pairKitchenWall'
import './pairDisplay.css'

type Props = { personId: string; onCancel: () => void; onSignInInstead?: never }
  | { personId?: never; onCancel?: never; onSignInInstead: () => void }

const rows = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']

export function PairDisplayScreen({ personId, onCancel, onSignInInstead }: Props) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)

  useEffect(() => {
    if (busy || (!code && !onCancel)) return
    const timer = window.setTimeout(() => { setCode(''); onCancel?.() }, 120000)
    return () => window.clearTimeout(timer)
  }, [code, busy, onCancel])

  const edit = (value: string) => {
    setError('')
    setCode(value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
  }
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting.current || code.length !== 6) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      const result = personId ? await pairKitchenWall(code, personId) : await claimPairingCode(code)
      if (result.ok) {
        window.location.replace(result.familyMemberId ? '/kid' : '/wall-v2')
        return
      }
      setError(result.error)
    } catch {
      setError('Could not connect. Please try again.')
    }
    setCode('')
    setBusy(false)
    submitting.current = false
  }

  return (
    <div className="display-pair sentry-block" onKeyDown={e => {
      if (e.key === 'Escape' && !busy) onCancel?.()
    }}>
      <form onSubmit={submit} aria-busy={busy}>
        <h1><Monitor aria-hidden="true" />Pair this display</h1>
        <p>On your phone, open Settings → General → Displays → Pair a display.</p>
        <p>{personId ? 'Use a kitchen wall code. Pairing replaces your sign-in in this browser.' : 'Enter the six characters below. The code lasts 10 minutes.'}</p>
        <div className="pair-entry">
          <label htmlFor="pairing-code">Pairing code</label>
          <input id="pairing-code" value={code} onChange={e => edit(e.target.value)}
            maxLength={6} autoComplete="off" autoFocus spellCheck={false} inputMode="none"
            disabled={busy} placeholder="······" />
          <button type="button" disabled={busy || !code} onClick={() => edit('')}>Clear</button>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="pair-keys" role="group" aria-label="On-screen keyboard">
          {rows.map((row, i) => (
            <div key={row}>
              {[...row].map(key => <button key={key} type="button" disabled={busy || code.length === 6}
                onClick={() => edit(code + key)}>{key}</button>)}
              {i === rows.length - 1 && <button type="button" aria-label="Backspace"
                disabled={busy || !code} onClick={() => edit(code.slice(0, -1))}><Delete aria-hidden="true" /></button>}
            </div>
          ))}
        </div>
        <div className="pair-actions">
          <button type="button" disabled={busy} onClick={onCancel ?? onSignInInstead}>
            {onCancel ? 'Cancel' : 'Not a display? Sign in instead'}
          </button>
          <button type="submit" disabled={busy || code.length !== 6}>
            {busy ? 'Pairing…' : 'Pair this display'}
          </button>
        </div>
      </form>
    </div>
  )
}
