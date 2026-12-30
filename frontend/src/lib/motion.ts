import { useEffect, useState, useSyncExternalStore } from 'react'

/** Duração das saídas. Mantenha igual a --exit em index.css. */
export const EXIT_MS = 160

const REDUCED = '(prefers-reduced-motion: reduce)'
export const reducedMotion = () => window.matchMedia(REDUCED).matches

export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => window.matchMedia(query).matches,
  )
}

/** Mantém o elemento na tela durante a animação de saída. Use `state` em `data-state`. */
export function usePresence(open: boolean) {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  useEffect(() => {
    if (open || !mounted) return
    const id = setTimeout(() => setMounted(false), reducedMotion() ? 0 : EXIT_MS)
    return () => clearTimeout(id)
  }, [open, mounted])
  return { mounted: open || mounted, state: open ? ('open' as const) : ('closed' as const) }
}

export function scrollToElement(el: Element | null | undefined, block: ScrollLogicalPosition) {
  el?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block })
}
