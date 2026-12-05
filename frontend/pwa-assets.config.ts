import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Gera os ícones do app instalável a partir de public/favicon.svg (a esfera do Lembrol).
// Rode `npm run generate-pwa-assets` quando o ícone mudar; os PNGs gerados ficam em public/.
const background = '#14070b' // mesma cor do tema (theme-color)

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background } },
  },
  images: ['public/favicon.svg'],
})
