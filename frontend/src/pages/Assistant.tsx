import { scrollToElement } from '../lib/motion'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AlertTriangle, Check, CornerDownLeft, Copy, Eraser, Sparkles, X } from 'lucide-react'
import Sphere from '../components/Sphere'
import { TypeIcon } from '../components/AgendaRow'
import { useEditor } from '../components/EntityEditor'
import { Badge, Button, PageHeader } from '../components/ui'
import { ApiError, post } from '../lib/api'
import { saveEntity } from '../lib/entities'
import {
  CATEGORY_LABEL,
  KIND_LABEL,
  METHOD_LABEL,
  PRIORITY_LABEL,
  RECURRENCE_LABEL,
  TYPE_LABEL,
  fmtDateTime,
  fmtDay,
  money,
} from '../lib/format'
import { useApp, useToast } from '../lib/store'
import type { AppointmentKind, AssistantReply, Category, Draft, PaymentMethod, Priority, Recurrence } from '../lib/types'

type DraftState = 'pending' | 'saved' | 'discarded'
interface Message {
  id: number
  role: 'user' | 'assistant'
  text: string
  drafts?: (Draft & { state: DraftState })[]
  engine?: 'gemini' | 'local'
}

const STORAGE = 'lembrol.chat'
const EXAMPLES = [
  'Preciso pagar R$ 250 para minha mãe no dia 10.',
  'Tenho que comprar ração amanhã e pagar a internet dia 15.',
  'Consulta no dentista sexta às 14h30',
  'Me lembre de tomar o remédio todo dia às 8h',
]

function loadMessages(): Message[] {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE) ?? '[]')
  } catch {
    return []
  }
}

