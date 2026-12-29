import { useId, useState } from 'react'
import { normalizeAmount, nullIfEmpty, Shell, useSubmit, type FormValues } from './forms'
import { Field, Select } from './ui'
import { fmtDayFull, METHOD_LABEL, money, options, todayKey } from '../lib/format'
import { addMonths, splitAmount } from '../lib/installments'
import type { PaymentMethod, Purchase } from '../lib/types'

const MAX_INSTALLMENTS = 120

export default function PurchaseForm({
  purchase,
  people,
  defaultResponsible,
  onSubmit,
  onCancel,
}: {
  purchase?: Purchase
  people: string[]
  defaultResponsible: string
  onSubmit: (values: FormValues) => Promise<void>
  onCancel: () => void
}) {
  const [title, setTitle] = useState(purchase?.title ?? '')
  const [total, setTotal] = useState(purchase ? purchase.total.replace('.', ',') : '')
  const [count, setCount] = useState(String(purchase?.installments_count ?? 2))
  const [bought, setBought] = useState(purchase?.purchase_date ?? todayKey())
  const [due, setDue] = useState(purchase?.first_due_date ?? addMonths(todayKey(), 1))
  const [method, setMethod] = useState<PaymentMethod | ''>(purchase?.payment_method ?? 'credit_card')
  const [responsible, setResponsible] = useState(purchase?.responsible ?? defaultResponsible)
  const [paid, setPaid] = useState('0')
  const [description, setDescription] = useState(purchase?.description ?? '')
  const { error, saving, run } = useSubmit(onSubmit)
  const peopleId = useId()

  const n = Number(count)
  const amount = normalizeAmount(total)
  const alreadyPaid = purchase?.paid_count ?? 0
  const openCount = n - alreadyPaid
  const openAmount = amount && (Number(amount) - Number(purchase?.paid_total ?? 0)).toFixed(2)
  const split = openAmount && Number(openAmount) > 0 ? splitAmount(openAmount, openCount) : null

  const validate = () => {
    if (!title.trim()) return 'Descreva a compra.'
    if (!amount) return 'Informe um valor válido (ex.: 1.200,00).'
    if (!Number.isInteger(n) || n < 1 || n > MAX_INSTALLMENTS) return `Informe de 1 a ${MAX_INSTALLMENTS} parcelas.`
    if (!bought) return 'Informe a data da compra.'
    if (!due) return 'Informe o vencimento da primeira parcela.'
    if (due < bought) return 'O primeiro vencimento não pode ser antes da compra.'
    if (!responsible.trim()) return 'Informe quem vai pagar.'
    if (!method) return 'Escolha a forma de pagamento.'
    if (!purchase && (!Number.isInteger(Number(paid)) || Number(paid) < 0 || Number(paid) > n))
      return 'As parcelas já pagas devem ir de 0 até o total de parcelas.'
    return null
  }

  return (
    <Shell
      error={error}
      saving={saving}
      onCancel={onCancel}
      submitLabel={purchase ? 'Salvar alterações' : 'Cadastrar'}
      onSubmit={(e) => {
        e.preventDefault()
        run(validate, () => ({
          title: title.trim(),
          total: amount,
          installments_count: n,
          purchase_date: bought,
          first_due_date: due,
          payment_method: method,
          responsible: responsible.trim(),
          description: nullIfEmpty(description),
          ...(purchase ? {} : { paid_installments: Number(paid) }),
        }))
      }}
      more={
        <>
          {!purchase && (
            <Field label="Parcelas já pagas" hint="Para uma compra em andamento: as primeiras entram como pagas.">
              <input type="number" min={0} max={n || 0} inputMode="numeric" className="field" value={paid} onChange={(e) => setPaid(e.target.value)} />
            </Field>
          )}
          <Field label="Observações">
            <textarea className="field min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} />
          </Field>
        </>
      }
      moreOpenInitially={Boolean(purchase?.description)}
    >
      <Field label="O que você comprou?">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Notebook, curso, geladeira" maxLength={180} />
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
        <Field label="Valor total (R$)">
          <input className="field" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="0,00" />
        </Field>
        <Field label="Parcelas">
          <input type="number" min={1} max={MAX_INSTALLMENTS} inputMode="numeric" className="field" value={count} onChange={(e) => setCount(e.target.value)} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Data da compra">
          <input type="date" className="field" value={bought} onChange={(e) => setBought(e.target.value)} />
        </Field>
        <Field label="Vencimento da 1ª parcela">
          <input type="date" className="field" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="Quem vai pagar?">
          <input className="field" list={peopleId} value={responsible} onChange={(e) => setResponsible(e.target.value)} maxLength={120} />
          <datalist id={peopleId}>
            {people.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </Field>
        <Field label="Forma de pagamento">
          <Select value={method} onChange={setMethod} options={options(METHOD_LABEL)} />
        </Field>
      </div>

      {split && n <= MAX_INSTALLMENTS && (
        <div className="rounded-xl border border-gold-400/20 bg-gold-400/[0.06] px-4 py-3 text-sm text-cream-100" aria-live="polite">
          <p>
            <strong className="text-gold-300">
              {openCount}x de {money(split.others)}
            </strong>
            {split.first !== split.others && ` (a primeira de ${money(split.first)})`}
          </p>
          {due && <p className="mt-0.5 text-xs text-mist-400">Última parcela em {fmtDayFull(addMonths(due, n - 1))}</p>}
          {alreadyPaid > 0 && (
            <p className="mt-0.5 text-xs text-mist-400">
              {alreadyPaid === 1 ? 'A parcela já paga não muda' : `As ${alreadyPaid} parcelas já pagas não mudam`}; o restante é dividido entre as que faltam.
            </p>
          )}
        </div>
      )}
    </Shell>
  )
}
