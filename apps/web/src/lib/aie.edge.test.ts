import { addDays, formatISO, subDays } from 'date-fns'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttendanceRecord, DonationRecord } from '../types/domain'
import { runAie } from './aie'

const FIXED_NOW = new Date('2026-04-07T12:00:00-03:00')
const ORGANIZATION_ID = 'org-coreward'

function isoDateDaysAgo(daysAgo: number): string {
  return formatISO(subDays(FIXED_NOW, daysAgo), { representation: 'date' })
}

function isoDateDaysFromNow(daysFromNow: number): string {
  return formatISO(addDays(FIXED_NOW, daysFromNow), { representation: 'date' })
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

function buildAttendance(params: {
  daysAgo: number
  beneficiaryCount: number
  serviceType?: string
  id?: string
}): AttendanceRecord {
  const { daysAgo, beneficiaryCount, serviceType = 'atendimento', id = `attendance-${daysAgo}-${beneficiaryCount}` } =
    params
  const attendedOn = isoDateDaysAgo(daysAgo)
  return {
    id,
    organizationId: ORGANIZATION_ID,
    serviceType,
    beneficiaryCount,
    attendedOn,
    updatedAt: attendedOn,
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

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(FIXED_NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('runAie edge cases', () => {
  it('ignora dados invalidos e parciais sem quebrar a leitura', () => {
    const cleanDonations = buildDonationBlock({
      startDaysAgo: 34,
      length: 28,
      direction: 'entry',
      amountBrl: 10,
      quantity: 5,
    })
    const dirtyDonations = [
      ...cleanDonations,
      {
        ...buildDonation({
          daysAgo: 2,
          direction: 'entry',
          amountBrl: 10,
          quantity: 5,
          id: 'partial-valid-date',
        }),
        amountBrl: undefined,
        quantity: undefined,
      } as unknown as DonationRecord,
      {
        ...buildDonation({
          daysAgo: 1,
          direction: 'entry',
          amountBrl: 999,
          quantity: 999,
          id: 'invalid-date',
        }),
        happenedOn: 'not-a-date',
      } as unknown as DonationRecord,
    ]
    const cleanAttendances: AttendanceRecord[] = []
    const dirtyAttendances = [
      {
        ...buildAttendance({
          daysAgo: 3,
          beneficiaryCount: 12,
          id: 'partial-attendance',
        }),
        beneficiaryCount: undefined,
      } as unknown as AttendanceRecord,
      {
        ...buildAttendance({
          daysAgo: 1,
          beneficiaryCount: 50,
          id: 'invalid-attendance-date',
        }),
        attendedOn: 'not-a-date',
      } as unknown as AttendanceRecord,
    ]

    const cleanAlerts = runAie(ORGANIZATION_ID, cleanAttendances, cleanDonations)
    const dirtyAlerts = runAie(ORGANIZATION_ID, dirtyAttendances, dirtyDonations)

    expect(dirtyAlerts).toEqual(cleanAlerts)
  })

  it('trata valores negativos como zero', () => {
    const cleanDonations = buildDonationBlock({
      startDaysAgo: 34,
      length: 28,
      direction: 'entry',
      amountBrl: 10,
      quantity: 5,
    })
    const dirtyDonations = [
      ...cleanDonations,
      {
        ...buildDonation({
          daysAgo: 2,
          direction: 'entry',
          amountBrl: 10,
          quantity: 5,
          id: 'negative-current',
        }),
        amountBrl: -250,
        quantity: -18,
      } as unknown as DonationRecord,
    ]
    const cleanAttendances: AttendanceRecord[] = []
    const dirtyAttendances = [
      {
        ...buildAttendance({
          daysAgo: 2,
          beneficiaryCount: 1,
          id: 'negative-attendance',
        }),
        beneficiaryCount: -120,
      } as unknown as AttendanceRecord,
    ]

    const cleanAlerts = runAie(ORGANIZATION_ID, cleanAttendances, cleanDonations)
    const dirtyAlerts = runAie(ORGANIZATION_ID, dirtyAttendances, dirtyDonations)

    expect(dirtyAlerts).toEqual(cleanAlerts)
  })

  it('ignora eventos fora da janela atual e do baseline', () => {
    const cleanDonations = buildDonationBlock({
      startDaysAgo: 34,
      length: 28,
      direction: 'entry',
      amountBrl: 10,
      quantity: 5,
    })
    const dirtyDonations = [
      ...cleanDonations,
      buildDonation({
        daysAgo: 60,
        direction: 'entry',
        amountBrl: 9999,
        quantity: 9999,
        id: 'old-noise',
      }),
      {
        ...buildDonation({
          daysAgo: 1,
          direction: 'entry',
          amountBrl: 9999,
          quantity: 9999,
          id: 'future-noise',
        }),
        happenedOn: isoDateDaysFromNow(2),
      } as unknown as DonationRecord,
    ]
    const cleanAttendances: AttendanceRecord[] = []
    const dirtyAttendances = [
      buildAttendance({
        daysAgo: 60,
        beneficiaryCount: 999,
        id: 'old-attendance',
      }),
      {
        ...buildAttendance({
          daysAgo: 1,
          beneficiaryCount: 999,
          id: 'future-attendance',
        }),
        attendedOn: isoDateDaysFromNow(2),
      } as unknown as AttendanceRecord,
    ]

    const cleanAlerts = runAie(ORGANIZATION_ID, cleanAttendances, cleanDonations)
    const dirtyAlerts = runAie(ORGANIZATION_ID, dirtyAttendances, dirtyDonations)

    expect(dirtyAlerts).toEqual(cleanAlerts)
  })

  it('nao emite alertas quando o baseline e insuficiente', () => {
    const donations = [
      buildDonation({
        daysAgo: 34,
        direction: 'entry',
        amountBrl: 60,
        quantity: 30,
        id: 'single-baseline-donation',
      }),
      buildDonation({
        daysAgo: 2,
        direction: 'entry',
        amountBrl: 0,
        quantity: 0,
        id: 'single-current-donation',
      }),
    ]
    const attendances = [
      buildAttendance({
        daysAgo: 34,
        beneficiaryCount: 40,
        id: 'single-baseline-attendance',
      }),
      buildAttendance({
        daysAgo: 2,
        beneficiaryCount: 0,
        id: 'single-current-attendance',
      }),
    ]

    expect(runAie(ORGANIZATION_ID, attendances, donations)).toEqual([])
  })

  it('processa categoria desconhecida em saidas sem filtrar por whitelist', () => {
    const unknownCategory = '  kits-especiais  '
    const donations = [
      buildDonation({
        daysAgo: 6,
        direction: 'exit',
        amountBrl: 120,
        quantity: 24,
        category: unknownCategory,
        id: 'unknown-exit-1',
      }),
      buildDonation({
        daysAgo: 5,
        direction: 'exit',
        amountBrl: 120,
        quantity: 24,
        category: unknownCategory,
        id: 'unknown-exit-2',
      }),
      buildDonation({
        daysAgo: 4,
        direction: 'exit',
        amountBrl: 120,
        quantity: 24,
        category: unknownCategory,
        id: 'unknown-exit-3',
      }),
    ]

    const alerts = runAie(ORGANIZATION_ID, [], donations)
    const imbalance = alerts.find((item) => item.ruleKey === 'donation_imbalance')
    const stockRisk = alerts.find((item) => item.ruleKey === 'stock_risk')

    expect(imbalance).toMatchObject({
      ruleKey: 'donation_imbalance',
      severity: 'critical',
      evidence: expect.objectContaining({
        category: 'kits-especiais',
      }),
    })
    expect(stockRisk).toMatchObject({
      ruleKey: 'stock_risk',
      severity: 'critical',
      evidence: expect.objectContaining({
        category: 'kits-especiais',
      }),
    })
  })

  it('nao emite alertas de tendencia quando ha menos de seis dias ativos', () => {
    const donations = Array.from({ length: 5 }, (_, index) =>
      buildDonation({
        daysAgo: 4 - index,
        direction: 'entry',
        amountBrl: 25 + index,
        quantity: 10 + index,
        id: `trend-donation-${index}`,
      }),
    )
    const attendances = Array.from({ length: 5 }, (_, index) =>
      buildAttendance({
        daysAgo: 4 - index,
        beneficiaryCount: 15 + index,
        id: `trend-attendance-${index}`,
      }),
    )

    expect(runAie(ORGANIZATION_ID, attendances, donations)).toEqual([])
  })
})
