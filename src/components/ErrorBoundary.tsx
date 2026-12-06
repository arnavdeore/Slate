import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { clearCache } from '../lib/taskCache'

type Props = { children: ReactNode }
type State = { error: Error | null }

/**
 * The last line of defence. If any page throws while it is being drawn, React unmounts the whole tree and the person is
 * left with an empty gradient and no clue why (this happened after the status rename, when saved data still held the old
 * status codes). This catches it and shows the actual message instead, with a way to carry on.
 *
 * It must be a class: React has no hook for catching render errors.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Kept for anyone with the console open; the screen below is for everyone else.
    console.error('Slate crashed while drawing a page:', error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="box-border flex min-h-[var(--app-min-h)] items-center justify-center p-6 font-sans text-ink">
        <div
          role="alert"
          className="white box-border flex w-full max-w-[520px] flex-col gap-4 rounded-[34px] px-[34px] py-8"
        >
          <h1 className="m-0 text-[22px] font-extrabold tracking-[-0.01em]">Something went wrong</h1>
          <p className="m-0 text-sm leading-[1.6] text-muted">
            Slate hit an error while drawing this page. Your data is safe: nothing has been changed or lost. Reloading
            usually fixes it. If it keeps happening, send this message to whoever looks after Slate.
          </p>
          <pre className="m-0 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-[16px] bg-red-pastel px-4 py-3 text-xs leading-[1.55] text-red-dark">
            {error.message || String(error)}
          </pre>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="pillbtn dark h-12 px-7 text-sm" onClick={() => {
                // A bad saved copy can crash the app on every load, so a plain reload would crash again. Drop it first:
                // the real data is re-fetched from the server, so nothing is lost.
                clearCache()
                window.location.reload()
              }}>
              Reload
            </button>
            <button
              type="button"
              className="pillbtn light h-12 px-7 text-sm"
              onClick={() => {
                // Back to a known-good address, then a full reload so the router restarts clean.
                clearCache()
                window.location.hash = '#/'
                window.location.reload()
              }}
            >
              Go to start
            </button>
          </div>
        </div>
      </div>
    )
  }
}
