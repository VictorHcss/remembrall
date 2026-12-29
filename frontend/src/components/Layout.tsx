import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  Wallet,
  X,
  AlertCircle,
  Info,
} from 'lucide-react'
import Sphere from './Sphere'
import AgendaRow from './AgendaRow'
import { TYPE_ICON, useEditor } from './EntityEditor'
import { IconButton, useDebounced } from './ui'
import { get, qs } from '../lib/api'
import { itemRoute, TYPE_LABEL } from '../lib/format'
import { useApp, useToast } from '../lib/store'
import type { AgendaItem, EntityType } from '../lib/types'

const NAV = [
  { to: '/', label: 'Visão geral', icon: LayoutDashboard },
  { to: '/lembretes', label: 'Meus lembretes', icon: Bell },
  { to: '/pagamentos', label: 'Pagamentos', icon: Wallet },
  { to: '/parceladas', label: 'Compras parceladas', icon: CreditCard },
  { to: '/tarefas', label: 'Tarefas', icon: CheckSquare },
  { to: '/compromissos', label: 'Compromissos', icon: CalendarClock },
  { to: '/assistente', label: 'Assistente', icon: Sparkles },
  { to: '/historico', label: 'Histórico', icon: History },
  { to: '/configuracoes', label: 'Configurações', icon: SettingsIcon },
]

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { sphere, user, logout } = useApp()
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 pt-6 pb-8">
        <Sphere state={sphere} size={38} mini />
        <div>
          <p className="heading text-2xl leading-none">Lembrol</p>
          <p className="mt-1 text-[10px] tracking-[0.2em] text-gold-400/80 uppercase">nunca esqueça</p>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 px-3" aria-label="Navegação principal">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                isActive
                  ? 'bg-gradient-to-r from-ruby-600/25 to-transparent text-cream-50 before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-gold-400'
                  : 'text-mist-400 hover:bg-white/[0.04] hover:text-cream-100'
              }`
            }
          >
            <Icon className="size-[18px]" strokeWidth={1.75} />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="m-3 flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] p-3">
        <div className="flex size-9 items-center justify-center rounded-full bg-gradient-to-br from-gold-300 to-gold-500 font-display text-lg font-semibold text-wine-950">
          {user?.name.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-cream-50">{user?.name}</p>
          <p className="truncate text-xs text-mist-500">{user?.email}</p>
        </div>
        <IconButton label="Sair" onClick={logout}>
          <LogOut className="size-4" />
        </IconButton>
      </div>
    </div>
  )
}

function GlobalSearch() {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<AgendaItem[]>([])
  const debounced = useDebounced(q, 250)
  const box = useRef<HTMLDivElement>(null)
  const location = useLocation()

  useEffect(() => setOpen(false), [location.pathname, location.search])
  useEffect(() => {
    if (debounced.trim().length < 2) {
      setResults([])
      return
    }
    let alive = true
    get<AgendaItem[]>(`/search${qs({ q: debounced.trim() })}`)
      .then((r) => alive && setResults(r))
      .catch(() => alive && setResults([]))
    return () => {
      alive = false
    }
  }, [debounced])
  useEffect(() => {
    const onClick = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-mist-500" />
      <input
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        placeholder="Buscar em tudo…"
        className="field rounded-full pl-10"
        aria-label="Buscar em lembretes, tarefas, pagamentos e compromissos"
      />
      {open && debounced.trim().length >= 2 && (
        <div className="popover animate-fade-up absolute top-12 right-0 left-0 z-40 max-h-[min(24rem,70dvh)] overflow-y-auto p-2">
          {results.length === 0 ? (
            <p className="px-3 py-4 text-sm text-mist-400">Nada encontrado para “{debounced}”.</p>
          ) : (
            results.map((r) => <AgendaRow key={`${r.type}-${r.id}`} item={r} />)
          )}
        </div>
      )}
    </div>
  )
}

function NotificationBell() {
  const { notifications, dismissNotification } = useApp()
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const box = useRef<HTMLDivElement>(null)
  const overdue = notifications.some((n) => n.level === 'overdue')

  useEffect(() => {
    const onClick = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative flex size-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-cream-200 transition hover:bg-white/[0.08]"
        aria-label={`Notificações (${notifications.length})`}
      >
        <Bell className="size-[18px]" strokeWidth={1.75} />
        {notifications.length > 0 && (
          <span
            className={`absolute -top-1 -right-1 flex min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-semibold ${
              overdue ? 'bg-ruby-500 text-white' : 'bg-gold-400 text-wine-950'
            }`}
          >
            {notifications.length}
          </span>
        )}
      </button>
      {open && (
        // No celular o painel ocupa a largura da tela; ancorado no sino, ele sairia pela esquerda.
        <div className="popover animate-fade-up fixed inset-x-3 top-16 z-40 p-2 sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:w-[22rem]">
          <p className="px-3 pt-2 pb-1 text-xs font-medium tracking-wide text-mist-400 uppercase">Notificações</p>
          {notifications.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-mist-400">Nenhum aviso no momento.</p>
          ) : (
            <div className="max-h-[min(24rem,65dvh)] overflow-y-auto overscroll-contain">
              {notifications.map((n) => {
                const Icon = TYPE_ICON[n.type as EntityType]
                return (
                  <div key={n.key} className="group flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-white/[0.04]">
                    <Icon className={`mt-0.5 size-4 shrink-0 ${n.level === 'overdue' ? 'text-ruby-400' : 'text-gold-300'}`} />
                    <button
                      className="min-w-0 flex-1 text-left"
                      onClick={() => {
                        setOpen(false)
                        navigate(itemRoute(n))
                      }}
                    >
                      <p className="truncate text-sm text-cream-50">{n.title}</p>
                      <p className={`text-xs ${n.level === 'overdue' ? 'text-rose-300' : 'text-mist-400'}`}>{n.message}</p>
                    </button>
                    <IconButton label="Dispensar aviso" onClick={() => dismissNotification(n.key)} className="size-9 shrink-0 sm:size-7">
                      <X className="size-3.5" />
                    </IconButton>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function QuickAdd() {
  const [open, setOpen] = useState(false)
  const edit = useEditor()
  const navigate = useNavigate()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onClick = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])
  const types: EntityType[] = ['reminder', 'task', 'payment', 'appointment']
  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 items-center gap-2 rounded-full bg-gradient-to-b from-ruby-500 to-ruby-600 px-4 text-sm font-medium text-cream-50 shadow-[0_6px_20px_-6px_rgb(200_48_74/0.7)] transition hover:from-ruby-400"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Plus className="size-4" />
        <span className="hidden sm:inline">Adicionar</span>
      </button>
      {open && (
        <div role="menu" className="popover animate-fade-up absolute top-12 right-0 z-40 w-56 p-1.5">
          {types.map((t) => {
            const Icon = TYPE_ICON[t]
            return (
              <button
                key={t}
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  edit({ type: t })
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-cream-100 hover:bg-white/[0.06]"
              >
                <Icon className="size-4 text-gold-300" />
                {TYPE_LABEL[t]}
              </button>
            )
          })}
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false)
              navigate('/parceladas?nova=1')
            }}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-cream-100 hover:bg-white/[0.06]"
          >
            <CreditCard className="size-4 text-gold-300" />
            Compra parcelada
          </button>
          <div className="my-1 border-t border-white/10" />
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false)
              navigate('/assistente')
            }}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-cream-100 hover:bg-white/[0.06]"
          >
            <Sparkles className="size-4 text-rose-300" />
            Escrever para o assistente
          </button>
        </div>
      )}
    </div>
  )
}

function Toasts() {
  const { toasts, dismiss } = useToast()
  const icons: Record<string, ReactNode> = {
    success: <CheckCircle2 className="size-4 text-emerald-300" />,
    error: <AlertCircle className="size-4 text-ruby-400" />,
    info: <Info className="size-4 text-gold-300" />,
  }
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="glass-strong animate-fade-up pointer-events-auto flex items-start gap-3 p-3.5 text-sm">
          {icons[t.kind]}
          <p className="flex-1 text-cream-100">{t.message}</p>
          <button onClick={() => dismiss(t.id)} className="text-mist-500 hover:text-cream-100" aria-label="Fechar">
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}

export default function Layout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMobileOpen(false)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden' // a página de trás não rola com o menu aberto
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [mobileOpen])
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-white/5 bg-black/20 backdrop-blur-xl lg:block">
        <Sidebar />
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <aside className="glass-strong animate-fade-up absolute inset-y-0 left-0 w-72 max-w-[85vw] overflow-y-auto rounded-none">
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-white/5 bg-ink/60 px-4 py-3 backdrop-blur-xl sm:px-8">
          <IconButton label="Abrir menu" className="lg:hidden" onClick={() => setMobileOpen(true)}>
            <Menu className="size-5" />
          </IconButton>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-2">
            <NotificationBell />
            <QuickAdd />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8">
          <Outlet />
        </main>
      </div>
      <Toasts />
    </div>
  )
}
