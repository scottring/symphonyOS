import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, ChevronLeft, Pencil, Plus } from 'lucide-react'
import type { useSupabaseTasks } from '@/hooks/useSupabaseTasks'
import type { Task } from '@/types/task'
import { localYmd, parseLocalYmd } from '@/lib/cadence/config'
import { layerOf, LAYER_LABELS, UNSORTED, type Layer } from '@/lib/domains'
import { rangeLabel } from '@/lib/tasks/dateRange'
import { htmlToPlainText } from '@/lib/htmlUtils'
import { Sheet } from './Sheet'
import type { Place } from './places'

const RichNotes = lazy(() => import('@/components/notes/TiptapEditor').then((m) => ({ default: m.TiptapEditor })))

export type CampusActions = Pick<
  ReturnType<typeof useSupabaseTasks>,
  'addTask' | 'updateTask' | 'completeTask' | 'toggleTask' | 'addSubtask' | 'familyMembers' | 'tasks'
> & { layers: ReadonlySet<Layer> }

type Props = {
  id: string
  place: Place
  actions: CampusActions
  close: () => void
  finish: (id: string) => void
  saved: (id: string) => void
}

const date = (d?: Date) => (d ? localYmd(d) : '')
const format = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const owners = (task: Task) =>
  task.assignedToAll?.length ? task.assignedToAll : task.assignedTo ? [task.assignedTo] : []

function timing(task: Task) {
  const { scheduledFor, plannedOn, dueOn, neededOn, weekStart } = task
  return (
    [
      scheduledFor && (rangeLabel(task) || format(scheduledFor)),
      scheduledFor &&
        !task.isAllDay &&
        scheduledFor.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
      !scheduledFor && task.bucket === 'week' && (weekStart ? 'Week of ' + format(weekStart) : 'This week'),
      plannedOn && 'Planned ' + format(plannedOn),
      dueOn && 'Due ' + format(dueOn),
      neededOn && 'Needed ' + format(neededOn),
    ]
      .filter(Boolean)
      .join(' · ') || (task.bucket === 'inbox' ? 'Inbox' : 'Later')
  )
}

