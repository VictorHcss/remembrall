import { del, patch, post } from './api'
import type { EntityType } from './types'

export const PATHS: Record<EntityType, string> = {
  reminder: '/reminders',
  task: '/tasks',
  payment: '/payments',
  appointment: '/appointments',
}

export function saveEntity<T>(type: EntityType, data: unknown, id?: number) {
  return id ? patch<T>(`${PATHS[type]}/${id}`, data) : post<T>(PATHS[type], data)
}

export function deleteEntity(type: EntityType, id: number, scope: 'one' | 'series' = 'one') {
  return del(`${PATHS[type]}/${id}?scope=${scope}`)
}

/** Concluir tarefa/lembrete ou marcar pagamento como pago (sempre por ação do usuário). */
export function completeEntity(type: EntityType, id: number) {
  if (type === 'payment') return post(`/payments/${id}/pay`, {})
  return post(`${PATHS[type]}/${id}/complete`)
}
