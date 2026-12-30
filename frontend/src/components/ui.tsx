import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import { Loader2, X } from 'lucide-react'
import { useLayer } from '../lib/layers'
import { EXIT_MS, reducedMotion, usePresence } from '../lib/motion'

type Variant = 'primary' | 'ghost' | 'subtle' | 'danger' | 'gold'

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-gradient-to-b from-ruby-500 to-ruby-600 text-cream-50 shadow-[0_6px_20px_-6px_rgb(200_48_74/0.7)] hover:from-ruby-400 hover:to-ruby-500',
  gold: 'bg-gradient-to-b from-gold-300 to-gold-500 text-wine-950 hover:from-gold-300 hover:to-gold-400',
  ghost: 'text-cream-200 hover:bg-white/[0.06] hover:text-cream-50',
  subtle: 'border border-white/10 bg-white/[0.04] text-cream-100 hover:bg-white/[0.08]',
  danger: 'border border-ruby-500/40 bg-ruby-600/15 text-rose-200 hover:bg-ruby-600/30',
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  icon,
  className = '',
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: 'sm' | 'md'
  loading?: boolean
  icon?: ReactNode
}) {
  const sizes = size === 'sm' ? 'h-8 px-3 text-xs gap-1.5' : 'h-10 px-4 text-sm gap-2'
  return (
    <button
      className={`inline-flex shrink-0 items-center justify-center rounded-xl font-medium transition active:scale-[0.97] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 ${sizes} ${VARIANTS[variant]} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  )
}

export function IconButton({
  label,
  children,
  className = '',
  tone = 'default',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  tone?: 'default' | 'danger' | 'success'
}) {
  const tones = {
    default: 'text-mist-400 hover:bg-white/[0.07] hover:text-cream-50',
    danger: 'text-mist-400 hover:bg-ruby-600/20 hover:text-rose-200',
    success: 'text-mist-400 hover:bg-emerald-500/15 hover:text-emerald-200',
  }
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg transition active:scale-90 disabled:pointer-events-none disabled:opacity-50 sm:size-8 ${tones[tone]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}

export function Field({ label, children, hint, className = '' }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-mist-500">{hint}</span>}
    </label>
  )
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  placeholder,
  className = '',
  ...rest
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value'> & {
  value: T | ''
  onChange: (v: T | '') => void
  options: { value: T; label: string }[]
  placeholder?: string
}) {
  return (
    <select
      className={`field appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23a99ba0%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:14px] bg-[position:right_12px_center] bg-no-repeat pr-9 ${className}`}
      value={value}
      onChange={(e) => onChange(e.target.value as T | '')}
      {...rest}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-wine-900">
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'red' | 'rose' | 'gold' | 'green'; children: ReactNode }) {
  const tones = {
    neutral: 'border-white/10 bg-white/[0.05] text-cream-200',
    red: 'border-ruby-500/40 bg-ruby-600/20 text-rose-200',
    rose: 'border-rose-300/25 bg-rose-300/10 text-rose-200',
    gold: 'border-gold-400/30 bg-gold-400/10 text-gold-300',
    green: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200',
  }
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${tones[tone]}`}>
      {children}
    </span>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="heading text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-mist-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-full border border-gold-400/20 bg-gold-400/5 text-gold-300">
        {icon}
      </div>
      <p className="heading text-xl">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-mist-400">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function Spinner({ className = '' }: { className?: string }) {
  return (
    <div className={`flex justify-center py-12 text-gold-300 ${className}`}>
      <Loader2 className="size-6 animate-spin" />
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="glass flex items-center justify-between gap-4 border-ruby-500/30 p-4 text-sm text-rose-200">
      <span>{message}</span>
      {onRetry && (
        <Button size="sm" variant="subtle" onClick={onRetry}>
          Tentar novamente
        </Button>
      )}
    </div>
  )
}