export function TaskPanel({ id, place, actions, close, finish, saved }: Props) {
  // Only resolve deep links against rows already filtered for this account,
  // building and active layers. Never load an arbitrary ID from the URL.
  const row = place.rows.find((r) => r.id === id)
  const task = row?.task
  const creating = id === 'new'
  const [editing, edit] = useState(creating)
  const [busy, setBusy] = useState(false)
  const [warning, warn] = useState('')
  const [step, setStep] = useState('')
  const [confirm, ask] = useState(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  function back() {
    if (busy) return
    if (editing && !creating) {
      edit(false)
      warn('')
      return
    }
    close()
  }
  async function perform(write: () => Promise<boolean>, success?: () => void) {
    if (busy) return
    setBusy(true)
    warn('')
    try {
      if (!(await write())) throw Error()
      // Back may already have returned to the building during the request.
      if (mounted.current) success?.()
    } catch {
      warn('Couldn’t save this change. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }
  const pending = task?.subtasks?.filter((s) => !s.completed).length || 0
  const who =
    task &&
    owners(task)
      .map((member) => actions.familyMembers.find((m) => m.id === member)?.name || 'Assigned')
      .join(', ')
  return (
    <Sheet title={creating ? 'Add task' : editing ? 'Edit task' : place.name} close={back}>
      <div className="sc-task">
        {creating || (editing && task) ? (
          <TaskForm
            place={place}
            task={task}
            actions={actions}
            busy={busy}
            cancel={back}
            save={(write, taskId) =>
              perform(write, () => {
                saved(taskId)
                close()
              })
            }
          />
        ) : task ? (
          <>
            <small>{[row.room, timing(task)].filter(Boolean).join(' · ')}</small>
            <h2>{task.title}</h2>
            <small>
              {[who, LAYER_LABELS[layerOf(task.context)], task.scope === 'couple' && 'Shared']
                .filter(Boolean)
                .join(' · ')}
            </small>
            <div className="sc-task-actions">
              <button
                className="sc-cta"
                disabled={busy}
                onClick={() => {
                  if (pending && !confirm) {
                    ask(true)
                    return
                  }
                  void perform(
                    () => actions.completeTask(id),
                    () => {
                      finish(id)
                      close()
                    },
                  )
                }}
              >
                <Check size={18} />
                {pending && confirm ? 'Complete all' : 'Mark done'}
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  edit(true)
                  ask(false)
                  warn('')
                }}
              >
                <Pencil size={16} /> Edit
              </button>
            </div>
            {pending > 0 && confirm && (
              <p role="status">
                This also completes {pending} open {pending === 1 ? 'step' : 'steps'}.
              </p>
            )}
            {task.notes && (
              <div className="sc-task-notes">
                {/<[a-z][^>]*>/i.test(task.notes) ? (
                  <Suspense fallback={htmlToPlainText(task.notes)}>
                    <RichNotes content={task.notes} onChange={() => {}} editable={false} />
                  </Suspense>
                ) : (
                  task.notes
                )}
              </div>
            )}
            {task.location && <p>{task.location}</p>}
            {task.phoneNumber && <a href={'tel:' + task.phoneNumber}>{task.phoneNumber}</a>}
            {task.email && <a href={'mailto:' + task.email}>{task.email}</a>}
            {task.links
              ?.filter((link) => /^https?:\/\//i.test(link.url))
              .map((link, i) => (
                <a key={i} href={link.url} target="_blank" rel="noopener noreferrer">
                  {link.title || link.url} ↗
                </a>
              ))}
            <h3>Steps</h3>
            {task.subtasks?.map((s) => (
              <label key={s.id} className="sc-step">
                <input
                  type="checkbox"
                  checked={s.completed}
                  disabled={busy}
                  onChange={() => perform(() => actions.toggleTask(s.id))}
                />
                {s.title}
              </label>
            ))}
            <form
              className="sc-step"
              onSubmit={(e) => {
                e.preventDefault()
                if (step.trim())
                  void perform(
                    async () => !!(await actions.addSubtask(id, step.trim())),
                    () => setStep(''),
                  )
              }}
            >
              <input
                aria-label="New step"
                placeholder="Add a step"
                disabled={busy}
                value={step}
                onChange={(e) => setStep(e.target.value)}
              />
              <button disabled={busy || !step.trim()} aria-label="Add step">
                <Plus />
              </button>
            </form>
            <button className="sc-resource" disabled={busy} onClick={back}>
              <ChevronLeft size={18} /> Back to {place.name}
            </button>
          </>
        ) : (
          <p role="status">{busy ? 'Saving…' : 'This task is no longer open in this place.'}</p>
        )}
        {warning && <p role="alert">{warning}</p>}
      </div>
    </Sheet>
  )
}

function TaskForm({
  place,
  task,
  actions,
  busy,
  cancel,
  save,
}: Pick<Props, 'place' | 'actions'> & {
  task?: Task
  busy: boolean
  cancel: () => void
  save: (write: () => Promise<boolean>, taskId: string) => void
}) {
  const [original] = useState(task)
  const [key] = useState(() => crypto.randomUUID())
  const [title, name] = useState(original?.title ?? '')
  const [room, choose] = useState(original?.place ?? place.id)
  const [day, schedule] = useState(date(original?.scheduledFor))
  const [due, deadline] = useState(date(original?.dueOn))
  const [notes, write] = useState(original?.notes ?? '')
  const [assignees, assign] = useState(original ? owners(original) : [])
  const [layer, changeLayer] = useState<Layer | ''>(() => {
    if (original) return layerOf(original.context)
    const preferred: Layer[] =
      place.id === 'stacks' ? ['work', 'personal', UNSORTED] : ['personal', 'work', UNSORTED]
    return preferred.find((l) => actions.layers.has(l)) ?? ''
  })
  const [conflict, setConflict] = useState(false)
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim() || !layer || busy || !actions.layers.has(layer)) return
    if (!original) {
      save(
        async () =>
          (await actions.addTask(title.trim(), undefined, undefined, day ? parseLocalYmd(day) : undefined, {
            id: key,
            place: room,
            context: layer === UNSORTED ? null : layer,
            bucket: 'someday',
            isAllDay: true,
            notes: notes.trim() || undefined,
            assignedTo: assignees[0] ?? null,
            assignedToAll: assignees.length ? assignees : undefined,
          })) === key,
        key,
      )
      return
    }
    if (!task || !Object.is(original.updatedAt?.getTime(), task.updatedAt?.getTime())) {
      setConflict(true)
      return
    }
    // Only patch fields the person actually edited. A deadline, a focus day
    // and a scheduled appointment are different things.
    const patch: Partial<Task> = {}
    if (title.trim() !== original.title) patch.title = title.trim()
    if (notes !== (original.notes ?? '')) patch.notes = notes || undefined
    if (due !== date(original.dueOn)) patch.dueOn = due ? parseLocalYmd(due) : undefined
    if (room !== original.place) patch.place = room
    if (assignees.join() !== owners(original).join()) {
      patch.assignedTo = assignees[0]
      patch.assignedToAll = assignees
    }
    if (day !== date(original.scheduledFor)) {
      const next = day ? parseLocalYmd(day) : undefined
      const prev = original.scheduledFor
      if (next && prev)
        next.setHours(prev.getHours(), prev.getMinutes(), prev.getSeconds(), prev.getMilliseconds())
      patch.scheduledFor = next
      patch.isAllDay = next ? (prev ? original.isAllDay : true) : undefined
      if (!next && !original.commitments?.some((c) => c.status === 'open')) patch.bucket = 'someday'
    }
    save(async () => !Object.keys(patch).length || !!(await actions.updateTask(original.id, patch)), original.id)
  }
  return (
    <form onSubmit={submit}>
      <small>
        {place.name}
        {original && ' · ' + timing(original)}
      </small>
      <fieldset disabled={busy}>
        <label>
          Task
          <input
            autoFocus
            data-first
            required
            value={title}
            placeholder="What needs doing?"
            onChange={(e) => name(e.target.value)}
          />
        </label>
        <div className="sc-fields">
          <label>
            Room
            <select value={room} onChange={(e) => choose(e.target.value)}>
              {!place.rooms.some((r) => r.id === place.id) && <option value={place.id}>General</option>}
              {place.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Scheduled day
            <input
              type="date"
              max={date(original?.endsOn) || '9999-12-31'}
              required={!!original?.endsOn}
              value={day}
              onChange={(e) => schedule(e.target.value)}
            />
          </label>
        </div>
        {!day && !original && <small>Leave the day blank to keep this in Later.</small>}
        {original?.dueOn && (
          <label>
            Due date
            <input type="date" value={due} onChange={(e) => deadline(e.target.value)} />
          </label>
        )}
        {!original && (
          <label>
            Visibility
            <select
              required
              value={layer}
              onChange={(e) => {
                changeLayer(e.target.value as Layer)
                assign([])
              }}
            >
              {!layer && <option value="">Choose who can see this</option>}
              {Array.from(actions.layers).map((l) => (
                <option value={l} key={l}>
                  {LAYER_LABELS[l]} · {l === 'family' ? 'Shared with family' : 'Only me'}
                </option>
              ))}
            </select>
          </label>
        )}
        {layer === 'family' && actions.familyMembers.length > 0 && (
          <details>
            <summary>
              Assigned to{' '}
              {assignees
                .map((id) => actions.familyMembers.find((m) => m.id === id)?.name || 'Member')
                .join(', ') || 'no one'}
            </summary>
            {actions.familyMembers.map((m) => (
              <label key={m.id} className="sc-step">
                <input
                  type="checkbox"
                  checked={assignees.includes(m.id)}
                  onChange={(e) =>
                    assign(e.target.checked ? [...assignees, m.id] : assignees.filter((x) => x !== m.id))
                  }
                />
                {m.name}
              </label>
            ))}
          </details>
        )}
        {original?.notes && /<[a-z][^>]*>/i.test(original.notes) ? (
          <>
            <h3>Notes</h3>
            <Suspense fallback={<p>Loading notes…</p>}>
              <RichNotes content={notes} onChange={write} editable={!busy} />
            </Suspense>
          </>
        ) : (
          <label>
            Notes
            <textarea placeholder="Optional" value={notes} onChange={(e) => write(e.target.value)} />
          </label>
        )}
        {conflict && (
          <p role="alert">
            This task changed while you were editing. Cancel and open it again to see the latest version.
          </p>
        )}
        <div className="sc-task-actions">
          <button className="sc-cta" disabled={busy || !title.trim() || !layer}>
            {busy ? 'Saving…' : original ? 'Save changes' : 'Add task'}
          </button>
          <button type="button" onClick={cancel}>
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  )
}
