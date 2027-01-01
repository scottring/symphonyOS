/** The pages that draw their own sky and heading, so the shell's steps back.
 *  There is one look (Scott, 2027-01-01): no saved setting changes it. */
export const PICTURE_PATHS = ['/today', '/week', '/later']

export function isPicturePage(pathname: string): boolean {
  return PICTURE_PATHS.includes(pathname)
}
