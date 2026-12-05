import { useState, type FormEvent } from 'react'
import { BellRing, Cpu, Globe, KeyRound, LogOut, ShieldCheck } from 'lucide-react'
import { Badge, Button, Field, PageHeader, Select } from '../components/ui'
import { patch, post, tokenStore } from '../lib/api'
import { useApp, useToast } from '../lib/store'
import type { Settings } from '../lib/types'

const TIMEZONES = [
  'America/Sao_Paulo',
  'America/Manaus',
  'America/Cuiaba',
  'America/Belem',
  'America/Fortaleza',
  'America/Recife',
  'America/Bahia',
  'America/Rio_Branco',
  'America/Noronha',
  'Europe/Lisbon',
  'Europe/London',
  'America/New_York',
  'UTC',
]

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full border transition ${
        checked ? 'border-ruby-400/50 bg-ruby-500' : 'border-white/10 bg-white/10'
      }`}
    >
      <span className={`absolute top-0.5 size-[18px] rounded-full bg-cream-50 shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  )
}

function NumberField({ label, value, onChange, unit, max }: { label: string; value: number; onChange: (n: number) => void; unit: string; max: number }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input
          type="number"
          min={0}
          max={max}
          className="field w-28"
          value={value}
          onChange={(e) => onChange(Math.max(0, Math.min(max, Number(e.target.value) || 0)))}
        />
        <span className="text-sm text-mist-400">{unit}</span>
      </div>
    </Field>
  )
}

function PasswordSection() {
  const toast = useToast()
  const empty = { current: '', next: '', confirm: '' }
  const [pw, setPw] = useState(empty)
  const [saving, setSaving] = useState(false)
  const mismatch = pw.confirm.length > 0 && pw.next !== pw.confirm
  const tooShort = pw.next.length > 0 && pw.next.length < 8
  const ready = pw.current.length > 0 && pw.next.length >= 8 && pw.next === pw.confirm

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready) return
    setSaving(true)
    try {
      const { access_token } = await post<{ access_token: string }>('/auth/change-password', {
        current_password: pw.current,
        new_password: pw.next,
      })
      // O token antigo deixou de valer; este navegador continua conectado com o novo.
      tokenStore.set(access_token)
      setPw(empty)
      toast.success('Senha atualizada. Outros dispositivos precisarão entrar de novo.')
    } catch (err) {
      toast.error(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="glass space-y-5 p-6">
      <div className="flex items-center gap-3">
        <KeyRound className="size-5 text-gold-300" />
        <h2 className="heading text-2xl">Trocar senha</h2>
      </div>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="Senha atual">
          <input
            type="password"
            className="field"
            autoComplete="current-password"
            value={pw.current}
            onChange={(e) => setPw({ ...pw, current: e.target.value })}
          />
        </Field>
        <Field label="Nova senha" hint={tooShort ? 'Mínimo de 8 caracteres.' : undefined}>
          <input
            type="password"
            className="field"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            value={pw.next}
            onChange={(e) => setPw({ ...pw, next: e.target.value })}
          />
        </Field>
        <Field label="Confirmar nova senha" hint={mismatch ? 'As senhas não coincidem.' : undefined}>
          <input
            type="password"
            className="field"
            autoComplete="new-password"
            value={pw.confirm}
            onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-mist-400">Ao trocar a senha, as sessões abertas em outros dispositivos são encerradas.</p>
        <Button type="submit" loading={saving} disabled={!ready}>
          Atualizar senha
        </Button>
      </div>
    </form>
  )
}

