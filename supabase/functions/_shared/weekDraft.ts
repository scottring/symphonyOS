// Pure contract shared by the Week page and the authenticated edge function.
// A model can describe time. There is no mutation, assignee, URL or visibility field.
export interface Block {
  date: string
  start: string
  minutes: number
  title: string
  question: string
  context: 'work' | 'personal'
}
export interface Suggestion {
  reply: string
  blocks: Block[]
}
export interface Turn {
  role: 'user' | 'assistant'
  text: string
}
export interface WeekInput {
  dates: string[]
  zone: string
  now: string
  visible: string[]
  messages: Turn[]
  draft: Block[]
  useMemory: boolean
}

const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const line = (v: unknown, max: number, empty = false): v is string =>
  typeof v === 'string' && (empty || !!v.trim()) && v.length <= max
function day(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(value + 'T00:00:00Z')
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value
}
export function minute(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
}
function blocks(raw: unknown, dates: string[]): Block[] | null {
  if (!Array.isArray(raw) || raw.length > 24) return null
  const out: Block[] = []
  for (const b of raw) {
    if (
      !record(b) ||
      !day(b.date) ||
      !dates.includes(b.date) ||
      !line(b.start, 5) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.start) ||
      typeof b.minutes !== 'number' ||
      !Number.isInteger(b.minutes) ||
      b.minutes < 5 ||
      b.minutes > 720 ||
      minute(b.start) + b.minutes > 1440 ||
      !line(b.title, 120) ||
      !line(b.question, 180, true) ||
      (b.context !== 'work' && b.context !== 'personal')
    )
      return null
    out.push({
      date: b.date,
      start: b.start,
      minutes: b.minutes,
      title: b.title.trim(),
      question: b.question.trim(),
      context: b.context,
    })
  }
  return out
}
export function suggestion(raw: unknown, dates: string[]): Suggestion | null {
  if (!record(raw) || !line(raw.reply, 900)) return null
  const plan = blocks(raw.blocks, dates)
  return plan ? { reply: raw.reply.trim(), blocks: plan } : null
}
export function weekInput(raw: unknown): WeekInput | null {
  if (
    !record(raw) ||
    !Array.isArray(raw.dates) ||
    !raw.dates.length ||
    raw.dates.length > 7 ||
    !raw.dates.every(day) ||
    new Set(raw.dates).size !== raw.dates.length ||
    !line(raw.zone, 80) ||
    !line(raw.now, 48) ||
    !Array.isArray(raw.visible) ||
    raw.visible.length > 180 ||
    !raw.visible.every((v) => line(v, 260)) ||
    !Array.isArray(raw.messages) ||
    raw.messages.length < 1 ||
    raw.messages.length > 15 ||
    raw.messages.at(-1)?.role !== 'user' ||
    typeof raw.useMemory !== 'boolean'
  )
    return null
  const messages: Turn[] = []
  for (const m of raw.messages) {
    if (!record(m) || !line(m.text, 2400) || (m.role !== 'user' && m.role !== 'assistant')) return null
    messages.push({ role: m.role, text: m.text })
  }
  const draft = blocks(raw.draft, raw.dates)
  return (
    draft && {
      dates: raw.dates,
      zone: raw.zone,
      now: raw.now,
      visible: raw.visible,
      messages,
      draft,
      useMemory: raw.useMemory,
    }
  )
}

export const weekSchema = {
  type: 'object',
  required: ['reply', 'blocks'],
  properties: {
    reply: { type: 'string' },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        required: ['date', 'start', 'minutes', 'title', 'context', 'question'],
        properties: {
          date: { type: 'string', description: 'Local YYYY-MM-DD' },
          start: { type: 'string', description: 'Local HH:MM in 24-hour time' },
          minutes: { type: 'integer' },
          title: { type: 'string' },
          context: { type: 'string', enum: ['personal', 'work'] },
          question: { type: 'string' },
        },
      },
    },
  },
}
