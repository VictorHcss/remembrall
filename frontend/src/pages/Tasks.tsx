import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckSquare, Plus } from 'lucide-react'
import { ItemCard, useDelete } from '../components/ItemCard'
import { useEditor } from '../components/EntityEditor'
import { Badge, Button, EmptyState, ErrorBox, PageHeader, SearchInput, Select, Spinner, Tabs, useDebounced } from '../components/ui'
import { get, patch, post, qs } from '../lib/api'
import { CATEGORY_LABEL, PRIORITY_LABEL, fmtDateTime, options } from '../lib/format'
import { useApp, useResource, useToast } from '../lib/store'
import type { Category, Priority, Task } from '../lib/types'

type StatusTab = 'pending' | 'overdue' | 'done' | 'all'
const PRIORITY_TONE = { high: 'gold', medium: 'neutral', low: 'neutral' } as const

export default function Tasks() {
  const edit = useEditor()
  const { invalidate } = useApp()
  const toast = useToast()
  const del = useDelete()
  const [params] = useSearchParams()
  const [tab, setTab] = useState<StatusTab>((params.get('status') as StatusTab) || 'pending')
  const [q, setQ] = useState('')
  const [category, setCategory] = useState<Category | ''>('')
  const [priority, setPriority] = useState<Priority | ''>('')
  const dq = useDebounced(q)

  const { data, error, loading, reload } = useResource(
    () => get<Task[]>(`/tasks${qs({ q: dq, category, priority, status: tab === 'all' ? null : tab })}`),
    [dq, category, priority, tab],
  )

  const toggle = async (t: Task) => {
    try {
      if (t.status === 'done') await patch(`/tasks/${t.id}`, { status: 'pending' })
      else await post(`/tasks/${t.id}/complete`)
      toast.success(t.status === 'done' ? 'Tarefa reaberta.' : 'Tarefa concluída!')
      invalidate()
    } catch (e) {
      toast.error(e)
    }
  }

  return (
    <div>
      <PageHeader
        title="Tarefas"
        subtitle="Compras, ligações, pendências e tudo o que precisa ser feito."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => edit({ type: 'task' })}>
            Nova tarefa
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'pending', label: 'A fazer' },
            { value: 'overdue', label: 'Atrasadas' },
            { value: 'done', label: 'Concluídas' },
            { value: 'all', label: 'Todas' },
          ]}
        />
        <SearchInput value={q} onChange={setQ} placeholder="Buscar tarefas" />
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
            icon={<CheckSquare className="size-6" />}
            title={tab === 'overdue' ? 'Nenhuma tarefa atrasada' : tab === 'done' ? 'Nenhuma tarefa concluída ainda' : 'Nada a fazer por aqui'}
            text={tab === 'pending' ? 'Que tal anotar a próxima coisa que precisa resolver?' : undefined}
          />
        </div>
      ) : (
        <div className="space-y-2.5">
          {data.map((t) => (
            <ItemCard
              key={t.id}
              type="task"
              id={t.id}
              title={t.title}
              done={t.status === 'done'}
              overdue={t.overdue}
              recurrence={t.recurrence}
              description={t.description}
              meta={
                <>
                  <span>{t.due_at ? `Prazo: ${fmtDateTime(t.due_at)}` : 'Sem prazo'}</span>
                  <span>{CATEGORY_LABEL[t.category]}</span>
                </>
              }
              badges={
                t.status !== 'done' && t.priority !== 'medium' ? (
                  <Badge tone={PRIORITY_TONE[t.priority]}>Prioridade {PRIORITY_LABEL[t.priority].toLowerCase()}</Badge>
                ) : undefined
              }
              onToggle={() => toggle(t)}
              onEdit={() => edit({ type: 'task', id: t.id, initial: { ...t } })}
              onDelete={() => del.ask({ type: 'task', id: t.id, title: t.title, recurring: t.recurrence !== 'none' })}
            />
          ))}
        </div>
      )}
      {del.dialog}
    </div>
  )
}
