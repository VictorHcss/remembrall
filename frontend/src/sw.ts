/// <reference lib="webworker" />
/**
 * Service worker do Lembrol.
 *
 * - Guarda a interface (HTML, JS, CSS, ícones, fontes) para o app abrir rápido e instalar.
 * - Nunca guarda respostas da API: os dados vêm sempre do servidor, por privacidade e para
 *   nunca mostrar informação desatualizada.
 * - Na Etapa 5, recebe as notificações push.
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// App de página única: qualquer navegação (ex.: /pagamentos) abre o index.html guardado.
// /api fica de fora e vai sempre direto para a rede.
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }))

// O aviso "Nova versão disponível" pede para ativar a versão nova sem esperar fechar todas as abas.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting()
})

// ---------- Notificações push ----------

type PushPayload = { title?: string; body?: string; url?: string; tag?: string }

self.addEventListener('push', (event) => {
  let data: PushPayload = {}
  try {
    data = event.data?.json() ?? {}
  } catch {
    data = { body: event.data?.text() }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Lembrol', {
      body: data.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      lang: 'pt-BR',
      // Mesmo tag = substitui o aviso anterior do mesmo item, em vez de empilhar.
      tag: data.tag,
      data: { url: data.url || '/' },
    }),
  )
})

// Ao tocar no aviso: abre o Lembrol (ou traz a janela já aberta) na página do item.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url ?? '/', self.location.origin).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows[0]
      if (open) {
        await open.focus()
        await open.navigate(url).catch(() => undefined)
        return
      }
      await self.clients.openWindow(url)
    })(),
  )
})
