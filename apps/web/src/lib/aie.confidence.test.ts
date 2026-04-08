import { formatISO, subDays } from 'date-fns'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttendanceRecord, DonationRecord } from '../types/domain'
import { runAie } from './aie'

const FIXED_NOW = new Date('2026-04-07T12:00:00-03:00')
const ORGANIZATION_ID = 'org-coreward'

function isoDateDaysAgo(daysAgo: number): string {
  return formatISO(subDays(FIXED_NOW, daysAgo), { representation: 'date' })
}

function buildDonation(params: {
  daysAgo: number
  direction: DonationRecord['direction']
  amountBrl: number
  quantity: number
  category?: string
  id?: string
}): DonationRecord {
  const { daysAgo, direction, amountBrl, quantity, category = 'cestas', id } = params
  const happenedOn = isoDateDaysAgo(daysAgo)
  return {
    id: id ?? `donation-${direction}-${daysAgo}-${amountBrl}-${quantity}`,
    organizationId: ORGANIZATION_ID,
    direction,
    category,
    quantity,
    amountBrl,
    unit: 'un',
    happenedOn,
    updatedAt: happenedOn,
  }
}

function buildAttendance(params: {
  daysAgo: number
  beneficiaryCount: number
  id?: string
}): AttendanceRecord {
  const { daysAgo, beneficiaryCount, id } = params
  const attendedOn = isoDateDaysAgo(daysAgo)
  return {
    id: id ?? `attendance-${daysAgo}-${beneficiaryCount}`,
    organizationId: ORGANIZATION_ID,
    serviceType: 'atendimento',
    beneficiaryCount,
    attendedOn,
    updatedAt: attendedOn,
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(FIXED_NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('runAie confidence gating', () => {
  it('mantem donation_drop com confianca alta', () => {
    const donations = Array.from({ length: 28 }, (_, index) =>
      buildDonation({
        daysAgo: 34 - index,
        direction: 'entry',
        amountBrl: 2,
        quantity: 1,
      }),
    )

    const alert = runAie(ORGANIZATION_ID, [], donations).find((item) => item.ruleKey === 'donation_drop')

    expect(alert).toBeDefined()
    expect((alert?.evidence as Record<string, unknown>).confidenceScore).toBeGreaterThanOrEqual(0.55)
  })

  it('bloqueia donation_drop quando confianca fica abaixo do piso', () => {
    const donations = Array.from({ length: 28 }, (_, index) =>
      buildDonation({
        daysAgo: 34 - index,
        direction: 'entry',
        amountBrl: 0.35,
        quantity: 0.17,
      }),
    )

    const alert = runAie(ORGANIZATION_ID, [], donations).find((item) => item.ruleKey === 'donation_drop')
    expect(alert).toBeUndefined()
  })

  it('mantem attendance_surge com confianca alta', () => {
    const baselineAttendances = Array.from({ length: 28 }, (_, index) =>
      buildAttendance({ daysAgo: 34 - index, beneficiaryCount: 10 }),
    )
    const currentAttendances = Array.from({ length: 7 }, (_, index) =>
      buildAttendance({ daysAgo: 6 - index, beneficiaryCount: 20 }),
    )

    const alert = runAie(ORGANIZATION_ID, [...baselineAttendances, ...currentAttendances], []).find(
      (item) => item.ruleKey === 'attendance_surge',
    )

    expect(alert).toBeDefined()
    expect((alert?.evidence as Record<string, unknown>).confidenceScore).toBeGreaterThanOrEqual(0.55)
  })

  it('bloqueia attendance_surge quando confianca fica abaixo do piso', () => {
    const baselineAttendances = Array.from({ length: 28 }, (_, index) =>
      buildAttendance({ daysAgo: 34 - index, beneficiaryCount: 0.35 }),
    )
    const currentAttendances = Array.from({ length: 7 }, (_, index) =>
      buildAttendance({ daysAgo: 6 - index, beneficiaryCount: 1 }),
    )

    const alert = runAie(ORGANIZATION_ID, [...baselineAttendances, ...currentAttendances], []).find(
      (item) => item.ruleKey === 'attendance_surge',
    )

    expect(alert).toBeUndefined()
  })

  it('mantem donation_imbalance com confianca rastreavel', () => {
    const donations = [
      ...Array.from({ length: 2 }, (_, index) =>
        buildDonation({
          daysAgo: 6 - index,
          direction: 'entry',
          amountBrl: 5,
          quantity: 1,
          category: 'cestas',
        }),
      ),
      ...Array.from({ length: 4 }, (_, index) =>
        buildDonation({
          daysAgo: 6 - index,
          direction: 'exit',
          amountBrl: 120,
          quantity: 24,
          category: 'cestas',
        }),
      ),
    ]

    const alert = runAie(ORGANIZATION_ID, [], donations).find((item) => item.ruleKey === 'donation_imbalance')

    expect(alert).toBeDefined()
    expect((alert?.evidence as Record<string, unknown>).confidenceScore).toBeGreaterThanOrEqual(0.6)
  })

  it('bloqueia donation_trend_decline com pouca confianca', () => {
    const donations = Array.from({ length: 6 }, (_, index) =>
      buildDonation({
        daysAgo: 41 - index,
        direction: 'entry',
        amountBrl: 6 - index,
        quantity: 6 - index,
      }),
    )

    const alert = runAie(ORGANIZATION_ID, [], donations).find((item) => item.ruleKey === 'donation_trend_decline')
    expect(alert).toBeUndefined()
  })
})

