import { useState } from 'react'
import { Bell, Plus } from 'lucide-react'
import { ItemCard, useDelete } from '../components/ItemCard'
import { useEditor } from '../components/EntityEditor'
import { Badge, Button, EmptyState, ErrorBox, PageHeader, SearchInput, Select, Spinner, Tabs, useDebounced } from '../components/ui'
import { get, patch, post, qs } from '../lib/api'
import { CATEGORY_LABEL, PRIORITY_LABEL, fmtDateTime, options } from '../lib/format'
import { useApp, useResource, useToast } from '../lib/store'
import type { Category, Priority, Reminder } from '../lib/types'

type StatusTab = 'pending' | 'overdue' | 'done' | 'all'

export default function Reminders() {
  const edit = useEditor()
  const { invalidate } = useApp()
  const toast = useToast()
  const del = useDelete()
  const [tab, setTab] = useState<StatusTab>('pending')
  const [q, setQ] = useState('')
  const [category, setCategory] = useState<Category | ''>('')
  const [priority, setPriority] = useState<Priority | ''>('')
  const dq = useDebounced(q)

  const { data, error, loading, reload } = useResource(
    () => get<Reminder[]>(`/reminders${qs({ q: dq, category, priority, status: tab === 'all' ? null : tab })}`),
    [dq, category, priority, tab],
  )

  const toggle = async (r: Reminder) => {
    try {
      if (r.status === 'done') await patch(`/reminders/${r.id}`, { status: 'pending' })
      else await post(`/reminders/${r.id}/complete`)
      toast.success(r.status === 'done' ? 'Lembrete reaberto.' : r.recurrence !== 'none' ? 'Feito! Próxima ocorrência agendada.' : 'Feito!')
      invalidate()
    } catch (e) {
      toast.error(e)
    }
  }

  return (
    <div>
      <PageHeader
        title="Meus lembretes"
        subtitle="Aquilo que a esfera vai lembrar por você."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => edit({ type: 'reminder' })}>
            Novo lembrete
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'pending', label: 'Pendentes' },
            { value: 'overdue', label: 'Atrasados' },
            { value: 'done', label: 'Concluídos' },
            { value: 'all', label: 'Todos' },
          ]}
        />
        <SearchInput value={q} onChange={setQ} placeholder="Buscar lembretes" />
        <Select className="w-40" value={category} onChange={setCategory} options={options(CATEGORY_LABEL)} placeholder="Categoria" aria-label="Categoria" />
        <Select className="w-36" value={priority} onChange={setPriority} options={options(PRIORITY_LABEL)} placeholder="Prioridade" aria-label="Prioridade" />
      </div>

      {error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <div className="glass">
          <EmptyState
            icon={<Bell className="size-6" />}
            title={tab === 'overdue' ? 'Nenhum lembrete atrasado' : 'Nenhum lembrete aqui'}
            text={tab === 'pending' ? 'Cadastre algo que você não pode esquecer.' : undefined}
          />
        </div>
      ) : (
        <div className="space-y-2.5">
          {data.map((r) => (
            <ItemCard
              key={r.id}
              type="reminder"
              id={r.id}
              title={r.title}
              done={r.status === 'done'}
              overdue={r.overdue}
              recurrence={r.recurrence}
              description={r.description}
              meta={
                <>
                  <span>{fmtDateTime(r.remind_at)}</span>
                  <span>{CATEGORY_LABEL[r.category]}</span>
                </>
              }
              badges={r.priority === 'high' && r.status !== 'done' ? <Badge tone="gold">Importante</Badge> : undefined}
              onToggle={() => toggle(r)}
              onEdit={() => edit({ type: 'reminder', id: r.id, initial: { ...r } })}
              onDelete={() => del.ask({ type: 'reminder', id: r.id, title: r.title, recurring: r.recurrence !== 'none' })}
            />
          ))}
        </div>
      )}
      {del.dialog}
    </div>
  )
}
