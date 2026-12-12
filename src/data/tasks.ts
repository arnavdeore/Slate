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
  /**
   * The day the work was ACTUALLY FINISHED, as the user entered it when marking the task done, or '' while it is open.
   * This is the ONE finish date in Slate and the only one the on-time score uses (decided 2026-12-12: the date you give
   * decides on time or delayed, not the day you pressed the button). Past months can therefore change if a task is
   * entered late.
   */
  completedOn: string
  /** The day the work actually began, entered when marking the task done. Optional, '' when not set, and never scored. */
  startedOn: string
  /**
   * The real moment the task was marked Completed, to the minute. Set by a database trigger, never by a form, so it is the
   * honest record of when the button was pressed even when `completedOn` is a day earlier. '' while open.
   */
  submittedAt: string
  notes: string
  /** How the task repeats, or '' when it does not. Only one copy is ever open; finishing it creates the next. */
  repeat: RepeatRule | ''
  /** 'custom' only: the weekdays it falls on, 1 = Monday ... 7 = Sunday. Empty for every other rule. */
  repeatDays: number[]
}

/**
 * What the Add task form hands over; the page adds the id and the logged hours. `finishedOn` is the finish date typed for a
 * COMPLETED task (Edit pop-up); it is saved as `completedOn`. '' means "not given", and a task being completed then gets
 * today. The Add form never asks for it: a new task has not happened yet.
 */
export type NewTask = Omit<Task, 'id' | 'loggedHours' | 'completedOn' | 'submittedAt'> & { finishedOn: string }

/** The fields the Edit task pop-up can change (everything the Add task form has, including the status). */
export type TaskEdits = NewTask

/**
 * What the EOD update form hands over. The date is the day the WORK was done, chosen on the form (today by default), so an
 * update can be logged days later; the page adds the id and the task title.
 */
export type NewEodUpdate = Omit<EodUpdate, 'id' | 'title'>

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
