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

/** Data "YYYY-MM-DD" (sem fuso) → Date local ao meio-dia, evitando trocas de dia. */
export function parseDay(day: string) {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d, 12)
}
export function dayKey(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export const todayKey = () => dayKey(new Date())

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}
function dayDiff(d: Date) {
  return Math.round((startOfDay(d).getTime() - startOfDay(new Date()).getTime()) / 86_400_000)
}

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const shortFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })
const longFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })

export function relativeDay(d: Date) {
  const diff = dayDiff(d)
  if (diff === 0) return 'Hoje'
  if (diff === 1) return 'Amanhã'
  if (diff === -1) return 'Ontem'
  if (diff > 1 && diff < 7) return shortFmt.format(d).replace('.', '')
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: diff > 300 || diff < -300 ? 'numeric' : undefined })
    .format(d)
    .replace('.', '')
}

export function fmtDateTime(iso: string | null | undefined) {
  if (!iso) return 'Sem prazo'
  const d = new Date(iso)
  return `${relativeDay(d)}, ${timeFmt.format(d)}`
}
export function fmtDay(day: string | null | undefined) {
  if (!day) return '—'
  return relativeDay(parseDay(day))
}
export const fmtLong = (d: Date) => longFmt.format(d)
export const fmtTime = (iso: string) => timeFmt.format(new Date(iso))

export function dueText(day: string) {
  const diff = dayDiff(parseDay(day))
  if (diff === 0) return 'vence hoje'
  if (diff === 1) return 'vence amanhã'
  if (diff > 1) return `vence em ${diff} dias`
  return `venceu há ${-diff} ${diff === -1 ? 'dia' : 'dias'}`
}

const numericDayFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })
export const fmtDayNumeric = (day: string) => numericDayFmt.format(parseDay(day))

/** Vencimento com a data e a distância: "vence 11/12 (em 2 dias)", "venceu 04/12 (há 5 dias)". */
export function dueWithDate(day: string) {
  const d = parseDay(day)
  const diff = dayDiff(d)
  const date = numericDayFmt.format(d)
  if (diff === 0) return `vence hoje (${date})`
  if (diff === 1) return `vence amanhã (${date})`
  if (diff > 1) return `vence ${date} (em ${diff} dias)`
  return `venceu ${date} (há ${-diff} ${diff === -1 ? 'dia' : 'dias'})`
}

const fullDayFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
/** Data completa, com ano: parcelas passam de um ano para o outro. */
export const fmtDayFull = (day: string) => fullDayFmt.format(parseDay(day))

/** ISO (UTC) → valor para <input type="datetime-local"> no fuso do navegador. */
export function toLocalInput(iso: string | null | undefined) {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${dayKey(d)}T${p(d.getHours())}:${p(d.getMinutes())}`
}
/** Valor do <input type="datetime-local"> → ISO com fuso. */
export function fromLocalInput(v: string) {
  return v ? new Date(v).toISOString() : null
}
export function defaultLocalInput(hoursAhead = 1) {
  const d = new Date(Date.now() + hoursAhead * 3_600_000)
  d.setMinutes(0, 0, 0)
  return toLocalInput(d.toISOString())
}

export function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}
