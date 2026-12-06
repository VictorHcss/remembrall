import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { Loader2, X } from 'lucide-react'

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
      className={`inline-flex shrink-0 items-center justify-center rounded-xl font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${sizes} ${VARIANTS[variant]} ${className}`}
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
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: 'default' | 'danger' | 'success' }) {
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
      className={`inline-flex size-8 items-center justify-center rounded-lg transition ${tones[tone]} ${className}`}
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
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    // No celular, focar o primeiro campo abriria o teclado e cobriria metade do formulário.
    if (window.matchMedia('(pointer: fine)').matches) {
      ref.current?.querySelector<HTMLElement>('input, select, textarea, button[type=submit]')?.focus()
    }
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`glass-strong animate-fade-up relative max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-2xl sm:p-6 ${width}`}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="heading text-2xl">{title}</h2>
          <IconButton label="Fechar" onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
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
  return (
    <Modal open={open} onClose={onClose} title={title} width="max-w-md">
      <div className="text-sm text-cream-200">{message}</div>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        {extra}
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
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
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-white/10 bg-black/20 p-1 [scrollbar-width:none]" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={`shrink-0 rounded-lg px-3 py-1.5 text-sm whitespace-nowrap transition ${
            value === t.value ? 'bg-white/10 text-cream-50 shadow' : 'text-mist-400 hover:text-cream-100'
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

