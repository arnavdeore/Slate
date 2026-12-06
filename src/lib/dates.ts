const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Today's date on this device as an ISO date (YYYY-MM-DD). Built from local time, not UTC, so an evening in India is still today. */
export function todayIso(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** Index of a date's weekday with Monday = 0 … Sunday = 6 (the week starts Monday). */
export function mondayIndex(date: Date): number {
  return (date.getDay() + 6) % 7
}

/** The seven days of the week that contains `date`, Monday first. */
export function weekDates(date: Date): Date[] {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - mondayIndex(date))
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i))
}

/** Whole days from one ISO date (YYYY-MM-DD) to another; negative when `toIso` is earlier. */
export function daysBetween(fromIso: string, toIso: string): number {
  const utc = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((utc(toIso) - utc(fromIso)) / 86400000)
}

/** An ISO date (YYYY-MM-DD) as "13 Oct", or "not set" when empty. */
export function formatIso(iso: string): string {
  if (!iso) return 'not set'
  const [, month, day] = iso.split('-').map(Number)
  return `${day} ${MONTHS[month - 1]}`
}

/**
 * A database timestamp as "6 Dec 2026, 18:42", in this device's own time zone, or '' when there is none.
 * Used for the moment a task was marked Completed, which is the one place Slate records a TIME as well as a date.
 */
export function formatStamp(iso: string): string {
  if (!iso) return ''
  const when = new Date(iso)
  if (Number.isNaN(when.getTime())) return ''
  const clock = `${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`
  return `${when.getDate()} ${MONTHS[when.getMonth()]} ${when.getFullYear()}, ${clock}`
}

/** "Mon", "Tue" … for an ISO date (YYYY-MM-DD). */
export function weekdayOfIso(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
}

/** "16 Oct" */
export function shortDate(date: Date): string {
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`
}

/** "Good morning" / "Good afternoon" / "Good evening" from the clock. */
export function greeting(date: Date): string {
  const hour = date.getHours()
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}

/** "Fri, 16 Oct 2026" */
export function longDate(date: Date): string {
  return `${WEEKDAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`
}
