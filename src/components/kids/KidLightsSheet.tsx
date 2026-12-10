// A kid's own room lights, on their tablet (Scott, 2026-12-10): on and off,
// how bright, and what colour, with big buttons a kid can hit from the bed.
// Only the lights a grown-up gave this tablet are here; the kitchen wall
// carries each tap out through Home Assistant (useKidRoomLights).
//
// Presentational: the route passes the lights and what a tap does.

import { Lightbulb, LightbulbOff } from 'lucide-react'
import { useState } from 'react'
import { BRIGHTNESS_STEPS, COLOR_SWATCH, LIGHT_COLORS, nearestColor, nearestStep, type LightColor } from '@/lib/wall/lights/kidLights'
import type { KidRoomLights } from '@/hooks/useKidRoomLights'

const rgbCss = ([r, g, b]: [number, number, number]) => `rgb(${r}, ${g}, ${b})`

export function KidLightsSheet({ room, onClose }: { room: KidRoomLights; onClose: () => void }) {
  // The colour a kid just picked, shown picked until the bulb reports it.
  const [picked, setPicked] = useState<Record<string, LightColor>>({})
  return (
    <div className="kk-overlay" role="dialog" aria-label="My lights" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="kk-card kk-lights">
        <h2>My lights</h2>
        {room.quiet && <p className="kk-lights-quiet" role="status">The lights aren’t answering right now. A grown-up can check the kitchen screen.</p>}
        {room.lights.map((l) => {
          const off = !l.on
          const step = nearestStep(l.brightness)
          const colour = picked[l.id] ?? nearestColor(l.rgb)
          const choices = LIGHT_COLORS.filter((c) => (COLOR_SWATCH[c].kelvin ? l.whites : l.colors))
          const gone = l.unavailable || room.quiet
          return (
            <section key={l.id} className={`kk-light${l.on ? ' is-on' : ''}`} aria-label={l.name}>
              <button type="button" className="kk-light-switch" aria-pressed={l.on} disabled={gone}
                style={l.on && l.rgb ? { ['--bulb' as string]: rgbCss(l.rgb) } : undefined}
                onClick={() => room.change(l.id, { on: off })}>
                {l.on ? <Lightbulb aria-hidden="true" /> : <LightbulbOff aria-hidden="true" />}
                <span><b>{l.name}</b><small>{l.unavailable ? 'Not reachable' : l.on ? 'On · tap for off' : 'Off · tap for on'}</small></span>
              </button>
              {l.dims && (
                <div className="kk-chips" role="group" aria-label="How bright">
                  {BRIGHTNESS_STEPS.map((s) => (
                    <button key={s.pct} type="button" className="kk-btn" disabled={gone} aria-pressed={l.on && step === s.pct}
                      onClick={() => room.change(l.id, { on: true, brightness: s.pct })}>{s.label}</button>
                  ))}
                </div>
              )}
              {choices.length > 0 && (
                <div className="kk-swatches" role="group" aria-label="Colour">
                  {choices.map((c) => (
                    <button key={c} type="button" className="kk-swatch" disabled={gone} aria-pressed={l.on && colour === c}
                      aria-label={COLOR_SWATCH[c].label} title={COLOR_SWATCH[c].label}
                      style={{ background: rgbCss(COLOR_SWATCH[c].rgb) }}
                      onClick={() => { setPicked((p) => ({ ...p, [l.id]: c })); room.change(l.id, { on: true, brightness: l.brightness, color: c }) }} />
                  ))}
                </div>
              )}
            </section>
          )
        })}
        <button type="button" className="kk-btn kk-close" onClick={onClose}>Done</button>
      </div>
    </div>
  )
}
