export type Category = 'personal' | 'work' | 'studies' | 'finance' | 'family' | 'shopping' | 'other'
export type Priority = 'low' | 'medium' | 'high'
export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'
export type ItemStatus = 'pending' | 'done'
export type PaymentStatus = 'pending' | 'paid'
export type PaymentMethod =
  | 'pix'
  | 'boleto'
  | 'credit_card'
  | 'debit_card'
  | 'cash'
  | 'transfer'
  | 'auto_debit'
  | 'other'
export type AppointmentKind = 'medical' | 'meeting' | 'event' | 'trip' | 'other'
export type EntityType = 'reminder' | 'task' | 'payment' | 'appointment'
export type SphereStateName = 'normal' | 'attention' | 'critical'

export interface User {
  id: number
  name: string
  email: string
}

export interface Reminder {
  id: number
  title: string
  description: string | null
  category: Category
  remind_at: string
  priority: Priority
  recurrence: Recurrence
  status: ItemStatus
  completed_at: string | null
  series_id: string
  overdue: boolean
  created_at: string
}

export interface Task {
  id: number
  title: string
  description: string | null
  category: Category
  due_at: string | null
  priority: Priority
  recurrence: Recurrence
  status: ItemStatus
  completed_at: string | null
  series_id: string
  overdue: boolean
  created_at: string
}

export interface Payment {
  id: number
  payee: string
  amount: string
  due_date: string
  description: string | null
  payment_method: PaymentMethod | null
  recurrence: Recurrence
  status: PaymentStatus
  paid_at: string | null
  series_id: string
  purchase_id: number | null
  installment_number: number | null
  overdue: boolean
  created_at: string
}

export interface Appointment {
  id: number
  title: string
  kind: AppointmentKind
  starts_at: string
  ends_at: string | null
  location: string | null
  description: string | null
  past: boolean
  created_at: string
}

export interface AgendaItem {
  type: EntityType
  id: number
  title: string
  subtitle: string | null
  when: string | null
  date: string | null
  all_day: boolean
  priority: Priority | null
  overdue: boolean
  done: boolean
  amount: string | null
  purchase_id: number | null
}

export interface Dashboard {
  sphere: { state: SphereStateName; reasons: string[] }
  counts: {
    pending_tasks: number
    upcoming_payments: number
    upcoming_appointments: number
    important_reminders: number
    overdue: number
  }
  upcoming_payments_total: string
  dont_forget: AgendaItem[]
  next_payments: AgendaItem[]
  next_appointments: AgendaItem[]
  open_tasks: AgendaItem[]
  today: string
}

export interface PaymentSummary {
  pending_total: string
  overdue_total: string
  overdue_count: number
  paid_this_month_total: string
  due_next_30_days_total: string
}

export interface Installment {
  id: number
  number: number
  amount: string
  due_date: string
  status: 'paid' | 'pending' | 'overdue'
  paid_at: string | null
}

export interface Purchase {
  id: number
  title: string
  total: string
  purchase_date: string
  first_due_date: string
  installments_count: number
  responsible: string
  payment_method: PaymentMethod
  description: string | null
  paid_count: number
  overdue_count: number
  paid_total: string
  remaining_total: string
  installments: Installment[]
  created_at: string
}

export interface PurchaseSummary {
  purchases_count: number
  active_count: number
  purchases_total: string
  committed_total: string
  pending_count: number
  overdue_count: number
  overdue_total: string
  paid_count: number
  paid_total: string
  next_due_date: string | null
  next_due_total: string
}

export interface NotificationItem {
  key: string
  level: 'upcoming' | 'overdue'
  type: EntityType
  id: number
  title: string
  message: string
  when: string | null
  purchase_id: number | null
}

export interface Activity {
  id: number
  entity_type: EntityType
  entity_id: number | null
  action: 'created' | 'completed' | 'paid' | 'reopened' | 'deleted'
  summary: string
  created_at: string
}

export interface Settings {
  timezone: string
  payment_lead_days: number
  task_lead_hours: number
  appointment_lead_minutes: number
  reminder_lead_minutes: number
  browser_notifications: boolean
  ai_enabled: boolean
  ai_provider: 'gemini' | 'local'
}

export interface Draft {
  type: EntityType
  data: Record<string, unknown>
  ambiguities: string[]
  duplicate_of: number | null
  source: string
}

export interface AssistantReply {
  reply: string
  drafts: Draft[]
  engine: 'gemini' | 'local'
  needs_confirmation: boolean
}
