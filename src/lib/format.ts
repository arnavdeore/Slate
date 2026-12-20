/** "1 task", "2 tasks". */
export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/** Rounded to one decimal: 4.499999 -> 4.5, 3 -> 3. */
export function round1(value: number): number {
  return Math.round(value * 10) / 10
}
