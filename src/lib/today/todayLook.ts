/**
 * Which Today this device shows (illustrated Today, Scott approved
 * 2026-12-04): the picture, a display whose changes go through Claude — the
 * default — or the classic editing journal, kept one switch away while the
 * picture settles in. Stored on this device only.
 */
const KEY = 'symphony-today-look'

export type TodayLook = 'picture' | 'classic'

export function readTodayLook(): TodayLook {
  try {
    return localStorage.getItem(KEY) === 'classic' ? 'classic' : 'picture'
  } catch {
    return 'picture'
  }
}

export function writeTodayLook(look: TodayLook) {
  try {
    if (look === 'classic') localStorage.setItem(KEY, 'classic')
    else localStorage.removeItem(KEY)
  } catch { /* private mode: the default stands */ }
}

/** The pages that are pictures (Today 2026-12-04; Week, Month, Season and
 *  Year the same day: "overhaul … commensurate with the today page"). One
 *  switch for all of them. */
export const PICTURE_PATHS = ['/today', '/week', '/month', '/season', '/year']

/** The shell's own chrome steps back on a picture page. */
export function isPicturePage(pathname: string): boolean {
  return PICTURE_PATHS.includes(pathname) && readTodayLook() === 'picture'
}

/** @deprecated The picture is no longer Today's alone: use isPicturePage. */
export function isPictureToday(pathname: string): boolean {
  return pathname === '/today' && readTodayLook() === 'picture'
}
