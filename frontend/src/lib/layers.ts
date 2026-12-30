import { useEffect, useRef, type RefObject } from 'react'

/* Modais, menus e seletores abertos, do mais antigo ao mais novo. Só o de cima responde a Esc e a
   cliques fora: fechar o calendário não fecha o formulário que está atrás dele. */
const layers: symbol[] = []

let locks = 0
function lockScroll() {
  if (locks++ === 0) {
    const scrollbar = window.innerWidth - document.documentElement.clientWidth
    document.body.style.overflow = 'hidden'
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px` // evita o "pulo" no computador
  }
  return () => {
    if (--locks === 0) {
      document.body.style.overflow = ''
      document.body.style.paddingRight = ''
    }
  }
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])'

export function useLayer(
  open: boolean,
  onClose: () => void,
  ref: RefObject<HTMLElement | null>,
  /** dialog: prende o foco e trava a rolagem. menu: fecha ao clicar fora. */
  kind: 'dialog' | 'menu',
) {
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })

  useEffect(() => {
    if (!open) return
    const id = Symbol()
    layers.push(id)
    const isTop = () => layers[layers.length - 1] === id
    const previous = document.activeElement
    const unlock = kind === 'dialog' ? lockScroll() : undefined

    const onKey = (e: KeyboardEvent) => {
      if (!isTop()) return
      if (e.key === 'Escape') close.current()
      if (e.key !== 'Tab' || kind !== 'dialog' || !ref.current) return
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && el.offsetParent)
      const first = items[0]
      const last = items[items.length - 1]
      const outside = !ref.current.contains(document.activeElement)
      if (e.shiftKey ? outside || document.activeElement === first : outside || document.activeElement === last) {
        e.preventDefault()
        ;(e.shiftKey ? last : first)?.focus()
      }
    }
    const onPointer = (e: PointerEvent) => {
      if (kind === 'menu' && isTop() && !ref.current?.contains(e.target as Node)) close.current()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      layers.splice(layers.indexOf(id), 1)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
      unlock?.()
      // Devolve o foco a quem abriu. Campos de texto ficam de fora: no celular abririam o teclado.
      if (kind === 'dialog' && previous instanceof HTMLButtonElement) previous.focus({ preventScroll: true })
    }
  }, [open, kind, ref])
}
