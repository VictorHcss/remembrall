import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, ChevronDown, CreditCard, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import PurchaseForm from '../components/PurchaseForm'
import type { FormValues } from '../components/forms'
import {
  AnimatedList,
  Badge,
  Button,
  Collapse,
  ConfirmDialog,
  EmptyState,
  ErrorBox,
  IconButton,
  ListSkeleton,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  SummaryCard,
  Tabs,
} from '../components/ui'
import { del, get, patch, post } from '../lib/api'
import { dueText, fmtDateTime, fmtDayFull, METHOD_LABEL, money, options } from '../lib/format'
import { sumMoney } from '../lib/installments'
import { scrollToElement } from '../lib/motion'
import { useApp, useResource, useToast } from '../lib/store'
import type { Installment, PaymentMethod, Purchase, PurchaseSummary } from '../lib/types'

type View = 'purchases' | 'upcoming' | 'paid'
type GroupBy = 'responsible' | 'payment_method'
type Row = { purchase: Purchase; installment: Installment }

const GROUP_LABEL: Record<GroupBy, string> = { responsible: 'Por responsável', payment_method: 'Por forma de pagamento' }
const PAGE = 30

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function InstallmentRow({
  row,
  showPurchase,
  onPay,
  onUndo,
}: {
  row: Row
  showPurchase?: boolean
  onPay: (r: Row) => void
  onUndo: (r: Row) => void
}) {
  const { purchase, installment: i } = row
  const number = `${i.number}/${purchase.installments_count}`
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      {!showPurchase && <span className="w-12 shrink-0 text-xs text-mist-500 tabular-nums">{number}</span>}
      <div className="min-w-0 flex-1">
        {showPurchase && (
          <p className="text-sm font-medium break-words text-cream-50">
            {purchase.title} <span className="font-normal text-mist-500">{number}</span>
          </p>
        )}
        <p className={showPurchase ? 'text-xs text-mist-400' : 'text-sm text-cream-100'}>
          <span className="tabular-nums">{money(i.amount)}</span>
          {showPurchase && ` · ${purchase.responsible} · ${METHOD_LABEL[purchase.payment_method]}`}
        </p>
        <p className={`text-xs ${i.status === 'overdue' ? 'text-rose-300' : 'text-mist-500'}`}>
          {i.status === 'paid'
            ? `Paga ${fmtDateTime(i.paid_at).toLowerCase()} · venc. ${fmtDayFull(i.due_date)}`
            : `${fmtDayFull(i.due_date)} · ${dueText(i.due_date)}`}
        </p>
      </div>
      <Badge tone={i.status === 'paid' ? 'green' : i.status === 'overdue' ? 'red' : 'rose'}>
        {i.status === 'paid' ? 'Paga' : i.status === 'overdue' ? 'Atrasada' : 'Pendente'}
      </Badge>
      {i.status === 'paid' ? (
        <IconButton label={`Desfazer pagamento da parcela ${number}`} onClick={() => onUndo(row)}>
          <RotateCcw className="size-4" />
        </IconButton>
      ) : (
        <IconButton label={`Marcar parcela ${number} como paga`} tone="success" onClick={() => onPay(row)}>
          <Check className="size-4" />
        </IconButton>
      )}
    </div>
  )
}

