import { useEffect, useMemo, useState } from 'react'
import './App.css'

type Category = 'study' | 'gym' | 'diet' | 'other'

type Intensity = 'perfect' | 'moderate' | 'low' | 'nothing'

type TabId = 'calendar' | 'daily' | 'weekly' | 'streaks' | 'anti' | 'challenges'

interface Todo {
  id: string
  title: string
  category: Category
  isActive: boolean
}

interface DailyEntry {
  id: string
  date: string // YYYY-MM-DD
  todoId: string
  intensity: Intensity
}

interface AntiTodoEntry {
  id: string
  date: string
  description: string
  category?: Category
}

interface StoredState {
  todos: Todo[]
  entries: DailyEntry[]
  antiTodos: AntiTodoEntry[]
}

const INTENSITY_LABELS: Record<Intensity, string> = {
  perfect: 'Perfect',
  moderate: 'Moderate',
  low: 'Low',
  nothing: 'Nothing',
}

const INTENSITY_WEIGHTS: Record<Intensity, number> = {
  perfect: 3,
  moderate: 2,
  low: 1,
  nothing: 0,
}

const CATEGORY_LABELS: Record<Category, string> = {
  study: 'Study',
  gym: 'Gym',
  diet: 'Diet',
  other: 'Other',
}

const STORAGE_KEY = 'work-analyser-progress-v1'

function createId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function formatYMD(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getTodayISO() {
  return formatYMD(new Date())
}

function getWeekRange(dateISO: string) {
  const [y, m, d] = dateISO.split('-').map(Number)
  const base = new Date(y, m - 1, d)
  const dayOfWeek = base.getDay() // 0 (Sun) - 6 (Sat)
  const mondayOffset = (dayOfWeek + 6) % 7
  const monday = new Date(base)
  monday.setDate(base.getDate() - mondayOffset)

  const days: string[] = []
  for (let i = 0; i < 7; i++) {
    const current = new Date(monday)
    current.setDate(monday.getDate() + i)
    days.push(formatYMD(current))
  }
  return days
}

function getMonthMatrix(year: number, monthIndex: number, dayScores: Record<string, number | null>) {
  const firstOfMonth = new Date(year, monthIndex, 1)
  const firstWeekday = firstOfMonth.getDay() // 0 Sun
  const daysFromPrevMonth = (firstWeekday + 6) % 7 // make Monday first

  const startDate = new Date(year, monthIndex, 1 - daysFromPrevMonth)

  const cells: {
    iso: string
    date: number
    isCurrentMonth: boolean
    score: number | null
  }[] = []

  for (let i = 0; i < 42; i++) {
    const d = new Date(startDate)
    d.setDate(startDate.getDate() + i)
    const iso = formatYMD(d)
    const isCurrentMonth = d.getMonth() === monthIndex && d.getFullYear() === year
    const score = dayScores[iso] ?? null
    cells.push({
      iso,
      date: d.getDate(),
      isCurrentMonth,
      score,
    })
  }

  return cells
}

const defaultState: StoredState = {
  todos: [],
  entries: [],
  antiTodos: [],
}

function loadInitialState(): StoredState {
  if (typeof window === 'undefined') return defaultState
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultState
    const parsed = JSON.parse(raw) as Partial<StoredState>
    return {
      todos: parsed.todos ?? defaultState.todos,
      entries: parsed.entries ?? [],
      antiTodos: parsed.antiTodos ?? [],
    }
  } catch {
    return defaultState
  }
}

