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
