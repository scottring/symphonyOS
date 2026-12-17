import { lazy, type ComponentType } from 'react'

// Guards against an infinite reload loop: if a fresh load still fails after
// a reload, we let the error surface instead of reloading forever.
const RELOAD_FLAG = 'symphony:chunk-reload'

/**
 * True when an error looks like a failed dynamic import of a code-split
 * chunk. The common case in production: a redeploy purges the previous
 * deploy's hashed chunks, the SPA host serves index.html (text/html) for
 * the now-missing chunk, and the browser refuses to execute HTML as a
 * module. We treat that as "stale deploy → reload to get fresh hashes".
 */
export function isChunkLoadError(err: unknown): boolean {
  const msg =
    err instanceof Error ? `${err.name}: ${err.message}` : String(err)
  return /Loading chunk|Loading CSS chunk|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|expected a JavaScript-or-Wasm module|'text\/html'|MIME type/i.test(
    msg
  )
}

interface RetryDeps {
  reload: () => void
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
}

const defaultDeps = (): RetryDeps => ({
  reload: () => window.location.reload(),
  storage: window.sessionStorage,
})

/**
 * Wraps a dynamic-import factory so a stale-chunk failure triggers a
 * one-time full page reload (fetching the fresh index.html + new chunk
 * hashes) instead of bubbling to the error boundary. Exported separately
 * from `lazyWithRetry` so it can be unit-tested without React.
 */
export function createRetryingImport<T>(
  factory: () => Promise<T>,
  deps: RetryDeps = defaultDeps()
): () => Promise<T> {
  return async () => {
    try {
      const mod = await factory()
      // Successful load — clear the guard so a *future* deploy can
      // reload again.
      deps.storage.removeItem(RELOAD_FLAG)
      return mod
    } catch (err) {
      // A stale chunk fails in two shapes: (1) the import REJECTS with a
      // recognizable load/MIME message, or (2) the host serves index.html
      // (text/html) for the missing hashed chunk, the import RESOLVES empty,
      // and the factory's `m.SomeExport` throws a TypeError ("Cannot read
      // properties of undefined", Safari's "undefined is not an object", etc.).
      // The factory only ever does `import().then(m => ({ default: m.X }))`, so
      // any TypeError caught here means the module came back empty — recover it.
      const isStaleChunk = isChunkLoadError(err) || err instanceof TypeError
      if (
        isStaleChunk &&
        deps.storage.getItem(RELOAD_FLAG) !== '1'
      ) {
        deps.storage.setItem(RELOAD_FLAG, '1')
        deps.reload()
        // Never resolve: keep the Suspense fallback up while the page
        // reloads, avoiding a flash of the error UI.
        return new Promise<T>(() => {})
      }
      throw err
    }
  }
}

/**
 * Drop-in replacement for React.lazy that survives post-deploy stale
 * chunks. Use exactly like `lazy(() => import('./X').then(...))`.
 */
// Mirrors React.lazy's own signature (ComponentType<any>) so components
// with specific required props stay assignable — a stricter constraint
// like ComponentType<unknown> rejects them at the call site.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(createRetryingImport(factory))
}

/** What to fetch once the first page is up, registered by lazyPrefetched. */
const fetchLater: (() => Promise<unknown>)[] = []

/**
 * lazyWithRetry for parts people reach in one tap (an open task, the week):
 * left out of the first load, then fetched by prefetchLazyParts once the page
 * is up. A part that has already arrived draws in the same frame as its
 * parent, as if it had never been split out — React.lazy alone would show an
 * empty frame first, even for a module that is already here.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPrefetched<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  let arrived: { default: T } | undefined
  fetchLater.push(() => factory().then((mod) => { arrived = mod }))
  const load = createRetryingImport(factory)
  return lazy(() => {
    if (!arrived) return load()
    const mod = arrived
    // React reads a thenable that answers at once without suspending.
    return { then: (done: (m: { default: T }) => void) => done(mod) } as unknown as Promise<{ default: T }>
  })
}

/** Fetch every lazyPrefetched part, when the browser has nothing better to do. */
export function prefetchLazyParts() {
  const start = () => {
    // A failure here is quiet: opening the part tries again.
    for (const fetchPart of fetchLater.splice(0)) fetchPart().catch(() => {})
  }
  if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 3000 })
  else setTimeout(start, 1000)
}
