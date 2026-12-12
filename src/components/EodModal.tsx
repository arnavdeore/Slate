import { useState } from 'react'
import type { Mood } from '../data/dashboard'
import { statusNames } from '../data/tasks'
import type { NewEodUpdate, Task, TaskStatus } from '../data/tasks'
import { daysBetween, formatIso, weekdayOfIso } from '../lib/dates'
import Modal from './Modal'
import { SHEET_FOOTER } from './sheetFooter'
import { STATUS_COLOUR } from './statusColours'

const MOODS: Mood[] = ['On track', 'At risk', 'Blocked']
const STATUS_KEYS = Object.keys(statusNames) as TaskStatus[]

type Form = {
  taskId: string
  /** The day the work was done (YYYY-MM-DD). Starts on today; change it to log a day you missed. */
  date: string
  /** Kept as text while typing; turned into a number when the form is checked. */
  hours: string
  /** '' until a task is picked or the status is changed by hand; then the task's own status is used. */
  status: TaskStatus | ''
  mood: Mood
  comment: string
  next: string
}

/** The rules from docs/design-notes.md ("Validation"). Returns the messages to show, empty when the form is fine. */
function check(form: Form, task: Task | undefined, today: string): string[] {
  const errors: string[] = []
  if (!task) errors.push('Pick the task this update is about.')
  if (!form.date) errors.push('Pick the day this update is for.')
  else if (form.date > today) errors.push('Pick today or an earlier day. An update cannot be for a day that has not happened yet.')
  if (!form.comment.trim()) errors.push('Write a short update about the task.')
  const hours = form.hours === '' ? 0 : Number(form.hours)
  if (Number.isNaN(hours) || hours < 0 || hours > 24) errors.push('Hours should be between 0 and 24.')
  return errors
}

type EodModalProps = {
  /** Today on this device (YYYY-MM-DD). The day field starts here and cannot go past it. */
  today: string
  /** All tasks; only the ones that are not done can be picked. */
  tasks: Task[]
  /** The task to preselect (when opened from a card's "Log update"), or '' for none. */
  initialTaskId: string
  onClose: () => void
  /** Saves the update. Resolves to null on success (the page closes the pop-up) or a message to show if it failed. */
  onSave: (update: NewEodUpdate) => Promise<string | null>
}

