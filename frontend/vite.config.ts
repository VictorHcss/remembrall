import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const THEME = '#14070b'

// Endereço da API local; mude com API_TARGET se a porta 8000 estiver ocupada.
const API_TARGET = process.env.API_TARGET ?? 'http://127.0.0.1:8000'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Service worker próprio (src/sw.ts): o plugin só injeta a lista de arquivos a guardar.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // A atualização é oferecida ao usuário (aviso "Nova versão disponível"), nunca forçada.
      registerType: 'prompt',
      injectRegister: false,
      injectManifest: {
        // Só a interface é guardada no aparelho. Respostas da API nunca ficam em cache.
        // Das fontes, só os conjuntos latinos (os demais são baixados se algum dia forem usados).
        globPatterns: ['**/*.{js,css,html,svg,png,ico}', '**/*latin*.woff2'],
      },
      // Os ícones já entram pelo globPatterns; evita listá-los duas vezes.
      includeManifestIcons: false,
      manifest: {
        id: '/',
        name: 'Lembrol',
        short_name: 'Lembrol',
        description: 'Para que você nunca esqueça o que realmente importa.',
        lang: 'pt-BR',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait-primary',
        background_color: THEME,
        theme_color: THEME,
        categories: ['productivity', 'utilities'],
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Assistente', short_name: 'Assistente', url: '/assistente', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Pagamentos', short_name: 'Pagamentos', url: '/pagamentos', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: API_TARGET, changeOrigin: false },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': { target: API_TARGET, changeOrigin: false },
    },
  },
})
