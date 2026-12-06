// Types and names for the Tasks page. The data itself comes from Supabase (see src/lib/tasksApi.ts).
import type { CategoryKey, Mood } from './dashboard'

export type TaskStatus = 'pending' | 'progress' | 'uat' | 'completed'
export type Priority = 'low' | 'medium' | 'high'

export const statusNames: Record<TaskStatus, string> = {
  // The words on screen. They match the codes stored in the database one for one (renamed together on 2026-11-30,
  // see supabase/rename-status-values.sql), so a future reword must change BOTH or saving will fail the check rule.
  pending: 'Pending',
  progress: 'In progress',
  uat: 'UAT',
  completed: 'Completed',
}

/** How a task repeats. See supabase/repeat-tasks.sql and src/lib/repeat.ts. */
export type RepeatRule = 'daily' | 'workday' | 'weekly' | 'fortnightly' | 'monthly' | 'custom'

/** The order the Repeat list shows, commonest first. The names live in src/lib/repeat.ts (`repeatNames`). */
export const repeatOrder: RepeatRule[] = ['workday', 'daily', 'weekly', 'fortnightly', 'monthly', 'custom']

/** Monday first, matching the rest of the app. The numbers are ISO weekdays: 1 = Monday ... 7 = Sunday. */
export const weekdayPicks: { day: number; label: string }[] = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 7, label: 'Sun' },
]

export type Task = {
  id: string
  title: string
  category: CategoryKey
  priority: Priority
  /**
   * ISO dates, YYYY-MM-DD, in the order they happen. `start` is the day you plan to BEGIN and `tentative` is your own
   * target for finishing; both are optional and empty when not set. `fixed` is the committed date and is required -
   * it is the only one the on-time score is measured against.
   */
  start: string
  tentative: string
  fixed: string
  status: TaskStatus
  estimateHours: number
  loggedHours: number
  /** ISO date the task was MARKED Completed, or '' while it is open. The only date the on-time score uses. */
  completedOn: string
  /** What actually happened, typed by the user. Optional, '' when not set, and nothing is scored against them. */
  startedOn: string
  finishedOn: string
  /** When the task was marked Completed, to the minute. Set by the database, never by the form. '' while open. */
  submittedAt: string
  notes: string
  /** How the task repeats, or '' when it does not. Only one copy is ever open; finishing it creates the next. */
  repeat: RepeatRule | ''
  /** 'custom' only: the weekdays it falls on, 1 = Monday ... 7 = Sunday. Empty for every other rule. */
  repeatDays: number[]
}

/** What the Add task form hands over; the page adds the id, the logged hours and the completed date. */
export type NewTask = Omit<Task, 'id' | 'loggedHours' | 'completedOn' | 'submittedAt'>

/** The fields the Edit task pop-up can change (everything the Add task form has, including the status). */
export type TaskEdits = NewTask

/** What the EOD update form hands over; the page adds the id, the date and the task title. */
export type NewEodUpdate = Omit<EodUpdate, 'id' | 'date' | 'title'>

export type EodUpdate = {
  id: string
  /** ISO date */
  date: string
  taskId: string
  title: string
  hours: number
  mood: Mood
  statusAfter: TaskStatus
  comment: string
  next: string
}
