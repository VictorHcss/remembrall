import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Wallet } from 'lucide-react'
import { ItemCard, useDelete } from '../components/ItemCard'
import { useEditor } from '../components/EntityEditor'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorBox, Field, PageHeader, SearchInput, Select, Spinner, Tabs, useDebounced } from '../components/ui'
import { get, post, qs } from '../lib/api'
import { METHOD_LABEL, dueText, fmtDateTime, fmtDay, itemRoute, money, options } from '../lib/format'
import { useApp, useResource, useToast } from '../lib/store'
import type { Payment, PaymentMethod, PaymentSummary } from '../lib/types'

type StatusTab = 'pending' | 'overdue' | 'paid' | 'all'

function SummaryCard({ label, value, tone }: { label: string; value: string; tone?: 'red' }) {
  return (
    <div className={`glass p-4 ${tone === 'red' ? 'border-ruby-500/35 bg-ruby-600/[0.08]' : ''}`}>
      <p className="text-xs tracking-wide text-mist-400 uppercase">{label}</p>
      <p className={`mt-1 font-display text-3xl font-semibold ${tone === 'red' ? 'text-rose-200' : 'text-cream-50'}`}>{value}</p>
    </div>
  )
}

export default function Payments() {
  const edit = useEditor()
  const navigate = useNavigate()
  const { invalidate } = useApp()
  const toast = useToast()
  const del = useDelete()
  const [tab, setTab] = useState<StatusTab>('pending')
  const [q, setQ] = useState('')
  const [method, setMethod] = useState<PaymentMethod | ''>('')
  const [paying, setPaying] = useState<Payment | null>(null)
  const [payMethod, setPayMethod] = useState<PaymentMethod | ''>('')
  const dq = useDebounced(q)

  const summary = useResource(() => get<PaymentSummary>('/payments/summary'))
  const { data, error, loading, reload } = useResource(
    () =>
      get<Payment[]>(
        `/payments${qs({ far_installments: 'false', q: dq, method, status: tab === 'all' ? null : tab, order: tab === 'paid' || tab === 'all' ? 'desc' : 'asc' })}`,
      ),
    [dq, method, tab],
  )

  const confirmPay = async () => {
    if (!paying) return
    try {
      await post(`/payments/${paying.id}/pay`, { payment_method: payMethod || null })
      toast.success(
        paying.recurrence !== 'none' ? 'Pagamento registrado. O próximo vencimento já está agendado.' : 'Pagamento registrado.',
      )
      invalidate()
    } catch (e) {
      toast.error(e)
    } finally {
      setPaying(null)
    }
  }

  const unpay = async (p: Payment) => {
    try {
      await post(`/payments/${p.id}/unpay`)
      toast.info('Pagamento voltou para pendente.')
      invalidate()
    } catch (e) {
      toast.error(e)
    }
  }

  const s = summary.data
  return (
    <div>
      <PageHeader
        title="Pagamentos"
        subtitle="Contas, boletos e valores a pagar. Nada é marcado como pago sem você confirmar."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => edit({ type: 'payment' })}>
            Novo pagamento
          </Button>
        }
      />

      {s && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryCard label="Próximos 30 dias" value={money(s.due_next_30_days_total)} />
          <SummaryCard label={`Atrasado (${s.overdue_count})`} value={money(s.overdue_total)} tone={s.overdue_count ? 'red' : undefined} />
          <SummaryCard label="Total pendente" value={money(s.pending_total)} />
          <SummaryCard label="Pago este mês" value={money(s.paid_this_month_total)} />
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'pending', label: 'A pagar' },
            { value: 'overdue', label: 'Atrasados' },
            { value: 'paid', label: 'Histórico' },
            { value: 'all', label: 'Todos' },
          ]}
        />
        <SearchInput value={q} onChange={setQ} placeholder="Buscar por conta ou pessoa" />
        <Select className="w-48" value={method} onChange={setMethod} options={options(METHOD_LABEL)} placeholder="Forma de pagamento" aria-label="Forma de pagamento" />
      </div>

      {error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <div className="glass">
          <EmptyState
            icon={<Wallet className="size-6" />}
            title={tab === 'overdue' ? 'Nenhum pagamento atrasado' : tab === 'paid' ? 'Nenhum pagamento registrado' : 'Nenhuma conta a pagar'}
          />
        </div>
      ) : (
        <div className="space-y-2.5">
          {data.map((p) => (
            <ItemCard
              key={p.id}
              type="payment"
              id={p.id}
              title={p.payee}
              done={p.status === 'paid'}
              overdue={p.overdue}
              recurrence={p.recurrence}
              description={p.description}
              meta={
                <>
                  <span className="font-medium text-cream-100">{money(p.amount)}</span>
                  <span>
                    {p.status === 'paid'
                      ? `Pago ${fmtDateTime(p.paid_at).toLowerCase()} · venc. ${fmtDay(p.due_date).toLowerCase()}`
                      : `${fmtDay(p.due_date)} · ${dueText(p.due_date)}`}
                  </span>
                  {p.payment_method && <span>{METHOD_LABEL[p.payment_method]}</span>}
                </>
              }
              badges={p.status === 'paid' ? <Badge tone="green">Pago</Badge> : !p.overdue ? <Badge tone="rose">Pendente</Badge> : undefined}
              onToggle={() => {
                if (p.status === 'paid') unpay(p)
                else {
                  setPayMethod(p.payment_method ?? '')
                  setPaying(p)
                }
              }}
              toggleLabel={p.status === 'paid' ? 'Desfazer pagamento' : 'Marcar como pago'}
              onEdit={() =>
                p.purchase_id ? navigate(itemRoute({ type: 'payment', id: p.id, purchase_id: p.purchase_id })) : edit({ type: 'payment', id: p.id, initial: { ...p } })
              }
              onDelete={
                p.purchase_id
                  ? undefined
                  : () => del.ask({ type: 'payment', id: p.id, title: p.payee, recurring: p.recurrence !== 'none' })
              }
            />
          ))}
        </div>
      )}

      {tab !== 'paid' && tab !== 'overdue' && (
        <p className="mt-4 text-xs text-mist-500">
          Parcelas que vencem em mais de 30 dias ficam em{' '}
          <Link to="/parceladas" className="text-gold-300 hover:text-gold-400">
            Compras parceladas
          </Link>
          .
        </p>
      )}

      <ConfirmDialog
        open={!!paying}
        title="Confirmar pagamento"
        danger={false}
        confirmLabel="Confirmar pagamento"
        onClose={() => setPaying(null)}
        onConfirm={confirmPay}
        message={
          paying && (
            <div className="space-y-4">
              <p>
                Registrar o pagamento de <strong className="text-cream-50">{money(paying.amount)}</strong> para{' '}
                <strong className="text-cream-50">{paying.payee}</strong>?
              </p>
              <Field label="Forma de pagamento">
                <Select value={payMethod} onChange={setPayMethod} options={options(METHOD_LABEL)} placeholder="Não informar" />
              </Field>
            </div>
          )
        }
      />
      {del.dialog}
    </div>
  )
}
