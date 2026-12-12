import { categoryNames } from '../data/dashboard'
import type { CategoryKey, Mood } from '../data/dashboard'
import { statusNames } from '../data/tasks'
import type { EodUpdate, NewEodUpdate, NewTask, Priority, RepeatRule, Task, TaskEdits, TaskStatus } from '../data/tasks'
import { daysBetween } from './dates'
import { addDays, nextDueAfter } from './repeat'
import { supabase } from './supabase'

/*
 * Every Supabase call for the Tasks page lives here. The database stores facts (see supabase/schema.sql):
 *  - a task has no "logged hours"; they are the sum of that task's EOD updates, worked out in `loadTasksAndLog`;
 *  - an empty tentative or completed date is NULL in the database and '' in the app;
 *  - an EOD update has no title; it is taken from the task.
 * Row Level Security limits every query to the signed-in user, and `user_id` fills itself in.
 */

type TaskRow = {
  id: string
  title: string
  category: CategoryKey
  priority: Priority
  status: TaskStatus
  start_date: string | null
  tentative_date: string | null
  fixed_date: string
  estimate_hours: number | string
  completed_on: string | null
  started_on: string | null
  submitted_at: string | null
  notes: string
  repeat_rule: RepeatRule | null
  repeat_days: number[] | null
}

type EodRow = {
  id: string
  task_id: string
  entry_date: string
  hours: number | string
  mood: Mood
  status_after: TaskStatus
  comment: string
  next_step: string
}

/** A message that is safe to show for any caught error. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.'
}

/** What the screens need to know about a failed request, in words that are safe to show. */
function failure(error: { code?: string; message?: string; status?: number }): Error {
  if (error.code === '42501' || error.code === 'PGRST301' || error.status === 401) {
    return new Error('You were signed out. Sign in again and retry.')
  }
  if (error.code === '23514' || error.code === '22003') {
    return new Error('One of the values is not allowed (for example hours outside 0 to 24). Check the form and retry.')
  }
  if (/fetch|network|timeout/i.test(error.message ?? '')) {
    return new Error('Could not reach the server. Check your internet connection and try again.')
  }
  return new Error('Could not save that. Try again in a moment.')
}

/**
 * Refuses data the app cannot draw, with a message that says WHAT is wrong and WHICH database it came from.
 *
 * Without this, one unrecognised value (for example the old status word "todo" left in a database that was never
 * migrated) made a lookup return `undefined`, a property read threw, and the whole page went blank or showed a message
 * about 'colour' that pointed at nothing. Every dropdown-like column is checked here, once, where rows enter the app.
 */
const PRIORITIES = ['low', 'medium', 'high']
const MOODS = ['On track', 'At risk', 'Blocked']

function databaseName(): string {
  try {
    return new URL(import.meta.env.VITE_SUPABASE_URL).host.split('.')[0] || 'unknown'
  } catch {
    return 'unknown'
  }
}

function unexpectedValue(what: string, value: unknown, where: string): Error {
  const old = value === 'todo' || value === 'waiting' || value === 'done'
  return new Error(
    `The database this app is connected to (project "${databaseName()}") holds ${what} "${String(value)}" ${where}, which this ` +
      `version of Slate does not recognise.` +
      (old
        ? ' That is an OLD status word: the status rename (supabase/rename-status-values.sql) has not been applied to THIS ' +
          'project. Check the project name at the top of your Supabase dashboard matches, then run the SQL there.'
        : ' Check that the latest SQL files have been run on this project.'),
  )
}

function checkTaskRow(row: TaskRow): void {
  const where = `on the task "${row.title}"`
  if (!Object.prototype.hasOwnProperty.call(statusNames, row.status)) throw unexpectedValue('the status', row.status, where)
  if (!Object.prototype.hasOwnProperty.call(categoryNames, row.category)) {
    throw unexpectedValue('the category', row.category, where)
  }
  if (!PRIORITIES.includes(row.priority)) throw unexpectedValue('the priority', row.priority, where)
}

function checkEodRow(row: EodRow): void {
  const where = 'on an end-of-day update'
  if (!Object.prototype.hasOwnProperty.call(statusNames, row.status_after)) {
    throw unexpectedValue('the status', row.status_after, where)
  }
  if (!MOODS.includes(row.mood)) throw unexpectedValue('the mood', row.mood, where)
}

function toTask(row: TaskRow, loggedHours: number): Task {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    priority: row.priority,
    start: row.start_date ?? '',
    tentative: row.tentative_date ?? '',
    fixed: row.fixed_date,
    status: row.status,
    estimateHours: Number(row.estimate_hours),
    loggedHours: Math.round(loggedHours * 100) / 100,
    completedOn: row.completed_on ?? '',
    startedOn: row.started_on ?? '',
    submittedAt: row.submitted_at ?? '',
    notes: row.notes,
    repeat: row.repeat_rule ?? '',
    repeatDays: row.repeat_days ?? [],
  }
}

