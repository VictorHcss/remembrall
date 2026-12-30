import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Bell, CalendarClock, CheckSquare, Sparkles, Wallet, ArrowRight, Feather } from 'lucide-react'
import Sphere from '../components/Sphere'
import AgendaRow from '../components/AgendaRow'
import Calendar from '../components/Calendar'
import { useEditor } from '../components/EntityEditor'
import { AnimatedList, Button, EmptyState, ErrorBox, Skeleton } from '../components/ui'
import { get } from '../lib/api'
import { fmtDayNumeric, fmtLong, greeting, money, parseDay, todayKey } from '../lib/format'
import { useApp, useResource } from '../lib/store'
import type { AgendaItem, Dashboard } from '../lib/types'

const STATE_TEXT = {
  normal: { title: 'Tudo em ordem', tone: 'text-cream-100' },
  attention: { title: 'Algo se aproxima', tone: 'text-rose-300' },
  critical: { title: 'Você esqueceu algo!', tone: 'text-ruby-400' },
}

/**
 * Cartão de resumo. `wide` é o destaque do celular: ocupa a linha inteira, com o detalhe ao lado do
 * número. Nas colunas laterais do computador todos ficam iguais.
 */
function Stat({
  icon,
  label,
  value,
  hint,
  to,
  alert,
  wide,
}: {
  icon: ReactNode
  label: string
  value: number
  hint?: ReactNode
  to: string
  alert?: boolean
  wide?: boolean
}) {
  return (
    <Link
      to={to}
      className={`glass group flex min-w-0 p-4 transition hover:-translate-y-0.5 hover:border-white/20 active:scale-[0.98] ${
        wide
          ? 'order-1 col-span-full items-center justify-between gap-4 lg:order-none lg:col-span-1 lg:block'
          : 'order-2 flex-col lg:order-none lg:block'
      } ${alert ? 'border-ruby-500/40 bg-ruby-600/10' : ''}`}
    >
      <div className="min-w-0">
        <div className="flex items-center justify-between">
          <span className={alert ? 'text-ruby-400' : 'text-gold-300'}>{icon}</span>
          <ArrowRight className="hidden size-3.5 -translate-x-1 text-mist-500 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100 lg:block" />
        </div>
        <p
          key={value}
          className={`animate-fade-in mt-3 font-display text-4xl leading-none font-semibold ${alert ? 'text-rose-200' : 'text-cream-50'}`}
        >
          {value}
        </p>
        <p className="mt-1.5 text-[11px] leading-snug tracking-wide text-mist-400 uppercase sm:text-xs">{label}</p>
      </div>
      {hint && <div className={`text-xs text-mist-500 lg:mt-0.5 lg:text-left ${wide ? 'min-w-0 text-right' : 'mt-0.5'}`}>{hint}</div>}
    </Link>
  )
}

function Section({ title, to, children, empty }: { title: string; to: string; children: ReactNode; empty: boolean }) {
  return (
    <section className="glass min-w-0 p-3 sm:p-4">
      <div className="mb-2 flex items-center justify-between gap-3 px-2">
        <h2 className="heading min-w-0 text-xl">{title}</h2>
        <Link to={to} className="shrink-0 py-1 text-xs text-gold-300 hover:text-gold-400">
          Ver tudo
        </Link>
      </div>
      {empty ? <p className="px-2 py-6 text-sm text-mist-500">Nada por aqui.</p> : children}
    </section>
  )
}

const itemKey = (i: AgendaItem) => `${i.type}-${i.id}`

/** Mesmo desenho da tela pronta, para nada pular de lugar quando os dados chegam. */
function OverviewSkeleton() {
  return (
    <div role="status" aria-label="Carregando" className="late-in space-y-8">
      <div className="space-y-3">
        <Skeleton className="h-3.5 w-36" />
        <Skeleton className="h-9 w-60" />
      </div>
      <div className="flex justify-center py-4">
        <Skeleton className="size-[250px] !rounded-full" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 !rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-48 !rounded-2xl" />
    </div>
  )
}

