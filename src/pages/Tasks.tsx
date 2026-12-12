import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import AddTaskModal from '../components/AddTaskModal'
import EodLog from '../components/EodLog'
import EodModal from '../components/EodModal'
import MarkDoneModal from '../components/MarkDoneModal'
import StaleBanner from '../components/StaleBanner'
import StatTile from '../components/StatTile'
import TaskBoard from '../components/TaskBoard'
import Toast from '../components/Toast'
import ViewTaskModal from '../components/ViewTaskModal'
import { categoryNames } from '../data/dashboard'
import type { CategoryKey } from '../data/dashboard'
import { statusNames } from '../data/tasks'
import type { NewEodUpdate, NewTask, Task, TaskEdits, TaskStatus } from '../data/tasks'
import { formatIso, todayIso } from '../lib/dates'
import {
  completeTask,
  deleteTask,
  errorMessage,
  insertTask,
  repeatTask,
  saveEodUpdate,
  setTaskStatus,
  sortTasks,
  updateTask,
} from '../lib/tasksApi'
import { dueInWeekCount, finishVerdict, hoursLoggedOn, openTasks, overdueCount, tasksLoggedOn } from '../lib/taskStats'
import { useTasksData } from '../lib/tasksDataContext'

export type CategoryFilter = CategoryKey | 'all'

