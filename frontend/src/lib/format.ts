import type {
  AppointmentKind,
  Category,
  EntityType,
  PaymentMethod,
  Priority,
  Recurrence,
} from './types'

export const CATEGORY_LABEL: Record<Category, string> = {
  personal: 'Pessoal',
  work: 'Trabalho',
  studies: 'Estudos',
  finance: 'Financeiro',
  family: 'Família',
  shopping: 'Compras',
  other: 'Outros',
}
export const PRIORITY_LABEL: Record<Priority, string> = { low: 'Baixa', medium: 'Média', high: 'Alta' }
export const RECURRENCE_LABEL: Record<Recurrence, string> = {
  none: 'Não se repete',
  daily: 'Diariamente',
  weekly: 'Semanalmente',
  monthly: 'Mensalmente',
  yearly: 'Anualmente',
}
export const METHOD_LABEL: Record<PaymentMethod, string> = {
  pix: 'Pix',
  boleto: 'Boleto',
  credit_card: 'Cartão de crédito',
  debit_card: 'Cartão de débito',
  cash: 'Dinheiro',
  transfer: 'Transferência',
  auto_debit: 'Débito automático',
  other: 'Outro',
}
export const KIND_LABEL: Record<AppointmentKind, string> = {
  medical: 'Consulta',
  meeting: 'Reunião',
  event: 'Evento',
  trip: 'Viagem',
  other: 'Outro',
}
export const TYPE_LABEL: Record<EntityType, string> = {
  reminder: 'Lembrete',
  task: 'Tarefa',
  payment: 'Pagamento',
  appointment: 'Compromisso',
}
export const TYPE_ROUTE: Record<EntityType, string> = {
  reminder: '/lembretes',
  task: '/tarefas',
  payment: '/pagamentos',
  appointment: '/compromissos',
}

/** Página do item. Parcelas abrem a compra a que pertencem. */
export const itemRoute = (i: { type: EntityType; id: number; purchase_id?: number | null }) =>
  i.purchase_id ? `/parceladas?focus=${i.purchase_id}` : `${TYPE_ROUTE[i.type]}?focus=${i.id}`

export function options<T extends string>(labels: Record<T, string>) {
  return (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }))
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const money = (v: string | number | null | undefined) => (v == null ? '—' : brl.format(Number(v)))

/* ---------------- Datas e fuso ----------------
   Instantes (ISO/UTC) são sempre mostrados e lidos no fuso das Configurações, o mesmo que o servidor
   usa para "hoje", "atrasado" e os avisos. Vencimentos são datas puras "YYYY-MM-DD", sem fuso. */

let appZone: string | undefined // undefined = fuso do aparelho (antes de entrar na conta)
let zonedFmt: Intl.DateTimeFormat
let timeFmt: Intl.DateTimeFormat

export function setAppTimeZone(timeZone: string | undefined) {
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone })
    appZone = timeZone
  } catch {
    appZone = undefined // fuso desconhecido por este navegador
  }
  zonedFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: appZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
  timeFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: appZone, hour: '2-digit', minute: '2-digit' })
}
setAppTimeZone(undefined)

/** Instante → "YYYY-MM-DDTHH:MM" no fuso do app. */
function wallClock(d: Date) {
  const p = Object.fromEntries(zonedFmt.formatToParts(d).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

/** Data "YYYY-MM-DD" (sem fuso) → Date local ao meio-dia, evitando trocas de dia. */
export function parseDay(day: string) {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d, 12)
}
/** Data de calendário (criada com ano, mês e dia) → "YYYY-MM-DD". Para instantes, use `instantDay`. */
export function dayKey(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
/** Dia em que um instante cai, no fuso do app. */
export const instantDay = (iso: string) => wallClock(new Date(iso)).slice(0, 10)
export const todayKey = () => wallClock(new Date()).slice(0, 10)

const dayDiff = (day: string) => Math.round((parseDay(day).getTime() - parseDay(todayKey()).getTime()) / 86_400_000)

const shortFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })
const longFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })

export function relativeDay(day: string) {
  const diff = dayDiff(day)
  if (diff === 0) return 'Hoje'
  if (diff === 1) return 'Amanhã'
  if (diff === -1) return 'Ontem'
  const d = parseDay(day)
  if (diff > 1 && diff < 7) return shortFmt.format(d).replace('.', '')
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: diff > 300 || diff < -300 ? 'numeric' : undefined })
    .format(d)
    .replace('.', '')
}

export function fmtDateTime(iso: string | null | undefined) {
  if (!iso) return 'Sem prazo'
  return `${relativeDay(instantDay(iso))}, ${fmtTime(iso)}`
}
export const fmtDay = (day: string | null | undefined) => (day ? relativeDay(day) : '—')
export const fmtLong = (d: Date) => longFmt.format(d)
export const fmtTime = (iso: string) => timeFmt.format(new Date(iso))

export function dueText(day: string) {
  const diff = dayDiff(day)
  if (diff === 0) return 'vence hoje'
  if (diff === 1) return 'vence amanhã'
  if (diff > 1) return `vence em ${diff} dias`
  return `venceu há ${-diff} ${diff === -1 ? 'dia' : 'dias'}`
}

const numericDayFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })
export const fmtDayNumeric = (day: string) => numericDayFmt.format(parseDay(day))

/** Vencimento com a data e a distância: "vence 11/12 (em 2 dias)", "venceu 04/12 (há 5 dias)". */
export function dueWithDate(day: string) {
  const diff = dayDiff(day)
  const date = fmtDayNumeric(day)
  if (diff === 0) return `vence hoje (${date})`
  if (diff === 1) return `vence amanhã (${date})`
  if (diff > 1) return `vence ${date} (em ${diff} dias)`
  return `venceu ${date} (há ${-diff} ${diff === -1 ? 'dia' : 'dias'})`
}

const fullDayFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
/** Data completa, com ano: parcelas passam de um ano para o outro. */
export const fmtDayFull = (day: string) => fullDayFmt.format(parseDay(day))

/** ISO (UTC) → "YYYY-MM-DDTHH:MM" no fuso do app, o formato dos campos de data e hora. */
export const toLocalInput = (iso: string | null | undefined) => (iso ? wallClock(new Date(iso)) : '')

/** "YYYY-MM-DDTHH:MM" no fuso do app → ISO (UTC). */
export function fromLocalInput(v: string) {
  if (!v) return null
  const wanted = Date.parse(`${v}:00Z`)
  const offsetAt = (t: number) => Date.parse(`${wallClock(new Date(t))}:00Z`) - t
  // O deslocamento depende do próprio instante (horário de verão): a segunda conta corrige a primeira.
  const guess = wanted - offsetAt(wanted)
  return new Date(wanted - offsetAt(guess)).toISOString()
}
/** Hora cheia, daqui a `hoursAhead` horas. */
export const defaultLocalInput = (hoursAhead = 1) => `${wallClock(new Date(Date.now() + hoursAhead * 3_600_000)).slice(0, 14)}00`

export function greeting() {
  const h = Number(wallClock(new Date()).slice(11, 13))
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}
