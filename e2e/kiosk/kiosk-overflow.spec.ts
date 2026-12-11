// Every kitchen wall screen at the wall's sizes: is anything stuck past the
// edge with no way to reach it? (Scott, 2026-12-10: "go through all the
// screens on the kiosk and check that there is no scrolling and in any cases
// that there is scrolling, make sure the ui includes the opportunity to
// actually do it.") Uses the dev-only fixture routes; no account, no data.
// Run: KIOSK_AUDIT=1 npx playwright test e2e/kiosk --project=chromium
import { test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { probeOverflow, type ProbeHit } from './overflowProbe'

const OUT = process.env.KIOSK_AUDIT_OUT ?? 'test-results/kiosk-audit'
const SIZES = [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]
const HOME_SCREENS = ['out-the-door', 'rest', 'home', 'dinner', 'bedtime', 'night', 'weekend']
const SCENES = ['dinner', 'groceries', 'cooking', 'held', 'departure', 'bedtime', 'call', 'math', 'energy', 'agenda', 'agenda-weekend', 'digest', 'relish', 'jobs', 'howto']
const SHEETS = ['utility', 'task', 'event', 'recipes', 'question', 'who', 'notes', 'guest', 'lists', 'ringtone']

type Shot = { name: string; url: string; size: string; more?: boolean; hits: ProbeHit[] }
const results: Shot[] = []

test.skip(!process.env.KIOSK_AUDIT, 'audit only (KIOSK_AUDIT=1)')
test.describe.configure({ mode: 'serial' })

async function check(browser: import('@playwright/test').Browser, name: string, url: string, size: { width: number; height: number }, more = false) {
  // A fresh page each time, so one stuck screen can't end the run.
  const page = await browser.newPage({ viewport: size, baseURL: 'http://localhost:5173' })
  try {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 })
  await page.waitForTimeout(1500)
  if (more) {
    const btn = page.getByRole('button', { name: 'More', exact: true }).first()
    if (await btn.count()) { await btn.click({ timeout: 5_000 }).catch(() => {}); await page.waitForTimeout(500) }
  }
  const alive = await Promise.race([
    page.evaluate(() => document.querySelectorAll('*').length),
    new Promise<number>((r) => setTimeout(() => r(-1), 10_000)),
  ]).catch(() => -2)
  console.log(`  ${name}${more ? '+more' : ''}@${size.width}: ${alive} elements`)
  const hits = await Promise.race([
    page.evaluate(probeOverflow),
    new Promise<ProbeHit[]>((_, no) => setTimeout(() => no(new Error('probe timed out')), 45_000)),
  ]).catch((e) => [{ kind: 'clipped' as const, what: 'probe failed', hidden: 0, text: String(e).slice(0, 80) }])
  const tag = `${name}${more ? '+more' : ''}@${size.width}x${size.height}`
  mkdirSync(`${OUT}/shots`, { recursive: true })
  await page.screenshot({ path: `${OUT}/shots/${tag}.png`, timeout: 15_000 }).catch(() => {})
  results.push({ name, url, size: `${size.width}x${size.height}`, more, hits })
  writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1))
  console.log(`checked ${tag}: ${hits.length} hits` + hits.map((h) => `\n   ${h.kind} ${h.hidden}px ${h.what} "${h.text}"`).join(''))
  } finally { await page.close().catch(() => {}) }
}

test('kiosk screens: nothing out of reach', async ({ browser }) => {
  test.setTimeout(25 * 60_000)
  // Warm up the dev server so the first screen isn't checked half-loaded.
  const warm = await browser.newPage({ baseURL: 'http://localhost:5173' })
  await warm.goto(`/kiosk-preview?scene=home-evening&v1=${HOME_SCREENS[0]}`, { waitUntil: 'load', timeout: 120_000 }).catch(() => {})
  await warm.waitForTimeout(5000)
  await warm.close()
  mkdirSync(`${OUT}/shots`, { recursive: true })
  for (const size of SIZES) {
    for (const v1 of HOME_SCREENS) {
      await check(browser, `home-${v1}`, `/kiosk-preview?scene=home-evening&v1=${v1}`, size)
      await check(browser, `home-${v1}`, `/kiosk-preview?scene=home-evening&v1=${v1}`, size, true)
    }
    for (const scene of SCENES) await check(browser, scene, `/kiosk-preview?scene=${scene}&v1=rest`, size)
    for (const sheet of SHEETS) await check(browser, `sheet-${sheet}`, `/kiosk-sheets-preview?sheet=${sheet}`, size)
  }
  const lines = results.filter((r) => r.hits.length).map((r) => `${r.name}${r.more ? '+more' : ''} @${r.size}\n` + r.hits.map((h) => `   ${h.kind} ${h.hidden}px ${h.what} "${h.text}"`).join('\n'))
  writeFileSync(`${OUT}/summary.txt`, lines.join('\n') || 'nothing out of reach')
  console.log(lines.join('\n') || 'nothing out of reach')
})
