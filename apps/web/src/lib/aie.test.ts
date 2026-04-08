import { formatISO, subDays } from 'date-fns'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttendanceRecord, DonationRecord } from '../types/domain'
import { runAie } from './aie'

const FIXED_NOW = new Date('2026-04-07T12:00:00-03:00')
const ORGANIZATION_ID = 'org-coreward'

function isoDateDaysAgo(daysAgo: number): string {
  return formatISO(subDays(FIXED_NOW, daysAgo), { representation: 'date' })
}

function buildAttendance(params: {
  daysAgo: number
  beneficiaryCount: number
  serviceType?: string
  id?: string
}): AttendanceRecord {
  const { daysAgo, beneficiaryCount, serviceType = 'atendimento', id = `attendance-${daysAgo}-${beneficiaryCount}` } =
    params
  const occurredOn = isoDateDaysAgo(daysAgo)
  return {
    id,
    organizationId: ORGANIZATION_ID,
    serviceType,
    beneficiaryCount,
    attendedOn: occurredOn,
    updatedAt: occurredOn,
  }
}

function buildDonation(params: {
  daysAgo: number
  direction: DonationRecord['direction']
  amountBrl: number
  quantity: number
  category?: string
  unit?: string
  id?: string
}): DonationRecord {
  const {
    daysAgo,
    direction,
    amountBrl,
    quantity,
    category = 'cestas',
    unit = 'un',
    id = `donation-${direction}-${daysAgo}-${amountBrl}-${quantity}`,
  } = params
  const happenedOn = isoDateDaysAgo(daysAgo)
  return {
    id,
    organizationId: ORGANIZATION_ID,
    direction,
    category,
    quantity,
    amountBrl,
    unit,
    happenedOn,
    updatedAt: happenedOn,
  }
}

function buildDonationBlock(params: {
  startDaysAgo: number
  length: number
  direction: DonationRecord['direction']
  amountBrl: number
  quantity: number
  category?: string
}): DonationRecord[] {
  const { startDaysAgo, length, direction, amountBrl, quantity, category } = params
  return Array.from({ length }, (_, index) =>
    buildDonation({
      daysAgo: startDaysAgo - index,
      direction,
      amountBrl,
      quantity,
      category,
      id: `donation-${direction}-${category ?? 'cestas'}-${startDaysAgo - index}`,
    }),
  )
}

