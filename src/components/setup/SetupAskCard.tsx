import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { FamilyMember } from '@/types/family'
import { loadPersonalSetup, loadSetupRequests, openRequest, savePersonalSetup, SETUP_PATH, type PersonalSetup } from '@/lib/personalSetup'
import '@/styles/personal-setup.css'

/** "Scott asked you to make Symphony yours." Not now is private: nobody is told. */
export function SetupAskCard({ userId, members }: { userId: string | null | undefined; members: FamilyMember[] }) {
  const [open, setOpen] = useState<{ userId: string; askedBy: string; setup: PersonalSetup } | null>(null)
  useEffect(() => {
    if (!userId) return
    let gone = false
    Promise.all([loadSetupRequests(), loadPersonalSetup(userId)]).then(([asks, setup]) => {
      const ask = openRequest(asks, userId, setup)
      if (!gone) setOpen(ask ? { userId, askedBy: ask.askedBy, setup } : null)
    }).catch(() => { /* the day stands without it */ })
    return () => { gone = true }
  }, [userId])
  if (!open || open.userId !== userId) return null
  const from = members.find((m) => m.auth_user_id === open.askedBy) ?? members.find((m) => m.user_id === open.askedBy && m.is_full_user && !m.auth_user_id)
  const notNow = () => {
    setOpen(null)
    void savePersonalSetup(userId, { ...open.setup, asksHiddenAt: new Date().toISOString() }).catch(() => { /* it comes back next time */ })
  }
  return <SetupAsk from={from?.name ?? 'Someone at home'} onNotNow={notNow} />
}

export function SetupAsk({ from, onNotNow }: { from: string; onNotNow: () => void }) {
  return <section className="ps-ask" aria-label="Make Symphony yours">
    <span><b>Make Symphony yours</b>{from} asked if you’d tell Symphony about your week. About three minutes, and only you see it.</span>
    <Link to={SETUP_PATH}>Start</Link><button type="button" onClick={onNotNow}>Not now</button>
  </section>
}
