// The kitchen wall's Home, today first (Scott, 2026-11-17 — "make the kiosk
// view more like the home page", "no scrolling", "leave out the less useful
// info, like the stats boxes", "everything that DOES show should be
// clickable", and "it focuses on tomorrow mostly, when we need information
// for today"; mockup https://claude.ai/artifact/6WSePRy93axkNpiRuBXCZQ).
//
// Home's paper cards on the wall's ground:
//
//   banner   the one thing that leads: out the door, the next appointment,
//            dinner at dinner time, tomorrow's first thing after bedtime
//   Today    the day as a ribbon with a now line, all-day chips (specials,
//            the bag), the rows still to come, and the untimed things
//   side     dinner, what we wait for (and who waits on us), school;
//            tomorrow only as one small card, from dinner on
//
// Tomorrow leads only after bedtime, until midnight (wallHome). Nothing
// scrolls: each list shows what fits and says how many more. Every row,
// chip and card opens something. Presentation only: the Shell owns data
// and writes.
import { wallHome } from '@/lib/wall/activity/wallBoard'
import type { KioskHomeV1Props } from './kioskHomeTypes'
import { WallPicture } from './WallPicture'
import { TownHome } from '../town/TownHome'








// ─── The kids' jobs on Home (spec 2026-12-02 §4): guidance, not tracking ───











// ─── Today: the ribbon, the chips, the rows ─────────────────────────────







// ─── The side cards ─────────────────────────────────────────────────────







// ─── The screen ─────────────────────────────────────────────────────────



export function KioskWallHome(p: KioskHomeV1Props) {
  const night = wallHome(p.pick, p.now) === 'night'
  // The canvas draws the sky and the sun's path, and lays More or the
  // conversation over the right side; Home is the same picture throughout.
  return p.town ? <TownHome p={p} night={night} /> : <WallPicture p={p} night={night} />
}
