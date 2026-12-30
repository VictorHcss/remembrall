import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, Clock, Minus, Plus, X } from 'lucide-react'
import { MonthChoices, MonthHeader, useMonthNav } from './MonthNav'
import { Button, IconButton } from './ui'
import { monthDays, monthOf, shiftDay, WEEK } from '../lib/calendar'
import { fmtDayFull, fmtLong, parseDay, todayKey } from '../lib/format'
import { addMonths } from '../lib/installments'
import { useLayer } from '../lib/layers'
import { useMediaQuery, usePresence } from '../lib/motion'

const DESKTOP = '(min-width: 640px)'
const DEFAULT_TIME = '09:00'
const pad = (n: number) => String(n).padStart(2, '0')
const weekdayFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })

interface FieldProps {
  label: string
  /** "YYYY-MM-DD" em DateField e "YYYY-MM-DDTHH:MM" em DateTimeField; vazio = sem data. */
  value: string
  onChange: (value: string) => void
  /** Mostra "Limpar", para campos opcionais. */
  clearable?: boolean
  /** Primeiro dia que pode ser escolhido. */
  min?: string
  /** Ponto de partida quando o campo está vazio. */
  suggested?: string
}

export const DateField = (props: FieldProps) => <PickerField {...props} />
export const DateTimeField = (props: FieldProps) => <PickerField {...props} withTime />

function PickerField({ label, value, onChange, withTime = false, ...rest }: FieldProps & { withTime?: boolean }) {
  const [open, setOpen] = useState(false)
  const { mounted, state } = usePresence(open)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const day = value.slice(0, 10)
  const text = !value
    ? 'Escolher'
    : withTime
      ? `${weekdayFmt.format(parseDay(day)).replace('.', '')}, ${fmtDayFull(day)} · ${value.slice(11, 16)}`
      : fmtDayFull(day)

  return (
    <div>
      <span id={`${id}-label`} className="label">
        {label}
      </span>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`field flex items-center gap-2 text-left ${open ? 'border-gold-400/60 bg-black/35' : 'hover:border-white/20'}`}
      >
        <span id={`${id}-value`} className={`min-w-0 flex-1 truncate tabular-nums ${value ? '' : 'text-mist-500'}`}>
          {text}
        </span>
        <CalendarDays className={`size-4 shrink-0 transition ${open ? 'text-gold-300' : 'text-mist-400'}`} />
      </button>
      {mounted &&
        createPortal(
          <PickerPanel
            {...rest}
            label={label}
            value={value}
            onChange={onChange}
            withTime={withTime}
            open={open}
            state={state}
            anchor={trigger}
            onClose={() => setOpen(false)}
          />,
          document.body,
        )}
    </div>
  )
}