/** Cartão de número do topo das telas. O valor acompanha a largura do cartão, não a da tela. */
export function SummaryCard({ label, value, hint, alert }: { label: string; value: string; hint?: ReactNode; alert?: boolean }) {
  return (
    <div className={`glass @container min-w-0 p-3.5 sm:p-4 ${alert ? 'border-ruby-500/35 bg-ruby-600/[0.08]' : ''}`}>
      <p className="text-[11px] leading-snug tracking-wide text-mist-400 uppercase sm:text-xs">{label}</p>
      <p
        key={value}
        className={`animate-fade-in mt-1 font-display text-[clamp(1.25rem,15.5cqi,1.875rem)] leading-tight font-semibold [overflow-wrap:anywhere] ${alert ? 'text-rose-200' : 'text-cream-50'}`}
      >
        {value}
      </p>
      {hint && <p className={`mt-0.5 text-xs ${alert ? 'text-rose-300' : 'text-mist-500'}`}>{hint}</p>}
    </div>
  )
}

/* ---------------- Carregamento e listas ---------------- */

export const Skeleton = ({ className = '' }: { className?: string }) => <div className={`skeleton rounded-lg ${className}`} />

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Carregando" className="late-in space-y-2.5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="glass flex items-center gap-4 p-4">
          <Skeleton className="size-9 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Lista em que cada item entra com um leve deslocamento e, ao sair, fecha o espaço que ocupava. */
export function AnimatedList<T>({
  items,
  itemKey,
  children,
  className = '',
  gap = '',
}: {
  items: T[]
  itemKey: (item: T) => string | number
  children: (item: T) => ReactNode
  className?: string
  /** Espaço entre itens como padding (ex.: "pb-2.5"), para ser recolhido junto com o item. */
  gap?: string
}) {
  const [state, setState] = useState({
    source: items,
    shown: items,
    leaving: new Set<string | number>(),
  })
  if (state.source !== items) {
    const next = new Set(items.map(itemKey))
    const gone = state.source.filter((i) => !next.has(itemKey(i)))
    // Poucos itens a menos: foram concluídos ou excluídos. Muitos: a lista trocou, sem animar a saída.
    if (gone.length > 0 && gone.length <= 2 && items.length > 0) {
      const shown = [...items]
      for (const item of gone) shown.splice(state.source.indexOf(item), 0, item)
      setState({ source: items, shown, leaving: new Set(gone.map(itemKey)) })
    } else setState({ source: items, shown: items, leaving: new Set() })
  }
  const { shown, leaving } = state
  useEffect(() => {
    if (!leaving.size) return
    const id = setTimeout(
      () => setState((s) => (s.leaving === leaving ? { ...s, shown: s.source, leaving: new Set() } : s)),
      reducedMotion() ? 0 : EXIT_MS + 80,
    )
    return () => clearTimeout(id)
  }, [leaving])

  return (
    <div className={`stagger ${className}`}>
      {shown.map((item) => {
        const key = itemKey(item)
        const isLeaving = leaving.has(key)
        return (
          <div key={key} className={isLeaving ? 'row-leaving' : ''} inert={isLeaving}>
            <div className={`min-w-0 ${gap}`}>{children(item)}</div>
          </div>
        )
      })}
    </div>
  )
}

/** Estados comuns das telas de lista: erro, primeiro carregamento, vazia e atualizando. */
export function ResourceList<T extends { id: number }>({
  data,
  error,
  loading,
  onRetry,
  empty,
  children,
}: {
  data: T[] | null
  error: string | null
  loading: boolean
  onRetry: () => void
  empty: ReactNode
  children: (item: T) => ReactNode
}) {
  if (error) return <ErrorBox message={error} onRetry={onRetry} />
  if (!data) return <ListSkeleton />
  return (
    <div className="refreshable" aria-busy={loading}>
      {data.length ? (
        <AnimatedList items={data} itemKey={(i) => i.id} gap="pb-2.5">
          {children}
        </AnimatedList>
      ) : (
        <div className="glass animate-fade-in">{empty}</div>
      )}
    </div>
  )
}

