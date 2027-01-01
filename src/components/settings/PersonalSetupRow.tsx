import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { showToast } from '@/hooks/useToast'
import { askToSetUp, loadSetupRequests, SETUP_PATH, type SetupRequest } from '@/lib/personalSetup'
import type { FamilyMember } from '@/types/family'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/** Your own setup, and asking another grown-up with an account to do theirs.
 *  It puts a card on their Today; it sends no message, and never shows what they said. */
export function PersonalSetupRows({ me, others }: { me: string | null; others: FamilyMember[] }) {
  const [asks, setAsks] = useState<SetupRequest[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (me) loadSetupRequests().then(setAsks).catch(() => { /* the buttons still work */ }) }, [me])
  const people = others.filter((m) => m.auth_user_id && m.auth_user_id !== me)
  async function ask(m: FamilyMember) {
    if (!me || busy) return
    setBusy(true)
    try {
      const made = await askToSetUp(me, m.auth_user_id!)
      setAsks((all) => [...all.filter((a) => a.forUser !== made.forUser), made])
      showToast(`${m.name} will see it on Today.`, 'success')
    } catch { showToast('That didn’t save. Please try again.', 'error') } finally { setBusy(false) }
  }
  return <div className="mb-6">
    <div className="flex items-center gap-3 py-2.5">
      <div className="flex-1 min-w-0"><p className="text-[16px] text-neutral-900">Your setup</p><p className="text-[14px] text-neutral-500">What Symphony knows about you. Only you can see it.</p></div>
      <Link to={SETUP_PATH} className="min-h-[44px] inline-flex items-center px-3 text-[15px] font-medium text-primary-600 hover:text-primary-700">Open</Link>
    </div>
    {people.map((m) => {
      const asked = asks.find((a) => a.forUser === m.auth_user_id)
      return <div key={m.id} className="flex items-center gap-3 py-2.5">
        <div className="flex-1 min-w-0"><p className="text-[16px] text-neutral-900">{m.name}’s setup</p>
          <p className="text-[14px] text-neutral-500">{asked?.doneAt ? `Finished ${day(asked.doneAt)}` : asked ? `Asked ${day(asked.askedAt)}` : `Puts a card on ${m.name}’s Today. You won’t see the answers.`}</p></div>
        <button type="button" disabled={busy} onClick={() => void ask(m)} className="min-h-[44px] px-3 text-[15px] font-medium text-primary-600 hover:text-primary-700 disabled:opacity-50">{asked ? 'Ask again' : 'Ask'}</button>
      </div>
    })}
  </div>
}
