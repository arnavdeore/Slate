import { statusNames } from '../data/tasks'
import type { EodUpdate, Task } from '../data/tasks'
import { TARGET_DEFAULT } from './profileApi'
import type { Profile } from './profileApi'

/*
 * A copy of the user's last-loaded tasks and EOD updates, kept in this browser (localStorage) so the pages can show something at
 * once on a refresh while the fresh data is still on its way from Supabase. It is private data, so:
 *  - it is stored per user id and wiped on sign-out (see AuthProvider);
 *  - it is only ever used to paint the screen first; the real data always replaces it a moment later;
 *  - anything unreadable or in the wrong shape is ignored, and every call is wrapped so private windows or blocked storage
 *    just mean "no saved copy", never an error.
 */

const PREFIX = 'slate:data:'
// Bumped to 2 on 2026-11-30 (old status codes) and to 3 on 2026-12-06: the new app ran against a database that still held
// the old codes and SAVED them under version 2, so those copies passed the checks and crashed the app on every load,
// even after the database was fixed. Version 3 throws them away; `looksLikeTask` now also refuses an unknown status,
// so a copy like that can never be trusted again.
const VERSION = 3

export type CachedData = { tasks: Task[]; log: EodUpdate[] }

/** True only for a status the app knows how to draw. Anything else would crash the page that paints the saved copy. */
function isKnownStatus(value: unknown): boolean {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(statusNames, value)
}

function looksLikeTask(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  const task = value as Record<string, unknown>
  return (
    typeof task.id === 'string' &&
    typeof task.title === 'string' &&
    typeof task.fixed === 'string' &&
    isKnownStatus(task.status) &&
    typeof task.estimateHours === 'number' &&
    typeof task.loggedHours === 'number'
  )
}

function looksLikeUpdate(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  return (
    typeof entry.id === 'string' &&
    typeof entry.date === 'string' &&
    typeof entry.hours === 'number' &&
    isKnownStatus(entry.statusAfter)
  )
}

/** The saved copy for this user, or null when there is none (or it cannot be trusted). */
export function readCache(userId: string): CachedData | null {
  try {
    const raw = localStorage.getItem(PREFIX + userId)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const { version, tasks, log } = parsed as { version?: unknown; tasks?: unknown; log?: unknown }
    if (version !== VERSION || !Array.isArray(tasks) || !Array.isArray(log)) return null
    if (!tasks.every(looksLikeTask) || !log.every(looksLikeUpdate)) return null
    return { tasks: tasks as Task[], log: log as EodUpdate[] }
  } catch {
    return null
  }
}

export function writeCache(userId: string, data: CachedData): void {
  try {
    localStorage.setItem(PREFIX + userId, JSON.stringify({ version: VERSION, ...data }))
  } catch {
    // Storage full or blocked: the app simply loads without a saved copy next time.
  }
}

// The signed-in person's name and job title, kept the same way (per user, wiped on sign-out) so the top bar shows the name at once.
const PROFILE_PREFIX = 'slate:profile:'

/** The saved name and job title for this user, or null when there is none (or it cannot be trusted). */
export function readProfileCache(userId: string): Profile | null {
  try {
    const raw = localStorage.getItem(PROFILE_PREFIX + userId)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const { name, title, targetPercent } = parsed as { name?: unknown; title?: unknown; targetPercent?: unknown }
    if (typeof name !== 'string' || typeof title !== 'string' || !name.trim()) return null
    // Copies saved before the target became a setting have no number; fall back rather than throw the copy away.
    const target = typeof targetPercent === 'number' && Number.isFinite(targetPercent) ? targetPercent : TARGET_DEFAULT
    return { name, title, targetPercent: target }
  } catch {
    return null
  }
}

export function writeProfileCache(userId: string, profile: Profile): void {
  try {
    localStorage.setItem(PROFILE_PREFIX + userId, JSON.stringify(profile))
  } catch {
    // Storage full or blocked: the name simply loads without a saved copy next time.
  }
}

/** Removes every saved copy (all users): the tasks and the profile. Called on sign-out. */
export function clearCache(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX) || key.startsWith(PROFILE_PREFIX)) localStorage.removeItem(key)
    }
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
