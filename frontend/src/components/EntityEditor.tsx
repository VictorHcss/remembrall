import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { Bell, CalendarClock, CheckSquare, Wallet } from 'lucide-react'
import { FORMS, type FormValues } from './forms'
import { Modal } from './ui'
import { ApiError } from '../lib/api'
import { saveEntity } from '../lib/entities'
import { TYPE_LABEL } from '../lib/format'
import { useApp, useToast } from '../lib/store'
import type { EntityType } from '../lib/types'

export const TYPE_ICON: Record<EntityType, typeof Bell> = {
  reminder: Bell,
  task: CheckSquare,
  payment: Wallet,
  appointment: CalendarClock,
}

interface EditorRequest {
  type: EntityType
  id?: number
  initial?: FormValues
  title?: string
  onSaved?: () => void
}

const EditorCtx = createContext<(req: EditorRequest) => void>(() => {})

/** Modal único para criar/editar qualquer tipo de item, disponível em todo o app. */
export function EditorProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<EditorRequest | null>(null)
  const { invalidate } = useApp()
  const toast = useToast()
  const close = useCallback(() => setReq(null), [])

  const submit = async (values: FormValues) => {
    if (!req) return
    let saved: { id: number }
    try {
      saved = await saveEntity<{ id: number }>(req.type, values, req.id)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) throw new Error(`${e.message}. Nada foi duplicado.`)
      throw e
    }
    toast.success(req.id ? 'Alterações salvas.' : `${TYPE_LABEL[req.type]} cadastrado com sucesso.`)
    req.onSaved?.()
    setReq(null)
    invalidate(`${req.type}-${saved.id}`)
  }

  const Form = req ? FORMS[req.type] : null
  const heading = req ? (req.title ?? `${req.id ? 'Editar' : req.type === 'task' ? 'Nova' : 'Novo'} ${TYPE_LABEL[req.type].toLowerCase()}`) : ''

  return (
    <EditorCtx.Provider value={setReq}>
      {children}
      <Modal open={!!req} onClose={close} title={heading}>
        {req && Form && (
          <Form
            key={`${req.type}-${req.id ?? 'new'}-${JSON.stringify(req.initial ?? {})}`}
            initial={req.initial}
            onSubmit={submit}
            onCancel={close}
            submitLabel={req.id ? 'Salvar alterações' : 'Cadastrar'}
          />
        )}
      </Modal>
    </EditorCtx.Provider>
  )
}

export const useEditor = () => useContext(EditorCtx)
