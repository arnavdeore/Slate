import { useState } from 'react'
import type { Task } from '../data/tasks'
import { daysBetween, formatIso, weekdayOfIso } from '../lib/dates'
import { finishVerdict } from '../lib/taskStats'
import Modal from './Modal'
import { SHEET_FOOTER } from './sheetFooter'

type MarkDoneModalProps = {
  task: Task
  /** Today on this device (YYYY-MM-DD). The finish day starts here and cannot go past it. */
  today: string
  /** The day the work probably began, worked out from the task's first EOD update; '' when there is none. */
  suggestedStart: string
  onClose: () => void
  /** Completes the task. Resolves to null on success (the page closes the dialog) or a message to show if it failed. */
  onConfirm: (dates: { startedOn: string; finishedOn: string }) => Promise<string | null>
}

/**
 * The "Mark as done" dialog. Asks when the work really started and finished. The FINISH date is the one that counts: it
 * becomes the task's completion date, so on time or delayed follows the day the work was done, not the day the button was
 * pressed. The dialog says which it will be before you confirm.
 */
export default function MarkDoneModal({ task, today, suggestedStart, onClose, onConfirm }: MarkDoneModalProps) {
  // A start already recorded on the task wins over the suggestion; the suggestion only fills an empty field.
  const [startedOn, setStartedOn] = useState(task.startedOn || suggestedStart)
  const [finishedOn, setFinishedOn] = useState(today)
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const usable = finishedOn !== '' && finishedOn <= today
  const verdict = usable ? finishVerdict(task.fixed, finishedOn) : null
  const ago = finishedOn ? daysBetween(finishedOn, today) : 0

  function check(): string[] {
    const problems: string[] = []
    if (!finishedOn) problems.push('Pick the day you actually finished.')
    else if (finishedOn > today) problems.push('Pick today or an earlier day. A task cannot be finished on a day that has not happened yet.')
    if (startedOn && finishedOn && startedOn > finishedOn) problems.push('You cannot have finished before you started.')
    if (startedOn && startedOn > today) problems.push('The start day cannot be in the future.')
    return problems
  }

  async function submit() {
    if (busy) return
    const problems = check()
    setErrors(problems)
    if (problems.length > 0) return
    setBusy(true)
    const failure = await onConfirm({ startedOn, finishedOn })
    setBusy(false)
    // On success the page closes this dialog; on failure it stays open with the dates as typed.
    if (failure) setErrors([failure])
  }

  return (
    <Modal
      title="Mark as done"
      subtitle="Tell Slate when the work really happened. The finish date decides whether the task was on time or delayed."
      onClose={onClose}
    >
      <div className="flex flex-col gap-[18px]">
        {errors.length > 0 && (
          <div
            role="alert"
            className="flex flex-col gap-1.5 rounded-[18px] bg-red-pastel px-[18px] py-4 text-[13.5px] font-semibold leading-[1.5] text-red-dark"
          >
            {errors.map((message) => (
              <span key={message}>{message}</span>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[18px] bg-[#F4F7FD] px-[18px] py-3.5">
          <span className="min-w-0 text-[15px] font-bold">{task.title}</span>
          <span className="rounded-full border border-[#F3BFBF] bg-red-pastel px-[11px] py-[3px] text-xs font-semibold text-red-dark">
            Fixed {formatIso(task.fixed)}
          </span>
        </div>

        <div className="grp">
          <label className="lbl">
            Actually started (optional)
            <input
              className="fld"
              type="date"
              max={today}
              value={startedOn}
              onChange={(event) => setStartedOn(event.target.value)}
            />
          </label>
          {!task.startedOn && suggestedStart && startedOn === suggestedStart && (
            <p className="m-0 -mt-1 text-[13px] leading-[1.6] text-muted">
              Suggested from your first EOD update. Change it if it is wrong.
            </p>
          )}

          <label className="lbl">
            Actually finished
            <input
              className="fld"
              type="date"
              max={today}
              value={finishedOn}
              onChange={(event) => setFinishedOn(event.target.value)}
            />
          </label>
          {finishedOn && ago > 0 && (
            <p className="m-0 -mt-1 text-[13px] leading-[1.6] text-muted">
              {weekdayOfIso(finishedOn)}, {formatIso(finishedOn)}: {ago === 1 ? 'yesterday' : `${ago} days ago`}.
            </p>
          )}
        </div>

        {/* The result, worked out live from the finish date, so it is clear before anything is saved. */}
        {verdict && (
          <div
            role="status"
            className={`flex flex-col gap-0.5 rounded-[18px] px-[18px] py-3.5 ${
              verdict.onTime ? 'bg-green-pastel text-green-dark' : 'bg-red-pastel text-red-dark'
            }`}
          >
            <span className="text-[15px] font-extrabold">{verdict.headline}</span>
            <span className="text-[13px] font-semibold">{verdict.detail}</span>
          </div>
        )}

        <div className={`flex flex-wrap gap-3.5 ${SHEET_FOOTER}`}>
          <button
            type="button"
            className="pillbtn light h-[54px] flex-[1_1_160px] bg-[#F1F4FB] text-[15px] shadow-none"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="pillbtn dark h-[54px] flex-[2_1_260px] text-[15px]"
            onClick={submit}
            disabled={busy}
            aria-busy={busy}
          >
            {busy ? 'Saving…' : 'Mark as done'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
