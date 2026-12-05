/**
 * Notificações push neste aparelho: verificar suporte, ativar e desativar.
 *
 * A assinatura é criada pelo navegador (com a chave pública VAPID do servidor) e enviada à API,
 * que a usa para mandar os avisos mesmo com o Lembrol fechado.
 */
import { ApiError, api, get, post } from './api'

const ENDPOINT_KEY = 'lembrol.push.endpoint'

export type PushState =
  | 'checking'
  | 'unsupported' // navegador sem suporte a push
  | 'ios-install' // iPhone/iPad: só funciona pelo app instalado na Tela de Início
  | 'no-sw' // service worker ausente (ex.: npm run dev); funciona no app publicado
  | 'server-off' // servidor sem chaves VAPID configuradas
  | 'denied' // permissão bloqueada no navegador/sistema
  | 'off'
  | 'on'

const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

/** Indica se este aparelho recebe push (para não mostrar o mesmo aviso duas vezes com o app aberto). */
export const pushActiveHere = () => !!localStorage.getItem(ENDPOINT_KEY)

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

async function registration() {
  if (!('serviceWorker' in navigator)) return null
  return (await navigator.serviceWorker.getRegistration()) ?? null
}

export async function getPushState(): Promise<PushState> {
  if (isIos() && !isStandalone()) return 'ios-install'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  const reg = await registration()
  if (!reg) return 'no-sw'
  try {
    await get('/push/public-key')
  } catch (e) {
    if (e instanceof ApiError && e.status === 503) return 'server-off'
    throw e
  }
  if (Notification.permission === 'denied') return 'denied'
  const sub = await reg.pushManager.getSubscription()
  if (!sub || Notification.permission !== 'granted') {
    localStorage.removeItem(ENDPOINT_KEY)
    return 'off'
  }
  // Reenvia a assinatura ao servidor (idempotente): cobre o caso de ela ter sido removida lá.
  await post('/push/subscriptions', sub.toJSON())
  localStorage.setItem(ENDPOINT_KEY, sub.endpoint)
  return 'on'
}

export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  const reg = await registration()
  if (!reg) return 'no-sw'
  const { public_key } = await get<{ public_key: string }>('/push/public-key')
  // Uma assinatura antiga (ex.: feita com outra chave do servidor) é trocada por uma nova.
  await (await reg.pushManager.getSubscription())?.unsubscribe()
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(public_key) })
  await post('/push/subscriptions', sub.toJSON())
  localStorage.setItem(ENDPOINT_KEY, sub.endpoint)
  return 'on'
}

export async function disablePush(): Promise<PushState> {
  const sub = await (await registration())?.pushManager.getSubscription()
  if (sub) {
    await api('/push/subscriptions', { method: 'DELETE', json: { endpoint: sub.endpoint } }).catch(() => undefined)
    await sub.unsubscribe()
  }
  localStorage.removeItem(ENDPOINT_KEY)
  return 'off'
}

/**
 * Ao sair da conta: este aparelho deixa de receber os avisos dela. A remoção no servidor é
 * disparada antes de o token ser apagado; a assinatura local é cancelada em seguida.
 */
export function forgetPushOnLogout() {
  const endpoint = localStorage.getItem(ENDPOINT_KEY)
  if (!endpoint) return
  localStorage.removeItem(ENDPOINT_KEY)
  void api('/push/subscriptions', { method: 'DELETE', json: { endpoint } }).catch(() => undefined)
  void registration()
    .then((reg) => reg?.pushManager.getSubscription())
    .then((sub) => sub?.unsubscribe())
    .catch(() => undefined)
}

export const sendTestPush = () => post<{ sent: number; failed: number; removed: number }>('/push/test')
