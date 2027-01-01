// src/components/canvas/prep/ReadinessSection.tsx
//
// The foot of a task's details: what it could carry and doesn't yet (each
// opens the panel's own editor), then what the broader plan above it carries
// ("From October: Back to school"), read in place and never copied down. What
// the task does carry has its own section in the panel.

import { useEffect, useMemo, useState } from 'react'
import { User, MapPin, Link as LinkIcon, FileText, ListChecks, StickyNote } from 'lucide-react'
import type { Task, TaskLink } from '@/types/task'
import type { Goal } from '@/types/goal'
import type { Contact } from '@/types/contact'
import { listAttachments, type Attachment } from '@/lib/taskAttachments'
import { readinessOf, notesExcerpt, plainNotes, type InheritedResources, type ReadinessKind } from '@/lib/prep/readiness'

/** The panel's existing editors a chip can open. */
export type PrepField = 'person' | 'link' | 'location' | 'notes' | 'subtask' | 'photo' | 'phone' | 'email'

const ADD_CHIPS: { kind: ReadinessKind; field: PrepField; label: string }[] = [
  { kind: 'phone', field: 'phone', label: 'Phone' },
  { kind: 'steps', field: 'subtask', label: 'Steps' },
  { kind: 'notes', field: 'notes', label: 'Note' },
  { kind: 'place', field: 'location', label: 'Place' },
  { kind: 'link', field: 'link', label: 'Link' },
  { kind: 'file', field: 'photo', label: 'Photo or file' },
  { kind: 'contact', field: 'person', label: 'Contact' },
  { kind: 'email', field: 'email', label: 'Email' },
]

const linkLabel = (l: TaskLink) => {
  if (l.title?.trim()) return l.title.trim()
  try { return new URL(l.url).hostname.replace(/^www\./, '') } catch { return l.url }
}
const telHref = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`

export interface ReadinessSectionProps {
  task: Task
  /** Loaded tasks (already filtered for the reader); the plan above is read from these. */
  allTasks: Task[]
  goals?: Goal[]
  contacts: Contact[]
  /** The task's own files, as the Photos & files section loaded them. */
  files: Attachment[]
  onOpenTask: (id: string) => void
  /** Open the panel's existing editor for a field. */
  onAdd: (field: PrepField) => void
  /** Editors already opened below; their chips are not offered again. */
  opened?: ReadonlySet<string>
}

export function ReadinessSection(p: ReadinessSectionProps) {
  const { task } = p

  const byId = useMemo(() => {
    const m = new Map<string, Task>()
    for (const t of p.allTasks) { m.set(t.id, t); for (const s of t.subtasks ?? []) if (!m.has(s.id)) m.set(s.id, s) }
    return m
  }, [p.allTasks])
  const contactsById = useMemo(() => new Map(p.contacts.map((c) => [c.id, c])), [p.contacts])
  const goalsById = useMemo(() => new Map((p.goals ?? []).map((g) => [g.id, g])), [p.goals])

  // Files on the plan above (read-only, for counts and Open).
  const ancestorIds = readinessOf(task, { task: (id) => byId.get(id) }).inherited.filter((r) => r.entity === 'task').map((r) => r.id)
  const [ancestorFiles, setAncestorFiles] = useState<Record<string, Attachment[]>>({})
  const ancestorKey = ancestorIds.join('|')
  useEffect(() => {
    let live = true
    const ids = ancestorKey ? ancestorKey.split('|') : []
    void Promise.all(ids.map(async (id) => [id, await listAttachments('task', id).catch(() => [])] as const))
      .then((pairs) => { if (live) setAncestorFiles(Object.fromEntries(pairs)) })
    return () => { live = false }
  }, [ancestorKey])

  const readiness = readinessOf(task, {
    task: (id) => byId.get(id),
    goal: (id) => goalsById.get(id),
    files: (id) => id === task.id ? p.files.length : ancestorFiles[id]?.length,
    contactVisible: (id) => contactsById.has(id),
  })
  const has = new Set(readiness.kinds)
  const missing = ADD_CHIPS.filter((c) => !has.has(c.kind) && !p.opened?.has(c.field))
  if (missing.length === 0 && readiness.inherited.length === 0) return null
  return <section className="prep" aria-label="Add to this">
    {missing.length > 0 && <div className="prep-add" role="group" aria-label="Add">
      <span aria-hidden="true">Add</span>
      <div>{missing.map((c) => <button key={c.field} type="button" aria-label={`Add ${c.label.toLowerCase()}`} onClick={() => p.onAdd(c.field)}>{c.label}</button>)}</div>
    </div>}

    {readiness.inherited.map((r) => <FromPlan key={r.id} resources={r} contacts={contactsById} files={ancestorFiles[r.id] ?? []} onOpenTask={p.onOpenTask} />)}
  </section>
}

function FromPlan({ resources: r, contacts, files, onOpenTask }: { resources: InheritedResources; contacts: Map<string, Contact>; files: Attachment[]; onOpenTask: (id: string) => void }) {
  const contact = r.contactId ? contacts.get(r.contactId) : undefined
  const theirWords = plainNotes(r.notes)
  const notes = theirWords ? notesExcerpt(theirWords) : null
  const open = r.steps.filter((s) => !s.completed)
  return <div className="prep-from" role="group" aria-label={`From ${r.title}`}>
    <p className="prep-from-head">
      From{' '}
      {r.entity === 'task'
        ? <button type="button" className="canvas-link" onClick={() => onOpenTask(r.id)}>{r.title}</button>
        : r.title}
    </p>
    <ul className="prep-list is-inherited">
      {contact && <li className="canvas-item prep-row">
        <User size={14} aria-hidden="true" className="prep-icon" />
        <span className="canvas-item-title">{contact.name}</span>
        {contact.phone && <span className="prep-tools"><a className="canvas-link" href={telHref(contact.phone)} aria-label={`Call ${contact.name}`}>Call</a></span>}
      </li>}
      {r.location && <li className="canvas-item prep-row">
        <MapPin size={14} aria-hidden="true" className="prep-icon" />
        <span className="canvas-item-title">{r.location}</span>
      </li>}
      {r.links.map((l) => <li key={l.url} className="canvas-item prep-row">
        <LinkIcon size={14} aria-hidden="true" className="prep-icon" />
        <span className="canvas-item-title">{linkLabel(l)}</span>
        <span className="prep-tools"><a className="canvas-link" href={l.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${linkLabel(l)}`}>Open</a></span>
      </li>)}
      {files.map((f) => <li key={f.id} className="canvas-item prep-row">
        <FileText size={14} aria-hidden="true" className="prep-icon" />
        <span className="canvas-item-title">{f.documentLabel || f.fileName}</span>
        <span className="prep-tools"><a className="canvas-link" href={f.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${f.documentLabel || f.fileName}`}>Open</a></span>
      </li>)}
      {r.steps.length > 0 && <li className="canvas-item prep-row">
        <ListChecks size={14} aria-hidden="true" className="prep-icon" />
        <span className="canvas-item-title">{open.slice(0, 4).map((s) => s.title).join(', ') || 'All done'}{open.length > 4 ? '…' : ''}</span>
        <span className="canvas-item-meta">{open.length} of {r.steps.length} open</span>
      </li>}
      {notes && <li className="canvas-item prep-row">
        <StickyNote size={14} aria-hidden="true" className="prep-icon" />
        <span className="canvas-item-title prep-notes">{notes.text}{notes.more ? '…' : ''}</span>
      </li>}
    </ul>
  </div>
}