const FILTERS: { key: CategoryFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  ...(Object.keys(categoryNames) as CategoryKey[]).map((key) => ({ key, label: categoryNames[key] })),
]

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/** The Tasks page. Layout from design/Tasks.dc.html. */
export default function Tasks() {
  // The task list and the EOD log live here so the board and the pop-ups can share them. They are loaded from Supabase.
  const { tasks, setTasks, eodLog, load, loadError, refreshError, reload } = useTasksData()
  const [filter, setFilter] = useState<CategoryFilter>('all')
  // Phone only: the search box, and which status the board shows (design/MobileTasks.dc.html opens on In progress).
  const [query, setQuery] = useState('')
  const [phoneStatus, setPhoneStatus] = useState<TaskStatus>('progress')
  // The card last touched gets a blue ring.
  const [selectedId, setSelectedId] = useState('')
  // The EOD pop-up, and which task it opened on.
  const [eodOpen, setEodOpen] = useState(false)
  const [eodTaskId, setEodTaskId] = useState('')
  const [toast, setToast] = useState('')
  // The Edit task pop-up: the id of the task being edited, or '' when it is closed.
  const [editId, setEditId] = useState('')
  const editing = tasks.find((task) => task.id === editId)
  // The Task details pop-up (read-only): the id of the task being viewed, or '' when it is closed.
  const [viewId, setViewId] = useState('')
  const viewing = tasks.find((task) => task.id === viewId)
  // The Mark as done dialog: the id of the task being finished, or '' when it is closed.
  const [doneId, setDoneId] = useState('')
  const finishing = tasks.find((task) => task.id === doneId)
  // Today on this device (local time), so an evening in India still counts as today.
  const today = todayIso()

  // The Add task pop-up is open whenever the address is /tasks/new. That way the phone's Back button closes it,
  // and the tab bar's Add button can open it from any page.
  const location = useLocation()
  const navigate = useNavigate()
  const addOpen = location.pathname === '/tasks/new'
  const openAdd = () => navigate('/tasks/new')
  const closeAdd = () => navigate('/tasks', { replace: true })

  // The confirmation message disappears by itself after a few seconds.
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 3500)
    return () => clearTimeout(timer)
  }, [toast])

  // Saves the task, then shows it in its column. The filter resets to All so the new card is visible.
  // Resolves to null on success, or a message the Add task pop-up shows (it stays open so nothing typed is lost).
  async function addTask(newTask: NewTask): Promise<string | null> {
    try {
      const task = await insertTask(newTask, today)
      setTasks((all) => sortTasks([task, ...all]))
      setSelectedId(task.id)
      setFilter('all')
      closeAdd()
      setToast(`Added "${task.title}" to ${statusNames[task.status]}.`)
      return null
    } catch (error) {
      return errorMessage(error)
    }
  }

  // Saves the changes made in the Edit task pop-up. Resolves to null on success, or a message the pop-up shows.
  async function saveEdit(form: NewTask): Promise<string | null> {
    if (!editing) return 'That task could not be found. Reload the page.'
    const edits: TaskEdits = {
      title: form.title,
      category: form.category,
      priority: form.priority,
      start: form.start,
      startedOn: form.startedOn,
      finishedOn: form.finishedOn,
      tentative: form.tentative,
      fixed: form.fixed,
      estimateHours: form.estimateHours,
      notes: form.notes,
      status: form.status,
      repeat: form.repeat,
      repeatDays: form.repeatDays,
    }
    // The finish date typed in the pop-up decides on time or delayed. Without one, a finished task keeps its date and a
    // newly finished one gets today; any other status clears it.
    const completedOn =
      edits.status !== 'completed'
        ? ''
        : form.finishedOn || (editing.status === 'completed' ? editing.completedOn : today)
    try {
      await updateTask(editing.id, edits, completedOn)
      setTasks((all) => sortTasks(all.map((task) => (task.id === editing.id ? { ...task, ...edits, completedOn } : task))))
      setSelectedId(editing.id)
      setEditId('')
      // Setting a repeating task to Done here starts the next copy too, exactly as the card button does.
      const repeated =
        edits.status === 'completed' && editing.status !== 'completed'
          ? await addNextCopy({ ...editing, ...edits, completedOn })
          : ''
      setToast(`Saved changes to "${edits.title}".${repeated}`)
      return null
    } catch (error) {
      return errorMessage(error)
    }
  }

  // Deletes the task being edited. Its EOD updates go with it, so the data is reloaded to refresh the log and the hours.
  async function removeTask(): Promise<string | null> {
    if (!editing) return 'That task could not be found. Reload the page.'
    try {
      await deleteTask(editing.id)
      setTasks((all) => all.filter((task) => task.id !== editing.id))
      setEditId('')
      setToast(`Deleted "${editing.title}".`)
      void reload(true)
      return null
    } catch (error) {
      return errorMessage(error)
    }
  }

  function openEod(taskId: string) {
    setEodTaskId(taskId)
    setEodOpen(true)
  }

  // A repeating task that has just been finished gets its next copy at once (see src/lib/repeat.ts). Only one copy is
  // ever open. Returns a sentence to add to the toast, or '' when the task does not repeat.
  async function addNextCopy(task: Task): Promise<string> {
    if (!task.repeat) return ''
    // Only ONE copy of a repeating task is ever open. Without this check, finishing a task, REOPENING it and
    // finishing it again made a second future copy, then a third, each needing deleting by hand. The test is the
    // rule itself rather than a "already made one" flag, so deleting the future copy and finishing again correctly
    // makes a fresh one.
    const alreadyWaiting = tasks.some(
      (other) =>
        other.id !== task.id &&
        other.status !== 'completed' &&
        other.repeat === task.repeat &&
        other.title.trim() === task.title.trim(),
    )
    if (alreadyWaiting) return ' The next one is already on the board.'
    try {
      const next = await repeatTask(task, today)
      if (!next) return ''
      setTasks((all) => sortTasks([next, ...all]))
      return ` Next one is due ${formatIso(next.fixed)}.`
    } catch {
      return ' The next repeat could not be created, so add it by hand.'
    }
  }

  // Saving an update logs the entry, then sets the status chosen and copies the text to the card note (Done stamps today's
  // date). It reloads afterwards so hours and statuses come from the database. Resolves to null, or a message for the pop-up.
  async function saveEod(update: NewEodUpdate): Promise<string | null> {
    const task = tasks.find((item) => item.id === update.taskId)
    if (!task) return 'That task could not be found. Reload the page.'
    try {
      const result = await saveEodUpdate(update)
      // Create the next copy before reloading, so the reload brings it back with everything else. Only when this update
      // really finished the task: a 'history-only' update never changes the task's status.
      const repeated = result === 'saved' && update.statusAfter === 'completed' && task.status !== 'completed' ? await addNextCopy(task) : ''
      const refreshFailed = await reload(true)
      if (refreshFailed) setToast(refreshFailed)
      setSelectedId(task.id)
      setEodOpen(false)
      // Name the day when it is not today, so a catch-up entry shows which day it landed on.
      const day = update.date === today ? '' : ` for ${formatIso(update.date)}`
      setToast(
        result === 'saved'
          ? `EOD update saved${day} for "${task.title}".${repeated}`
          : result === 'history-only'
            ? `EOD update saved${day} for "${task.title}". The task keeps its status, because it has a newer update.`
            : 'Update logged, but the task status could not be changed. Set it again from the card.',
      )
      return null
    } catch (error) {
      return errorMessage(error)
    }
  }

  // The card moves at once and the save runs behind it. If the save fails, say so and reload the true state.
  async function moveTask(id: string, to: TaskStatus) {
    const before = tasks.find((task) => task.id === id)
    // Finishing a task asks when the work really started and finished first.
    if (to === 'completed' && before && before.status !== 'completed') {
      setDoneId(id)
      return
    }
    setTasks((all) =>
      sortTasks(all.map((task) => (task.id === id ? { ...task, status: to, completedOn: to === 'completed' ? today : '' } : task))),
    )
    setSelectedId(id)
    try {
      await setTaskStatus(id, to, today)
      if (to === 'completed' && before && before.status !== 'completed') {
        const repeated = await addNextCopy(before)
        if (repeated) setToast(`Finished "${before.title}".${repeated}`)
      }
    } catch (error) {
      setToast(errorMessage(error))
      void reload(true)
    }
  }

  // Completes the task with the dates typed in the Mark as done dialog. The finish date becomes the completion date, so it
  // decides on time or delayed. Resolves to null on success, or a message the dialog shows.
  async function confirmDone(dates: { startedOn: string; finishedOn: string }): Promise<string | null> {
    const task = tasks.find((item) => item.id === doneId)
    if (!task) return 'That task could not be found. Reload the page.'
    try {
      await completeTask(task.id, dates)
      const finished: Task = { ...task, status: 'completed', completedOn: dates.finishedOn, startedOn: dates.startedOn }
      setTasks((all) => sortTasks(all.map((item) => (item.id === task.id ? finished : item))))
      setSelectedId(task.id)
      setDoneId('')
      const repeated = await addNextCopy(task)
      const verdict = finishVerdict(task.fixed, dates.finishedOn)
      setToast(`Finished "${task.title}": ${verdict.headline.toLowerCase()}.${repeated}`)
      void reload(true)
      return null
    } catch (error) {
      return errorMessage(error)
    }
  }

  // Category pills and the phone search box both narrow the board.
  const needle = query.trim().toLowerCase()
  const visibleTasks = tasks.filter(
    (task) =>
      (filter === 'all' || task.category === filter) && (!needle || task.title.toLowerCase().includes(needle)),
  )
  const visibleCount = (status: TaskStatus) => visibleTasks.filter((task) => task.status === status).length

  // The newest EOD comment for each task, so a card can show it without it being written into the task's own notes.
  // `eodLog` already arrives newest first, so the first entry seen for a task is the latest one.
  const latestUpdates: Record<string, string> = {}
  for (const entry of eodLog) {
    if (!latestUpdates[entry.taskId] && entry.comment.trim()) latestUpdates[entry.taskId] = entry.comment.trim()
  }

  const open = openTasks(tasks)
  const overdue = overdueCount(tasks, today)
  const dueWeek = dueInWeekCount(tasks, today)
  const hoursToday = hoursLoggedOn(eodLog, today)
  const tasksToday = tasksLoggedOn(eodLog, today)
  const countOf = (status: 'pending' | 'progress' | 'uat') => tasks.filter((task) => task.status === status).length

  return (
    <>
      {load === 'ready' && refreshError && <StaleBanner message={refreshError} onRetry={() => void reload(true)} />}

      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-[18px] px-1.5">
        <div className="min-w-0 md:flex-[1_1_320px]">
          <h1 className="m-0 text-[22px] font-extrabold tracking-[-0.015em] md:text-[30px]">Tasks</h1>
          <p className="mb-0 mt-[7px] hidden max-w-[48ch] text-sm leading-[1.55] text-muted md:block">
            Move cards across as work progresses, and log an update at the end of each day.
          </p>
        </div>
        {/* The three tiles are left out on a phone (the Dashboard shows them). */}
        <div className={`hidden flex-none flex-wrap items-center gap-3 ${load === 'ready' ? 'md:flex' : ''}`}>
          <StatTile
            label="Open tasks"
            value={String(open.length)}
            sub={`${countOf('pending')} pending · ${countOf('progress')} in progress · ${countOf('uat')} in UAT`}
            tone="blue"
          />
          <StatTile
            label="Fixed dates, next 7 days"
            value={String(dueWeek)}
            sub={overdue ? `${overdue} ${overdue === 1 ? 'is' : 'are'} already overdue` : 'Nothing overdue'}
            tone="ink"
          />
          <StatTile
            label="Logged today"
            value={`${hoursToday}h`}
            sub={tasksToday ? `Across ${plural(tasksToday, 'task', 'tasks')}` : 'No update written yet'}
            tone="green"
          />
        </div>
      </div>

      {/* Phone only: search box. */}
      <input
        type="search"
        aria-label="Search tasks"
        placeholder="Search tasks"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="fld md:hidden"
        style={{ height: 44 }}
      />

      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3.5 px-1.5">
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3.5">
          {/* On a phone the pills scroll sideways instead of wrapping. */}
          <div className="max-w-full overflow-x-auto md:overflow-visible">
            <div className="seg" role="group" aria-label="Filter by category">
              {FILTERS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  // "All" means no filter, so it is never highlighted; nothing lit up means nothing is filtered out.
                  className={`segb${filter === item.key && item.key !== 'all' ? ' on' : ''}`}
                  aria-pressed={filter === item.key}
                  onClick={() => setFilter(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <span className="rounded-full bg-[#FDECEC] px-[15px] py-[7px] text-[12.5px] font-bold text-red-dark">
            {overdue ? `${overdue} overdue` : 'None overdue'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="pillbtn light h-[50px] px-[26px] text-sm" onClick={() => openEod('')}>
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 5.5h16M4 12h10M4 18.5h7" />
              <path d="M15.5 19.5l5.5-5.5-2-2-5.5 5.5-.5 2.5z" />
            </svg>
            EOD update
          </button>
          {/* The round + in the phone tab bar adds a task, so this button is desktop only. */}
          <div className="hidden md:block">
            <button type="button" className="pillbtn dark h-[50px] px-7 text-[15px]" onClick={openAdd}>
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              Add task
            </button>
          </div>
        </div>
      </div>

      {/* Phone only: pick which status the board shows. The counts follow the category pills and the search. */}
      <div role="group" aria-label="Show status" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 md:hidden">
        {(Object.keys(statusNames) as TaskStatus[]).map((status) => {
          const on = phoneStatus === status
          return (
            <button
              key={status}
              type="button"
              aria-pressed={on}
              onClick={() => setPhoneStatus(status)}
              className={`h-11 flex-none cursor-pointer whitespace-nowrap rounded-full border px-3 font-sans text-[13px] ${
                on
                  ? 'border-blue bg-blue-pastel font-bold text-blue-dark'
                  : 'border-[#DDE4EF] bg-white font-semibold text-muted-2'
              }`}
            >
              {statusNames[status]} {visibleCount(status)}
            </button>
          )
        })}
      </div>

      {load === 'loading' && (
        <div role="status" className="glass rounded-[30px] px-8 py-12 text-center text-sm font-semibold text-muted">
          Loading your tasks…
        </div>
      )}

      {load === 'error' && (
        <div role="alert" className="glass flex flex-col items-center gap-4 rounded-[30px] px-8 py-12 text-center">
          <p className="m-0 max-w-[44ch] text-sm font-semibold leading-[1.6] text-red-dark">{loadError}</p>
          <button type="button" className="pillbtn dark h-11 px-6 text-sm" onClick={() => void reload(false)}>
            Try again
          </button>
        </div>
      )}

      {load === 'ready' && tasks.length === 0 && (
        <div className="glass flex flex-col items-center gap-3 rounded-[30px] px-8 py-12 text-center">
          <h2 className="m-0 text-[21px] font-bold">No tasks yet</h2>
          <p className="m-0 max-w-[44ch] text-sm leading-[1.6] text-muted">
            Add your first task with a tentative target and a fixed deadline, and it will show up here and on your Dashboard.
          </p>
          <button type="button" className="pillbtn dark mt-1 h-[50px] px-7 text-[15px]" onClick={openAdd}>
            Add your first task
          </button>
        </div>
      )}

      {load === 'ready' && tasks.length > 0 && (
        <TaskBoard
          tasks={visibleTasks}
          today={today}
          selectedId={selectedId}
          phoneStatus={phoneStatus}
          onMove={moveTask}
          onLog={openEod}
          onEdit={setEditId}
          onView={setViewId}
          latestUpdates={latestUpdates}
        />
      )}

      {load === 'ready' && <EodLog log={eodLog} today={today} />}

      {viewing && (
        <ViewTaskModal
          key={viewing.id}
          task={viewing}
          updates={eodLog.filter((entry) => entry.taskId === viewing.id)}
          today={today}
          onClose={() => setViewId('')}
          onEdit={() => {
            setViewId('')
            setEditId(viewing.id)
          }}
          onLog={() => {
            setViewId('')
            openEod(viewing.id)
          }}
        />
      )}
      {addOpen && <AddTaskModal onClose={closeAdd} onAdd={addTask} today={today} />}
      {finishing && (
        <MarkDoneModal
          key={finishing.id}
          task={finishing}
          today={today}
          suggestedStart={eodLog
            .filter((entry) => entry.taskId === finishing.id)
            .reduce((earliest, entry) => (!earliest || entry.date < earliest ? entry.date : earliest), '')}
          onClose={() => setDoneId('')}
          onConfirm={confirmDone}
        />
      )}
      {editing && (
        <AddTaskModal
          key={editing.id}
          today={today}
          editing={editing}
          updateCount={eodLog.filter((entry) => entry.taskId === editing.id).length}
          onClose={() => setEditId('')}
          onAdd={saveEdit}
          onDelete={removeTask}
        />
      )}
      {eodOpen && (
        <EodModal today={today} tasks={tasks} initialTaskId={eodTaskId} onClose={() => setEodOpen(false)} onSave={saveEod} />
      )}
      {toast && <Toast message={toast} />}
    </>
  )
}
