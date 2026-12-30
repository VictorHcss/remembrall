import { useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { IconButton } from './ui'
import { addToMonth, monthIndex, monthLabel, monthOf, MONTHS, type Month } from '../lib/calendar'
import { todayKey } from '../lib/format'

/** Mês exibido, sentido da troca (para a animação) e se a escolha de mês e ano está aberta. */
export function useMonthNav(initialDay: string) {
  const [state, setState] = useState(() => ({
    cursor: monthOf(initialDay),
    direction: 'next' as 'next' | 'prev',
    picking: false,
  }))
  const go = (cursor: Month) =>
    setState((s) => ({
      cursor,
      direction: monthIndex(cursor) < monthIndex(s.cursor) ? 'prev' : 'next',
      picking: false,
    }))
  const step = (n: number) =>
    setState((s) => ({
      ...s,
      cursor: addToMonth(s.cursor, n),
      direction: n < 0 ? 'prev' : 'next',
    }))
  const togglePicking = () => setState((s) => ({ ...s, picking: !s.picking }))
  return { ...state, go, step, togglePicking }
}
export type MonthNavState = ReturnType<typeof useMonthNav>

/** Cabeçalho do calendário. Tocar no título abre a escolha de mês; aí as setas passam os anos. */
export function MonthHeader({ nav, large, onToday }: { nav: MonthNavState; large?: boolean; onToday?: () => void }) {
  const { cursor, picking, step, togglePicking } = nav
  const unit = picking ? 12 : 1
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={togglePicking}
        aria-expanded={picking}
        aria-label={`${monthLabel(cursor)}, escolher mês e ano`}
        className="-ml-2 flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 transition hover:bg-white/[0.06]"
      >
        <span className={`heading truncate first-letter:uppercase ${large ? 'text-2xl' : 'text-xl'}`}>
          {picking ? cursor.year : monthLabel(cursor)}
        </span>
        <ChevronDown className={`size-4 shrink-0 text-gold-300 transition ${picking ? 'rotate-180' : ''}`} />
      </button>
      <div className="flex shrink-0 items-center gap-0.5">
        <IconButton label={picking ? 'Ano anterior' : 'Mês anterior'} onClick={() => step(-unit)}>
          <ChevronLeft className="size-4" />
        </IconButton>
        {onToday && (
          <button
            type="button"
            className="rounded-lg px-2.5 py-1.5 text-xs text-mist-400 transition hover:bg-white/5 hover:text-cream-100"
            onClick={onToday}
          >
            Hoje
          </button>
        )}
        <IconButton label={picking ? 'Próximo ano' : 'Próximo mês'} onClick={() => step(unit)}>
          <ChevronRight className="size-4" />
        </IconButton>
      </div>
    </div>
  )
}

export function MonthChoices({ nav }: { nav: MonthNavState }) {
  const { cursor, go } = nav
  const now = monthOf(todayKey())
  return (
    <div className="animate-fade-in grid grid-cols-3 gap-2 py-2">
      {MONTHS.map((label, month) => {
        const isNow = now.year === cursor.year && now.month === month
        return (
          <button
            key={label}
            type="button"
            aria-pressed={cursor.month === month}
            onClick={() => go({ year: cursor.year, month })}
            className={`h-12 rounded-xl border text-sm capitalize transition active:scale-95 ${
              cursor.month === month
                ? 'border-gold-400/50 bg-gold-400/15 text-gold-300'
                : `border-white/5 bg-white/[0.02] hover:bg-white/[0.07] ${isNow ? 'text-ruby-400' : 'text-cream-200'}`
            }`}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}
