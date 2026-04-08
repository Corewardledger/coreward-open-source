import { formatISO, subDays } from 'date-fns'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DonationRecord } from '../types/domain'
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
  const {
    daysAgo,
    direction,
    amountBrl,
    quantity,
    category = 'cestas',
    id = `donation-${direction}-${category}-${daysAgo}-${amountBrl}-${quantity}`,
  } = params
  const happenedOn = isoDateDaysAgo(daysAgo)

  return {
    id,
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

function buildRankingDonations(): DonationRecord[] {
  return Array.from({ length: 35 }, (_, index) => {
    const daysAgo = 41 - index
    return buildDonation({
      daysAgo,
      direction: 'entry',
      amountBrl: 70 - index,
      quantity: 35 - index,
      id: `ranking-entry-${daysAgo}`,
    })
  })
}

function buildTiedImbalanceDonations(category: string): DonationRecord[] {
  return [
    buildDonation({
      daysAgo: 6,
      direction: 'entry',
      amountBrl: 5,
      quantity: 1,
      category,
      id: `${category}-entry-1`,
    }),
    buildDonation({
      daysAgo: 5,
      direction: 'entry',
      amountBrl: 5,
      quantity: 1,
      category,
      id: `${category}-entry-2`,
    }),
    buildDonation({
      daysAgo: 4,
      direction: 'exit',
      amountBrl: 45,
      quantity: 6,
      category,
      id: `${category}-exit-1`,
    }),
    buildDonation({
      daysAgo: 3,
      direction: 'exit',
      amountBrl: 45,
      quantity: 6,
      category,
      id: `${category}-exit-2`,
    }),
  ]
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(FIXED_NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('runAie ranking', () => {
  it('produz a mesma saida para o mesmo input', () => {
    const donations = buildRankingDonations()

    const firstRun = runAie(ORGANIZATION_ID, [], donations)
    const secondRun = runAie(ORGANIZATION_ID, [], donations)

    expect(firstRun).toEqual(secondRun)
    expect(firstRun.map((alert) => alert.id)).toEqual(secondRun.map((alert) => alert.id))
  })

  it('ordena por prioridade atual com base no rank calculado', () => {
    const alerts = runAie(ORGANIZATION_ID, [], buildRankingDonations())

    expect(alerts.map((alert) => alert.ruleKey)).toEqual([
      'donation_drop',
      'donation_trend_decline',
    ])
    expect(alerts[0]).toMatchObject({
      ruleKey: 'donation_drop',
      severity: 'critical',
      evidence: expect.objectContaining({
        measuredAt: '2026-04-07',
      }),
    })
    expect(alerts[1]).toMatchObject({
      ruleKey: 'donation_trend_decline',
      evidence: expect.objectContaining({
        measuredAt: '2026-04-07',
      }),
    })
  })

  it('preserva a ordem de alertas empatados', () => {
    const alphaThenBeta = runAie(ORGANIZATION_ID, [], [
      ...buildTiedImbalanceDonations('alpha'),
      ...buildTiedImbalanceDonations('beta'),
    ])
    const betaThenAlpha = runAie(ORGANIZATION_ID, [], [
      ...buildTiedImbalanceDonations('beta'),
      ...buildTiedImbalanceDonations('alpha'),
    ])

    expect(alphaThenBeta.map((alert) => alert.ruleKey)).toEqual([
      'donation_imbalance',
      'donation_imbalance',
    ])
    expect(betaThenAlpha.map((alert) => alert.ruleKey)).toEqual([
      'donation_imbalance',
      'donation_imbalance',
    ])
    expect(
      alphaThenBeta.map((alert) => (alert.evidence as Record<string, unknown>).category),
    ).toEqual(['alpha', 'beta'])
    expect(
      betaThenAlpha.map((alert) => (alert.evidence as Record<string, unknown>).category),
    ).toEqual(['beta', 'alpha'])
  })
})
