import type { LoadState } from '../lib/tasksDataContext'

type LoadPanelProps = {
  load: LoadState
  /** What is being waited for, such as "Loading your tasks…". */
  label: string
  error: string
  onRetry: () => void
}

/** The page-wide "Loading…" panel and the "Try again" panel. Shows nothing once the data is ready. */
export default function LoadPanel({ load, label, error, onRetry }: LoadPanelProps) {
  if (load === 'loading') {
    return (
      <div role="status" className="glass rounded-[30px] px-8 py-12 text-center text-sm font-semibold text-muted">
        {label}
      </div>
    )
  }
  if (load === 'error') {
    return (
      <div role="alert" className="glass flex flex-col items-center gap-4 rounded-[30px] px-8 py-12 text-center">
        <p className="m-0 max-w-[44ch] text-sm font-semibold leading-[1.6] text-red-dark">{error}</p>
        <button type="button" className="pillbtn dark h-11 px-6 text-sm" onClick={onRetry}>
          Try again
        </button>
      </div>
    )
  }
  return null
}
