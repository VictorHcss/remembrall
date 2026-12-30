/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { ApiError, get, post, setUnauthorizedHandler, tokenStore } from './api'
import { setAppTimeZone } from './format'
import { EXIT_MS } from './motion'
import { forgetPushOnLogout, pushActiveHere } from './push'
import type { NotificationItem, Settings, SphereStateName, User } from './types'

/* ---------------- Toasts ---------------- */

export interface Toast {
  id: number
  kind: 'success' | 'error' | 'info'
  message: string
  leaving?: boolean
}
const ToastCtx = createContext<{ toasts: Toast[]; notify: (kind: Toast['kind'], message: string) => void; dismiss: (id: number) => void } | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const seq = useRef(0)
  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x)))
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), EXIT_MS)
  }, [])
  const notify = useCallback(
    (kind: Toast['kind'], message: string) => {
      const id = ++seq.current
      setToasts((t) => [...t.slice(-3), { id, kind, message }])
      setTimeout(() => dismiss(id), kind === 'error' ? 6000 : 3500)
    },
    [dismiss],
  )
  return <ToastCtx.Provider value={{ toasts, notify, dismiss }}>{children}</ToastCtx.Provider>
}
export function useToast() {
  const ctx = useContext(ToastCtx)!
  return {
    ...ctx,
    success: (m: string) => ctx.notify('success', m),
    error: (e: unknown) => ctx.notify('error', e instanceof Error ? e.message : String(e)),
    info: (m: string) => ctx.notify('info', m),
  }
}

/* ---------------- Sessão + dados globais ---------------- */

interface AppState {
  user: User | null
  loading: boolean
  settings: Settings | null
  setSettings: (s: Settings) => void
  login: (token: string) => Promise<void>
  logout: () => void
  /** Incrementado após qualquer alteração de dados; as telas recarregam quando muda. */
  version: number
  /** Recarrega as telas. `changed` ("task-12") destaca por um instante o item alterado. */
  invalidate: (changed?: string) => void
  changed: string | null
  sphere: SphereStateName
  setSphere: (s: SphereStateName) => void
  notifications: NotificationItem[]
  dismissNotification: (key: string) => Promise<void>
}
const AppCtx = createContext<AppState | null>(null)

const NOTIFIED_KEY = 'lembrol.notified'
function notifiedSet(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(NOTIFIED_KEY) ?? '[]'))
  } catch {
    return new Set()
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [settings, saveSettings] = useState<Settings | null>(null)
  const setSettings = useCallback((s: Settings | null) => {
    setAppTimeZone(s?.timezone)
    saveSettings(s)
  }, [])
  const [version, setVersion] = useState(0)
  const [sphere, setSphere] = useState<SphereStateName>('normal')
  const [notifications, setNotifications] = useState<NotificationItem[]>([])

  // Fim da sessão (token expirado ou inválido): o aparelho continua recebendo os avisos por push.
  const endSession = useCallback(() => {
    tokenStore.clear()
    setUser(null)
    setSettings(null)
    setNotifications([])
  }, [setSettings])

  // "Sair" escolhido pelo usuário: este aparelho também deixa de receber os avisos da conta.
  const logout = useCallback(() => {
    forgetPushOnLogout()
    endSession()
  }, [endSession])

  const loadSession = useCallback(async () => {
    if (!tokenStore.get()) {
      setLoading(false)
      return
    }
    try {
      const [me, s] = await Promise.all([get<User>('/auth/me'), get<Settings>('/settings')])
      setUser(me)
      setSettings(s)
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) tokenStore.clear()
    } finally {
      setLoading(false)
    }
  }, [setSettings])

  useEffect(() => {
    setUnauthorizedHandler(endSession)
    loadSession()
  }, [loadSession, endSession])

  const login = useCallback(
    async (token: string) => {
      tokenStore.set(token)
      setLoading(true)
      await loadSession()
    },
    [loadSession],
  )

  const [changed, setChanged] = useState<string | null>(null)
  const invalidate = useCallback((item?: string) => {
    setChanged(item ?? null)
    setVersion((v) => v + 1)
  }, [])
  useEffect(() => {
    if (!changed) return
    const id = setTimeout(() => setChanged(null), 4000)
    return () => clearTimeout(id)
  }, [changed, version])

  // Notificações: consulta periódica + notificação do navegador para itens novos.
  const settingsRef = useRef(settings)
  useEffect(() => {
    settingsRef.current = settings
  }, [settings])
  const pollNotifications = useCallback(async () => {
    if (!tokenStore.get()) return
    try {
      const [list, dash] = await Promise.all([
        get<NotificationItem[]>('/notifications'),
        get<{ sphere: { state: SphereStateName } }>('/dashboard'),
      ])
      setNotifications(list)
      setSphere(dash.sphere.state)
      const seen = notifiedSet()
      const fresh = list.filter((n) => !seen.has(n.key))
      if (
        fresh.length &&
        settingsRef.current?.browser_notifications &&
        !pushActiveHere() && // com push ativo, o aviso já chega pelo service worker
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        for (const n of fresh.slice(0, 5)) {
          new Notification(n.title, { body: n.message, icon: '/favicon.svg', tag: n.key })
        }
      }
      fresh.forEach((n) => seen.add(n.key))
      localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...seen].slice(-500)))
    } catch {
      /* silencioso: a próxima rodada tenta de novo */
    }
  }, [])

  useEffect(() => {
    if (!user) return
    pollNotifications()
    const id = setInterval(pollNotifications, 60_000)
    return () => clearInterval(id)
  }, [user, version, pollNotifications])

  const dismissNotification = useCallback(async (key: string) => {
    setNotifications((n) => n.filter((x) => x.key !== key))
    await post('/notifications/dismiss', { key })
  }, [])

  return (
    <AppCtx.Provider
      value={{
        user,
        loading,
        settings,
        setSettings,
        login,
        logout,
        version,
        invalidate,
        changed,
        sphere,
        setSphere,
        notifications,
        dismissNotification,
      }}
    >
      {children}
    </AppCtx.Provider>
  )
}

export function useApp() {
  return useContext(AppCtx)!
}

/* ---------------- Carregamento de dados ---------------- */

export function useResource<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const { version } = useApp()
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    setLoading(true)
    loader()
      .then((d) => {
        if (alive) {
          setData(d)
          setError(null)
        }
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, tick, ...deps])

  return { data, error, loading, reload: () => setTick((t) => t + 1) }
}