/** The two repeat columns as the database wants them: a rule of '' is NULL, and only 'custom' stores weekdays. */
function repeatColumns(task: { repeat: RepeatRule | ''; repeatDays: number[] }) {
  return {
    repeat_rule: task.repeat || null,
    repeat_days: task.repeat === 'custom' && task.repeatDays.length > 0 ? [...task.repeatDays].sort() : null,
  }
}

/** Open tasks by fixed date (most urgent first); finished tasks after them, newest first. Same order as a reload gives. */
export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const aDone = a.status === 'completed'
    const bDone = b.status === 'completed'
    if (aDone !== bDone) return aDone ? 1 : -1
    if (aDone) return b.completedOn.localeCompare(a.completedOn)
    return a.fixed.localeCompare(b.fixed) || a.title.localeCompare(b.title)
  })
}

/** Loads all of the user's tasks and EOD updates (newest first), with each task's logged hours added up. */
export async function loadTasksAndLog(): Promise<{ tasks: Task[]; log: EodUpdate[] }> {
  const [taskResult, eodResult] = await Promise.all([
    supabase.from('tasks').select('*'),
    supabase
      .from('eod_updates')
      .select('*')
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false }),
  ])
  if (taskResult.error) throw failure(taskResult.error)
  if (eodResult.error) throw failure(eodResult.error)

  const taskRows = (taskResult.data ?? []) as TaskRow[]
  const eodRows = (eodResult.data ?? []) as EodRow[]

  // Check every row BEFORE any of it reaches a screen, so a bad value becomes a readable message rather than a crash.
  taskRows.forEach(checkTaskRow)
  eodRows.forEach(checkEodRow)

  const hoursByTask = new Map<string, number>()
  for (const row of eodRows) hoursByTask.set(row.task_id, (hoursByTask.get(row.task_id) ?? 0) + Number(row.hours))

  const tasks = sortTasks(taskRows.map((row) => toTask(row, hoursByTask.get(row.id) ?? 0)))
  const titles = new Map(tasks.map((task) => [task.id, task.title]))
  const log: EodUpdate[] = eodRows.map((row) => ({
    id: row.id,
    date: row.entry_date,
    taskId: row.task_id,
    title: titles.get(row.task_id) ?? 'Deleted task',
    hours: Number(row.hours),
    mood: row.mood,
    statusAfter: row.status_after,
    comment: row.comment,
    next: row.next_step,
  }))
  return { tasks, log }
}

/** Adds a task and returns it as saved. A task added already Completed is finished on `finishedOn` when given, else `today`. */
export async function insertTask(newTask: NewTask, today: string): Promise<Task> {
  const { data, error } = await supabase
    .from('tasks')
    .insert({
      title: newTask.title,
      category: newTask.category,
      priority: newTask.priority,
      status: newTask.status,
      start_date: newTask.start || null,
      started_on: newTask.startedOn || null,
      tentative_date: newTask.tentative || null,
      fixed_date: newTask.fixed,
      estimate_hours: newTask.estimateHours,
      completed_on: newTask.status === 'completed' ? newTask.finishedOn || today : null,
      notes: newTask.notes,
      ...repeatColumns(newTask),
    })
    .select()
    .single()
  if (error) throw failure(error)
  return toTask(data as TaskRow, 0)
}

/**
 * Changes a task's details and status. `completedOn` is the date the task was finished, or '' when the new status is not Done
 * (the database requires a completed date exactly when the status is Done).
 */
export async function updateTask(id: string, edits: TaskEdits, completedOn: string): Promise<void> {
  const { data, error } = await supabase
    .from('tasks')
    .update({
      status: edits.status,
      completed_on: completedOn || null,
      title: edits.title,
      category: edits.category,
      priority: edits.priority,
      start_date: edits.start || null,
      started_on: edits.startedOn || null,
      tentative_date: edits.tentative || null,
      fixed_date: edits.fixed,
      estimate_hours: edits.estimateHours,
      notes: edits.notes,
      ...repeatColumns(edits),
    })
    .eq('id', id)
    .select('id')
  if (error) throw failure(error)
  if (!data || data.length === 0) throw new Error('That task could not be found. Reload the page.')
}

/**
 * Creates the next copy of a repeating task, due after `markedOn` so a late finish never makes an overdue copy.
 * The new copy starts at To do with no hours and no EOD updates; the gap between the tentative and fixed dates is kept.
 * Resolves to null when the task does not repeat (or the rule cannot give a date), so the caller can always call it.
 */