/** No computador abre ao lado do campo; no celular, como painel na parte de baixo da tela. */
function PickerPanel({
  label,
  value,
  onChange,
  withTime,
  clearable,
  min,
  suggested = '',
  open,
  state,
  anchor,
  onClose,
}: FieldProps & {
  withTime: boolean
  open: boolean
  state: 'open' | 'closed'
  anchor: RefObject<HTMLButtonElement | null>
  onClose: () => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const desktop = useMediaQuery(DESKTOP)
  const [step, setStep] = useState<'date' | 'time'>('date') // só no celular; no computador aparecem os dois
  const today = todayKey()
  const day = value.slice(0, 10)
  const time = value.slice(11, 16)
  const startDay = suggested.slice(0, 10) || today
  const nav = useMonthNav(day || startDay)

  useLayer(open, onClose, panel, 'dialog')
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-day][tabindex="0"]')?.focus({ preventScroll: true })
  }, [])

  useLayoutEffect(() => {
    const el = panel.current
    if (!el || !desktop) return
    const place = () => {
      const a = anchor.current?.getBoundingClientRect()
      if (!a) return
      const [w, h, gap] = [el.offsetWidth, el.offsetHeight, 6]
      const below = a.bottom + gap
      const above = a.top - gap - h
      const top = below + h <= window.innerHeight - 8 ? below : above >= 8 ? above : Math.max(8, window.innerHeight - 8 - h)
      el.style.top = `${top}px`
      el.style.left = `${Math.max(8, Math.min(a.left, window.innerWidth - w - 8))}px`
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      el.style.top = ''
      el.style.left = ''
    }
  }, [desktop, anchor])

  const emit = (d: string, t: string) => onChange(withTime ? `${d}T${t}` : d)
  const pickDay = (d: string) => {
    emit(d, time || suggested.slice(11, 16) || DEFAULT_TIME)
    if (withTime) setStep('time')
    else onClose()
  }

  return (
    <div className="fixed inset-0 z-[55]" inert={state === 'closed'}>
      <div data-state={state} className={`overlay absolute inset-0 ${desktop ? '' : 'bg-black/45'}`} onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-state={state}
        className={`popover absolute overflow-y-auto overscroll-contain p-4 ${
          desktop
            ? `pop max-h-[calc(100dvh-1rem)] ${withTime ? 'w-[35rem]' : 'w-80'}`
            : 'sheet inset-x-0 bottom-0 max-h-[92dvh] rounded-b-none pb-[max(1rem,env(safe-area-inset-bottom))]'
        }`}
      >
        {!desktop && (
          <div className="mb-3 flex items-center justify-between gap-3">
            {withTime ? (
              <div className="grid flex-1 grid-cols-2 rounded-xl border border-white/10 bg-black/20 p-1" role="tablist">
                {(['date', 'time'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="tab"
                    aria-selected={step === s}
                    onClick={() => setStep(s)}
                    className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-sm transition ${
                      step === s ? 'bg-white/10 text-cream-50' : 'text-mist-400'
                    }`}
                  >
                    {s === 'date' ? <CalendarDays className="size-3.5" /> : <Clock className="size-3.5" />}
                    {s === 'date' ? (day ? fmtDayFull(day) : 'Data') : time || 'Horário'}
                  </button>
                ))}
              </div>
            ) : (
              <p className="heading text-xl">{label}</p>
            )}
            <IconButton label="Fechar calendário" onClick={onClose}>
              <X className="size-4" />
            </IconButton>
          </div>
        )}

        <div className={desktop && withTime ? 'grid grid-cols-[minmax(0,1fr)_13.5rem] gap-5' : ''}>
          {(desktop || step === 'date') && <DayGrid nav={nav} selected={day} fallback={startDay} min={min?.slice(0, 10)} onPick={pickDay} />}
          {withTime && (desktop || step === 'time') && (
            <div className={desktop ? 'border-l border-white/10 pl-5' : 'animate-fade-in min-h-[20.25rem]'}>
              <TimeChooser value={time} onChange={(t) => emit(day || startDay, t)} onDone={onClose} />
            </div>
          )}
        </div>

        <div className="mt-3 flex items-center gap-1 border-t border-white/10 pt-3">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!!min && today < min.slice(0, 10)}
            onClick={() => {
              nav.go(monthOf(today))
              pickDay(today)
            }}
          >
            Hoje
          </Button>
          {clearable && value && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                onChange('')
                onClose()
              }}
            >
              Limpar
            </Button>
          )}
          {withTime && (
            <Button type="button" size="sm" className="ml-auto" disabled={!value} onClick={onClose}>
              Pronto
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

function DayGrid({
  nav,
  selected,
  fallback,
  min,
  onPick,
}: {
  nav: ReturnType<typeof useMonthNav>
  selected: string
  fallback: string
  min?: string
  onPick: (day: string) => void
}) {
  const grid = useRef<HTMLDivElement>(null)
  const [cursorDay, setCursorDay] = useState(selected || fallback) // dia alcançado pelo teclado
  const byKeyboard = useRef(false)
  const today = todayKey()
  const days = monthDays(nav.cursor)
  const inMonth = (d: string) => monthOf(d).month === nav.cursor.month
  const tabStop = days.includes(cursorDay) && inMonth(cursorDay) ? cursorDay : days.find((d) => inMonth(d) && !(min && d < min))

  useEffect(() => {
    if (!byKeyboard.current) return
    byKeyboard.current = false
    grid.current?.querySelector<HTMLElement>(`[data-day="${cursorDay}"]`)?.focus()
  }, [cursorDay])

  const onKeyDown = (e: KeyboardEvent) => {
    const from = (e.target as HTMLElement).dataset.day
    if (!from) return
    const weekday = parseDay(from).getDay()
    const moves: Record<string, () => string> = {
      ArrowLeft: () => shiftDay(from, -1),
      ArrowRight: () => shiftDay(from, 1),
      ArrowUp: () => shiftDay(from, -7),
      ArrowDown: () => shiftDay(from, 7),
      Home: () => shiftDay(from, -weekday),
      End: () => shiftDay(from, 6 - weekday),
      PageUp: () => addMonths(from, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(from, e.shiftKey ? 12 : 1),
    }
    const target = moves[e.key]?.()
    if (!target) return
    e.preventDefault()
    if (min && target < min) return
    byKeyboard.current = true
    setCursorDay(target)
    const month = monthOf(target)
    if (month.month !== nav.cursor.month || month.year !== nav.cursor.year) nav.go(month)
  }

  return (
    <div>
      <MonthHeader nav={nav} />
      <div className="min-h-[17.25rem]">
        {nav.picking ? (
          <MonthChoices nav={nav} />
        ) : (
          <>
            <div className="grid grid-cols-7 text-center text-[11px] text-mist-500 uppercase" aria-hidden>
              {WEEK.map((w) => (
                <span key={w} className="pb-1.5">
                  {w}
                </span>
              ))}
            </div>
            <div
              key={`${nav.cursor.year}-${nav.cursor.month}`}
              ref={grid}
              onKeyDown={onKeyDown}
              data-direction={nav.direction}
              className="month-in grid grid-cols-7 justify-items-center gap-y-0.5"
            >
              {days.map((d) => {
                const isSelected = d === selected
                const isToday = d === today
                return (
                  <button
                    key={d}
                    type="button"
                    data-day={d}
                    tabIndex={d === tabStop ? 0 : -1}
                    disabled={!!min && d < min}
                    aria-label={`${fmtLong(parseDay(d))}${isToday ? ', hoje' : ''}`}
                    aria-pressed={isSelected}
                    aria-current={isToday ? 'date' : undefined}
                    onClick={() => onPick(d)}
                    className={`relative flex size-10 items-center justify-center rounded-full text-sm tabular-nums transition active:scale-90 disabled:pointer-events-none disabled:opacity-25 ${
                      isSelected
                        ? 'bg-gradient-to-b from-ruby-500 to-ruby-600 font-semibold text-cream-50 shadow-[0_4px_14px_-4px_rgb(200_48_74/0.8)]'
                        : isToday
                          ? 'font-semibold text-gold-300 ring-1 ring-gold-400/60 ring-inset hover:bg-gold-400/10'
                          : `hover:bg-white/[0.08] ${inMonth(d) ? 'text-cream-100' : 'text-mist-500/60'}`
                    }`}
                  >
                    {Number(d.slice(8))}
                    {isSelected && isToday && <span className="absolute bottom-1 size-1 rounded-full bg-gold-300" />}
                  </button>
                )
              })}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

const HOURS = Array.from({ length: 24 }, (_, i) => i)
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5)

/** Toque na hora e depois nos minutos. Os números também podem ser digitados, para minutos exatos. */
function TimeChooser({ value, onChange, onDone }: { value: string; onChange: (time: string) => void; onDone: () => void }) {
  const [part, setPart] = useState<'hour' | 'minute'>('hour')
  const minuteInput = useRef<HTMLInputElement>(null)
  const [hour, minute] = value ? value.split(':').map(Number) : [null, null]
  const setHour = (h: number) => onChange(`${pad(h)}:${pad(minute ?? 0)}`)
  const setMinute = (m: number) => onChange(`${pad(hour ?? 9)}:${pad(m)}`)
  const current = part === 'hour' ? hour : minute

  return (
    <div>
      <div className="flex items-center justify-center gap-1.5 pb-3">
        <TimeSegment
          label="Hora"
          value={hour}
          max={23}
          active={part === 'hour'}
          onActivate={() => setPart('hour')}
          onCommit={setHour}
          onFilled={() => minuteInput.current?.focus()}
          onDone={onDone}
        />
        <span className="font-display text-3xl text-mist-400">:</span>
        <TimeSegment
          label="Minutos"
          value={minute}
          max={59}
          active={part === 'minute'}
          inputRef={minuteInput}
          onActivate={() => setPart('minute')}
          onCommit={setMinute}
          onDone={onDone}
        />
      </div>
      <div key={part} className="animate-fade-in min-h-[13.5rem] sm:min-h-[14rem]">
        <p className="mb-2 text-center text-[11px] tracking-wide text-mist-500 uppercase">{part === 'hour' ? 'Hora' : 'Minutos'}</p>
        <div className="grid grid-cols-6 gap-1 sm:grid-cols-4">
          {(part === 'hour' ? HOURS : MINUTES).map((n) => (
            <button
              key={n}
              type="button"
              aria-label={part === 'hour' ? `${n} horas` : `${n} minutos`}
              aria-pressed={current === n}
              onClick={() => {
                if (part === 'hour') {
                  setHour(n)
                  setPart('minute')
                } else setMinute(n)
              }}
              className={`h-10 rounded-lg text-sm tabular-nums transition active:scale-90 sm:h-8 ${
                current === n ? 'bg-ruby-500 font-semibold text-cream-50' : 'text-cream-200 hover:bg-white/[0.08]'
              }`}
            >
              {pad(n)}
            </button>
          ))}
        </div>
        {part === 'minute' && (
          <div className="mt-3 flex items-center justify-center gap-2 text-xs text-mist-400">
            <IconButton label="Um minuto a menos" onClick={() => setMinute(((minute ?? 0) + 59) % 60)}>
              <Minus className="size-4" />
            </IconButton>
            1 minuto
            <IconButton label="Um minuto a mais" onClick={() => setMinute(((minute ?? 0) + 1) % 60)}>
              <Plus className="size-4" />
            </IconButton>
          </div>
        )}
      </div>
    </div>
  )
}

function TimeSegment({
  label,
  value,
  max,
  active,
  inputRef,
  onActivate,
  onCommit,
  onFilled,
  onDone,
}: {
  label: string
  value: number | null
  max: number
  active: boolean
  inputRef?: RefObject<HTMLInputElement | null>
  onActivate: () => void
  onCommit: (n: number) => void
  onFilled?: () => void
  onDone: () => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const touch = useMediaQuery('(pointer: coarse)')
  return (
    <input
      ref={inputRef}
      aria-label={label}
      // No toque, a grade abaixo basta: o teclado cobriria o painel.
      inputMode={touch ? 'none' : 'numeric'}
      autoComplete="off"
      placeholder="--"
      value={draft ?? (value === null ? '' : pad(value))}
      onFocus={(e) => {
        onActivate()
        e.target.select()
      }}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, '').slice(-2)
        const n = Number(digits)
        const valid = digits !== '' && n <= max
        if (valid) onCommit(n)
        const filled = digits.length === 2
        setDraft(filled ? null : digits)
        if (filled && valid) onFilled?.()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && value !== null) onDone()
        const delta = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? max : 0
        if (!delta) return
        e.preventDefault()
        setDraft(null)
        onCommit(((value ?? 0) + delta) % (max + 1))
      }}
      className={`h-14 w-16 rounded-xl border text-center font-display text-3xl font-semibold transition focus:outline-none ${
        active ? 'border-gold-400/60 bg-gold-400/10 text-gold-300' : 'border-white/10 bg-black/25 text-cream-50'
      }`}
    />
  )
}
