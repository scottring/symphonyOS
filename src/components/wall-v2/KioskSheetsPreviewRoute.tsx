// Dev-only route body: /kiosk-sheets-preview?sheet=lists renders one of the
// kitchen wall's sheets over a blank wall with fixed data (no reads, writes
// or calls), so every sheet can be checked at the wall's screen size.
// sheet: utility · task · event · recipes · question · who · notes · guest ·
//        lists · phone · ringtone
import { useMemo, useState, type ReactNode } from 'react'
import { useDragScroll } from './activity/useDragScroll'
import { useSearchParams } from 'react-router-dom'
import { Calendar, CloudSun } from 'lucide-react'
import type { FamilyMember } from '@/types/family'
import type { ListItem } from '@/types/list'
import type { ScratchpadNote, ScratchpadRow } from '@/lib/wall/scratchpad'
import type { WallRecipe } from '@/lib/recipes/search'
import type { WallV2TimelineEvent } from './types'
import type { HandoffQuestion } from './wallQuestions'
import { WallV2UtilitySheet } from './WallV2UtilitySheet'
import { WallV2ItemActionSheet } from './WallV2ItemActionSheet'
import { WallV2RecipeSheet } from './WallV2RecipeSheet'
import { WallV2QuestionSheet } from './WallV2QuestionSheet'
import { WallV2WhoSheet } from './WallV2WhoSheet'
import { WallV2ScratchpadSheet } from './WallV2ScratchpadSheet'
import { WallV2GuestScreen } from './WallV2GuestScreen'
import { WallV2ListSheet } from './WallV2ListSheet'
import { WallV2PhoneScreen } from './WallV2PhoneScreen'
import { WallV2RingtonePicker } from './WallV2RingtonePicker'

const noop = () => {}
const MEMBERS = [
  { id: 'sk', name: 'Scott', initials: 'SK' }, { id: 'ir', name: 'Iris', initials: 'IR' },
  { id: 'el', name: 'Ella', initials: 'EL' }, { id: 'ka', name: 'Kaleb', initials: 'KA' },
] as unknown as FamilyMember[]
const NOW = new Date(2026, 11, 10, 17, 30)

const TASK: WallV2TimelineEvent = {
  id: 'task-1', icon: Calendar, tint: 'honey', title: 'Return the library books before the hold expires', kind: 'task',
  phoneNumber: '410-555-0142', location: 'Towson Branch Library, 320 York Rd', meetingUrl: 'https://meet.example.com/xyz',
  links: [{ url: 'https://example.com/a', title: 'Hold list' }, { url: 'https://example.com/b', title: 'Renewal page' }],
  notes: 'Three books in the blue bag by the door. Kaleb has one more under his bed. The library closes at 8 on weekdays and 5 on Saturday; the drop box is open all night.',
}
const EVENT: WallV2TimelineEvent = { ...TASK, id: 'event-1', kind: 'event', title: 'Dentist: Ella and Kaleb' }

const RECIPES: WallRecipe[] = Array.from({ length: 30 }, (_, i) => ({
  id: `r${i}`, title: ['Sheet-pan chicken and potatoes', 'Black bean tacos', 'Turkey chili', 'Lemon pasta', 'Pancakes'][i % 5] + ` ${i + 1}`,
  tags: ['dinner'], lastCookedAt: null, prepMinutes: 30,
}))

const ROWS: ScratchpadRow[] = Array.from({ length: 14 }, (_, i) => ({
  key: `note:${i}`, source: 'note', id: `${i}`, kind: i % 3 ? 'note' : 'talk', authorMemberId: MEMBERS[i % 4].id,
  createdAt: new Date(2026, 11, 10 - (i % 5), 9), detail: null,
  text: ['Out of AA batteries', 'Fence quote, $4,200, decide by Friday', 'Call the plumber about the upstairs drip and the shutoff valve', 'Kaleb needs new snow boots', 'Book the dog groomer'][i % 5],
}))
const SORTED: ScratchpadNote[] = Array.from({ length: 6 }, (_, i) => ({
  id: `s${i}`, body: `Renew library cards ${i + 1}`, kind: 'note', authorMemberId: null, status: i % 2 ? 'done' : 'sent',
  resolution: i % 2 ? 'Done at the desk' : null, sentToMemberId: i % 2 ? null : 'ir', createdAt: new Date(2026, 11, 5), resolvedAt: new Date(2026, 11, 6),
}))

const ITEMS: ListItem[] = Array.from({ length: 26 }, (_, i) => ({
  id: `i${i}`, listId: 'l1', sortOrder: i, completed: i > 21, createdAt: NOW, updatedAt: NOW,
  text: ['Milk', 'Eggs', 'Good bread (for Tuesday)', 'Bananas', 'Cheddar', 'Spinach', 'Paper towels', 'Dish soap'][i % 8] + (i > 7 ? ` ${i}` : ''),
} as ListItem))

