/**
 * Idle sign-out: a signed-in person who does nothing for IDLE_LIMIT_MS is signed out.
 *
 * "Last active" is kept in localStorage (not in memory) for two reasons: activity in ANY open tab counts, and the clock
 * survives a closed browser, so opening Slate hours later asks for the password instead of resuming. Time is compared with
 * Date.now(), never counted by a timer, because timers stop while a laptop sleeps.
 */

export const IDLE_LIMIT_MS = 30 * 60 * 1000

const ACTIVE_KEY = 'slate:last-active'
const NOTICE_KEY = 'slate:idle-notice'

/** Writes are throttled: mouse movement fires constantly and storage writes are not free. */
const WRITE_EVERY_MS = 5_000

function read(): number | null {
  try {
    const value = Number(localStorage.getItem(ACTIVE_KEY))
    return Number.isFinite(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

/** Records "the person is here right now". */
export function markActive(): void {
  try {
    localStorage.setItem(ACTIVE_KEY, String(Date.now()))
  } catch {
    /* storage blocked: nothing to remember, the in-tab check below still works */
  }
}

/** Forgets the clock (used on sign-out, so the next sign-in starts fresh). */
export function clearActive(): void {
  try {
    localStorage.removeItem(ACTIVE_KEY)
  } catch {
    /* ignore */
  }
}

/** True when the last recorded activity is older than the limit. No record at all counts as active (a first run). */
export function isIdleTooLong(now = Date.now()): boolean {
  const last = read()
  return last !== null && now - last > IDLE_LIMIT_MS
}

/** Leaves a note for the Login page, so it can say WHY the person was signed out. */
export function leaveIdleNotice(): void {
  try {
    sessionStorage.setItem(NOTICE_KEY, '1')
  } catch {
    /* ignore */
  }
}

/** True when the person was just signed out for being idle. (Not removed on read: React may render twice.) */
export function hasIdleNotice(): boolean {
  try {
    return sessionStorage.getItem(NOTICE_KEY) === '1'
  } catch {
    return false
  }
}

/** Removes the note once the person has signed in again. */
export function clearIdleNotice(): void {
  try {
    sessionStorage.removeItem(NOTICE_KEY)
  } catch {
    /* ignore */
  }
}

/**
 * Starts watching. Calls `onIdle` once when the limit passes. Returns a function that stops watching.
 * Activity = moving, clicking, typing, scrolling or touching anything in any tab.
 */
export function watchIdle(onIdle: () => void): () => void {
  let lastWrite = 0
  let lastCheck = 0
  markActive()

  const onActivity = () => {
    const now = Date.now()
    // Mouse movement fires constantly, so read storage at most once a second. After a sleep the gap is long, so the
    // first event still checks.
    if (now - lastCheck < 1_000) return
    lastCheck = now
    // If the limit already passed (the tab was asleep), activity must NOT quietly revive the session: check first.
    if (isIdleTooLong(now)) {
      onIdle()
      return
    }
    if (now - lastWrite > WRITE_EVERY_MS) {
      lastWrite = now
      markActive()
    }
  }
  const check = () => {
    if (isIdleTooLong()) onIdle()
  }

  const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'] as const
  for (const name of events) window.addEventListener(name, onActivity, { passive: true })
  document.addEventListener('visibilitychange', check)
  window.addEventListener('focus', check)
  const timer = window.setInterval(check, 30_000)

  return () => {
    for (const name of events) window.removeEventListener(name, onActivity)
    document.removeEventListener('visibilitychange', check)
    window.removeEventListener('focus', check)
    window.clearInterval(timer)
  }
}
