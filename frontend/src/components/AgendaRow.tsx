import { useState } from 'react'
import { Check, Loader2, Repeat } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { TYPE_ICON } from './EntityEditor'
import { Badge, IconButton } from './ui'
import { completeEntity } from '../lib/entities'
import { CATEGORY_LABEL, dueWithDate, fmtDateTime, fmtDay, itemRoute, money, TYPE_LABEL } from '../lib/format'
import { useApp, useToast } from '../lib/store'
import type { AgendaItem, Category } from '../lib/types'

const TONE: Record<AgendaItem['type'], string> = {
  reminder: 'text-rose-300 bg-rose-300/10 border-rose-300/20',
  task: 'text-gold-300 bg-gold-400/10 border-gold-400/20',
  payment: 'text-emerald-200 bg-emerald-400/10 border-emerald-400/20',
  appointment: 'text-sky-200 bg-sky-400/10 border-sky-400/20',
}

export function TypeIcon({ type, className = '' }: { type: AgendaItem['type']; className?: string }) {
  const Icon = TYPE_ICON[type]
  return (
    <span className={`inline-flex size-9 shrink-0 items-center justify-center rounded-xl border ${TONE[type]} ${className}`}>
      <Icon className="size-4" />
    </span>
  )
}

/** Linha compacta usada no painel, calendário e busca. */
export default function AgendaRow({ item, showType = true, recurring }: { item: AgendaItem; showType?: boolean; recurring?: boolean }) {
  const { invalidate, changed } = useApp()
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const navigate = useNavigate()
  const canComplete = !item.done && item.type !== 'appointment'

  const subtitle =
    item.type === 'payment'
      ? `${money(item.amount)} · ${item.date ? dueWithDate(item.date) : ''}`
      : item.type === 'appointment'
        ? [fmtDateTime(item.when), item.subtitle].filter(Boolean).join(' · ')
        : [fmtDateTime(item.when), item.subtitle ? CATEGORY_LABEL[item.subtitle as Category] ?? item.subtitle : null]
            .filter(Boolean)
            .join(' · ')

  const complete = async () => {
    setBusy(true)
    try {
      await completeEntity(item.type, item.id)
      toast.success(item.type === 'payment' ? 'Pagamento registrado como pago.' : 'Concluído. Muito bem!')
      invalidate(`${item.type}-${item.id}`)
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className={`group flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-white/[0.03] ${changed === `${item.type}-${item.id}` ? 'flash' : ''}`}
    >
      <TypeIcon type={item.type} />
      <button className="min-w-0 flex-1 text-left" onClick={() => navigate(itemRoute(item))} title={`Abrir ${TYPE_LABEL[item.type].toLowerCase()}`}>
        {/* Em telas estreitas o selo desce para a linha de baixo e o título fica com a largura toda. */}
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className={`line-clamp-2 min-w-0 text-sm font-medium [overflow-wrap:anywhere] ${item.done ? 'text-mist-500 line-through' : 'text-cream-50'}`}
          >
            {item.title}
            {recurring && <Repeat className="ml-1.5 inline size-3 text-mist-500" />}
          </span>
          {item.overdue && <Badge tone="red">Atrasado</Badge>}
          {!item.overdue && item.priority === 'high' && !item.done && <Badge tone="gold">Importante</Badge>}
        </span>
        <p className="mt-0.5 line-clamp-2 text-xs [overflow-wrap:anywhere] text-mist-400">
          {showType && <span className="text-mist-500">{TYPE_LABEL[item.type]} · </span>}
          {item.type === 'payment' && !item.date ? fmtDay(item.date) : subtitle}
        </p>
      </button>
      {canComplete && (
        <IconButton
          label={item.type === 'payment' ? 'Marcar como pago' : 'Concluir'}
          tone="success"
          onClick={complete}
          disabled={busy}
          className="opacity-70 group-hover:opacity-100"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
        </IconButton>
      )}
    </div>
  )
}