export default function SettingsPage() {
  const { settings, setSettings, user, logout, invalidate } = useApp()
  const toast = useToast()
  const [form, setForm] = useState<Settings | null>(settings)
  const [saving, setSaving] = useState(false)
  const [permission, setPermission] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'))

  if (!form) return null
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setForm({ ...form, [k]: v })
  const tzOptions = Array.from(new Set([form.timezone, ...TIMEZONES])).map((t) => ({ value: t, label: t.replace('_', ' ') }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const { ai_provider: _ignored, ...body } = form
      void _ignored
      const saved = await patch<Settings>('/settings', body)
      setSettings(saved)
      setForm(saved)
      toast.success('Configurações salvas.')
      invalidate()
    } catch (err) {
      toast.error(err)
    } finally {
      setSaving(false)
    }
  }

  const askPermission = async () => {
    if (!('Notification' in window)) return
    const p = await Notification.requestPermission()
    setPermission(p)
    if (p === 'granted') new Notification('Lembrol', { body: 'Pronto! Vou avisar você por aqui.', icon: '/favicon.svg' })
  }

  return (
    <div className="max-w-3xl space-y-6">
      <form onSubmit={submit} className="space-y-6">
        <PageHeader
          title="Configurações"
          actions={
            <Button type="submit" loading={saving}>
              Salvar
            </Button>
          }
        />

        <section className="glass space-y-5 p-6">
          <div className="flex items-center gap-3">
            <BellRing className="size-5 text-gold-300" />
            <h2 className="heading text-2xl">Quando devo lembrar você?</h2>
          </div>
          <p className="text-sm text-mist-400">
            Antecedência dos avisos. Itens dentro dessa janela aparecem no sino e deixam a esfera rosada.
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            <NumberField label="Pagamentos" value={form.payment_lead_days} onChange={(n) => set('payment_lead_days', n)} unit="dias antes do vencimento" max={60} />
            <NumberField label="Tarefas" value={form.task_lead_hours} onChange={(n) => set('task_lead_hours', n)} unit="horas antes do prazo" max={720} />
            <NumberField label="Compromissos" value={form.appointment_lead_minutes} onChange={(n) => set('appointment_lead_minutes', n)} unit="minutos antes" max={20160} />
            <NumberField label="Lembretes" value={form.reminder_lead_minutes} onChange={(n) => set('reminder_lead_minutes', n)} unit="minutos antes" max={20160} />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-xl border border-white/5 bg-black/15 p-4">
            <div>
              <p className="text-sm text-cream-50">Notificações do navegador</p>
              <p className="text-xs text-mist-400">
                {permission === 'granted'
                  ? 'Permitidas neste navegador. Funcionam enquanto o Lembrol estiver aberto.'
                  : permission === 'denied'
                    ? 'Bloqueadas no navegador. Libere nas permissões do site.'
                    : permission === 'unsupported'
                      ? 'Este navegador não suporta notificações.'
                      : 'Ainda não autorizadas.'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {permission === 'default' && (
                <Button type="button" size="sm" variant="subtle" onClick={askPermission}>
                  Permitir
                </Button>
              )}
              <Toggle label="Notificações do navegador" checked={form.browser_notifications} onChange={(v) => set('browser_notifications', v)} />
            </div>
          </div>
        </section>

        <section className="glass space-y-5 p-6">
          <div className="flex items-center gap-3">
            <Globe className="size-5 text-gold-300" />
            <h2 className="heading text-2xl">Fuso horário</h2>
          </div>
          <Field label="Fuso usado para “hoje”, vencimentos e atrasos">
            <Select value={form.timezone} onChange={(v) => v && set('timezone', v)} options={tzOptions} className="max-w-xs" />
          </Field>
        </section>

        <section className="glass space-y-4 p-6">
          <div className="flex items-center gap-3">
            <Cpu className="size-5 text-gold-300" />
            <h2 className="heading text-2xl">Assistente</h2>
            <Badge tone={form.ai_provider === 'gemini' ? 'gold' : 'neutral'}>
              {form.ai_provider === 'gemini' ? 'Gemini configurado' : 'Interpretador local'}
            </Badge>
          </div>
          <div className="flex items-center justify-between gap-4 rounded-xl border border-white/5 bg-black/15 p-4">
            <div>
              <p className="text-sm text-cream-50">Usar IA externa (Gemini) quando disponível</p>
              <p className="text-xs text-mist-400">
                Desligado, suas mensagens são interpretadas apenas no servidor do Lembrol e não saem dele.
                {form.ai_provider === 'local' && ' Nenhuma chave do Gemini foi configurada no servidor.'}
              </p>
            </div>
            <Toggle label="Usar Gemini" checked={form.ai_enabled} onChange={(v) => set('ai_enabled', v)} />
          </div>
        </section>
      </form>

      <PasswordSection />

      <section className="glass flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="flex items-center gap-3">
          <ShieldCheck className="size-5 text-gold-300" />
          <div>
            <p className="text-sm text-cream-50">{user?.name}</p>
            <p className="text-xs text-mist-400">{user?.email}</p>
          </div>
        </div>
        <Button type="button" variant="danger" icon={<LogOut className="size-4" />} onClick={logout}>
          Sair
        </Button>
      </section>
    </div>
  )
}