export async function repeatTask(task: Task, markedOn: string): Promise<Task | null> {
  if (!task.repeat) return null
  const fixed = nextDueAfter(task.fixed, task.repeat, task.repeatDays, markedOn)
  if (!fixed) return null
  // Keep the start and tentative dates the same number of days before the fixed date as they were on this copy.
  const gap = task.tentative ? daysBetween(task.tentative, task.fixed) : 0
  const startGap = task.start ? daysBetween(task.start, task.fixed) : 0
  const next: NewTask = {
    title: task.title,
    category: task.category,
    priority: task.priority,
    start: task.start ? addDays(fixed, -startGap) : '',
    tentative: task.tentative ? addDays(fixed, -gap) : '',
    fixed,
    // A fresh copy has not been started or finished yet, whatever the task it came from recorded.
    startedOn: '',
    finishedOn: '',
    status: 'pending',
    estimateHours: task.estimateHours,
    notes: task.notes,
    repeat: task.repeat,
    repeatDays: task.repeatDays,
  }
  return insertTask(next, markedOn)
}

/** Deletes a task. Its EOD updates are deleted with it (the database does this, see supabase/schema.sql). */
export async function deleteTask(id: string): Promise<void> {
  const { data, error } = await supabase.from('tasks').delete().eq('id', id).select('id')
  if (error) throw failure(error)
  if (!data || data.length === 0) throw new Error('That task could not be found. Reload the page.')
}

/** Moves a task to another status. Done stamps today's date as completed; any other status clears it. */
export async function setTaskStatus(id: string, status: TaskStatus, today: string): Promise<void> {
  const { data, error } = await supabase
    .from('tasks')
    .update({ status, completed_on: status === 'completed' ? today : null })
    .eq('id', id)
    .select('id')
  if (error) throw failure(error)
  // Row Level Security answers "0 rows" (not an error) when a row is not yours or no longer exists.
  if (!data || data.length === 0) throw new Error('That task could not be found. Reload the page.')
}

/**
 * Marks a task Completed using the dates the user gave in the Mark as done dialog.
 *  - `finishedOn` becomes `completed_on`, the date the on-time score uses. So "on time or delayed" follows the day the
 *    work was really finished, not the day the button was pressed.
 *  - `startedOn` is a record only ('' clears it).
 * The real moment of pressing is stamped separately by a database trigger (`tasks.submitted_at`), so it is never lost.
 */
export async function completeTask(id: string, dates: { startedOn: string; finishedOn: string }): Promise<void> {
  const { data, error } = await supabase
    .from('tasks')
    .update({ status: 'completed', completed_on: dates.finishedOn, started_on: dates.startedOn || null })
    .eq('id', id)
    .select('id')
  if (error) throw failure(error)
  if (!data || data.length === 0) throw new Error('That task could not be found. Reload the page.')
}

/**
 * What saving an EOD update did:
 *  - 'saved'        the entry was logged AND the task's status was updated to match.
 *  - 'history-only' the entry was logged for an EARLIER day than the task's newest update, so it is history and the task's
 *                   current status was deliberately left alone.
 *  - 'logged-only'  the entry was logged but the task could not be changed (the hours still count).
 */
export type EodSaveResult = 'saved' | 'history-only' | 'logged-only'

/**
 * Saves an end-of-day update for the day in `update.date` (not necessarily today, so several days can be caught up in one
 * sitting). Adds the log entry, then sets the task's status to match, but ONLY when this is the newest-dated update for the
 * task. Otherwise logging Monday after Wednesday already said Completed would quietly reopen the task. Throws when nothing was
 * saved.
 */
export async function saveEodUpdate(update: NewEodUpdate): Promise<EodSaveResult> {
  // Is there already an update for a LATER day? Checked first, so a failure here saves nothing. Updates on the SAME day
  // count as older: the one saved last wins, as it always did.
  const newer = await supabase
    .from('eod_updates')
    .select('id')
    .eq('task_id', update.taskId)
    .gt('entry_date', update.date)
    .limit(1)
  if (newer.error) throw failure(newer.error)
  const decidesStatus = (newer.data ?? []).length === 0

  const { error: logError } = await supabase.from('eod_updates').insert({
    task_id: update.taskId,
    entry_date: update.date,
    hours: update.hours,
    mood: update.mood,
    status_after: update.statusAfter,
    comment: update.comment,
    next_step: update.next,
  })
  if (logError) throw failure(logError)

  if (!decidesStatus) return 'history-only'

  const { error: taskError } = await supabase
    .from('tasks')
    .update({
      // `notes` is the user's own description of the task and is NEVER touched here. It used to be overwritten with
      // the EOD comment, which silently destroyed whatever they had typed. The card shows the latest comment by
      // reading the eod_updates rows instead (see `latestUpdates` in Tasks.tsx).
      status: update.statusAfter,
      // THE ON-TIME RULE FOR A LATE UPDATE (decided 2026-12-12, Arnav was offered it and the default was applied): a task
      // finished by an update counts as finished on THAT UPDATE'S OWN DAY, so catching up on Thursday for a Monday finish is
      // not scored as late. To score by the day the button was pressed instead, replace `update.date` with today's date.
      // The real moment it was saved is recorded separately and untouched (tasks.submitted_at, set by a database trigger).
      completed_on: update.statusAfter === 'completed' ? update.date : null,
    })
    .eq('id', update.taskId)
  return taskError ? 'logged-only' : 'saved'
}
