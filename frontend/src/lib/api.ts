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

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const token = tokenStore.get()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  let body = init.body
  if (init.json !== undefined) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(init.json)
  }
  let res: Response
  try {
    res = await fetch(`${BASE}/api${path}`, { ...init, headers, body })
  } catch {
    throw new ApiError(0, 'Não foi possível conectar ao servidor.')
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
