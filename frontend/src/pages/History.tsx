import { useEffect, useState } from 'react'
import { CheckCircle2, CirclePlus, History as HistoryIcon, RotateCcw, Trash2, Wallet } from 'lucide-react'
import { TypeIcon } from '../components/AgendaRow'
import { Button, EmptyState, ErrorBox, PageHeader, ListSkeleton, Select } from '../components/ui'
import { get, qs } from '../lib/api'
import { fmtTime, instantDay, options, parseDay, TYPE_LABEL } from '../lib/format'
import { useApp } from '../lib/store'
import type { Activity, EntityType } from '../lib/types'

const ACTION_LABEL: Record<Activity['action'], string> = {
  created: 'Criados',
  completed: 'Concluídos',
  paid: 'Pagos',
  reopened: 'Reabertos',
  deleted: 'Excluídos',
}
const ACTION_ICON = {
  created: CirclePlus,
  completed: CheckCircle2,
  paid: Wallet,
  reopened: RotateCcw,
  deleted: Trash2,
}
const PAGE = 40

function groupByDay(items: Activity[]) {
  const fmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const groups: { label: string; items: Activity[] }[] = []
  for (const a of items) {
    const label = fmt.format(parseDay(instantDay(a.created_at)))
    const last = groups[groups.length - 1]
    if (last?.label === label) last.items.push(a)
    else groups.push({ label, items: [a] })
  }
  return groups
}

export default function HistoryPage() {
  const { version } = useApp()
  const [type, setType] = useState<EntityType | ''>('')
  const [action, setAction] = useState<Activity['action'] | ''>('')
  const [items, setItems] = useState<Activity[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(false)

  const load = async (before?: string) => {
    setLoading(true)
    try {
      const page = await get<Activity[]>(`/history${qs({ entity_type: type, action, before, limit: PAGE })}`)
      setItems((cur) => (before ? [...cur, ...page] : page))
      setHasMore(page.length === PAGE)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, action, version])

  return (
    <div>
      <PageHeader title="Histórico" subtitle="Tudo o que você criou, concluiu e pagou." />
      <div className="mb-6 flex flex-wrap gap-3">
        <Select className="w-44" value={type} onChange={setType} options={options(TYPE_LABEL)} placeholder="Todos os tipos" aria-label="Tipo" />
        <Select className="w-44" value={action} onChange={setAction} options={options(ACTION_LABEL)} placeholder="Todas as ações" aria-label="Ação" />
      </div>
      {error ? (
        <ErrorBox message={error} onRetry={() => load()} />
      ) : loading && !items.length ? (
        <ListSkeleton />
      ) : !items.length ? (
        <div className="glass">
          <EmptyState icon={<HistoryIcon className="size-6" />} title="Nada registrado ainda" />
        </div>
      ) : (
        <div className="refreshable stagger space-y-6" aria-busy={loading}>
          {groupByDay(items).map((g) => (
            <section key={g.label}>
              <h2 className="mb-2 px-1 text-xs tracking-wide text-mist-500 uppercase">{g.label}</h2>
              <div className="glass divide-y divide-white/5">
                {g.items.map((a) => {
                  const Icon = ACTION_ICON[a.action]
                  return (
                    <div key={a.id} className="flex items-center gap-3 px-4 py-3">
                      <TypeIcon type={a.entity_type} />
                      <p className="line-clamp-2 min-w-0 flex-1 text-sm break-words text-cream-100">{a.summary}</p>
                      <Icon className={`size-4 shrink-0 ${a.action === 'deleted' ? 'text-mist-500' : a.action === 'created' ? 'text-gold-300' : 'text-emerald-300'}`} />
                      <span className="w-11 shrink-0 text-right text-xs text-mist-500">
                        {fmtTime(a.created_at)}
                      </span>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
          {hasMore && (
            <div className="flex justify-center">
              <Button variant="subtle" loading={loading} onClick={() => load(items[items.length - 1].created_at)}>
                Carregar mais
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
