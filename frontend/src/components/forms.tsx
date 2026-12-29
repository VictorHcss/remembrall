import { useState, type FormEvent, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button, Field, Select } from './ui'
import {
  CATEGORY_LABEL,
  KIND_LABEL,
  METHOD_LABEL,
  PRIORITY_LABEL,
  RECURRENCE_LABEL,
  defaultLocalInput,
  fromLocalInput,
  options,
  todayKey,
  toLocalInput,
} from '../lib/format'
import type {
  AppointmentKind,
  Category,
  EntityType,
  PaymentMethod,
  Priority,
  Recurrence,
} from '../lib/types'

export type FormValues = Record<string, unknown>

interface FormProps {
  initial?: FormValues
  onSubmit: (values: FormValues) => Promise<void>
  onCancel?: () => void
  submitLabel?: string
}

function str(v: unknown, fallback = ''): string {
  return v === null || v === undefined ? fallback : String(v)
}

export function Shell({
  children,
  more,
  onSubmit,
  onCancel,
  submitLabel = 'Salvar',
  error,
  saving,
  moreOpenInitially = false,
}: {
  children: ReactNode
  more?: ReactNode
  onSubmit: (e: FormEvent) => void
  onCancel?: () => void
  submitLabel?: string
  error: string | null
  saving: boolean
  moreOpenInitially?: boolean
}) {
  const [open, setOpen] = useState(moreOpenInitially)
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {children}
      {more && (
        <div>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="flex items-center gap-1 text-xs font-medium tracking-wide text-gold-300 uppercase hover:text-gold-400"
            aria-expanded={open}
          >
            <ChevronDown className={`size-3.5 transition ${open ? 'rotate-180' : ''}`} />
            {open ? 'Menos detalhes' : 'Mais detalhes'}
          </button>
          {open && <div className="animate-fade-up mt-4 space-y-4">{more}</div>}
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-ruby-500/30 bg-ruby-600/15 px-3 py-2 text-sm text-rose-200">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
        )}
        <Button type="submit" loading={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}

export function useSubmit(onSubmit: FormProps['onSubmit']) {
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const run = async (validate: () => string | null, values: () => FormValues) => {
    const problem = validate()
    if (problem) {
      setError(problem)
      return
    }
    setError(null)
    setSaving(true)
    try {
      await onSubmit(values())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }
  return { error, saving, run }
}

export const nullIfEmpty = (s: string) => (s.trim() ? s.trim() : null)

/** Aceita "1.500,00", "1500,5" ou "1500.50". */
export function normalizeAmount(raw: string): string | null {
  let s = raw.replace(/[R$\s]/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  const n = Number(s)
  return Number.isFinite(n) && n > 0 ? n.toFixed(2) : null
}

/* ---------------- Lembrete ---------------- */

export function ReminderForm({ initial = {}, onSubmit, onCancel, submitLabel }: FormProps) {
  const [title, setTitle] = useState(str(initial.title))
  const [when, setWhen] = useState(initial.remind_at ? toLocalInput(str(initial.remind_at)) : defaultLocalInput(1))
  const [category, setCategory] = useState<Category | ''>((initial.category as Category) ?? 'personal')
  const [priority, setPriority] = useState<Priority | ''>((initial.priority as Priority) ?? 'medium')
  const [recurrence, setRecurrence] = useState<Recurrence | ''>((initial.recurrence as Recurrence) ?? 'none')
  const [description, setDescription] = useState(str(initial.description))
  const { error, saving, run } = useSubmit(onSubmit)

  return (
    <Shell
      error={error}
      saving={saving}
      onCancel={onCancel}
      submitLabel={submitLabel}
      onSubmit={(e) => {
        e.preventDefault()
        run(
          () => (!title.trim() ? 'Dê um título ao lembrete.' : !when ? 'Escolha data e horário.' : null),
          () => ({
            title: title.trim(),
            remind_at: fromLocalInput(when),
            category: category || 'personal',
            priority: priority || 'medium',
            recurrence: recurrence || 'none',
            description: nullIfEmpty(description),
          }),
        )
      }}
      more={
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Prioridade">
              <Select value={priority} onChange={setPriority} options={options(PRIORITY_LABEL)} />
            </Field>
            <Field label="Repetir">
              <Select value={recurrence} onChange={setRecurrence} options={options(RECURRENCE_LABEL)} />
            </Field>
          </div>
          <Field label="Descrição">
            <textarea className="field min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </>
      }
      moreOpenInitially={Boolean(initial.description) || (initial.recurrence && initial.recurrence !== 'none') === true}
    >
      <Field label="O que você não pode esquecer?">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Tomar o remédio" maxLength={200} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Quando">
          <input type="datetime-local" className="field" value={when} onChange={(e) => setWhen(e.target.value)} />
        </Field>
        <Field label="Categoria">
          <Select value={category} onChange={setCategory} options={options(CATEGORY_LABEL)} />
        </Field>
      </div>
    </Shell>
  )
}

/* ---------------- Tarefa ---------------- */

export function TaskForm({ initial = {}, onSubmit, onCancel, submitLabel }: FormProps) {
  const [title, setTitle] = useState(str(initial.title))
  const [due, setDue] = useState(initial.due_at ? toLocalInput(str(initial.due_at)) : '')
  const [category, setCategory] = useState<Category | ''>((initial.category as Category) ?? 'personal')
  const [priority, setPriority] = useState<Priority | ''>((initial.priority as Priority) ?? 'medium')
  const [recurrence, setRecurrence] = useState<Recurrence | ''>((initial.recurrence as Recurrence) ?? 'none')
  const [description, setDescription] = useState(str(initial.description))
  const { error, saving, run } = useSubmit(onSubmit)

  return (
    <Shell
      error={error}
      saving={saving}
      onCancel={onCancel}
      submitLabel={submitLabel}
      onSubmit={(e) => {
        e.preventDefault()
        run(
          () =>
            !title.trim()
              ? 'Descreva a tarefa.'
              : recurrence && recurrence !== 'none' && !due
                ? 'Tarefas recorrentes precisam de um prazo.'
                : null,
          () => ({
            title: title.trim(),
            due_at: fromLocalInput(due),
            category: category || 'personal',
            priority: priority || 'medium',
            recurrence: recurrence || 'none',
            description: nullIfEmpty(description),
          }),
        )
      }}
      more={
        <>
          <Field label="Repetir">
            <Select value={recurrence} onChange={setRecurrence} options={options(RECURRENCE_LABEL)} />
          </Field>
          <Field label="Descrição">
            <textarea className="field min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </>
      }
      moreOpenInitially={Boolean(initial.description) || (initial.recurrence && initial.recurrence !== 'none') === true}
    >
      <Field label="O que precisa ser feito?">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Entregar o documento no cartório" maxLength={200} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Prazo (opcional)" className="sm:col-span-1">
          <input type="datetime-local" className="field" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="Prioridade">
          <Select value={priority} onChange={setPriority} options={options(PRIORITY_LABEL)} />
        </Field>
        <Field label="Categoria">
          <Select value={category} onChange={setCategory} options={options(CATEGORY_LABEL)} />
        </Field>
      </div>
    </Shell>
  )
}

/* ---------------- Pagamento ---------------- */

export function PaymentForm({ initial = {}, onSubmit, onCancel, submitLabel }: FormProps) {
  const [payee, setPayee] = useState(str(initial.payee))
  const [amount, setAmount] = useState(initial.amount ? str(initial.amount).replace('.', ',') : '')
  const [due, setDue] = useState(str(initial.due_date, todayKey()))
  const [method, setMethod] = useState<PaymentMethod | ''>((initial.payment_method as PaymentMethod) ?? '')
  const [recurrence, setRecurrence] = useState<Recurrence | ''>((initial.recurrence as Recurrence) ?? 'none')
  const [description, setDescription] = useState(str(initial.description))
  const { error, saving, run } = useSubmit(onSubmit)

  return (
    <Shell
      error={error}
      saving={saving}
      onCancel={onCancel}
      submitLabel={submitLabel}
      onSubmit={(e) => {
        e.preventDefault()
        run(
          () =>
            !payee.trim()
              ? 'Informe a conta ou a pessoa.'
              : !normalizeAmount(amount)
                ? 'Informe um valor válido (ex.: 250,00).'
                : !due
                  ? 'Informe o vencimento.'
                  : null,
          () => ({
            payee: payee.trim(),
            amount: normalizeAmount(amount),
            due_date: due,
            payment_method: method || null,
            recurrence: recurrence || 'none',
            description: nullIfEmpty(description),
          }),
        )
      }}
      more={
        <Field label="Descrição">
          <textarea className="field min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      }
      moreOpenInitially={Boolean(initial.description)}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_10rem]">
        <Field label="Conta ou pessoa">
          <input className="field" value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="Ex.: Internet, Aluguel, Mãe" maxLength={200} />
        </Field>
        <Field label="Valor (R$)">
          <input className="field" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Vencimento">
          <input type="date" className="field" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="Forma de pagamento">
          <Select value={method} onChange={setMethod} options={options(METHOD_LABEL)} placeholder="Não definida" />
        </Field>
        <Field label="Repetir">
          <Select value={recurrence} onChange={setRecurrence} options={options(RECURRENCE_LABEL)} />
        </Field>
      </div>
    </Shell>
  )
}

/* ---------------- Compromisso ---------------- */

export function AppointmentForm({ initial = {}, onSubmit, onCancel, submitLabel }: FormProps) {
  const [title, setTitle] = useState(str(initial.title))
  const [kind, setKind] = useState<AppointmentKind | ''>((initial.kind as AppointmentKind) ?? 'other')
  const [starts, setStarts] = useState(initial.starts_at ? toLocalInput(str(initial.starts_at)) : defaultLocalInput(24))
  const [ends, setEnds] = useState(initial.ends_at ? toLocalInput(str(initial.ends_at)) : '')
  const [location, setLocation] = useState(str(initial.location))
  const [description, setDescription] = useState(str(initial.description))
  const { error, saving, run } = useSubmit(onSubmit)

  return (
    <Shell
      error={error}
      saving={saving}
      onCancel={onCancel}
      submitLabel={submitLabel}
      onSubmit={(e) => {
        e.preventDefault()
        run(
          () =>
            !title.trim()
              ? 'Dê um nome ao compromisso.'
              : !starts
                ? 'Informe data e horário.'
                : ends && new Date(ends) < new Date(starts)
                  ? 'O término deve ser depois do início.'
                  : null,
          () => ({
            title: title.trim(),
            kind: kind || 'other',
            starts_at: fromLocalInput(starts),
            ends_at: fromLocalInput(ends),
            location: nullIfEmpty(location),
            description: nullIfEmpty(description),
          }),
        )
      }}
      more={
        <>
          <Field label="Término (opcional)">
            <input type="datetime-local" className="field" value={ends} onChange={(e) => setEnds(e.target.value)} />
          </Field>
          <Field label="Descrição">
            <textarea className="field min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </>
      }
      moreOpenInitially={Boolean(initial.description || initial.ends_at)}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_10rem]">
        <Field label="Compromisso">
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Consulta com a dentista" maxLength={200} />
        </Field>
        <Field label="Tipo">
          <Select value={kind} onChange={setKind} options={options(KIND_LABEL)} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Início">
          <input type="datetime-local" className="field" value={starts} onChange={(e) => setStarts(e.target.value)} />
        </Field>
        <Field label="Local">
          <input className="field" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Opcional" maxLength={255} />
        </Field>
      </div>
    </Shell>
  )
}

export const FORMS: Record<EntityType, (p: FormProps) => ReactNode> = {
  reminder: ReminderForm,
  task: TaskForm,
  payment: PaymentForm,
  appointment: AppointmentForm,
}
