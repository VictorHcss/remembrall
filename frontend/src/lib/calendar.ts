import { dayKey, parseDay } from './format'

/** `month` vai de 0 a 11, como em Date. */
export interface Month {
  year: number
  month: number
}

export const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const MONTHS = Array.from({ length: 12 }, (_, m) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(new Date(2024, m, 1)).replace('.', ''),
)

export function monthOf(day: string): Month {
  const [y, m] = day.split('-').map(Number)
  return { year: y, month: m - 1 }
}
export function addToMonth({ year, month }: Month, n: number): Month {
  const d = new Date(year, month + n, 1)
  return { year: d.getFullYear(), month: d.getMonth() }
}
export const monthIndex = ({ year, month }: Month) => year * 12 + month

/** Seis semanas completas, começando no domingo: a grade nunca muda de altura. */
export const monthDays = ({ year, month }: Month) => {
  const first = new Date(year, month, 1).getDay()
  return Array.from({ length: 42 }, (_, i) => dayKey(new Date(year, month, 1 - first + i)))
}
export function shiftDay(day: string, n: number) {
  const d = parseDay(day)
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))
}
export const monthLabel = ({ year, month }: Month) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(year, month, 1))
