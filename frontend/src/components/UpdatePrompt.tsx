import { RefreshCw } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from './ui'

const CHECK_EVERY_MS = 60 * 60 * 1000 // procura versão nova a cada hora com o app aberto

/** Registra o service worker e avisa quando há uma versão nova do Lembrol publicada. */
export default function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => void registration.update(), CHECK_EVERY_MS)
    },
  })

  if (!needRefresh) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="popover toast fixed inset-x-4 bottom-4 z-[60] mx-auto flex max-w-md items-center gap-3 px-4 py-3 text-sm shadow-2xl"
    >
      <RefreshCw className="size-4 shrink-0 text-gold-300" />
      <p className="flex-1 text-cream-50">Há uma versão nova do Lembrol.</p>
      <Button size="sm" variant="subtle" type="button" onClick={() => setNeedRefresh(false)}>
        Depois
      </Button>
      <Button size="sm" type="button" onClick={() => void updateServiceWorker(true)}>
        Atualizar
      </Button>
    </div>
  )
}