function PurchaseCard({
  purchase: p,
  focused,
  onPay,
  onUndo,
  onEdit,
  onDelete,
}: {
  purchase: Purchase
  focused: boolean
  onPay: (r: Row) => void
  onUndo: (r: Row) => void
  onEdit: () => void
  onDelete: () => void
}) {
  const { changed } = useApp()
  const [open, setOpen] = useState(focused)
  const domId = `purchase-${p.id}`
  useEffect(() => {
    if (!focused) return
    setOpen(true)
    scrollToElement(document.getElementById(domId), 'start')
  }, [focused, domId])

  const done = p.paid_count === p.installments_count
  const next = p.installments.find((i) => i.status !== 'paid')
  // A primeira pode levar os centavos que sobraram. Se a compra foi editada depois de ter parcelas
  // pagas, os valores variam mais e o card mostra só a quantidade.
  const each = p.installments[p.installments.length - 1].amount
  const regular = p.installments.every((i) => i.amount === each || i.number === 1)
  const percent = Math.round((p.paid_count / p.installments_count) * 100)

  return (
    <article
      id={domId}
      className={`glass scroll-mt-20 overflow-hidden ${p.overdue_count ? 'border-ruby-500/35 bg-ruby-600/[0.07]' : ''} ${focused ? 'ring-2 ring-gold-400/60' : ''} ${changed === `purchase-${p.id}` ? 'flash' : ''}`}
    >
      <div className="p-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/20 bg-emerald-400/10 text-emerald-200">
            <CreditCard className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-medium break-words text-cream-50">{p.title}</h3>
              {done && <Badge tone="green">Quitada</Badge>}
              {p.overdue_count > 0 && <Badge tone="red">{count(p.overdue_count, 'atrasada', 'atrasadas')}</Badge>}
            </div>
            <p className="mt-1 text-sm text-cream-200">
              {money(p.total)} <span className="text-mist-400">em {p.installments_count}x{regular && ` de ${money(each)}`}</span>
            </p>
            <p className="mt-1 text-xs text-mist-400">
              {p.responsible} · {METHOD_LABEL[p.payment_method]} · comprado em {fmtDayFull(p.purchase_date)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <IconButton label={`Editar ${p.title}`} onClick={onEdit}>
              <Pencil className="size-4" />
            </IconButton>
            <IconButton label={`Excluir ${p.title}`} tone="danger" onClick={onDelete}>
              <Trash2 className="size-4" />
            </IconButton>
          </div>
        </div>

        <div
          className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/[0.07]"
          role="progressbar"
          aria-label="Parcelas pagas"
          aria-valuemin={0}
          aria-valuemax={p.installments_count}
          aria-valuenow={p.paid_count}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-gold-500 to-gold-300 transition-[width] duration-500"
            style={{ width: `${percent}%` }}
          />
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-mist-400">
          <span>
            {p.paid_count} de {p.installments_count} pagas
          </span>
          {!done && <span className="text-cream-200">Faltam {money(p.remaining_total)}</span>}
        </div>

        {p.description && <p className="mt-3 text-sm whitespace-pre-line text-cream-200/80">{p.description}</p>}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="flex items-center gap-1 py-1.5 text-xs font-medium text-gold-300 hover:text-gold-400"
          >
            <ChevronDown className={`size-3.5 transition ${open ? 'rotate-180' : ''}`} />
            {open ? 'Ocultar parcelas' : 'Ver parcelas'}
          </button>
          {next && (
            <Button size="sm" variant="subtle" icon={<Check className="size-3.5" />} onClick={() => onPay({ purchase: p, installment: next })}>
              Pagar {next.number}ª · {fmtDayFull(next.due_date)}
            </Button>
          )}
        </div>
      </div>
      <Collapse open={open}>
        <div className="divide-y divide-white/5 border-t border-white/10 bg-black/15">
          {p.installments.map((i) => (
            <InstallmentRow key={i.id} row={{ purchase: p, installment: i }} onPay={onPay} onUndo={onUndo} />
          ))}
        </div>
      </Collapse>
    </article>
  )
}

function groupPurchases(list: Purchase[], by: GroupBy) {
  const groups = new Map<string, { label: string; items: Purchase[] }>()
  for (const p of list) {
    const label = by === 'responsible' ? p.responsible : METHOD_LABEL[p.payment_method]
    const key = plain(label)
    const group = groups.get(key) ?? { label, items: [] }
    group.items.push(p)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
}

export default function Purchases() {
  const { user, invalidate } = useApp()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const focus = Number(params.get('focus')) || null
  const wantsNew = params.has('nova')

  const [view, setView] = useState<View>('purchases')
  const [q, setQ] = useState('')
  const [person, setPerson] = useState('')
  const [method, setMethod] = useState<PaymentMethod | ''>('')
  const [group, setGroup] = useState<GroupBy | ''>('')
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState<Purchase | null>(null)
  const [paying, setPaying] = useState<Row | null>(null)
  const [deleting, setDeleting] = useState<Purchase | null>(null)

  const summary = useResource(() => get<PurchaseSummary>('/purchases/summary'))
  const { data, error, loading, reload } = useResource(() => get<Purchase[]>('/purchases'))

  // Quem chega por um aviso precisa ver a compra, mesmo que outra aba ou filtro estivesse ativo.
  useEffect(() => {
    if (!focus) return
    setView('purchases')
    setQ('')
    setPerson('')
    setMethod('')
  }, [focus])

  const openNew = () => setParams({ nova: '1' })
  const closeForm = () => {
    setEditing(null)
    if (wantsNew) setParams({}, { replace: true })
  }

  const save = async (values: FormValues) => {
    const saved = editing ? await patch<Purchase>(`/purchases/${editing.id}`, values) : await post<Purchase>('/purchases', values)
    toast.success(editing ? 'Compra atualizada.' : 'Compra cadastrada. As parcelas já estão agendadas.')
    closeForm()
    invalidate(`purchase-${saved.id}`)
  }

  const run = async (action: () => Promise<unknown>, message: string, purchaseId?: number) => {
    try {
      await action()
      toast.success(message)
      invalidate(purchaseId ? `purchase-${purchaseId}` : undefined)
    } catch (e) {
      toast.error(e)
    }
  }
  const undo = (r: Row) => run(() => post(`/payments/${r.installment.id}/unpay`), 'A parcela voltou para pendente.', r.purchase.id)

  const all = data ?? []
  const people = [...new Map(all.map((p) => [plain(p.responsible), p.responsible])).values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const filtered = all.filter(
    (p) =>
      (!q.trim() || plain(`${p.title} ${p.description ?? ''}`).includes(plain(q.trim()))) &&
      (!person || plain(p.responsible) === plain(person)) &&
      (!method || p.payment_method === method),
  )
  const rows: Row[] = filtered.flatMap((purchase) => purchase.installments.map((installment) => ({ purchase, installment })))
  const list =
    view === 'paid'
      ? rows
          .filter((r) => r.installment.status === 'paid')
          .sort((a, b) => (b.installment.paid_at ?? '').localeCompare(a.installment.paid_at ?? ''))
      : rows
          .filter((r) => r.installment.status !== 'paid')
          .sort((a, b) => a.installment.due_date.localeCompare(b.installment.due_date))

  const card = (p: Purchase) => (
    <PurchaseCard
      purchase={p}
      focused={focus === p.id}
      onPay={setPaying}
      onUndo={undo}
      onEdit={() => setEditing(p)}
      onDelete={() => setDeleting(p)}
    />
  )
  const s = summary.data

  return (
    <div>
      <PageHeader
        title="Compras parceladas"
        subtitle="O que você comprou, quanto falta e quem paga."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={openNew}>
            Nova compra
          </Button>
        }
      />

      {s && s.purchases_count > 0 && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryCard label="Compras" value={String(s.purchases_count)} hint={`${s.active_count} em aberto · ${money(s.purchases_total)}`} />
          <SummaryCard label="Comprometido" value={money(s.committed_total)} hint={`${money(s.paid_total)} já pagos`} />
          <SummaryCard
            label="Parcelas pendentes"
            value={String(s.pending_count)}
            hint={s.overdue_count ? `${count(s.overdue_count, 'atrasada', 'atrasadas')} · ${money(s.overdue_total)}` : 'Nenhuma atrasada'}
            alert={s.overdue_count > 0}
          />
          <SummaryCard
            label="Próximo vencimento"
            value={s.next_due_date ? money(s.next_due_total) : '—'}
            hint={s.next_due_date ? `${fmtDayFull(s.next_due_date)} · ${dueText(s.next_due_date)}` : undefined}
          />
        </div>
      )}

      {all.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <Tabs
            value={view}
            onChange={(v) => {
              setView(v)
              setLimit(PAGE)
            }}
            tabs={[
              { value: 'purchases', label: 'Compras' },
              { value: 'upcoming', label: 'Vencimentos' },
              { value: 'paid', label: 'Pagas' },
            ]}
          />
          <SearchInput value={q} onChange={setQ} placeholder="Buscar compra" />
          <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto">
            <Select className="sm:w-44" value={person} onChange={setPerson} options={people.map((p) => ({ value: p, label: p }))} placeholder="Responsável" aria-label="Responsável" />
            <Select className="sm:w-48" value={method} onChange={setMethod} options={options(METHOD_LABEL)} placeholder="Pagamento" aria-label="Forma de pagamento" />
            {view === 'purchases' && (
              <Select className="col-span-2 sm:w-52" value={group} onChange={setGroup} options={options(GROUP_LABEL)} placeholder="Sem agrupar" aria-label="Agrupar compras" />
            )}
          </div>
        </div>
      )}

      {error && !data ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : loading && !data ? (
        <ListSkeleton />
      ) : !all.length ? (
        <div className="glass">
          <EmptyState
            icon={<CreditCard className="size-6" />}
            title="Nenhuma compra parcelada"
            text="Cadastre uma compra e o Lembrol calcula as parcelas e avisa antes de cada vencimento."
            action={<Button onClick={openNew}>Nova compra</Button>}
          />
        </div>
      ) : view === 'purchases' ? (
        !filtered.length ? (
          <div className="glass">
            <EmptyState icon={<CreditCard className="size-6" />} title="Nenhuma compra com esses filtros" />
          </div>
        ) : group ? (
          <div className="space-y-7">
            {groupPurchases(filtered, group).map((g) => (
              <section key={g.label}>
                <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4 px-1">
                  <h2 className="heading text-2xl">{g.label}</h2>
                  <p className="text-xs text-mist-400">
                    {count(g.items.length, 'compra', 'compras')} · faltam {money(sumMoney(g.items.map((p) => p.remaining_total)))}
                  </p>
                </div>
                <AnimatedList items={g.items} itemKey={(p) => p.id} gap="pb-2.5">
                  {card}
                </AnimatedList>
              </section>
            ))}
          </div>
        ) : (
          <AnimatedList items={filtered} itemKey={(p) => p.id} gap="pb-2.5">
            {card}
          </AnimatedList>
        )
      ) : !list.length ? (
        <div className="glass">
          <EmptyState icon={<CreditCard className="size-6" />} title={view === 'paid' ? 'Nenhuma parcela paga' : 'Nenhuma parcela a vencer'} />
        </div>
      ) : (
        <>
          <div key={view} className="glass animate-fade-in divide-y divide-white/5 overflow-hidden">
            {list.slice(0, limit).map((r) => (
              <InstallmentRow key={r.installment.id} row={r} showPurchase onPay={setPaying} onUndo={undo} />
            ))}
          </div>
          {list.length > limit && (
            <div className="mt-4 flex justify-center">
              <Button variant="subtle" onClick={() => setLimit((l) => l + PAGE)}>
                Mostrar mais ({list.length - limit})
              </Button>
            </div>
          )}
        </>
      )}

      <Modal open={wantsNew || !!editing} onClose={closeForm} title={editing ? 'Editar compra' : 'Nova compra parcelada'}>
        <PurchaseForm
          key={editing?.id ?? 'new'}
          purchase={editing ?? undefined}
          people={people}
          defaultResponsible={user?.name.split(' ')[0] ?? ''}
          onSubmit={save}
          onCancel={closeForm}
        />
      </Modal>

      <ConfirmDialog
        open={!!paying}
        title="Confirmar pagamento"
        danger={false}
        confirmLabel="Marcar como paga"
        onClose={() => setPaying(null)}
        onConfirm={async () => {
          if (!paying) return
          await run(() => post(`/payments/${paying.installment.id}/pay`, {}), 'Parcela paga.', paying.purchase.id)
          setPaying(null)
        }}
        message={
          paying && (
            <p>
              Registrar o pagamento da parcela {paying.installment.number}/{paying.purchase.installments_count} de{' '}
              <strong className="text-cream-50">{paying.purchase.title}</strong>, no valor de{' '}
              <strong className="text-cream-50">{money(paying.installment.amount)}</strong>?
            </p>
          )
        }
      />

      <ConfirmDialog
        open={!!deleting}
        title="Excluir compra?"
        confirmLabel="Excluir compra"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return
          await run(() => del(`/purchases/${deleting.id}`), 'Compra excluída.')
          setDeleting(null)
        }}
        message={
          <p>
            <strong className="text-cream-50">{deleting?.title}</strong> e todas as {deleting?.installments_count} parcelas serão excluídas, inclusive as já pagas.
          </p>
        }
      />
    </div>
  )
}
