import { useSyncExternalStore } from 'react'
import { Loader2 } from 'lucide-react'
import { serverWaking } from '../lib/api'

/** Aviso exibido enquanto a API demora a responder (no plano gratuito ela "dorme" sem uso). */
export default function WakingNotice() {
  const waking = useSyncExternalStore(serverWaking.subscribe, serverWaking.get)
  if (!waking) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="popover toast fixed inset-x-4 bottom-4 z-[60] mx-auto flex max-w-md items-start gap-3 px-4 py-3 text-sm shadow-2xl"
    >
      <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-gold-300" />
      <div>
        <p className="text-cream-50">Acordando o servidor…</p>
        <p className="text-xs text-mist-400">
          O Lembrol fica em um servidor gratuito que pausa quando não é usado. A primeira abertura pode levar até 1 minuto.
        </p>
      </div>
    </div>
  )
}
