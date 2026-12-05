import { useState } from 'react'
import { CalendarClock, MapPin, Plus } from 'lucide-react'
import Calendar from '../components/Calendar'
import { ItemCard, useDelete } from '../components/ItemCard'
import { useEditor } from '../components/EntityEditor'
import { Badge, Button, EmptyState, ErrorBox, PageHeader, SearchInput, Select, Spinner, Tabs, useDebounced } from '../components/ui'
import { get, qs } from '../lib/api'
import { KIND_LABEL, fmtDateTime, fmtTime, options } from '../lib/format'
import { useResource } from '../lib/store'
import type { Appointment, AppointmentKind } from '../lib/types'

type View = 'upcoming' | 'past' | 'calendar'

export default function Appointments() {
  const edit = useEditor()
  const del = useDelete()
  const [view, setView] = useState<View>('upcoming')
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<AppointmentKind | ''>('')
  const dq = useDebounced(q)

  const { data, error, loading, reload } = useResource(
    () => (view === 'calendar' ? Promise.resolve([]) : get<Appointment[]>(`/appointments${qs({ q: dq, kind, when: view })}`)),
    [dq, kind, view],
  )

  return (
    <div>
      <PageHeader
        title="Compromissos"
        subtitle="Consultas, reuniões, eventos e viagens."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => edit({ type: 'appointment' })}>
            Novo compromisso
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Tabs
          value={view}
          onChange={setView}
          tabs={[
            { value: 'upcoming', label: 'Próximos' },
            { value: 'past', label: 'Anteriores' },
            { value: 'calendar', label: 'Calendário' },
          ]}
        />
        {view !== 'calendar' && (
          <>
            <SearchInput value={q} onChange={setQ} placeholder="Buscar compromissos" />
            <Select className="w-40" value={kind} onChange={setKind} options={options(KIND_LABEL)} placeholder="Tipo" aria-label="Tipo" />
          </>
        )}
      </div>

      {view === 'calendar' ? (
        <section className="glass p-5">
          <Calendar />
        </section>
      ) : error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <div className="glass">
          <EmptyState icon={<CalendarClock className="size-6" />} title={view === 'past' ? 'Nenhum compromisso anterior' : 'Agenda livre'} />
        </div>
      ) : (
        <div className="space-y-2.5">
          {data.map((a) => (
            <ItemCard
              key={a.id}
              type="appointment"
              id={a.id}
              title={a.title}
              done={a.past}
              description={a.description}
              badges={<Badge>{KIND_LABEL[a.kind]}</Badge>}
              meta={
                <>
                  <span>
                    {fmtDateTime(a.starts_at)}
                    {a.ends_at ? ` – ${fmtTime(a.ends_at)}` : ''}
                  </span>
                  {a.location && (
                    <span className="flex items-center gap-1">
                      <MapPin className="size-3" />
                      {a.location}
                    </span>
                  )}
                </>
              }
              onEdit={() => edit({ type: 'appointment', id: a.id, initial: { ...a } })}
              onDelete={() => del.ask({ type: 'appointment', id: a.id, title: a.title, recurring: false })}
            />
          ))}
        </div>
      )}
      {del.dialog}
    </div>
  )
}
