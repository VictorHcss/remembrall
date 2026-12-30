import { useMemo, useState } from 'react'
import AgendaRow from './AgendaRow'
import { MonthChoices, MonthHeader, useMonthNav } from './MonthNav'
import { Spinner } from './ui'
import { get, qs } from '../lib/api'
import { monthDays, monthOf, WEEK } from '../lib/calendar'
import { fmtLong, instantDay, parseDay, todayKey } from '../lib/format'
import { useResource } from '../lib/store'
import type { AgendaItem, EntityType } from '../lib/types'

const DOT: Record<EntityType, string> = {
  reminder: 'bg-rose-300',
  task: 'bg-gold-400',
  payment: 'bg-emerald-300',
  appointment: 'bg-sky-300',
}

function itemDay(i: AgendaItem) {
  return i.date ?? (i.when ? instantDay(i.when) : null)
}

export default function Calendar({ types }: { types?: EntityType[] }) {
  const nav = useMonthNav(todayKey())
  const { cursor } = nav
  const [selected, setSelected] = useState(todayKey)
  const days = useMemo(() => monthDays(cursor), [cursor])
  const range = { start: days[0], end: days[41] }

  const { data, loading } = useResource(() => get<AgendaItem[]>(`/calendar${qs(range)}`), [range.start])

  const byDay = useMemo(() => {
    const map = new Map<string, AgendaItem[]>()
    for (const i of data ?? []) {
      if (types && !types.includes(i.type)) continue
      const k = itemDay(i)
      if (!k) continue
      map.set(k, [...(map.get(k) ?? []), i])
    }
    return map
  }, [data, types])

  const today = todayKey()
  const selectedItems = byDay.get(selected) ?? []

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div>
        <MonthHeader
          nav={nav}
          large
          onToday={() => {
            nav.go(monthOf(today))
            setSelected(today)
          }}
        />
        {nav.picking && <MonthChoices nav={nav} />}
        <div className={nav.picking ? 'hidden' : ''}>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] tracking-wide text-mist-500 uppercase">
            {WEEK.map((w) => (
              <div key={w} className="pb-2">
                {w}
              </div>
            ))}
          </div>
          <div key={`${cursor.year}-${cursor.month}`} data-direction={nav.direction} className="month-in grid grid-cols-7 gap-1">
            {days.map((k) => {
              const d = parseDay(k)
              const items = byDay.get(k) ?? []
              const inMonth = d.getMonth() === cursor.month
              const hasOverdue = items.some((i) => i.overdue)
              return (
                <button
                  key={k}
                  onClick={() => setSelected(k)}
                  aria-label={`${fmtLong(d)}: ${items.length} itens`}
                  aria-pressed={selected === k}
                  className={`flex aspect-square flex-col items-center justify-start rounded-xl border p-1.5 text-sm transition active:scale-95 sm:aspect-[1.15] ${
                    selected === k ? 'border-gold-400/50 bg-gold-400/10' : 'border-transparent hover:border-white/10 hover:bg-white/[0.03]'
                  } ${inMonth ? 'text-cream-100' : 'text-mist-500/50'}`}
                >
                  <span
                    className={`flex size-7 items-center justify-center rounded-full ${k === today ? 'bg-ruby-500 font-semibold text-white' : ''}`}
                  >
                    {d.getDate()}
                  </span>
                  <span className="mt-1 flex flex-wrap justify-center gap-0.5">
                    {items.slice(0, 4).map((i) => (
                      <span
                        key={`${i.type}-${i.id}`}
                        className={`size-1.5 rounded-full ${i.done ? 'opacity-30' : ''} ${hasOverdue && i.overdue ? 'bg-ruby-400' : DOT[i.type]}`}
                      />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="mt-4 flex flex-wrap gap-4 text-xs text-mist-400">
            {(
              [
                ['reminder', 'Lembretes'],
                ['task', 'Tarefas'],
                ['payment', 'Pagamentos'],
                ['appointment', 'Compromissos'],
              ] as const
            )
              .filter(([t]) => !types || types.includes(t))
              .map(([t, l]) => (
                <span key={t} className="flex items-center gap-1.5">
                  <span className={`size-2 rounded-full ${DOT[t]}`} /> {l}
                </span>
              ))}
          </div>
        </div>
      </div>
      <div className="rounded-2xl border border-white/5 bg-black/15 p-3">
        <p className="px-2 pt-1 pb-2 text-sm font-medium text-cream-100 first-letter:uppercase">
          {new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(parseDay(selected))}
        </p>
        {loading && !data ? (
          <Spinner />
        ) : selectedItems.length === 0 ? (
          <p key={selected} className="animate-fade-in px-2 py-6 text-sm text-mist-500">
            Nada marcado para este dia.
          </p>
        ) : (
          <div key={selected} className="animate-fade-in">
            {selectedItems.map((i) => (
              <AgendaRow key={`${i.type}-${i.id}`} item={i} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