export default function Overview() {
  const { user, setSphere } = useApp()
  const edit = useEditor()
  const { data, error, reload } = useResource(() => get<Dashboard>('/dashboard'))

  useEffect(() => {
    if (data) setSphere(data.sphere.state)
  }, [data, setSphere])

  if (error && !data) return <ErrorBox message={error} onRetry={reload} />
  if (!data) return <OverviewSkeleton />

  const { counts, sphere } = data
  const state = STATE_TEXT[sphere.state]
  const nextPayment = data.next_payments[0]
  const rows = (items: AgendaItem[]) => (
    <AnimatedList items={items} itemKey={itemKey}>
      {(i) => <AgendaRow item={i} showType={false} />}
    </AnimatedList>
  )
  const nothingYet =
    counts.pending_tasks + counts.upcoming_payments + counts.upcoming_appointments + counts.important_reminders + counts.overdue === 0 &&
    data.dont_forget.length === 0

  return (
    <div className="space-y-6 sm:space-y-8">
      <div>
        <p className="text-sm text-mist-400 first-letter:uppercase">{fmtLong(parseDay(todayKey()))}</p>
        <h1 className="heading text-4xl [overflow-wrap:anywhere]">
          {greeting()}, {user?.name.split(' ')[0]}.
        </h1>
      </div>

      {/* Computador: esfera ao centro e resumo dos dois lados. Telas menores: esfera em cima e os cartões
          numa só grade (`contents` desfaz as colunas), com pagamentos em destaque na primeira linha. */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4 lg:items-center lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="contents lg:grid lg:gap-4">
          <Stat icon={<CheckSquare className="size-5" />} label="Tarefas pendentes" value={counts.pending_tasks} to="/tarefas" />
          <Stat
            icon={<Wallet className="size-5" />}
            label="Próximos pagamentos"
            value={counts.upcoming_payments}
            hint={
              <>
                <span className="font-display text-xl font-semibold whitespace-nowrap text-cream-100 lg:font-sans lg:text-xs lg:font-normal lg:text-mist-500">
                  {money(data.upcoming_payments_total)}
                </span>{' '}
                <span className="whitespace-nowrap">em 30 dias</span>
                {nextPayment?.date && <span className="mt-0.5 block text-gold-300/90">Próximo vence {fmtDayNumeric(nextPayment.date)}</span>}
              </>
            }
            to="/pagamentos"
            wide
          />
        </div>

        <div className="order-0 col-span-full flex flex-col items-center px-6 py-4 text-center lg:col-span-1">
          <a href="#nao-se-esqueca" aria-label="Ver o que não posso esquecer" className="rounded-full">
            <Sphere state={sphere.state} size={250} float />
          </a>
          <p className={`heading mt-10 text-3xl ${state.tone}`}>{state.title}</p>
          <ul className="mt-2 space-y-0.5 text-sm text-mist-400">
            {sphere.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>

        <div className="contents lg:grid lg:gap-4">
          <Stat
            icon={<CalendarClock className="size-5" />}
            label="Compromissos"
            value={counts.upcoming_appointments}
            hint="em 30 dias"
            to="/compromissos"
          />
          <Stat icon={<Bell className="size-5" />} label="Lembretes importantes" value={counts.important_reminders} to="/lembretes" />
          <Stat
            icon={<AlertTriangle className="size-5" />}
            label="Atrasados"
            value={counts.overdue}
            to="/tarefas?status=overdue"
            alert={counts.overdue > 0}
          />
        </div>
      </section>

      {nothingYet ? (
        <div className="glass">
          <EmptyState
            icon={<Feather className="size-6" />}
            title="Sua esfera está vazia"
            text="Cadastre seu primeiro lembrete, tarefa ou pagamento, ou simplesmente escreva para o assistente."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => edit({ type: 'reminder' })}>Novo lembrete</Button>
                <Link to="/assistente">
                  <Button variant="subtle" icon={<Sparkles className="size-4" />}>
                    Falar com o assistente
                  </Button>
                </Link>
              </div>
            }
          />
        </div>
      ) : (
        <>
          <section id="nao-se-esqueca" className="glass relative overflow-hidden p-3 py-5 sm:p-5">
            <div className="pointer-events-none absolute -top-24 -right-24 size-64 rounded-full bg-ruby-500/10 blur-3xl" />
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-2">
              <h2 className="heading text-3xl whitespace-nowrap italic">Não se esqueça!</h2>
              <span className="text-xs text-mist-500">atrasados e próximos 3 dias</span>
            </div>
            {data.dont_forget.length === 0 ? (
              <p className="px-2 py-6 text-sm text-mist-400">Nada urgente nos próximos dias. Aproveite.</p>
            ) : (
              <AnimatedList items={data.dont_forget} itemKey={itemKey} className="grid grid-cols-1 gap-x-6 md:grid-cols-2">
                {(i) => <AgendaRow item={i} />}
              </AnimatedList>
            )}
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Section title="Próximos pagamentos" to="/pagamentos" empty={!data.next_payments.length}>
              {rows(data.next_payments)}
            </Section>
            <Section title="Compromissos" to="/compromissos" empty={!data.next_appointments.length}>
              {rows(data.next_appointments)}
            </Section>
            <Section title="Tarefas em aberto" to="/tarefas" empty={!data.open_tasks.length}>
              {rows(data.open_tasks)}
            </Section>
          </div>
        </>
      )}

      <section className="glass p-4 sm:p-5">
        <Calendar />
      </section>
    </div>
  )
}
