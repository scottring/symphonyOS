// src/components/wall-v2/types.ts
//
// Shared types for the WallV2 surface. These are intentionally view-shaped
// (already formatted, color-coded, presentation-ready) so the static mock
// and the real-data wiring in WallV2Shell can share the exact same render path.

import type { LucideIcon } from 'lucide-react';
import type { TaskLink } from '@/types/task';

/** A pastel color preset used to tint icon chips and avatars. */
export type WallV2Tint =
  | 'sage'
  | 'sky'
  | 'lavender'
  | 'peach'
  | 'honey'
  | 'rose'
  | 'sand'
  | 'mint';

/** Avatar bubble shown next to family-shared timeline items. */
export interface WallV2MemberBubble {
  id: string;
  initials: string;
  /** Tailwind-style background hue token from our pastel set. */
  tint: WallV2Tint;
}

/** A small chip next to a timeline event (streak count, owner badge, etc.). */
export interface WallV2EventChip {
  icon?: LucideIcon;
  label: string;
  tint?: WallV2Tint;
}

/** A single event card inside a timeline section. */
export interface WallV2TimelineEvent {
  id: string;
  icon: LucideIcon;
  tint: WallV2Tint;
  title: string;
  /** First subtitle line (category / location / route). */
  subtitle?: string;
  /** Trailing meta on the same line as subtitle ("60 min", "~20 min"). */
  meta?: string;
  /** Smaller third line (e.g. "Serves 4 · Medium prep"). */
  detail?: string;
  members?: WallV2MemberBubble[];
  chips?: WallV2EventChip[];
  /** Soft tinted background for highlighted rows (e.g. family dinner). */
  highlight?: WallV2Tint;
  /** Truthy when the card should render a recipe-viewer chevron. */
  recipeUrl?: string | null;
  /** Completion state (drives the touch checkbox on the wall). */
  completed?: boolean;
  /** Informational-only: no prep/handoff expected — dims the card, hides the
   *  touch checkbox, and shows a "Free" chip instead. */
  free?: boolean;
  /** Formatted clock time ("2:00 PM") for the Schedule band's left gutter. Only set by adaptScheduleBand. */
  time?: string;
  /** Source item type, so the wall action sheet can pick the right entity/actions. */
  kind?: 'task' | 'event' | 'routine';
  // ─── Rich context surfaced in the tap action sheet ───
  // Symphony's whole point: links/phone/notes attach during planning and
  // surface at execution. The wall tap sheet renders whichever of these exist.
  /** Tap-to-call number (vendor, doctor, school, coach). */
  phoneNumber?: string;
  /** Human-readable address / place name. */
  location?: string;
  /** Google Place ID for a precise Maps link. */
  locationPlaceId?: string;
  /** Free-text notes (measurements, instructions, decisions). */
  notes?: string;
  /** Attached links (reservations, docs, product pages). */
  links?: TaskLink[];
  /** Video-meeting join URL (Google Meet / Zoom). */
  meetingUrl?: string;
}

/** A labeled grouping of events — All-day / Morning / Afternoon / Evening / Night. */
export interface WallV2TimelineSection {
  id: 'overdue' | 'allday' | 'anytime' | 'earlyMorning' | 'morning' | 'afternoon' | 'evening' | 'night';
  label: string;
  icon: LucideIcon;
  tint: WallV2Tint;
  events: WallV2TimelineEvent[];
}

/** Weather-card payload (right column + hero). */
export interface WallV2WeatherData {
  temp: number;
  high: number;
  low: number;
  condition: string;
  rainChance: number;
  /** Optional natural-language line ("Sunny all day. Nice evening."). */
  sentence?: string;
  icon: LucideIcon;
}

/** The wall dock's actions (Add a task, Discuss, Lists, Phone, Utilities). */
export type WallDockActionId = 'task' | 'discuss' | 'list' | 'phone' | 'utilities';
