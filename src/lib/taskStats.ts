import type { EodUpdate, Task } from '../data/tasks'
import { daysBetween } from './dates'

/** Tasks that are not done yet. */
export function openTasks(tasks: Task[]): Task[] {
  return tasks.filter((task) => task.status !== 'completed')
}

/** Open tasks whose fixed date is before `today` (ISO dates compare correctly as text). */
export function overdueCount(tasks: Task[], today: string): number {
  return openTasks(tasks).filter((task) => task.fixed < today).length
}

/** Open tasks with a fixed date from today up to 6 days ahead (the next 7 days, today included). */
export function dueInWeekCount(tasks: Task[], today: string): number {
  return openTasks(tasks).filter((task) => {
    const days = daysBetween(today, task.fixed)
    return days >= 0 && days <= 6
  }).length
}

/** Hours written up on `date`, rounded to one decimal. */
export function hoursLoggedOn(log: EodUpdate[], date: string): number {
  const total = log.filter((entry) => entry.date === date).reduce((sum, entry) => sum + entry.hours, 0)
  return Math.round(total * 10) / 10
}

/** How many different tasks got an update on `date`. */
export function tasksLoggedOn(log: EodUpdate[], date: string): number {
  return new Set(log.filter((entry) => entry.date === date).map((entry) => entry.taskId)).size
}

/** The outcome of finishing a task on a given day, against its FIXED deadline. */
export type FinishVerdict = {
  onTime: boolean
  /** Whole days away from the fixed date: early when on time, late when delayed. 0 = on the day. */
  days: number
  /** "On time" or "Delayed". */
  headline: string
  /** "1 day before the fixed date", "On the fixed date" or "2 days after the fixed date". */
  detail: string
}

/**
 * Was a task finished on `finishedIso` on time or delayed? Only the FIXED date counts (the same rule the Performance page
 * uses): finishing on the fixed date is on time, and one day after is delayed. Both are ISO dates (YYYY-MM-DD).
 */
export function finishVerdict(fixedIso: string, finishedIso: string): FinishVerdict {
  const after = daysBetween(fixedIso, finishedIso)
  const plural = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`
  if (after <= 0) {
    return {
      onTime: true,
      days: -after,
      headline: 'On time',
      detail: after === 0 ? 'On the fixed date' : `${plural(-after)} before the fixed date`,
    }
  }
  return { onTime: false, days: after, headline: 'Delayed', detail: `${plural(after)} after the fixed date` }
}
