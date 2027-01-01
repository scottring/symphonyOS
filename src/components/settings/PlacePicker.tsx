// Settings → Appearance: pick your place. Five previews of each place's sky
// and landscape in the chosen lighting; tapping one applies instantly
// (scenery + accent re-tint, no reload) and syncs to your profile so it
// follows you across devices. Show scenery and Lighting are device-local.
//
// Compact (a month's Fresh start, guided planning): the places alone, with no
// heading or display options, and `onPick` told of each place tapped.
import { PLACES, type PlaceId } from '@/config/places'
import { usePlace } from '@/hooks/usePlace'
import { backgroundArt } from '@/components/place/panoramas'
import { nextAutomaticChange, useSceneryPreferences, type SceneryLightingChoice, type SceneryScene } from '@/hooks/useSceneryPreferences'
import { SectionHeading } from '@/components/layout/SectionHeading'
import { readTodayLook } from '@/lib/today/todayLook'

const LIGHTING_LABEL = { 'daytime': 'Daytime', 'dusk-dawn': 'Dusk / Dawn', 'nighttime': 'Nighttime' } as const

export function PlacePicker({ compact = false, onPick }: {
  compact?: boolean
  /** Told of each place tapped, after it is applied. */
  onPick?: (place: PlaceId) => void
} = {}) {
  const { place, setPlace } = usePlace()
  const { showScenery, setShowScenery, sceneryLighting, lightingChoice, setSceneryLighting, sceneryBackground, sceneryScene, setSceneryScene } = useSceneryPreferences()
  const next = lightingChoice === 'auto' ? nextAutomaticChange() : null

  const grid = (
    <div className="place-theme-grid">
      {PLACES.map((p) => {
        const active = p.id === place
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => { setPlace(p.id); onPick?.(p.id) }}
            aria-pressed={active}
            className={`
              relative p-3 rounded-2xl border-2 text-left transition-all
              ${active
                ? 'border-primary-500 bg-primary-50 shadow-md'
                : 'border-neutral-200 bg-white hover:border-neutral-300 hover:shadow-sm'}
            `}
          >
            {/* The place's own sky in the chosen light, over the chosen
                background — the same artwork and hue the page wears. */}
            <span className="place-theme-preview" data-sky-place={p.id} data-scenery-lighting={sceneryLighting} aria-hidden="true">
              <img src={backgroundArt(sceneryBackground).src} alt="" loading="lazy" />
            </span>
            <div className="flex items-center gap-1.5">
              {/* The colour this place gives the app. */}
              <span className="shrink-0 w-3 h-3 rounded-full" style={{ background: p.swatch }} aria-hidden="true" />
              <span className="text-sm font-semibold text-neutral-800 leading-tight">{p.name}</span>
            </div>
            <p className="text-xs text-neutral-500 mt-0.5 leading-snug">{p.tagline}</p>
          </button>
        )
      })}
    </div>
  )
  if (compact) return <div className="place-picker-compact">{grid}</div>

  // One look (2027-01-01): every page stands on the same park, so the older
  // landscapes, their lighting and where they stand have nothing left to set.
  if (readTodayLook() === 'picture') return (
    <section>
      <SectionHeading>Look</SectionHeading>
      <div className="place-display-options">
        <label className="place-scenery-setting">
          <input type="checkbox" checked={showScenery} onChange={e => setShowScenery(e.target.checked)} />
          <span><strong>Show the park</strong><small>Turn off for plain dark blue behind the headings. Saved on this device.</small></span>
        </label>
      </div>
      <p className="text-sm text-neutral-500 mb-4">Accent colour, for buttons and links. It follows you across devices.</p>
      <div className="flex flex-wrap gap-2">
        {PLACES.map((p) => (
          <button key={p.id} type="button" aria-pressed={p.id === place} onClick={() => setPlace(p.id)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[15px] font-medium ${p.id === place ? 'border-neutral-900 bg-white text-neutral-950' : 'border-neutral-300 text-neutral-700 hover:bg-white'}`}>
            <span className="h-4 w-4 shrink-0 rounded-full" style={{ background: p.swatch }} aria-hidden="true" />{p.name}
          </button>
        ))}
      </div>
    </section>
  )

  return (
    <section>
      <SectionHeading>Your place</SectionHeading>
      <p className="text-sm text-neutral-500 mb-6">
        Your place is Symphony's theme: its scenery and sky, and the accent colour on
        selected tabs, buttons and links. It applies instantly and follows you
        across devices.
      </p>

      <div className="place-display-options">
        <label className="place-scenery-setting">
          <input type="checkbox" checked={showScenery} onChange={e => setShowScenery(e.target.checked)} />
          <span><strong>Show scenery</strong><small>Turn off for more content space. Your theme colours stay.</small></span>
        </label>
        <div className="flex flex-wrap items-center gap-4">
        {/* Faint behind the page (the default), or the full scene in front at
            the foot of the window. */}
        <label className="place-art-setting">Scene
          <select value={sceneryScene} onChange={e => setSceneryScene(e.target.value as SceneryScene)}>
            <option value="faint">Faint, behind the page</option>
            <option value="full">Full, at the foot of the page</option>
          </select>
        </label>
        <label className="place-art-setting">Lighting
          <select value={lightingChoice} onChange={e => setSceneryLighting(e.target.value as SceneryLightingChoice)}>
            <option value="auto">Automatic</option>
            <option value="daytime">Daytime</option>
            <option value="dusk-dawn">Dusk / Dawn</option>
            <option value="nighttime">Nighttime</option>
          </select>
        </label>
        </div>
      </div>
      <p className="text-xs text-neutral-500 mb-4">
        {lightingChoice === 'auto' && (
          <>Automatic follows sunrise and sunset: now {LIGHTING_LABEL[sceneryLighting]}
            {next ? `, changing at ${new Date(next).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}. </>
        )}
        Scenery visibility, scene, background and lighting are saved on this device; choose the background from the mountain at the foot of the page. Short windows always get the faint scene.
      </p>
      {grid}
    </section>
  )
}