/** The "EOD update" pop-up. Layout from design/Tasks.dc.html. */
export default function EodModal({ today, tasks, initialTaskId, onClose, onSave }: EodModalProps) {
  const openTasks = tasks.filter((task) => task.status !== 'completed')
  const first = tasks.find((task) => task.id === initialTaskId)
  const [form, setForm] = useState<Form>({
    taskId: first ? first.id : '',
    date: today,
    hours: '',
    status: first ? first.status : '',
    mood: 'On track',
    comment: '',
    next: '',
  })
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const task = tasks.find((item) => item.id === form.taskId)

  const isToday = form.date === today
  // The day in plain words, e.g. "Monday, 7 Dec: 5 days ago." An unset or future date gets no note (the check explains it).
  const ago = form.date ? daysBetween(form.date, today) : 0
  const finishing = (form.status || task?.status) === 'completed'
  let dayNote = ''
  if (form.date && ago > 0) {
    dayNote = `${weekdayOfIso(form.date)}, ${formatIso(form.date)}: ${ago === 1 ? 'yesterday' : `${ago} days ago`}. The hours and status below count for that day.`
    if (finishing && task && task.status !== 'completed') {
      dayNote += ` The task will count as finished on ${formatIso(form.date)}.`
    }
  }

  function set<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function reset() {
    setForm({ taskId: '', date: today, hours: '', status: '', mood: 'On track', comment: '', next: '' })
    setErrors([])
  }

  async function submit() {
    if (busy) return
    const problems = check(form, task, today)
    setErrors(problems)
    if (problems.length > 0 || !task) return
    setBusy(true)
    const failure = await onSave({
      taskId: task.id,
      date: form.date,
      hours: form.hours === '' ? 0 : Number(form.hours),
      mood: form.mood,
      statusAfter: form.status || task.status,
      comment: form.comment.trim(),
      next: form.next.trim(),
    })
    setBusy(false)
    // On success the page closes this pop-up; on failure it stays open with the form as typed.
    if (failure) setErrors([failure])
  }

  return (
    <Modal
      title="EOD update"
      subtitle="Log what you did on the day you choose. Hours here feed your performance report."
      onClose={onClose}
    >
      <div className="flex flex-col gap-[18px]">
        {errors.length > 0 && (
          <div
            role="alert"
            className="flex flex-col gap-1.5 rounded-[18px] bg-red-pastel px-[18px] py-4 text-[13.5px] font-semibold leading-[1.5] text-red-dark"
          >
            {errors.map((message) => (
              <span key={message}>{message}</span>
            ))}
          </div>
        )}

        <div className="grp">
          <span className="grph">Which task is this about?</span>
          <div className="flex max-h-[252px] flex-col gap-2.5 overflow-y-auto px-0.5 pb-1.5 pt-0.5">
            {openTasks.map((item) => {
              const on = item.id === form.taskId
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`pickrow${on ? ' on' : ''}`}
                  aria-pressed={on}
                  onClick={() => setForm((current) => ({ ...current, taskId: item.id, status: item.status }))}
                >
                  <span className="min-w-0">{item.title}</span>
                  <span
                    className={`flex-none rounded-full px-[11px] py-1 text-[11.5px] font-bold ${STATUS_COLOUR[item.status]}`}
                  >
                    {statusNames[item.status]}
                  </span>
                </button>
              )
            })}
            {openTasks.length === 0 && <span className="text-[13px] text-muted">No open tasks to update.</span>}
          </div>
        </div>

        <div className="grp">
          <span className="grph">{isToday ? 'Today' : 'That day'}</span>
          <label className="lbl">
            For which day?
            <input
              className="fld"
              type="date"
              max={today}
              value={form.date}
              onChange={(event) => set('date', event.target.value)}
            />
          </label>
          {/* Says in words what the chosen day means, so a wrong date is spotted before saving. */}
          {dayNote && <p className="m-0 -mt-1 text-[13px] leading-[1.6] text-muted">{dayNote}</p>}
          <div className="grid grid-cols-2 gap-3 md:gap-[18px]">
            <label className="lbl">
              {isToday ? 'Hours spent today' : 'Hours spent that day'}
              <input
                className="fld"
                type="number"
                min="0"
                max="24"
                step="0.5"
                placeholder="0"
                value={form.hours}
                onChange={(event) => set('hours', event.target.value)}
              />
            </label>
            <label className="lbl">
              {isToday ? 'Status after today' : 'Status after that day'}
              <select
                className="fld"
                value={form.status || 'progress'}
                onChange={(event) => set('status', event.target.value as TaskStatus)}
              >
                {STATUS_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {statusNames[key]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="lbl">
            How did it go?
            <div className="seg" role="group" aria-label="How did it go">
              {MOODS.map((mood) => (
                <button
                  key={mood}
                  type="button"
                  className={`segb${form.mood === mood ? ' on' : ''}`}
                  aria-pressed={form.mood === mood}
                  onClick={() => set('mood', mood)}
                >
                  {mood}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grp">
          <span className="grph">Your update</span>
          <label className="lbl">
            {isToday ? 'Today’s update' : 'That day’s update'}
            <textarea
              className="fld"
              rows={4}
              placeholder="What did you finish, and what is left?"
              value={form.comment}
              onChange={(event) => set('comment', event.target.value)}
            />
          </label>
          <label className="lbl">
            Tomorrow or blockers (optional)
            <input
              className="fld"
              type="text"
              placeholder="What comes next, or what is stopping you?"
              value={form.next}
              onChange={(event) => set('next', event.target.value)}
            />
          </label>
        </div>

        <div className={`flex flex-wrap gap-3.5 ${SHEET_FOOTER}`}>
          <button
            type="button"
            className="pillbtn light h-[54px] flex-[1_1_160px] bg-[#F1F4FB] text-[15px] shadow-none"
            onClick={reset}
          >
            Clear
          </button>
          <button
            type="button"
            className="pillbtn dark h-[54px] flex-[2_1_260px] text-[15px]"
            onClick={submit}
            disabled={busy}
            aria-busy={busy}
          >
            {busy ? 'Saving…' : 'Save EOD update'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
