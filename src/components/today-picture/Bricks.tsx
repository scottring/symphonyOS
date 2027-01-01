/** One brick is ten minutes of screen time. */
const COLORS = ['#d8392b', '#f2b51d', '#2673c4', '#3b9a4a']
export const brickColor = (n: number) => COLORS[n % COLORS.length]

export function Bricks({ of, filled, from = 0, className = '' }: { of: number; filled: number; from?: number; className?: string }) {
  return <span className={`mt-bricks ${className}`} aria-hidden="true">
    {Array.from({ length: of }, (_, i) => <i key={i} className={i < filled ? 'is-in' : undefined} style={i < filled ? { ['--b' as string]: brickColor(from + i) } : undefined} />)}
  </span>
}
