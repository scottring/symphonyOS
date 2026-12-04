// The house's lights on the wall (Scott, 2026-12-04): a big tile per bulb
// that Apple Home shares with Home Assistant, a tap to switch it; the scenes
// Home Assistant knows as one-tap buttons; all off. Readable from across the
// kitchen, every target well over the wall's 88 design px.
//
// Presentation only: useHomeLights (the Shell's) talks to Home Assistant.

import { Lightbulb, LightbulbOff, Power, Sparkles } from 'lucide-react'
import type { HomeLights } from '@/hooks/useHomeLights'

export function LightsStage({ home }: { home: HomeLights }) {
  if (home.status === 'signed-out') {
    return (
      <section className="kl kl-quiet" aria-label="Lights">
        <Lightbulb className="kl-quiet-icon" aria-hidden="true" />
        <h2>Connect the wall to the lights</h2>
        <p>One tap. Home Assistant on this wall lets it in, and only from here.</p>
        <button type="button" className="kl-connect" onClick={home.connect}>Connect</button>
      </section>
    )
  }
  if (home.status !== 'ready') {
    return (
      <section className="kl kl-quiet" aria-label="Lights">
        <LightbulbOff className="kl-quiet-icon" aria-hidden="true" />
        <h2>The lights aren’t answering</h2>
        <p>Home Assistant on the wall is restarting or off. Apple Home still works.</p>
      </section>
    )
  }
  const anyOn = home.lights.some((l) => l.on)
  return (
    <section className="kl" aria-label="Lights">
      {(home.scenes.length > 0 || anyOn) && (
        <div className="kl-bar">
          {home.scenes.map((s) => (
            <button key={s.id} type="button" className="kl-scene" onClick={() => void home.runScene(s.id)}><Sparkles aria-hidden="true" />{s.name}</button>
          ))}
          {anyOn && <button type="button" className="kl-scene is-off" onClick={() => void home.allOff()}><Power aria-hidden="true" />All off</button>}
        </div>
      )}
      {home.lights.length === 0
        ? <p className="kl-empty">No lights yet. Share a bulb from Apple Home with Home Assistant and it appears here.</p>
        : (
          <ul className="kl-grid">
            {home.lights.map((l) => (
              <li key={l.id}>
                <button type="button" className={`kl-tile${l.on ? ' is-on' : ''}${l.unavailable ? ' is-gone' : ''}`}
                  aria-pressed={l.on} disabled={l.unavailable} onClick={() => void home.toggle(l.id)}
                  aria-label={`${l.name}: ${l.unavailable ? 'not reachable' : l.on ? 'on' : 'off'}`}>
                  {l.on ? <Lightbulb className="kl-bulb" aria-hidden="true" /> : <LightbulbOff className="kl-bulb" aria-hidden="true" />}
                  <span className="kl-name">{l.name}</span>
                  <span className="kl-state">{l.unavailable ? 'Not reachable' : l.on ? (l.brightness != null && l.brightness < 100 ? `On · ${l.brightness}%` : 'On') : 'Off'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}
