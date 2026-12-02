import { loadConfig } from './config.ts'
import { MessageBuffer } from './buffer.ts'
import { HighWaterStore } from './highWater.ts'
import { loadWatchlist, registerDiscovered } from './watchlist.ts'
import { attachReceiver, makeReceiveOnlySocket, setAsideUnlinkedAuth, superviseSocket } from './whatsapp/adapter.ts'
import { dueNow, flushAll, flushSlot } from './scheduler.ts'
import { recordHealth, touchHealth } from './health.ts'
import { storeMessages } from './store.ts'
import { createClient } from '@supabase/supabase-js'
import { makeClassDojoClient } from './classdojo/client.ts'
import { toConnectorMessages, discoverTargets } from './classdojo/map.ts'
import { SessionStore, OtcRequiredError } from './classdojo/session.ts'
import { join } from 'node:path'
import type { WatchedSource } from './types.ts'

const TICK_MS = 5 * 60 * 1000

async function main(): Promise<void> {
  const config = loadConfig(process.env)
  // On the volume, so a restart keeps what was collected since the last run.
  const buffer = new MessageBuffer(join(config.stateDir, 'buffer.json'))
  buffer.load()
  const highWater = new HighWaterStore(join(config.stateDir, 'high-water.json'))
  await highWater.load()
  // A stored ClassDojo session survives restarts, so the one-time-code dance
  // stays one-time.
  const dojoSession = new SessionStore(join(config.stateDir, 'classdojo-session.json'))
  await dojoSession.load()
  // A cookie supplied by secret wins over a stored one: it is how a human
  // hands over a fresh session after the old one expires.
  if (config.classdojoCookie && config.classdojoCookie !== dojoSession.get()) {
    await dojoSession.set(config.classdojoCookie)
    console.log('classdojo: seeded session from CLASSDOJO_COOKIE')
  }

  let sources: WatchedSource[] = await loadWatchlist(config)
  console.log(`watching ${sources.length} source(s): ${sources.map((s) => s.sourceLabel).join(', ') || 'none'}`)
  console.log(`digest at local hour(s) ${config.flushHoursLocal.join(',')} → ${config.digestTo.join(', ') || 'the sending account'}`)

  // WhatsApp reconnects in place; a dropped link never takes the process,
  // and with it the ClassDojo half and the 5pm email, down (see superviseSocket).
  await superviseSocket({
    connect: () => makeReceiveOnlySocket(config.stateDir),
    onSocket: (sock) => attachReceiver(sock, { buffer, sources: () => sources, since: (key) => highWater.get(key) }),
    // The pairing code goes to Settings → School feeds, where it can be
    // scanned; the Fly log copy stays as the fallback.
    onQr: (qr) => { void touchHealth(config, 'whatsapp', { pair_qr: qr, pair_qr_at: qr ? new Date().toISOString() : null }) },
    onUp: () => { void recordHealth(config, 'whatsapp', { ok: true }) },
    onDown: ({ unlinked, status }) => {
      void recordHealth(config, 'whatsapp', {
        ok: false,
        error: unlinked ? 'device unlinked — scan the QR in fly logs' : `connection closed (${status}) — reconnecting`,
      })
    },
    onUnlinked: () => setAsideUnlinkedAuth(config.stateDir),
  })
  await recordHealth(config, 'whatsapp', { ok: true })

  // Alive: school-feed-check mails the household when this goes stale.
  const beat = () => { void touchHealth(config, 'whatsapp', { heartbeat_at: new Date().toISOString() }) }
  beat()

  // The household the messages are stored under. Looked up once; a failed
  // lookup is retried on the next tick rather than stopping the worker.
  let householdId: string | null = null
  const findHousehold = async (): Promise<string | null> => {
    if (householdId) return householdId
    const { data, error } = await createClient(config.supabaseUrl, config.serviceRoleKey)
      .from('household_members').select('household_id').eq('user_id', config.userId).eq('status', 'active').limit(1)
    if (error) console.error('store: household lookup failed:', error)
    householdId = (data?.[0] as { household_id?: string } | undefined)?.household_id ?? null
    return householdId
  }
  // Every message goes into Symphony as it is collected, for the laptop's
  // school digest (spec 2026-12-02). Keys this process already stored.
  const stored = new Set<string>()
  const store = async (): Promise<boolean> => {
    const hid = await findHousehold()
    if (!hid) return false
    const r = await storeMessages({ buffer, sources, config, highWater, householdId: hid, seen: stored })
    if (r.failed) await recordHealth(config, 'whatsapp', { ok: false, error: 'storing school messages failed' })
    return !r.failed
  }
  console.log(`digest mode: ${config.digestMode}`)

  // Day AND hour of the last digest sent — see flushSlot for why not the hour alone.
  let lastFiredSlot: string | null = null
  setInterval(() => {
    beat()
    void store().catch((e) => console.error('store tick failed; the next tick retries:', e))
    // Caught whole: an unhandled rejection here (a network blip reading the
    // watchlist) would crash the process, which is how the digest died before.
    void (async () => {
      const now = new Date()
      if (!dueNow(now, config.timezone, config.flushHoursLocal, lastFiredSlot)) return

      // Re-read the allowlist each flush so adding a thread needs no restart.
      sources = await loadWatchlist(config)

      // ClassDojo polls on the flush tick rather than holding a socket, so its
      // day is pulled into the buffer right before the digest goes out.
      // Wrapped whole: a ClassDojo failure must never cost the WhatsApp half
      // of the email.
      const dojoSources = sources.filter((s) => s.connector === 'classdojo')
      let dojoOk = dojoSources.length === 0
      if (dojoSources.length > 0 && config.classdojoEmail && config.classdojoPassword) {
        try {
          const client = makeClassDojoClient({
            email: config.classdojoEmail,
            password: config.classdojoPassword,
            sessionStore: dojoSession,
          })
          // The feed is combined across classes, so it is fetched ONCE from the
          // oldest mark among the watched sources, then split by targetId.
          const marks = dojoSources.map((s) => highWater.get(s.sourceKey))
          const oldest = marks.some((m) => m === null)
            ? null
            : new Date(Math.min(...marks.map((m) => m!.getTime())))
          const posts = await client.fetchPostsSince(oldest)

          // The feed carries every class AND school this parent belongs to.
          // Anything not on the allowlist is about to be dropped, so name it
          // first — an unread channel should be a visible choice, not silence.
          const watchedTargetIds = dojoSources.map((s) => s.sourceKey.replace(/^classdojo:/, ''))
          const undiscovered = discoverTargets(posts, watchedTargetIds)
          if (undiscovered.length > 0) {
            const listed = undiscovered.map((d) => `${d.label} (${d.posts})`).join(', ')
            console.log(`classdojo: ${undiscovered.length} unwatched channel(s) in the feed: ${listed}`)
            await registerDiscovered(config, undiscovered)
          }

          for (const source of dojoSources) {
            const targetId = source.sourceKey.replace(/^classdojo:/, '')
            const mine = posts.filter((p) => p.targetId === targetId)
            for (const m of toConnectorMessages(mine, highWater.get(source.sourceKey))) {
              buffer.add(source.sourceKey, m)
            }
          }
          dojoOk = true
        } catch (e) {
          // An OTC demand is not a broken connector — it is a connector
          // waiting on a human. Say so plainly, because "login failed" would
          // send someone hunting for a wrong password that isn't wrong.
          const needsCode = e instanceof OtcRequiredError
          console.error(needsCode ? `classdojo needs a one-time code: ${String(e)}` : `classdojo pull failed: ${String(e)}`)
          await recordHealth(config, 'classdojo', {
            ok: false,
            error: needsCode ? 'awaiting one-time code — run otcLogin on the machine' : String(e),
          })
        }
      }

      // ClassDojo's posts were just pulled into the buffer: store them now.
      const storedOk = await store()

      // 'table': the laptop writes the digest, so there is no email to send.
      // The run is still stamped, so school-feed-check sees the worker alive.
      if (config.digestMode === 'table') {
        if (!storedOk) return
        lastFiredSlot = flushSlot(now, config.timezone)
        await touchHealth(config, 'whatsapp', { last_flush_at: new Date().toISOString() })
        await recordHealth(config, 'whatsapp', { ok: true })
        if (dojoOk && dojoSources.length > 0) await recordHealth(config, 'classdojo', { ok: true })
        return
      }

      // One email for everything buffered today, across both feeds.
      const r = await flushAll({ buffer, sources, config, highWater })
      console.log(`digest: ${r.delivered} source(s) sent, ${r.failed} failed`)

      if (r.failed > 0) {
        // Leave lastFiredSlot alone: the batches are back in the buffer and
        // the next tick retries within the same hour.
        await recordHealth(config, 'whatsapp', { ok: false, error: 'digest send failed' })
        if (dojoOk) await recordHealth(config, 'classdojo', { ok: false, error: 'digest send failed' })
        return
      }
      lastFiredSlot = flushSlot(now, config.timezone)
      await touchHealth(config, 'whatsapp', { last_flush_at: new Date().toISOString() })
      await recordHealth(config, 'whatsapp', { ok: true })
      if (dojoOk && dojoSources.length > 0) await recordHealth(config, 'classdojo', { ok: true })
    })().catch((e) => console.error('flush tick failed; the next tick retries:', e))
  }, TICK_MS)
}

void main().catch((e) => {
  console.error('connector failed to start:', e)
  process.exit(1)
})