function App() {
  const [state, setState] = useState<StoredState>(() => loadInitialState())
  const [activeTab, setActiveTab] = useState<TabId>('daily')
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISO())
  const [currentMonth, setCurrentMonth] = useState(() => {
    const today = new Date()
    return { year: today.getFullYear(), month: today.getMonth() }
  })

  const [newTodoTitle, setNewTodoTitle] = useState('')
  const [newTodoCategory, setNewTodoCategory] = useState<Category>('study')
  const [antiDate, setAntiDate] = useState<string>(() => getTodayISO())
  const [antiText, setAntiText] = useState('')
  const [antiCategory, setAntiCategory] = useState<Category>('other')

  useEffect(() => {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  const entriesByDay = useMemo(() => {
    const map: Record<string, DailyEntry[]> = {}
    for (const e of state.entries) {
      if (!map[e.date]) map[e.date] = []
      map[e.date].push(e)
    }
    return map
  }, [state.entries])

  const dayScores: Record<string, number | null> = useMemo(() => {
    const scores: Record<string, number | null> = {}
    Object.keys(entriesByDay).forEach((date) => {
      const entries = entriesByDay[date]
      if (!entries || entries.length === 0) {
        scores[date] = null
        return
      }
      const numeric = entries.map((e) => INTENSITY_WEIGHTS[e.intensity])
      const avg = numeric.reduce((sum, n) => sum + n, 0) / numeric.length
      scores[date] = Math.round(avg)
    })
    return scores
  }, [entriesByDay])

  const monthCells = useMemo(
    () => getMonthMatrix(currentMonth.year, currentMonth.month, dayScores),
    [currentMonth, dayScores],
  )

  function handleSetIntensity(dateISO: string, todoId: string, intensity: Intensity) {
    setState((prev) => {
      const existing = prev.entries.find((e) => e.date === dateISO && e.todoId === todoId)
      const filtered = prev.entries.filter((e) => !(e.date === dateISO && e.todoId === todoId))

      if (intensity === 'nothing') {
        // Remove entry if setting back to "nothing"
        return { ...prev, entries: filtered }
      }

      const updated: DailyEntry = {
        id: existing?.id ?? createId(),
        date: dateISO,
        todoId,
        intensity,
      }

      return { ...prev, entries: [...filtered, updated] }
    })
  }

  function handleAddTodo(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = newTodoTitle.trim()
    if (!trimmed) return
    setState((prev) => ({
      ...prev,
      todos: [
        ...prev.todos,
        {
          id: createId(),
          title: trimmed,
          category: newTodoCategory,
          isActive: true,
        },
      ],
    }))
    setNewTodoTitle('')
    setNewTodoCategory('study')
  }

  function handleToggleTodo(id: string) {
    setState((prev) => ({
      ...prev,
      todos: prev.todos.map((t) => (t.id === id ? { ...t, isActive: !t.isActive } : t)),
    }))
  }

  function handleDeleteTodo(id: string) {
    setState((prev) => ({
      ...prev,
      todos: prev.todos.filter((t) => t.id !== id),
      entries: prev.entries.filter((e) => e.todoId !== id),
    }))
  }

  function handleAddAntiTodo(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = antiText.trim()
    if (!trimmed) return
    const entry: AntiTodoEntry = {
      id: createId(),
      date: antiDate,
      description: trimmed,
      category: antiCategory,
    }
    setState((prev) => ({ ...prev, antiTodos: [entry, ...prev.antiTodos] }))
    setAntiText('')
  }

  const selectedDayEntries = useMemo(
    () => state.entries.filter((e) => e.date === selectedDate),
    [state.entries, selectedDate],
  )

  function getTodoIntensity(todoId: string): Intensity {
    const entry = selectedDayEntries.find((e) => e.todoId === todoId)
    return entry?.intensity ?? 'nothing'
  }

  function moveMonth(offset: number) {
    setCurrentMonth((prev) => {
      const date = new Date(prev.year, prev.month + offset, 1)
      return { year: date.getFullYear(), month: date.getMonth() }
    })
  }

  const weekDays = useMemo(() => getWeekRange(selectedDate), [selectedDate])

  const activeTodos = state.todos.filter((t) => t.isActive)

  function getCategoryDayScore(date: string, category: Category): number {
    const entries = state.entries.filter((e) => e.date === date)
    if (entries.length === 0) return 0
    const related = entries.filter((e) => {
      const todo = state.todos.find((t) => t.id === e.todoId)
      return todo?.category === category
    })
    if (related.length === 0) return 0
    const numeric = related.map((e) => INTENSITY_WEIGHTS[e.intensity])
    const avg = numeric.reduce((sum, n) => sum + n, 0) / related.length
    return avg
  }

  function computeStreakForCategory(category: Category): number {
    const today = new Date()
    let streak = 0

    // Walk backwards from today until a "miss" is found
    // A "hit" is any non-zero score for that category
    /* eslint-disable no-constant-condition */
    while (true) {
      const iso = formatYMD(today)
      const score = getCategoryDayScore(iso, category)
      if (score <= 0) break
      streak += 1
      today.setDate(today.getDate() - 1)
      // Arbitrary limit to avoid infinite loops if dates go wrong
      if (streak > 365) break
    }
    /* eslint-enable no-constant-condition */

    return streak
  }

  function computeOverallStreak(): number {
    const categories: Category[] = ['study', 'gym', 'diet']
    const today = new Date()
    let streak = 0

    while (true) {
      const iso = formatYMD(today)
      const allOk = categories.every((c) => getCategoryDayScore(iso, c) > 0)
      if (!allOk) break
      streak += 1
      today.setDate(today.getDate() - 1)
      if (streak > 365) break
    }

    return streak
  }

  const weeklySummary = useMemo(() => {
    const categories: Category[] = ['study', 'gym', 'diet', 'other']
    const summary: Record<
      Category,
      {
        average: number
        points: number[]
      }
    > = {} as any

    categories.forEach((c) => {
      const scores: number[] = weekDays.map((day) => getCategoryDayScore(day, c))
      const total = scores.reduce((sum, s) => sum + s, 0)
      const avg = scores.length ? total / scores.length : 0
      summary[c] = { average: avg, points: scores }
    })

    return summary
  }, [weekDays, state.entries, state.todos])

  const recentAntiTodos = useMemo(() => state.antiTodos.slice(0, 6), [state.antiTodos])

  const currentOverallStreak = useMemo(() => computeOverallStreak(), [state.entries, state.todos])

  const streaksByCategory = useMemo(
    () => ({
      study: computeStreakForCategory('study'),
      gym: computeStreakForCategory('gym'),
      diet: computeStreakForCategory('diet'),
    }),
    [state.entries, state.todos],
  )

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1 className="app-title">Rhythm</h1>
          <p className="app-subtitle">
            A focused space to track your study, training, and nutrition – with streaks, weekly
            insights, and smart prompts.
          </p>
        </div>
        <div className="app-header-meta">
          <span className="pill pill-soft">Personal performance OS</span>
          <span className="pill pill-strong">Local only · No sign‑in</span>
        </div>
      </header>

      <nav className="app-nav">
        {(
          [
            { id: 'daily', label: 'Daily Planner' },
            { id: 'calendar', label: 'Calendar' },
            { id: 'weekly', label: 'Weekly Review' },
            { id: 'streaks', label: 'Streaks' },
            { id: 'anti', label: 'Anti‑To‑Do' },
            { id: 'challenges', label: 'Random Challenges' },
          ] as { id: TabId; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`tab-button ${activeTab === tab.id ? 'tab-button--active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <main className="app-main">
        {activeTab === 'calendar' && (
          <section className="card">
            <header className="card-header">
              <div>
                <h2 className="card-title">Monthly rhythm</h2>
                <p className="card-subtitle">
                  Each day is coloured by the average quality of your habits.
                </p>
              </div>
              <div className="calendar-month-switcher">
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => moveMonth(-1)}
                  aria-label="Previous month"
                >
                  ‹
                </button>
                <span className="month-label">
                  {new Date(currentMonth.year, currentMonth.month, 1).toLocaleDateString(
                    undefined,
                    { month: 'long', year: 'numeric' },
                  )}
                </span>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => moveMonth(1)}
                  aria-label="Next month"
                >
                  ›
                </button>
              </div>
            </header>

            <div className="calendar-legend">
              <span className="legend-item">
                <span className="legend-dot legend-dot--high" /> Perfect
              </span>
              <span className="legend-item">
                <span className="legend-dot legend-dot--medium" /> Moderate
              </span>
              <span className="legend-item">
                <span className="legend-dot legend-dot--low" /> Low
              </span>
              <span className="legend-item">
                <span className="legend-dot legend-dot--empty" /> No data
              </span>
            </div>

            <div className="calendar-grid">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label) => (
                <div key={label} className="calendar-weekday">
                  {label}
                </div>
              ))}
              {monthCells.map((cell) => {
                const isSelected = cell.iso === selectedDate
                const classNames = ['calendar-cell']
                if (!cell.isCurrentMonth) classNames.push('calendar-cell--faded')
                if (cell.score === 3) classNames.push('calendar-cell--high')
                else if (cell.score === 2) classNames.push('calendar-cell--medium')
                else if (cell.score === 1) classNames.push('calendar-cell--low')
                if (isSelected) classNames.push('calendar-cell--selected')

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    className={classNames.join(' ')}
                    onClick={() => setSelectedDate(cell.iso)}
                  >
                    <span className="calendar-date">{cell.date}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )}

        {activeTab === 'daily' && (
          <section className="grid-two-columns">
            <section className="stack-vertical">
              <section className="card">
                <header className="card-header">
                  <div>
                    <h2 className="card-title">Your systems</h2>
                    <p className="card-subtitle">
                      Design the habits you want to protect and measure daily.
                    </p>
                  </div>
                </header>

                <form className="new-todo-form" onSubmit={handleAddTodo}>
                  <div className="field-group">
                    <label className="field-label">
                      Name
                      <input
                        className="field-input"
                        placeholder="Evening focus block, cardio, macros…"
                        value={newTodoTitle}
                        onChange={(e) => setNewTodoTitle(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="field-row">
                    <label className="field-label">
                      Area
                      <select
                        className="field-input"
                        value={newTodoCategory}
                        onChange={(e) => setNewTodoCategory(e.target.value as Category)}
                      >
                        <option value="study">Study</option>
                        <option value="gym">Gym</option>
                        <option value="diet">Diet</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                    <button type="submit" className="primary-button">
                      Add
                    </button>
                  </div>
                </form>

                <ul className="todo-list">
                  {state.todos.map((todo) => (
                    <li key={todo.id} className="todo-item">
                      <div>
                        <div className="todo-title-row">
                          <span className="todo-title">{todo.title}</span>
                          <span className={`badge badge--${todo.category}`}>
                            {CATEGORY_LABELS[todo.category]}
                          </span>
                        </div>
                        {!todo.isActive && <p className="todo-muted">Paused</p>}
                      </div>
                      <div className="todo-actions">
                        <button
                          type="button"
                          className="ghost-button"
                          onClick={() => handleToggleTodo(todo.id)}
                        >
                          {todo.isActive ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          className="icon-button icon-button--danger"
                          onClick={() => handleDeleteTodo(todo.id)}
                          aria-label="Delete habit"
                        >
                          ✕
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </section>

            <section className="card">
              <header className="card-header">
                <div>
                  <h2 className="card-title">
                    Daily check‑in{' '}
                    <span className="card-title-date">
                      {new Date(selectedDate).toLocaleDateString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </h2>
                  <p className="card-subtitle">
                    Capture how well you showed up today – quick, honest, and consistent.
                  </p>
                </div>
                <div className="day-switcher">
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => {
                      const d = new Date(selectedDate)
                      d.setDate(d.getDate() - 1)
                      setSelectedDate(formatYMD(d))
                    }}
                    aria-label="Previous day"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="ghost-button ghost-button--soft"
                    onClick={() => setSelectedDate(getTodayISO())}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => {
                      const d = new Date(selectedDate)
                      d.setDate(d.getDate() + 1)
                      setSelectedDate(formatYMD(d))
                    }}
                    aria-label="Next day"
                  >
                    ›
                  </button>
                </div>
              </header>

              {activeTodos.length === 0 ? (
                <p className="empty-state">
                  Add at least one active habit to start tracking today.
                </p>
              ) : (
                <ul className="checkin-list">
                  {activeTodos.map((todo) => {
                    const current = getTodoIntensity(todo.id)
                    return (
                      <li key={todo.id} className="checkin-item">
                        <div className="checkin-label">
                          <span className="checkin-title">{todo.title}</span>
                          <span className="checkin-category">
                            {CATEGORY_LABELS[todo.category]}
                          </span>
                        </div>
                        <div className="checkin-buttons">
                          {(Object.keys(INTENSITY_LABELS) as Intensity[]).map((value) => (
                            <button
                              key={value}
                              type="button"
                              className={`chip ${current === value ? 'chip--active' : ''}`}
                              onClick={() =>
                                handleSetIntensity(selectedDate, todo.id, value as Intensity)
                              }
                            >
                              {INTENSITY_LABELS[value]}
                            </button>
                          ))}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </section>
        )}

        {activeTab === 'weekly' && (
          <section className="card">
            <header className="card-header">
              <div>
                <h2 className="card-title">Weekly review</h2>
                <p className="card-subtitle">
                  A clean snapshot of how your systems behaved over this 7‑day window.
                </p>
              </div>
            </header>

            <div className="week-strip">
              {weekDays.map((day) => {
                const date = new Date(day)
                const label = date.toLocaleDateString(undefined, {
                  weekday: 'short',
                  day: 'numeric',
                })
                const hasData = !!entriesByDay[day]
                return (
                  <button
                    key={day}
                    type="button"
                    className={`week-day-chip ${selectedDate === day ? 'week-day-chip--active' : ''}`}
                    onClick={() => setSelectedDate(day)}
                  >
                    <span>{label}</span>
                    {hasData && <span className="dot dot--small" />}
                  </button>
                )
              })}
            </div>

            <div className="weekly-grid">
              {(Object.keys(CATEGORY_LABELS) as Category[]).map((category) => {
                const data = weeklySummary[category]
                const percentage = (data.average / 3) * 100
                return (
                  <article key={category} className="weekly-card">
                    <header className="weekly-card-header">
                      <span className={`badge badge--${category}`}>{CATEGORY_LABELS[category]}</span>
                      <span className="weekly-average">
                        {data.average > 0 ? data.average.toFixed(1) : '0.0'} / 3
                      </span>
                    </header>
                    <div className="progress-bar">
                      <div
                        className="progress-bar-fill"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                    <div className="weekly-points">
                      {data.points.map((value, index) => (
                        <div key={weekDays[index]} className="weekly-point">
                          <div
                            className={`weekly-point-bar ${
                              value === 0
                                ? 'weekly-point-bar--zero'
                                : value < 1.5
                                  ? 'weekly-point-bar--low'
                                  : value < 2.5
                                    ? 'weekly-point-bar--medium'
                                    : 'weekly-point-bar--high'
                            }`}
                            style={{ height: `${(value / 3) * 52 || 4}px` }}
                          />
                          <span className="weekly-point-label">
                            {new Date(weekDays[index]).toLocaleDateString(undefined, {
                              weekday: 'short',
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        )}

        {activeTab === 'streaks' && (
          <section className="grid-two-columns">
            <section className="card">
              <header className="card-header">
                <div>
                  <h2 className="card-title">Consistency streaks</h2>
                  <p className="card-subtitle">
                    Your streak breaks the moment you skip – keep the chain alive.
                  </p>
                </div>
              </header>

              <div className="streak-highlight">
                <p className="streak-label">All‑systems streak</p>
                <p className="streak-count">
                  {currentOverallStreak}
                  <span className="streak-unit">days</span>
                </p>
                <p className="streak-caption">
                  Each day counts only if Study, Gym, and Diet all show some effort.
                </p>
              </div>

              <div className="streak-grid">
                <div className="streak-card">
                  <span className="badge badge--study">Study</span>
                  <p className="streak-small-count">{streaksByCategory.study}</p>
                  <p className="streak-small-label">day focus streak</p>
                </div>
                <div className="streak-card">
                  <span className="badge badge--gym">Gym</span>
                  <p className="streak-small-count">{streaksByCategory.gym}</p>
                  <p className="streak-small-label">day training streak</p>
                </div>
                <div className="streak-card">
                  <span className="badge badge--diet">Diet</span>
                  <p className="streak-small-count">{streaksByCategory.diet}</p>
                  <p className="streak-small-label">day nutrition streak</p>
                </div>
              </div>
            </section>

            <section className="card">
              <header className="card-header">
                <div>
                  <h2 className="card-title">Streak hygiene</h2>
                  <p className="card-subtitle">
                    Use streaks as a compass, not a prison. Miss a day? Restart clean and keep going.
                  </p>
                </div>
              </header>
              <ul className="guidelines-list">
                <li>
                  <span className="dot" /> A “kept” day is any non‑zero effort – even a 10‑minute
                  micro‑session.
                </li>
                <li>
                  <span className="dot" /> Don&apos;t chase perfection; chase identity. Streaks are
                  a mirror, not a judgment.
                </li>
                <li>
                  <span className="dot" /> When you break a streak, write one line in your
                  Anti‑To‑Do list about what you&apos;ll avoid next time.
                </li>
              </ul>
            </section>
          </section>
        )}

        {activeTab === 'anti' && (
          <section className="grid-two-columns">
            <section className="card">
              <header className="card-header">
                <div>
                  <h2 className="card-title">Anti‑To‑Do log</h2>
                  <p className="card-subtitle">
                    Instead of tracking what you did, capture what you deliberately didn&apos;t do.
                  </p>
                </div>
              </header>

              <form className="anti-form" onSubmit={handleAddAntiTodo}>
                <div className="field-row">
                  <label className="field-label">
                    Date
                    <input
                      type="date"
                      className="field-input"
                      value={antiDate}
                      onChange={(e) => setAntiDate(e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    Area
                    <select
                      className="field-input"
                      value={antiCategory}
                      onChange={(e) => setAntiCategory(e.target.value as Category)}
                    >
                      <option value="study">Study</option>
                      <option value="gym">Gym</option>
                      <option value="diet">Diet</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                </div>

                <label className="field-label">
                  What did you choose not to do?
                  <textarea
                    className="field-input field-input--multiline"
                    placeholder="E.g. Didn’t scroll social media before bed, skipped junk food, didn’t cancel my workout…"
                    value={antiText}
                    onChange={(e) => setAntiText(e.target.value)}
                    rows={3}
                  />
                </label>

                <div className="anti-actions">
                  <button type="submit" className="primary-button">
                    Save Anti‑To‑Do
                  </button>
                  <p className="anti-hint">
                    Tiny choices compound. Track the friction you avoided, not just the actions you
                    took.
                  </p>
                </div>
              </form>

              <div className="anti-list-wrapper">
                <h3 className="section-title">
                  Entries on{' '}
                  {new Date(antiDate).toLocaleDateString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </h3>
                <ul className="anti-list">
                  {state.antiTodos.filter((a) => a.date === antiDate).length === 0 && (
                    <p className="empty-state">No Anti‑To‑Do entries for this day yet.</p>
                  )}
                  {state.antiTodos
                    .filter((a) => a.date === antiDate)
                    .map((entry) => (
                      <li key={entry.id} className="anti-item">
                        <span className={`badge badge--${entry.category ?? 'other'}`}>
                          {entry.category ? CATEGORY_LABELS[entry.category] : 'Other'}
                        </span>
                        <p>{entry.description}</p>
                      </li>
                    ))}
                </ul>
              </div>
            </section>

            <section className="card">
              <header className="card-header">
                <div>
                  <h2 className="card-title">Recent Anti‑To‑Dos</h2>
                  <p className="card-subtitle">
                    A highlight reel of distractions you avoided and impulses you overruled.
                  </p>
                </div>
              </header>

              {recentAntiTodos.length === 0 ? (
                <p className="empty-state">
                  As you log Anti‑To‑Dos, you&apos;ll see your strongest decisions show up here.
                </p>
              ) : (
                <ul className="anti-timeline">
                  {recentAntiTodos.map((entry) => (
                    <li key={entry.id} className="anti-timeline-item">
                      <div className="anti-timeline-date">
                        <span>
                          {new Date(entry.date).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                        <span className="anti-timeline-weekday">
                          {new Date(entry.date).toLocaleDateString(undefined, {
                            weekday: 'short',
                          })}
                        </span>
                      </div>
                      <div className="anti-timeline-body">
                        <span
                          className={`badge badge--${entry.category ?? 'other'} anti-timeline-badge`}
                        >
                          {entry.category ? CATEGORY_LABELS[entry.category] : 'Other'}
                        </span>
                        <p>{entry.description}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </section>
        )}

        {activeTab === 'challenges' && (
          <ChallengesPanel selectedDate={selectedDate} />
        )}
      </main>
    </div>
  )
}

interface Challenge {
  id: string
  category: Category | 'any'
  title: string
  description: string
  duration: string
  difficulty: 'light' | 'standard' | 'deep'
}

interface ChallengesPanelProps {
  selectedDate: string
}

function ChallengesPanel({ selectedDate }: ChallengesPanelProps) {
  const [filter, setFilter] = useState<Category | 'any'>('any')
  const [current, setCurrent] = useState<Challenge | null>(null)

  const challenges: Challenge[] = [
    {
      id: 'study-1',
      category: 'study',
      title: 'Deep Focus 45',
      description: 'One 45‑minute, phone‑free, single‑task study block. No tabs, no messages.',
      duration: '45 min',
      difficulty: 'standard',
    },
    {
      id: 'study-2',
      category: 'study',
      title: 'Teach It Back',
      description:
        'After your next study session, write a 5‑sentence explanation of the topic as if teaching a friend.',
      duration: '20 min',
      difficulty: 'light',
    },
    {
      id: 'study-3',
      category: 'study',
      title: 'Active Recall Sprint',
      description:
        'Close your notes and create 10 flashcard‑style questions from memory on today’s topic.',
      duration: '30 min',
      difficulty: 'deep',
    },
    {
      id: 'gym-1',
      category: 'gym',
      title: 'Minimum Viable Workout',
      description:
        'If you planned to skip, do just 10 minutes: squats, push‑ups, and a short walk. Streak saved.',
      duration: '10 min',
      difficulty: 'light',
    },
    {
      id: 'gym-2',
      category: 'gym',
      title: 'Finisher Set',
      description:
        'At the end of your workout, add one challenging finisher: 3 sets of a compound movement.',
      duration: '15 min',
      difficulty: 'standard',
    },
    {
      id: 'gym-3',
      category: 'gym',
      title: 'Movement Snack Day',
      description:
        'Spread 5 short movement breaks across the day instead of one long session. No chair marathons.',
      duration: 'All day',
      difficulty: 'light',
    },
    {
      id: 'diet-1',
      category: 'diet',
      title: 'Plate Audit',
      description:
        'For one main meal, build a plate that is 50% plants, 25% protein, 25% smart carbs. Take a photo for yourself.',
      duration: 'One meal',
      difficulty: 'standard',
    },
    {
      id: 'diet-2',
      category: 'diet',
      title: 'Hydration Ladder',
      description:
        'Before every meal today, drink a full glass of water. Nothing fancy, just consistent hydration.',
      duration: 'All day',
      difficulty: 'light',
    },
    {
      id: 'diet-3',
      category: 'diet',
      title: 'Evening Reset',
      description:
        'No heavy food 2 hours before sleep. Choose something light and supportive instead.',
      duration: 'Evening',
      difficulty: 'standard',
    },
    {
      id: 'any-1',
      category: 'any',
      title: 'Digital Sunset',
      description:
        'Pick a time tonight when all screens go off. Protect the last 30 minutes before bed.',
      duration: '30 min',
      difficulty: 'light',
    },
    {
      id: 'any-2',
      category: 'any',
      title: 'Micro Plan',
      description:
        'Spend 10 minutes planning tomorrow: 3 priorities for study, one movement block, and one nutrition win.',
      duration: '10 min',
      difficulty: 'light',
    },
    {
      id: 'any-3',
      category: 'any',
      title: 'Environment Upgrade',
      description:
        'Change one thing in your environment that makes focus, training, or eating well easier.',
      duration: '20 min',
      difficulty: 'standard',
    },
  ]

  function pickRandomChallenge() {
    const pool =
      filter === 'any' ? challenges : challenges.filter((c) => c.category === filter || c.category === 'any')
    if (pool.length === 0) return
    const index = Math.floor(Math.random() * pool.length)
    setCurrent(pool[index])
  }

  return (
    <section className="card">
      <header className="card-header">
        <div>
          <h2 className="card-title">Random challenges</h2>
          <p className="card-subtitle">
            When motivation feels flat, let the system hand you a precise, do‑able challenge.
          </p>
        </div>
        <div className="challenges-meta">
          <span className="challenges-date">
            For{' '}
            {new Date(selectedDate).toLocaleDateString(undefined, {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
            })}
          </span>
        </div>
      </header>

      <div className="challenges-filters">
        {(['any', 'study', 'gym', 'diet', 'other'] as (Category | 'any')[]).map((option) => (
          <button
            key={option}
            type="button"
            className={`chip chip--outline ${filter === option ? 'chip--active' : ''}`}
            onClick={() => setFilter(option)}
          >
            {option === 'any' ? 'All areas' : CATEGORY_LABELS[option as Category]}
          </button>
        ))}
      </div>

      <div className="challenges-body">
        {current ? (
          <article className="challenge-card">
            <div className="challenge-header">
              <span
                className={`badge badge--${
                  current.category === 'any' ? 'other' : (current.category as Category)
                }`}
              >
                {current.category === 'any'
                  ? 'Any area'
                  : CATEGORY_LABELS[current.category as Category]}
              </span>
              <span className={`difficulty difficulty--${current.difficulty}`}>
                {current.difficulty === 'light'
                  ? 'Light'
                  : current.difficulty === 'standard'
                    ? 'Standard'
                    : 'Deep work'}
              </span>
            </div>
            <h3 className="challenge-title">{current.title}</h3>
            <p className="challenge-description">{current.description}</p>
            <div className="challenge-footer">
              <span className="challenge-duration">{current.duration}</span>
              <span className="challenge-note">
                Commit to just this one move. Log the quality in your Daily check‑in afterwards.
              </span>
            </div>
          </article>
        ) : (
          <p className="empty-state">
            Choose a focus area and pull a challenge when you&apos;re ready to move.
          </p>
        )}
      </div>

      <div className="challenges-actions">
        <button type="button" className="primary-button" onClick={pickRandomChallenge}>
          Give me a challenge
        </button>
        <p className="anti-hint">
          Use challenges sparingly – as a way to break resistance or boredom, not as constant
          pressure.
        </p>
      </div>
    </section>
  )
}

export default App