/** Conteúdo que abre e fecha com a altura animada. */
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const { mounted, state } = usePresence(open)
  if (!mounted) return null
  return (
    <div className="collapse-y" data-state={state} inert={!open}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}

/* ---------------- Janelas e menus ---------------- */

/** Menu que abre a partir do cabeçalho. Quem usa chama `useLayer` com a área que inclui o botão. */
export function Popover({ open, className = '', children, ...rest }: HTMLAttributes<HTMLDivElement> & { open: boolean }) {
  const { mounted, state } = usePresence(open)
  if (!mounted) return null
  return (
    <div {...rest} data-state={state} inert={!open} className={`popover pop z-40 ${className}`}>
      {children}
    </div>
  )
}

export function Modal({
  open,
  onClose,
  title,
  children,
  width = 'max-w-lg',
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  width?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const { mounted, state } = usePresence(open)
  // Quem abre costuma limpar os dados ao fechar; o último conteúdo fica visível até a janela sumir.
  const [last, setLast] = useState({ title, children })
  if (open && (last.title !== title || last.children !== children)) setLast({ title, children })
  const shown = open ? { title, children } : last

  useEffect(() => {
    // No celular, focar o primeiro campo abriria o teclado e cobriria metade do formulário.
    if (open && window.matchMedia('(pointer: fine)').matches) {
      ref.current?.querySelector<HTMLElement>('input, select, textarea, button[type=submit]')?.focus()
    }
  }, [open])
  useLayer(open, onClose, ref, 'dialog')

  if (!mounted) return null
  // Fora da página: um elemento com transform (a entrada das telas) prenderia o `fixed` dentro dele.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" inert={!open}>
      <div data-state={state} className="overlay absolute inset-0 bg-black/65" onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={shown.title}
        data-state={state}
        className={`glass-strong sheet relative max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-2xl sm:p-6 ${width}`}
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="heading min-w-0 text-2xl">{shown.title}</h2>
          <IconButton label="Fechar" onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        </div>
        {shown.children}
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  onConfirm,
  onClose,
  extra,
  danger = true,
}: {
  open: boolean
  title: string
  message: ReactNode
  confirmLabel?: string
  onConfirm: () => void | Promise<void>
  onClose: () => void
  extra?: ReactNode
  danger?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const confirm = async () => {
    setBusy(true)
    try {
      await onConfirm()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={title} width="max-w-md">
      <div className="text-sm text-cream-200">{message}</div>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        {extra}
        <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={confirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}

export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
}: {
  value: T
  onChange: (v: T) => void
  tabs: { value: T; label: string; count?: number }[]
}) {
  const list = useRef<HTMLDivElement>(null)
  const pill = useRef<HTMLSpanElement>(null)
  // O fundo da aba ativa desliza até a nova posição.
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    const place = () => {
      const active = el.querySelector<HTMLElement>('[aria-selected="true"]')
      if (!active || !pill.current) return
      pill.current.style.width = `${active.offsetWidth}px`
      pill.current.style.transform = `translateX(${active.offsetLeft}px)`
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(el)
    return () => observer.disconnect()
  }, [value])
  return (
    <div
      ref={list}
      className="relative inline-flex max-w-full overflow-x-auto rounded-xl border border-white/10 bg-black/20 p-1 [scrollbar-width:none]"
      role="tablist"
    >
      <span ref={pill} aria-hidden className="absolute inset-y-1 left-0 rounded-lg bg-white/10 shadow transition-[transform,width] duration-250" />
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={`relative shrink-0 rounded-lg px-3 py-1.5 text-sm whitespace-nowrap transition ${
            value === t.value ? 'text-cream-50' : 'text-mist-400 hover:text-cream-100'
          }`}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 text-xs text-mist-500">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function SearchInput({ value, onChange, placeholder = 'Buscar…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <input
      type="search"
      className="field max-w-xs"
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={placeholder}
    />
  )
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms, setV])
  return v
}

