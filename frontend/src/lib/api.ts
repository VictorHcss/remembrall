const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? ''
const TOKEN_KEY = 'lembrol.token'

export class ApiError extends Error {
  status: number
  existingId?: number
  constructor(status: number, message: string, existingId?: number) {
    super(message)
    this.status = status
    this.existingId = existingId
  }
}

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

let onUnauthorized: (() => void) | null = null
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn
}

const FIELD_NAMES: Record<string, string> = {
  title: 'Título',
  payee: 'Nome da conta ou pessoa',
  amount: 'Valor',
  due_date: 'Vencimento',
  due_at: 'Prazo',
  remind_at: 'Data e horário',
  starts_at: 'Início',
  ends_at: 'Término',
  email: 'E-mail',
  password: 'Senha',
  name: 'Nome',
}

function describeError(body: unknown, status: number): { message: string; existingId?: number } {
  const detail = (body as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return { message: detail }
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    const d = detail as { message?: string; existing_id?: number }
    return { message: d.message ?? 'Erro inesperado', existingId: d.existing_id }
  }
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0] as { loc?: (string | number)[]; msg?: string }
    const field = first.loc?.[first.loc.length - 1]
    const name = typeof field === 'string' ? FIELD_NAMES[field] ?? field : null
    const msg = (first.msg ?? 'valor inválido').replace(/^Value error, /, '')
    return { message: name && field !== 'body' ? `${name}: ${msg}` : msg }
  }
  if (status >= 500) return { message: 'O servidor encontrou um problema. Tente novamente.' }
  return { message: `Erro ${status}` }
}

// ---------- Servidor "acordando" ----------
// No plano gratuito do Render a API dorme após 15 min sem uso e leva cerca de 1 min para voltar.
// Requisições lentas acionam um aviso na tela, e leituras (GET) são repetidas se a API ainda não
// respondeu. Escritas (POST/PATCH/DELETE) não são repetidas, para nunca duplicar um item.

const SLOW_MS = 4000
const RETRY_WINDOW_MS = 90_000
const RETRY_STATUSES = new Set([502, 503, 504])

let slowRequests = 0
const wakingListeners = new Set<() => void>()
const setSlow = (delta: number) => {
  slowRequests += delta
  wakingListeners.forEach((fn) => fn())
}

/** Para useSyncExternalStore: indica se alguma requisição está demorando (API acordando). */
export const serverWaking = {
  subscribe(fn: () => void) {
    wakingListeners.add(fn)
    return () => wakingListeners.delete(fn)
  },
  get: () => slowRequests > 0,
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const token = tokenStore.get()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  let body = init.body
  if (init.json !== undefined) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(init.json)
  }
  const retryable = (init.method ?? 'GET').toUpperCase() === 'GET'
  const started = Date.now()
  let marked = false
  const slowTimer = setTimeout(() => {
    marked = true
    setSlow(1)
  }, SLOW_MS)

  let res: Response
  try {
    for (let attempt = 0; ; attempt++) {
      let failure: Response | null = null
      try {
        res = await fetch(`${BASE}/api${path}`, { ...init, headers, body })
        if (!RETRY_STATUSES.has(res.status)) break
        failure = res
      } catch {
        // Aparelho sem internet: não adianta insistir nem dizer que o servidor está acordando.
        if (!navigator.onLine) throw new ApiError(0, 'Você está sem conexão com a internet.')
        // Caso contrário, a API pode estar subindo: trata como falha temporária.
      }
      if (!retryable || Date.now() - started > RETRY_WINDOW_MS) {
        if (failure) {
          res = failure
          break
        }
        throw new ApiError(0, 'Não foi possível conectar ao servidor.')
      }
      await sleep(Math.min(2000 * (attempt + 1), 8000))
    }
  } finally {
    clearTimeout(slowTimer)
    if (marked) setSlow(-1)
  }

  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized?.()
    const { message, existingId } = describeError(data, res.status)
    throw new ApiError(res.status, message, existingId)
  }
  return data as T
}

export const get = <T>(path: string) => api<T>(path)
export const post = <T>(path: string, json?: unknown) => api<T>(path, { method: 'POST', json })
export const patch = <T>(path: string, json: unknown) => api<T>(path, { method: 'PATCH', json })
export const del = (path: string) => api<void>(path, { method: 'DELETE' })

export function qs(params: Record<string, string | number | null | undefined>) {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}
