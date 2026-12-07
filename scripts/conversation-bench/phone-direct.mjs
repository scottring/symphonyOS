// One real turn as the iPhone's + sends it (`cards: false`), from the synthetic
// bench account: several new things at once must be saved, with no change card.
// Prints the reply, then deletes the tasks it made. Run: node scripts/conversation-bench/phone-direct.mjs
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const env = (f) => Object.fromEntries(readFileSync(resolve(root, f), 'utf8').split('\n').filter((l) => /^[A-Z]/.test(l))
  .map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')] }))
const cfg = env('.env.production'), bench = env('.env.bench')
const url = cfg.VITE_SUPABASE_URL, apikey = cfg.VITE_SUPABASE_ANON_KEY
if (!/\+|synthetic/i.test(bench.BENCH_A1_EMAIL ?? '')) throw new Error('Dedicated synthetic account required')

const login = await fetch(`${url}/auth/v1/token?grant_type=password`, {
  method: 'POST', headers: { apikey, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: bench.BENCH_A1_EMAIL, password: bench.BENCH_A1_PASSWORD }),
})
if (!login.ok) throw new Error(`Sign-in failed (${login.status})`)
const headers = { apikey, Authorization: `Bearer ${(await login.json()).access_token}`, 'Content-Type': 'application/json' }

const said = 'Zebra dentist Thursday at 3, return the zebra library books, and call the zebra plumber'
const res = await fetch(`${url}/functions/v1/symphony-agent`, {
  method: 'POST', headers,
  body: JSON.stringify({ messages: [{ role: 'user', content: said }], cards: false, turnId: crypto.randomUUID(),
    workspaceContext: { page: 'today', date: new Date().toLocaleDateString('en-CA') } }),
})
const text = await res.text()
if (!res.ok) throw new Error(`Agent ${res.status}: ${text.slice(0, 300)}`)
const events = text.split('\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5)))
const writes = events.filter((e) => e.type === 'tool_result')
const end = events.find((e) => e.type === 'done' || e.type === 'error')
console.log('SAID :', said)
console.log('REPLY:', end?.reply ?? end?.message ?? '(the stream ended without an answer)')
console.log('SAVED:', writes.map((w) => `${w.name} ${w.ok ? 'ok' : `FAILED ${w.error}`}`).join(', ') || 'nothing')
const card = events.some((e) => e.type === 'change_set' || e.type === 'proposal')
for (const id of writes.filter((w) => w.ok && w.name === 'symphony_create_task').flatMap((w) => w.ids ?? [])) {
  const gone = await fetch(`${url}/rest/v1/tasks?id=eq.${id}`, { method: 'DELETE', headers })
  if (!gone.ok) console.log('Not cleaned up:', id)
}
const pass = end?.type === 'done' && !card && writes.filter((w) => w.ok).length >= 3
  // The bench account has no calendar: the appointment must land as a task instead.
  && writes.every((w) => w.ok || w.name === 'symphony_create_calendar_event')
console.log(pass ? 'PASS' : `CHECK${card ? ' (a change card was sent)' : ''}`)
process.exit(pass ? 0 : 1)
