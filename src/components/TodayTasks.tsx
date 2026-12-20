import { Link } from 'react-router-dom'
import { categoryNames } from '../data/dashboard'
import type { Task } from '../data/tasks'
import { formatIso } from '../lib/dates'
import { round1 } from '../lib/format'
import { CATEGORY_STYLE, PRIORITY_STYLE } from './categoryStyles'

type TodayTasksProps = {
  /** Up to three open tasks to work on now (chosen by `todayFocus` in dashboardStats.ts). */
  tasks: Task[]
}

/** "Today's tasks": up to three task cards plus the focus footer. Layout from design/Main.dc.html. */
export default function TodayTasks({ tasks }: TodayTasksProps) {
  const planned = tasks.reduce((sum, task) => sum + task.estimateHours, 0)
  const logged = tasks.reduce((sum, task) => sum + task.loggedHours, 0)
  const focusPercent = planned === 0 ? 0 : Math.min(100, Math.round((logged / planned) * 100))

  return (
    <section className="white box-border flex min-w-0 flex-[1.6_1_560px] flex-col gap-[18px] rounded-[34px] px-6 py-[22px]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 text-[21px] font-bold">Today&rsquo;s tasks</h2>
        <Link
          to="/tasks"
          className="inline-flex h-9 items-center justify-center rounded-full bg-[#F1F4FB] px-5 text-[13px] font-bold text-navy no-underline transition hover:-translate-y-px hover:text-navy"
        >
          See all
        </Link>
      </div>

      {tasks.length === 0 ? (
        <div className="flex flex-col items-center gap-1.5 rounded-[26px] bg-[#F4F7FD] px-6 py-10 text-center">
          <span className="text-[15px] font-bold">Nothing to work on right now</span>
          <span className="max-w-[44ch] text-[13px] leading-[1.6] text-muted">
            Tasks that are in progress, or whose dates are today or earlier, show up here. Start a task from the Tasks board, or
            add a new one.
          </span>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* At most three tasks reach here, so three columns is the natural shape: one card takes a third of the
              row instead of stretching across it, and two or three fill it. */}
          {tasks.map((task) => {
            const colour = CATEGORY_STYLE[task.category]
            const percent =
              task.estimateHours === 0 ? 0 : Math.min(100, Math.round((task.loggedHours / task.estimateHours) * 100))
            return (
              <Link
                key={task.id}
                to="/tasks"
                className={`box-border flex min-h-[150px] flex-col gap-3 rounded-[26px] p-4 text-ink no-underline transition duration-200 hover:-translate-y-[3px] hover:text-ink ${colour.card}`}
              >
                <span className="self-start rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#2E384D]">
                  {PRIORITY_STYLE[task.priority].label}
                </span>
                <span className="text-xl font-semibold leading-[1.25] tracking-[-0.01em]">{task.title}</span>
                <div className="flex flex-wrap gap-1.5">
                  <span className={`rounded-full bg-white px-2.5 py-[3px] text-[11px] font-bold ${colour.text}`}>
                    {categoryNames[task.category]}
                  </span>
                  {task.tentative && (
                    <span className="rounded-full border-[1.5px] border-dashed border-blue bg-white px-[9px] py-0.5 text-[11px] font-semibold text-blue">
                      T {formatIso(task.tentative)}
                    </span>
                  )}
                  <span className="rounded-full border border-[#F3BFBF] bg-red-pastel px-[9px] py-[3px] text-[11px] font-semibold text-red-dark">
                    F {formatIso(task.fixed)}
                  </span>
                </div>
                <div className="mt-auto flex items-center gap-2.5">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/75">
                    <div className="h-full rounded-full bg-navy" style={{ width: `${percent}%` }} />
                  </div>
                  <span className="text-xs font-bold text-[#2E384D]">
                    {round1(task.loggedHours)}/{round1(task.estimateHours)}h
                  </span>
                </div>
              </Link>
            )
          })}
        </div>
      )}

      {tasks.length > 0 && (
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-[18px] gap-y-2.5 rounded-[22px] bg-[#F4F7FD] px-[18px] py-3.5">
          <span className="text-[13px] font-bold text-[#2E384D]">
            {round1(logged)}h logged of {round1(planned)}h estimated on these tasks
          </span>
          <div className="h-2 min-w-[120px] flex-[1_1_160px] overflow-hidden rounded-full bg-[#E3E9F4]">
            <div className="h-full rounded-full bg-navy" style={{ width: `${focusPercent}%` }} />
          </div>
          <span className="text-[12.5px] text-muted">{round1(Math.max(0, planned - logged))}h still to put in</span>
        </div>
      )}
    </section>
  )
}
