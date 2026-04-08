export type Severity = 'low' | 'medium' | 'high' | 'critical'

export interface Session {
  sessionToken: string
  organizationId: string | null
  organizationName: string
  isPlatformAdmin: boolean
  segmentText?: string
  segmentClassification?: string
}

export interface AttendanceRecord {
  id: string
  organizationId: string
  serviceType: string
  beneficiaryCount: number
  attendedOn: string
  note?: string
  updatedAt: string
}

export interface DonationRecord {
  id: string
  organizationId: string
  direction: 'entry' | 'exit'
  category: string
  quantity: number
  amountBrl: number
  unit: string
  happenedOn: string
  note?: string
  updatedAt: string
}

export interface AieAlert {
  id: string
  organizationId: string
  ruleKey: string
  title: string
  description: string
  severity: Severity
  evidence: Record<string, unknown>
  createdAt: string
}

export interface GptInsight {
  id: string
  organizationId: string
  reason: 'critical' | 'periodic'
  summary: string
  actions: string[]
  urgency: 'baixa' | 'media' | 'alta'
  costBrl: number
  generatedAt: string
}

export interface SyncEvent {
  id: string
  organizationId: string
  type:
    | 'attendance.upsert'
    | 'attendance.delete'
    | 'donation_entry.upsert'
    | 'donation_entry.delete'
    | 'donation_exit.upsert'
    | 'donation_exit.delete'
  payload: Record<string, unknown>
  occurredAt: string
}

export interface PlatformMetrics {
  organizations: number
  attendancesLast30Days: number
  donationsEntriesLast30Days: number
  donationsExitsLast30Days: number
  criticalAlertsLast30Days: number
}