function DraftFields({ d }: { d: Draft }) {
  const v = d.data as Record<string, string | null>
  const rows: [string, string | null][] = []
  if (d.type === 'payment') {
    rows.push(['Para', v.payee || null], ['Valor', v.amount ? money(v.amount) : null], ['Vencimento', v.due_date ? fmtDay(v.due_date) : null])
    if (v.payment_method) rows.push(['Forma', METHOD_LABEL[v.payment_method as PaymentMethod]])
  } else if (d.type === 'task') {
    rows.push(
      ['Tarefa', v.title || null],
      ['Prazo', v.due_at ? fmtDateTime(v.due_at) : 'Sem prazo'],
      ['Categoria', CATEGORY_LABEL[v.category as Category]],
    )
    if (v.priority !== 'medium') rows.push(['Prioridade', PRIORITY_LABEL[v.priority as Priority]])
  } else if (d.type === 'reminder') {
    rows.push(['Lembrete', v.title || null], ['Quando', v.remind_at ? fmtDateTime(v.remind_at) : null], ['Categoria', CATEGORY_LABEL[v.category as Category]])
    if (v.priority !== 'medium') rows.push(['Prioridade', PRIORITY_LABEL[v.priority as Priority]])
  } else {
    rows.push(['Compromisso', v.title || null], ['Tipo', KIND_LABEL[v.kind as AppointmentKind]], ['Quando', v.starts_at ? fmtDateTime(v.starts_at) : null])
  }
  if (v.recurrence && v.recurrence !== 'none') rows.push(['Repete', RECURRENCE_LABEL[v.recurrence as Recurrence]])
  return (
    <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
      {rows.map(([k, val]) => (
        <div key={k} className="contents">
          <dt className="text-mist-500">{k}</dt>
          <dd className={val ? 'text-cream-50' : 'text-rose-300 italic'}>{val ?? 'a definir'}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function Assistant() {
  const { settings, invalidate } = useApp()
  const toast = useToast()
  const edit = useEditor()
  const [messages, setMessages] = useState<Message[]>(loadMessages)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    sessionStorage.setItem(STORAGE, JSON.stringify(messages.slice(-40)))
    scrollToElement(end.current, 'end')
  }, [messages])

  const setDraftState = (msgId: number, idx: number, state: DraftState) =>
    setMessages((ms) =>
      ms.map((m) => (m.id === msgId && m.drafts ? { ...m, drafts: m.drafts.map((d, i) => (i === idx ? { ...d, state } : d)) } : m)),
    )

  const send = async (e?: FormEvent, preset?: string) => {
    e?.preventDefault()
    const message = (preset ?? text).trim()
    if (!message || busy) return
    setText('')
    const now = Date.now()
    setMessages((ms) => [...ms, { id: now, role: 'user', text: message }])
    setBusy(true)
    try {
      const r = await post<AssistantReply>('/assistant/interpret', { message })
      setMessages((ms) => [
        ...ms,
        { id: now + 1, role: 'assistant', text: r.reply, engine: r.engine, drafts: r.drafts.map((d) => ({ ...d, state: 'pending' })) },
      ])
    } catch (err) {
      setMessages((ms) => [...ms, { id: now + 1, role: 'assistant', text: err instanceof Error ? err.message : String(err) }])
    } finally {
      setBusy(false)
    }
  }

  const needsReview = (d: Draft) => d.ambiguities.length > 0 || d.duplicate_of !== null

  const save = async (msgId: number, idx: number, d: Draft) => {
    if (needsReview(d)) {
      edit({
        type: d.type,
        initial: d.data,
        title: `Revisar ${TYPE_LABEL[d.type].toLowerCase()}`,
        onSaved: () => setDraftState(msgId, idx, 'saved'),
      })
      return
    }
    try {
      await saveEntity(d.type, d.data)
      setDraftState(msgId, idx, 'saved')
      toast.success(`${TYPE_LABEL[d.type]} salvo.`)
      invalidate()
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setDraftState(msgId, idx, 'discarded')
        toast.info('Esse item já existia, então não foi duplicado.')
      } else toast.error(e)
    }
  }

  const saveAllClear = async (m: Message) => {
    for (const [i, d] of (m.drafts ?? []).entries()) {
      if (d.state === 'pending' && !needsReview(d)) await save(m.id, i, d)
    }
  }

  return (
    <div className="flex h-[calc(100dvh-8.5rem)] flex-col">
      <PageHeader
        title="Assistente"
        subtitle={
          settings?.ai_provider === 'gemini' && settings.ai_enabled
            ? 'Escreva naturalmente. Interpretação com Gemini; nada é salvo sem sua confirmação.'
            : 'Escreva naturalmente. Interpretação local, no seu servidor; nada é salvo sem sua confirmação.'
        }
        actions={
          messages.length > 0 && (
            <Button variant="ghost" size="sm" icon={<Eraser className="size-4" />} onClick={() => setMessages([])}>
              Limpar conversa
            </Button>
          )
        }
      />

      <div className="glass flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {messages.length === 0 && (
            <div className="flex flex-col items-center py-8 text-center">
              <Sphere state="normal" size={110} float />
              <p className="heading mt-8 text-2xl">O que você não quer esquecer?</p>
              <p className="mt-1 text-sm text-mist-400">Pode escrever vários pedidos de uma vez.</p>
              <div className="mt-6 flex max-w-2xl flex-wrap justify-center gap-2">
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    onClick={() => send(undefined, ex)}
                    className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-sm text-cream-200 transition hover:border-gold-400/40 hover:text-cream-50"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) =>
            m.role === 'user' ? (
              <div key={m.id} className="animate-fade-up flex justify-end">
                <p className="max-w-[80%] rounded-2xl rounded-br-md bg-gradient-to-br from-ruby-600/50 to-wine-700/60 px-4 py-2.5 text-sm text-cream-50">
                  {m.text}
                </p>
              </div>
            ) : (
              <div key={m.id} className="animate-fade-up flex gap-3">
                <div className="mt-1">
                  <Sphere state={m.drafts?.some((d) => needsReview(d) && d.state === 'pending') ? 'attention' : 'normal'} size={28} mini />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-cream-100">{m.text}</p>
                  {!!m.drafts?.length && (
                    <>
                      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                        {m.drafts.map((d, i) => (
                          <div
                            key={i}
                            className={`rounded-2xl border p-4 transition ${
                              d.state === 'saved'
                                ? 'border-emerald-400/25 bg-emerald-400/[0.05]'
                                : d.state === 'discarded'
                                  ? 'border-white/5 opacity-50'
                                  : needsReview(d)
                                    ? 'border-gold-400/30 bg-gold-400/[0.04]'
                                    : 'border-white/10 bg-white/[0.03]'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <TypeIcon type={d.type} />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs tracking-wide text-mist-400 uppercase">{TYPE_LABEL[d.type]}</p>
                                <p className="truncate text-xs text-mist-500 italic">“{d.source}”</p>
                              </div>
                              {d.state === 'saved' && <Badge tone="green">Salvo</Badge>}
                              {d.state === 'discarded' && <Badge>Descartado</Badge>}
                            </div>
                            <DraftFields d={d} />
                            {d.ambiguities.length > 0 && d.state === 'pending' && (
                              <ul className="mt-3 space-y-1 rounded-xl border border-gold-400/20 bg-black/20 p-3 text-xs text-gold-300">
                                {d.ambiguities.map((a) => (
                                  <li key={a} className="flex gap-2">
                                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                                    {a}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {d.state === 'pending' && (
                              <div className="mt-4 flex justify-end gap-2">
                                <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => setDraftState(m.id, i, 'discarded')}>
                                  Descartar
                                </Button>
                                {needsReview(d) ? (
                                  <Button size="sm" variant="gold" onClick={() => save(m.id, i, d)}>
                                    Revisar e salvar
                                  </Button>
                                ) : (
                                  <Button size="sm" icon={<Check className="size-3.5" />} onClick={() => save(m.id, i, d)}>
                                    Confirmar
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                      {m.drafts.filter((d) => d.state === 'pending' && !needsReview(d)).length > 1 && (
                        <Button size="sm" variant="subtle" className="mt-3" icon={<Copy className="size-3.5" />} onClick={() => saveAllClear(m)}>
                          Confirmar todos sem pendências
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ),
          )}
          {busy && (
            <div className="flex items-center gap-3 text-sm text-mist-400">
              <Sphere state="attention" size={28} mini />
              <span className="animate-pulse">Interpretando…</span>
            </div>
          )}
          <div ref={end} />
        </div>

        <form onSubmit={send} className="border-t border-white/5 p-3">
          <div className="flex items-end gap-2">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
              rows={1}
              maxLength={2000}
              placeholder="Ex.: Pagar o aluguel dia 5 e marcar o dentista na semana que vem"
              className="field max-h-40 min-h-11 resize-none"
              aria-label="Mensagem para o assistente"
            />
            <Button type="submit" loading={busy} disabled={!text.trim()} className="h-11" icon={<Sparkles className="size-4" />}>
              <span className="hidden sm:inline">Enviar</span>
            </Button>
          </div>
          <p className="mt-1.5 flex items-center gap-1 px-1 text-[11px] text-mist-500">
            <CornerDownLeft className="size-3" /> Enter envia · Shift+Enter quebra linha
          </p>
        </form>
      </div>
    </div>
  )
}
