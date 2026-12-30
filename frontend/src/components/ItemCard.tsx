import { useEffect, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, Pencil, Repeat, RotateCcw, Trash2 } from 'lucide-react'
import { TypeIcon } from './AgendaRow'
import { Badge, Button, ConfirmDialog, IconButton } from './ui'
import { deleteEntity } from '../lib/entities'
import { RECURRENCE_LABEL, TYPE_LABEL } from '../lib/format'
import { scrollToElement } from '../lib/motion'
import { useApp, useToast } from '../lib/store'
import type { EntityType, Recurrence } from '../lib/types'

export function ItemCard({
  type,
  id,
  title,
  meta,
  badges,
  done,
  overdue,
  recurrence,
  description,
  onToggle,
  toggleLabel,
  onEdit,
  onDelete,
}: {
  type: EntityType
  id: number
  title: string
  meta: ReactNode
  badges?: ReactNode
  done?: boolean
  overdue?: boolean
  recurrence?: Recurrence
  description?: string | null
  onToggle?: () => void
  toggleLabel?: string
  onEdit: () => void
  onDelete?: () => void
}) {
  const [params] = useSearchParams()
  const { changed } = useApp()
  const focused = params.get('focus') === String(id)
  useEffect(() => {
    if (focused) scrollToElement(document.getElementById(`item-${type}-${id}`), 'center')
  }, [focused, type, id])

  return (
    <div
      id={`item-${type}-${id}`}
      className={`glass group grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 p-4 transition sm:gap-x-4 ${changed === `${type}-${id}` ? 'flash' : ''} ${
        overdue ? 'border-ruby-500/35 bg-ruby-600/[0.07]' : ''
      } ${focused ? 'ring-2 ring-gold-400/60' : ''} ${done ? 'opacity-60' : ''}`}
    >
      <TypeIcon type={type} className="col-start-1 row-span-2 row-start-1 mt-0.5" />
      <div className="col-start-2 row-start-1 flex min-h-9 flex-wrap content-center items-center gap-x-2 gap-y-1 sm:min-h-0">
        <p className={`min-w-0 font-medium [overflow-wrap:anywhere] ${done ? 'text-mist-400 line-through' : 'text-cream-50'}`}>{title}</p>
        {overdue && <Badge tone="red">Atrasado</Badge>}
        {recurrence && recurrence !== 'none' && (
          <Badge>
            <Repeat className="size-3" />
            {RECURRENCE_LABEL[recurrence]}
          </Badge>
        )}
        {badges}
      </div>
      {/* Em telas estreitas os detalhes passam por baixo dos botões e usam a largura toda. */}
      <div className="col-span-2 col-start-2 row-start-2 min-w-0 sm:col-span-1">
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mist-400">{meta}</div>
        {description && <p className="mt-2 text-sm [overflow-wrap:anywhere] whitespace-pre-line text-cream-200/80">{description}</p>}
      </div>
      <div className="col-start-3 row-start-1 flex items-center gap-0.5 sm:row-span-2">
        {onToggle && (
          <IconButton label={toggleLabel ?? (done ? 'Reabrir' : 'Concluir')} tone="success" onClick={onToggle}>
            {done ? <RotateCcw className="size-4" /> : <Check className="size-4" />}
          </IconButton>
        )}
        <IconButton label={`Editar ${TYPE_LABEL[type].toLowerCase()}`} onClick={onEdit}>
          <Pencil className="size-4" />
        </IconButton>
        {onDelete && (
          <IconButton label={`Excluir ${TYPE_LABEL[type].toLowerCase()}`} tone="danger" onClick={onDelete}>
            <Trash2 className="size-4" />
          </IconButton>
        )}
      </div>
    </div>
  )
}

/** Exclusão com confirmação; itens recorrentes podem excluir só esta ocorrência ou a série. */
export function useDelete() {
  const [target, setTarget] = useState<{ type: EntityType; id: number; title: string; recurring: boolean } | null>(null)
  const { invalidate } = useApp()
  const toast = useToast()

  const run = async (scope: 'one' | 'series') => {
    if (!target) return
    try {
      await deleteEntity(target.type, target.id, scope)
      toast.success(scope === 'series' ? 'Série encerrada.' : 'Excluído.')
      invalidate()
    } catch (e) {
      toast.error(e)
    } finally {
      setTarget(null)
    }
  }

  const dialog = (
    <ConfirmDialog
      open={!!target}
      title="Excluir?"
      message={
        target?.recurring ? (
          <>
            <strong className="text-cream-50">{target.title}</strong> se repete. Você quer excluir só esta ocorrência (a
            série continua) ou encerrar a repetição a partir daqui?
          </>
        ) : (
          <>
            <strong className="text-cream-50">{target?.title}</strong> será excluído. O registro continua no histórico.
          </>
        )
      }
      confirmLabel={target?.recurring ? 'Só esta' : 'Excluir'}
      onConfirm={() => run('one')}
      onClose={() => setTarget(null)}
      extra={
        target?.recurring ? (
          <Button variant="danger" onClick={() => run('series')}>
            Esta e as próximas
          </Button>
        ) : undefined
      }
    />
  )
  return { ask: setTarget, dialog }
}