const QUESTIONS: HandoffQuestion[] = [
  { itemId: 'event-a', eventKey: 'a', title: 'School drop-off', prompt: 'Who is walking Ella and Kaleb to school?', when: 'today', time: '7:20a', start: NOW },
  { itemId: 'event-b', eventKey: 'b', title: 'Skating pickup', prompt: 'Who is picking up from skating?', when: 'today', time: '5:30p', start: NOW },
  { itemId: 'event-c', eventKey: 'c', title: 'Dentist', prompt: 'Who is taking them to the dentist?', when: 'tomorrow', time: '3:45p', start: NOW },
]

const CONTACTS = Array.from({ length: 14 }, (_, i) => ({ contactId: `c${i}`, name: ['Grandma', 'Grandpa', 'Aunt Sarah', 'Uncle Dan', 'Mom', 'Dad', 'Jax'][i % 7] + (i > 6 ? ' (home)' : ''), favorite: i < 6, enabled: true }))

export default function KioskSheetsPreviewRoute() {
  const [params] = useSearchParams()
  const sheet = params.get('sheet') ?? 'lists'
  const [query, setQuery] = useState('')
  const body = (() => {
    switch (sheet) {
      case 'utility': return <WallV2UtilitySheet hideRoutines={false} isDark={false} refreshing={false} onGuestMode={noop} onRefresh={noop} onToggleHideRoutines={noop} onToggleTheme={noop} onClose={noop} />
      case 'task': return <WallV2ItemActionSheet event={TASK} onSkip={noop} onMarkDone={noop} onPushTask={noop} onClose={noop} />
      case 'event': return <WallV2ItemActionSheet event={EVENT} onSkip={noop} onMarkDone={noop} onPushTask={noop} onClose={noop} />
      case 'recipes': return <WallV2RecipeSheet recipes={RECIPES} loading={false} onPick={noop} onClose={noop} query={query} onQueryChange={setQuery} />
      case 'question': return <WallV2QuestionSheet question="If you could have dinner with anyone from history, who would it be, what would you cook for them, and what is the one thing you would want to ask them before dessert?" dismissed={false} onNext={noop} onDone={noop} onBringBack={noop} onClose={noop} />
      case 'who': return <WallV2WhoSheet questions={QUESTIONS} adults={MEMBERS.slice(0, 2)} accentIndex={(id) => MEMBERS.findIndex((m) => m.id === id)} onPick={noop} onClose={noop} />
      case 'notes': return <WallV2ScratchpadSheet rows={ROWS} sorted={SORTED} members={MEMBERS} inboxPeople={MEMBERS.slice(0, 2)} now={NOW} focusKey="note:0" onAdd={async () => true} onDone={noop} onSendToInbox={noop} onEdit={noop} onDelete={noop} onReopen={noop} onClose={noop} />
      case 'guest': return <WallV2GuestScreen time="5:30 PM" weekday="Thursday" fullDate="December 10, 2026" temp={41} condition="Partly cloudy" weatherIcon={CloudSun} onExit={noop} />
      case 'lists': return <WallV2ListSheet lists={[{ id: 'l1', title: 'Groceries', openCount: 22 }, { id: 'l2', title: 'Need now', openCount: 3 }, { id: 'l3', title: 'To buy', openCount: 6 }, { id: 'l4', title: 'Catskills packing list', openCount: 33 }, { id: 'l5', title: 'Meal plan', openCount: 0 }, { id: 'l6', title: 'Bathroom renovators', openCount: 4 }]} selectedListId="l1" onSelectList={noop} items={ITEMS} loading={false} pinnedIds={['l1']} onTogglePin={noop} onAdd={noop} onToggle={noop} onEditText={noop} onDelete={noop} onClearDone={noop} onClose={noop} />
      case 'phone': return <WallV2PhoneScreen onClose={noop} fixture={{ contacts: CONTACTS }} />
      case 'ringtone': return <WallV2RingtonePicker value="music-box" onChange={noop} onDone={noop} />
      default: return <p>Unknown sheet: {sheet}</p>
    }
  })()
  return <DragRoot>{body}</DragRoot>
}

// Same as the wall's shell: a finger drag scrolls whatever it lands in.
function DragRoot({ children }: { children: ReactNode }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const ref = useMemo(() => ({ current: el }), [el])
  useDragScroll(ref)
  return <div ref={setEl} className="h-screen w-screen overflow-hidden" data-wall-shell>{children}</div>
}
