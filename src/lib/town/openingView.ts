// Match the native Duo layout at launch. Never redirect an open page or
// replace the user's choice on resize, rotation, or keyboard changes.
export function openingView(width: number, height: number) {
  return width >= 600 && height >= 520 ? '/campus' : '/today'
}