function buildAttendanceBlock(params: {
  startDaysAgo: number
  length: number
  beneficiaryCount: number
  serviceType?: string
}): AttendanceRecord[] {
  const { startDaysAgo, length, beneficiaryCount, serviceType } = params
  return Array.from({ length }, (_, index) =>
    buildAttendance({
      daysAgo: startDaysAgo - index,
      beneficiaryCount,
      serviceType,
      id: `attendance-${serviceType ?? 'atendimento'}-${startDaysAgo - index}`,
    }),
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(FIXED_NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('runAie', () => {
  it('emite donation_drop com dados determinísticos', () => {
    const donations = [
      ...buildDonationBlock({
        startDaysAgo: 34,
        length: 28,
        direction: 'entry',
        amountBrl: 10,
        quantity: 5,
      }),
    ]

    const alerts = runAie(ORGANIZATION_ID, [], donations)
    const alert = alerts.find((item) => item.ruleKey === 'donation_drop')

    expect(alert).toMatchObject({
      ruleKey: 'donation_drop',
      severity: 'critical',
      organizationId: ORGANIZATION_ID,
      evidence: expect.objectContaining({
        measuredAt: '2026-04-07',
        currentDays: 7,
        baselineDays: 28,
        currentEntryAmount: 0,
        currentEntryQuantity: 0,
        expectedEntryAmount: 70,
        expectedEntryQuantity: 35,
      }),
    })
  })

  it('emite attendance_surge com dados determinísticos', () => {
    const attendances = [
      ...buildAttendanceBlock({
        startDaysAgo: 34,
        length: 28,
        beneficiaryCount: 10,
      }),
      ...buildAttendanceBlock({
        startDaysAgo: 6,
        length: 7,
        beneficiaryCount: 20,
      }),
    ]

    const alerts = runAie(ORGANIZATION_ID, attendances, [])
    const alert = alerts.find((item) => item.ruleKey === 'attendance_surge')

    expect(alert).toMatchObject({
      ruleKey: 'attendance_surge',
      severity: 'critical',
      organizationId: ORGANIZATION_ID,
      evidence: expect.objectContaining({
        measuredAt: '2026-04-07',
        currentDays: 7,
        baselineDays: 28,
        currentBeneficiaries: 140,
        expectedBeneficiaries: 70,
      }),
    })
  })

  it('emite donation_trend_decline', () => {
    const donations = Array.from({ length: 42 }, (_, index) =>
      buildDonation({
        daysAgo: 41 - index,
        direction: 'entry',
        amountBrl: 42 - index,
        quantity: 42 - index,
        id: `donation-decline-${index}`,
      }),
    )

    const alerts = runAie(ORGANIZATION_ID, [], donations)
    const alert = alerts.find((item) => item.ruleKey === 'donation_trend_decline')

    expect(alert).toBeDefined()
    expect(alert).toMatchObject({
      ruleKey: 'donation_trend_decline',
      severity: 'medium',
      evidence: expect.objectContaining({
        measuredAt: '2026-04-07',
        trendWindowDays: 42,
        activeTrendDays: 42,
      }),
    })
    expect((alert?.evidence as Record<string, unknown>).slope as number).toBeLessThan(0)
  })

  it('emite attendance_trend_growth', () => {
    const attendances = Array.from({ length: 42 }, (_, index) =>
      buildAttendance({
        daysAgo: 41 - index,
        beneficiaryCount: index + 1,
        id: `attendance-growth-${index}`,
      }),
    )

    const alerts = runAie(ORGANIZATION_ID, attendances, [])
    const alert = alerts.find((item) => item.ruleKey === 'attendance_trend_growth')

    expect(alert).toBeDefined()
    expect(alert).toMatchObject({
      ruleKey: 'attendance_trend_growth',
      severity: 'medium',
      evidence: expect.objectContaining({
        measuredAt: '2026-04-07',
        trendWindowDays: 42,
        activeTrendDays: 42,
      }),
    })
    expect((alert?.evidence as Record<string, unknown>).slope as number).toBeGreaterThan(0)
  })

  it('ordena os alertas por prioridade', () => {
    const donations = [
      ...buildDonationBlock({
        startDaysAgo: 41,
        length: 14,
        direction: 'entry',
        amountBrl: 1,
        quantity: 1,
      }),
      ...buildDonationBlock({
        startDaysAgo: 27,
        length: 14,
        direction: 'entry',
        amountBrl: 40,
        quantity: 40,
      }),
      ...buildDonationBlock({
        startDaysAgo: 13,
        length: 14,
        direction: 'entry',
        amountBrl: 8,
        quantity: 8,
      }),
    ]

    const attendances = [
      ...buildAttendanceBlock({
        startDaysAgo: 41,
        length: 14,
        beneficiaryCount: 1,
      }),
      ...buildAttendanceBlock({
        startDaysAgo: 27,
        length: 14,
        beneficiaryCount: 2,
      }),
      ...buildAttendanceBlock({
        startDaysAgo: 13,
        length: 14,
        beneficiaryCount: 3,
      }),
    ]

    const alerts = runAie(ORGANIZATION_ID, attendances, donations)

    expect(alerts.slice(0, 2).map((alert) => alert.ruleKey)).toEqual([
      'donation_drop',
      'attendance_surge',
    ])
  })

  it('retorna vazio quando nao ha dados nem alertas', () => {
    expect(runAie(ORGANIZATION_ID, [], [])).toEqual([])
  })
})
