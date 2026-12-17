/** The connected workspace is the normal navigation destination. */
export function connectedDestination(destination: string, _currentSearch: string): string {
  const [path, query = ''] = destination.split('?')
  const params = new URLSearchParams(query)
  if (path === '/week' || path === '/today') params.set('view', 'alongside')
  else params.set('workspace', '1')
  return `${path}?${params}`
}

/** Upgrade old planning bookmarks without losing dates, selections or hash links. */
export function defaultPlanningDestination(path: string, search: string): string | null {
  if (path !== '/today' && path !== '/week') return null
  const params = new URLSearchParams(search)
  if (params.get('view') === 'alongside') return null
  params.set('view', 'alongside')
  return `${path}?${params}`
}
