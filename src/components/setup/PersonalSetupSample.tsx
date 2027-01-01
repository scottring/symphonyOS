import { useState } from 'react'
import { emptySetup, firstGap, partStates, type Part } from '@/lib/personalSetup'
import { PersonalSetupView } from './PersonalSetupPage'
import { SetupAsk } from './SetupAskCard'

/** Development only: nothing is read or saved. */
export default function PersonalSetupSample() {
  const [setup, setSetup] = useState(emptySetup)
  const [calendar, setCalendar] = useState(false)
  const [part, setPart] = useState<Part | 'overview'>('overview')
  const has = { calendar, notes: false, prepared: false }
  return <>
    <p style={{ textAlign: 'center', fontSize: 13, background: '#173d42', color: 'white', padding: 4 }}>Preview · Nothing is saved</p>
    {part === 'overview' && <div style={{ maxWidth: 660, margin: '16px auto 0', padding: '0 16px' }}><SetupAsk from="Alex" onNotNow={() => {}} /></div>}
    <PersonalSetupView setup={setup} has={has} part={part} onPart={setPart} onDone={() => setPart('overview')} onConnect={() => setCalendar(true)}
      onSave={(next, from) => { setSetup(next); setPart(firstGap(partStates(next, has), from) ?? 'overview') }} />
  </>
}
