import { endOfDay, formatISO, isWithinInterval, parseISO, startOfDay, subDays } from 'date-fns'
import type { AieAlert, AttendanceRecord, DonationRecord } from '../types/domain'

type RuleKey =
  | 'donation_drop'
  | 'attendance_surge'
  | 'donation_imbalance'
  | 'stock_risk'
  | 'donation_trend_decline'
  | 'attendance_trend_growth'

interface DateRange {
  start: Date
  end: Date
}

interface DonationSummary {
  amount: number
  quantity: number
  events: number
}

interface AttendanceSummary {
  beneficiaries: number
  events: number
}

const EMPTY_CATEGORY = 'outros'

const AIE_CONFIG = {
  windows: {
    currentDays: 7,
    baselineCandidates: [28, 56, 84],
    categoryDays: 21,
    trendDays: 42,
  },
  thresholds: {
    donationDropHigh: 0.3,
    donationDropCritical: 0.5,
    attendanceSurgeHigh: 0.35,
    attendanceSurgeCritical: 0.6,
    categoryImbalanceHighRatio: 1.25,
    categoryImbalanceCriticalRatio: 1.6,
    stockRiskPressureHigh: 0.35,
    stockRiskPressureCritical: 0.55,
    trendDonationDeclineSlopeHigh: -0.04,
    trendAttendanceGrowthSlopeHigh: 0.04,
  },
  quality: {
    minConfidenceByRule: {
      donation_drop: 0.55,
      attendance_surge: 0.55,
      donation_imbalance: 0.6,
      stock_risk: 0.65,
      donation_trend_decline: 0.5,
      attendance_trend_growth: 0.5,
    },
    eventCountScaleByRule: {
      donation_drop: 2,
      attendance_surge: 2,
      donation_imbalance: 1,
      stock_risk: 1,
      donation_trend_decline: 1.5,
      attendance_trend_growth: 1.5,
    },
  },
  minimums: {
    minEventsGeneral: 2,
    minEventsCategory: 2,
    minTrendActiveDays: 6,
    donationBaselineAmount: 40,
    donationBaselineQuantity: 20,
    attendanceBaseline: 20,
    categoryFlowAmount: 80,
    categoryFlowQuantity: 20,
    categoryDeficitAmount: 40,
    categoryDeficitQuantity: 12,
    stockDeficitAmountHigh: 120,
    stockDeficitQuantityHigh: 20,
    stockDeficitAmountCritical: 250,
    stockDeficitQuantityCritical: 45,
  },
  volatility: {
    floor: 0.15,
    ceiling: 2.5,
  },
} as const

function nowIso(): string {
  return new Date().toISOString()
}

function clamp(value: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, value))
}

function nonNegative(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0
  return value
}

function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function mean(values: number[]): number {
  let sum = 0
  let count = 0
  for (const item of values) {
    if (!Number.isFinite(item)) continue
    sum += item
    count += 1
  }
  if (count === 0) return 0
  return sum / count
}

function stdDev(values: number[]): number {
  if (values.length < 2) return 0
  const m = mean(values)
  const variance = mean(values.map((item) => (item - m) ** 2))
  return Math.sqrt(variance)
}

function linearRegressionSlope(series: number[]): number {
  const n = series.length
  if (n < 2) return 0

  let sumX = 0
  let sumY = 0
  let sumXY = 0
  let sumXX = 0
  for (let i = 0; i < n; i += 1) {
    sumX += i
    sumY += series[i]
    sumXY += i * series[i]
    sumXX += i * i
  }
  const denominator = n * sumXX - sumX * sumX
  if (denominator === 0) return 0
  return (n * sumXY - sumX * sumY) / denominator
}

function safeDivide(numerator: number, denominator: number, fallback = 0): number {
  if (!Number.isFinite(numerator)) return fallback
  if (!Number.isFinite(denominator) || denominator <= 0) return fallback
  const result = numerator / denominator
  return Number.isFinite(result) ? result : fallback
}

function normalizeCategory(value?: string | null): string {
  const normalized = value?.trim()
  return normalized ? normalized : EMPTY_CATEGORY
}

function parseIsoDatePrefix(value: string): { year: number; monthIndex: number; day: number } | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/)
  if (!match) return null

  const year = Number(match[1])
  const monthIndex = Number(match[2]) - 1
  const day = Number(match[3])
  const parsed = new Date(year, monthIndex, day, 12, 0, 0, 0)
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== monthIndex ||
    parsed.getDate() !== day
  ) {
    return null
  }

  return { year, monthIndex, day }
}

function safeParseIso(value: string): Date | null {
  const normalized = value.trim()
  if (!normalized) return null

  const datePrefix = parseIsoDatePrefix(normalized)
  if (datePrefix) {
    return new Date(datePrefix.year, datePrefix.monthIndex, datePrefix.day, 12, 0, 0, 0)
  }

  const parsed = parseISO(normalized)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed
}

function stableSerialize(value: unknown): string {
  if (value === undefined) return 'null'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`
  }
  const sortedEntries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  )
  return `{${sortedEntries
    .map(([key, nestedValue]) => `${JSON.stringify(key)}:${stableSerialize(nestedValue)}`)
    .join(',')}}`
}

function hash32(input: string, seed: number): number {
  let hash = seed >>> 0
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function deterministicUuid(signature: string): string {
  const h1 = hash32(signature, 0x811c9dc5).toString(16).padStart(8, '0')
  const h2 = hash32(signature, 0x01000193).toString(16).padStart(8, '0')
  const h3 = hash32(signature, 0x9e3779b9).toString(16).padStart(8, '0')
  const h4 = hash32(signature, 0x85ebca6b).toString(16).padStart(8, '0')
  const raw = `${h1}${h2}${h3}${h4}`
  const part3 = `4${raw.slice(13, 16)}`
  const variant = ((parseInt(raw[16], 16) & 0x3) | 0x8).toString(16)
  const part4 = `${variant}${raw.slice(17, 20)}`
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${part3}-${part4}-${raw.slice(20, 32)}`
}

function makeTrailingRange(anchorDay: Date, days: number, endOffsetDays = 0): DateRange {
  const endDay = subDays(anchorDay, endOffsetDays)
  return {
    start: startOfDay(subDays(endDay, days - 1)),
    end: endOfDay(endDay),
  }
}

function weeklyEquivalent(total: number, sourceDays: number): number {
  return total * safeDivide(AIE_CONFIG.windows.currentDays, sourceDays)
}

function chooseAdaptiveBaselineDays(anchorDay: Date, eventDates: Date[], minimumEvents: number): number {
  for (const candidate of AIE_CONFIG.windows.baselineCandidates) {
    const baselineRange = makeTrailingRange(anchorDay, candidate, AIE_CONFIG.windows.currentDays)
    const count = eventDates.filter((eventDate) => isWithinInterval(eventDate, baselineRange)).length
    if (count >= minimumEvents) return candidate
  }
  return AIE_CONFIG.windows.baselineCandidates[AIE_CONFIG.windows.baselineCandidates.length - 1]
}

function summarizeDonations(
  donations: DonationRecord[],
  range: DateRange,
  direction?: 'entry' | 'exit',
  category?: string,
): DonationSummary {
  const normalizedCategory = category ? normalizeCategory(category) : null
  let amount = 0
  let quantity = 0
  let events = 0
  for (const item of donations) {
    if (direction && item.direction !== direction) continue
    if (normalizedCategory && normalizeCategory(item.category) !== normalizedCategory) continue
    const happenedOn = safeParseIso(item.happenedOn)
    if (!happenedOn || !isWithinInterval(happenedOn, range)) continue
    amount += nonNegative(item.amountBrl)
    quantity += nonNegative(item.quantity)
    events += 1
  }
  return { amount, quantity, events }
}

function summarizeAttendances(attendances: AttendanceRecord[], range: DateRange): AttendanceSummary {
  let beneficiaries = 0
  let events = 0
  for (const item of attendances) {
    const attendedOn = safeParseIso(item.attendedOn)
    if (!attendedOn || !isWithinInterval(attendedOn, range)) continue
    beneficiaries += nonNegative(item.beneficiaryCount)
    events += 1
  }
  return { beneficiaries, events }
}

function summarizeByCategory(
  donations: DonationRecord[],
  range: DateRange,
): Record<string, { entry: DonationSummary; exit: DonationSummary }> {
  const map = new Map<string, { entry: DonationSummary; exit: DonationSummary }>()
  for (const donation of donations) {
    const happenedOn = safeParseIso(donation.happenedOn)
    if (!happenedOn || !isWithinInterval(happenedOn, range)) continue
    const key = normalizeCategory(donation.category)
    const current = map.get(key) ?? {
      entry: { amount: 0, quantity: 0, events: 0 },
      exit: { amount: 0, quantity: 0, events: 0 },
    }
    const bucket = donation.direction === 'entry' ? current.entry : current.exit
    bucket.amount += nonNegative(donation.amountBrl)
    bucket.quantity += nonNegative(donation.quantity)
    bucket.events += 1
    map.set(key, current)
  }

  const result: Record<string, { entry: DonationSummary; exit: DonationSummary }> = {}
  for (const [key, value] of map.entries()) result[key] = value
  return result
}

function buildDailySeries(range: DateRange, events: Array<{ date: Date; value: number }>): number[] {
  const map = new Map<string, number>()
  for (const event of events) {
    const key = formatISO(startOfDay(event.date), { representation: 'date' })
    map.set(key, (map.get(key) ?? 0) + nonNegative(event.value))
  }

  const series: number[] = []
  let cursor = startOfDay(range.start)
  const endDay = startOfDay(range.end)
  while (cursor.getTime() <= endDay.getTime()) {
    const key = formatISO(cursor, { representation: 'date' })
    series.push(map.get(key) ?? 0)
    cursor = new Date(cursor.getTime())
    cursor.setDate(cursor.getDate() + 1)
  }
  return series
}

function computeStabilityScore(series: number[]): number {
  const m = mean(series)
  if (m <= 0) return 0.4
  const cv = safeDivide(stdDev(series), m)
  const normalized =
    1 -
    clamp(
      safeDivide(
        cv - AIE_CONFIG.volatility.floor,
        AIE_CONFIG.volatility.ceiling - AIE_CONFIG.volatility.floor,
      ),
      0,
      1,
    )
  return clamp(normalized, 0.4, 1)
}

function computeConfidence(params: {
  volumeConfidence: number
  eventCount: number
  minimumEvents: number
  stabilityScore: number
  eventCountScale?: number
}): number {
  const minimumEvents = Math.max(1, params.minimumEvents)
  const eventCountScale = Math.max(1, params.eventCountScale ?? 2)
  const eventConfidence = clamp(safeDivide(params.eventCount, minimumEvents * eventCountScale), 0, 1)
  return clamp(params.volumeConfidence * eventConfidence * params.stabilityScore, 0, 1)
}

function getConfidenceFloor(ruleKey: RuleKey): number {
  return AIE_CONFIG.quality.minConfidenceByRule[ruleKey]
}

function computeConfidenceScale(ruleKey: RuleKey): number {
  return AIE_CONFIG.quality.eventCountScaleByRule[ruleKey]
}

function shouldEmitAlert(ruleKey: RuleKey, confidence: number): boolean {
  return confidence >= getConfidenceFloor(ruleKey)
}

function pushAlertIfConfident(
  alerts: Array<AieAlert & { _rank: number }>,
  ruleKey: RuleKey,
  confidence: number,
  rank: number,
  buildAlert: () => AieAlert,
): void {
  if (!shouldEmitAlert(ruleKey, confidence)) return
  alerts.push({ ...buildAlert(), _rank: rank })
}

function impactFromRatio(value: number, high: number, critical: number): number {
  if (value <= 0) return 0
  if (value >= critical) return 1
  if (value <= high) return clamp(safeDivide(value, high), 0, 1) * 0.7
  return 0.7 + 0.3 * clamp(safeDivide(value - high, critical - high), 0, 1)
}

function makeAlert(
  organizationId: string,
  ruleKey: RuleKey,
  title: string,
  description: string,
  severity: AieAlert['severity'],
  evidence: Record<string, unknown>,
  identityEvidence: Record<string, unknown> = evidence,
): AieAlert {
  const signature = `${organizationId}:${ruleKey}:${stableSerialize(identityEvidence)}`
  return {
    id: deterministicUuid(signature),
    organizationId,
    ruleKey,
    title,
    description,
    severity,
    evidence,
    createdAt: nowIso(),
  }
}

export function runAie(
  organizationId: string,
  attendances: AttendanceRecord[],
  donations: DonationRecord[],
): AieAlert[] {
  const alerts: Array<AieAlert & { _rank: number }> = []
  const today = startOfDay(new Date())
  const measuredAt = formatISO(today, { representation: 'date' })
  const currentRange = makeTrailingRange(today, AIE_CONFIG.windows.currentDays)

  const entryDates = donations
    .filter((item) => item.direction === 'entry')
    .map((item) => safeParseIso(item.happenedOn))
    .filter((item): item is Date => Boolean(item))

  const donationBaselineDays = chooseAdaptiveBaselineDays(
    today,
    entryDates,
    AIE_CONFIG.minimums.minEventsGeneral,
  )
  const donationBaselineRange = makeTrailingRange(today, donationBaselineDays, AIE_CONFIG.windows.currentDays)
  const currentEntries = summarizeDonations(donations, currentRange, 'entry')
  const baselineEntries = summarizeDonations(donations, donationBaselineRange, 'entry')

  if (baselineEntries.events >= AIE_CONFIG.minimums.minEventsGeneral) {
    const expectedAmount = weeklyEquivalent(baselineEntries.amount, donationBaselineDays)
    const expectedQuantity = weeklyEquivalent(baselineEntries.quantity, donationBaselineDays)
    const ratios: number[] = []
    if (expectedAmount > 0) ratios.push(currentEntries.amount / expectedAmount)
    if (expectedQuantity > 0) ratios.push(currentEntries.quantity / expectedQuantity)

    if (ratios.length > 0) {
      const rawDelta = mean(ratios) - 1
      const dailyAmountSeries = buildDailySeries(
        donationBaselineRange,
        donations
          .filter((item) => item.direction === 'entry')
          .map((item) => ({ date: safeParseIso(item.happenedOn), value: item.amountBrl }))
          .filter((item): item is { date: Date; value: number } => Boolean(item.date)),
      )
      const dailyQuantitySeries = buildDailySeries(
        donationBaselineRange,
        donations
          .filter((item) => item.direction === 'entry')
          .map((item) => ({ date: safeParseIso(item.happenedOn), value: item.quantity }))
          .filter((item): item is { date: Date; value: number } => Boolean(item.date)),
      )
      const series = dailyAmountSeries.map((value, index) => {
        const amountNorm =
          expectedAmount > 0
            ? safeDivide(value, Math.max(1, safeDivide(expectedAmount, AIE_CONFIG.windows.currentDays)))
            : 0
        const quantityNorm =
          expectedQuantity > 0
            ? safeDivide(
                dailyQuantitySeries[index] ?? 0,
                Math.max(1, safeDivide(expectedQuantity, AIE_CONFIG.windows.currentDays)),
              )
            : 0
        const parts = [expectedAmount > 0 ? amountNorm : null, expectedQuantity > 0 ? quantityNorm : null].filter(
          (item): item is number => item !== null,
        )
        return parts.length === 0 ? 0 : mean(parts)
      })

      const volumeConfidence = Math.max(
        expectedAmount > 0 ? clamp(baselineEntries.amount / AIE_CONFIG.minimums.donationBaselineAmount, 0, 1) : 0,
        expectedQuantity > 0 ? clamp(baselineEntries.quantity / AIE_CONFIG.minimums.donationBaselineQuantity, 0, 1) : 0,
      )
      const confidence = computeConfidence({
        volumeConfidence,
        eventCount: baselineEntries.events,
        minimumEvents: AIE_CONFIG.minimums.minEventsGeneral,
        stabilityScore: computeStabilityScore(series),
      })
      const adjustedDrop = Math.max(0, -rawDelta * confidence)
      if (adjustedDrop >= AIE_CONFIG.thresholds.donationDropHigh) {
        const impact = impactFromRatio(
          adjustedDrop,
          AIE_CONFIG.thresholds.donationDropHigh,
          AIE_CONFIG.thresholds.donationDropCritical,
        )
        const severity = adjustedDrop >= AIE_CONFIG.thresholds.donationDropCritical ? 'critical' : 'high'
        pushAlertIfConfident(
          alerts,
          'donation_drop',
          confidence,
          severity === 'critical' ? 1 + impact : 0.75 + impact,
          () =>
            makeAlert(
              organizationId,
              'donation_drop',
              'Queda nas doações',
              'As entradas recentes ficaram abaixo do esperado no histórico adaptativo.',
              severity,
              {
                measuredAt,
                currentDays: AIE_CONFIG.windows.currentDays,
                baselineDays: donationBaselineDays,
                currentEntryAmount: round(currentEntries.amount),
                currentEntryQuantity: round(currentEntries.quantity),
                expectedEntryAmount: round(expectedAmount),
                expectedEntryQuantity: round(expectedQuantity),
                adjustedDrop: round(adjustedDrop, 4),
                confidenceScore: round(confidence, 3),
                impactScore: round(impact, 3),
                recommendedAction:
                  'Revisar captação recente e conferir atrasos de registro de entradas.',
              },
              {
                currentEntryAmount: round(currentEntries.amount),
                currentEntryQuantity: round(currentEntries.quantity),
                adjustedDrop: round(adjustedDrop, 2),
              },
            ),
        )
      }
    }
  }

  const attendanceDates = attendances
    .map((item) => safeParseIso(item.attendedOn))
    .filter((item): item is Date => Boolean(item))
  const attendanceBaselineDays = chooseAdaptiveBaselineDays(
    today,
    attendanceDates,
    AIE_CONFIG.minimums.minEventsGeneral,
  )
  const attendanceBaselineRange = makeTrailingRange(today, attendanceBaselineDays, AIE_CONFIG.windows.currentDays)
  const currentAttendance = summarizeAttendances(attendances, currentRange)
  const baselineAttendance = summarizeAttendances(attendances, attendanceBaselineRange)

  if (baselineAttendance.events >= AIE_CONFIG.minimums.minEventsGeneral) {
    const expectedAttendance = weeklyEquivalent(baselineAttendance.beneficiaries, attendanceBaselineDays)
    if (expectedAttendance > 0) {
      const rawDelta = currentAttendance.beneficiaries / expectedAttendance - 1
      const attendanceSeries = buildDailySeries(
        attendanceBaselineRange,
        attendances
          .map((item) => ({ date: safeParseIso(item.attendedOn), value: item.beneficiaryCount }))
          .filter((item): item is { date: Date; value: number } => Boolean(item.date)),
      )
      const confidence = computeConfidence({
        volumeConfidence: clamp(baselineAttendance.beneficiaries / AIE_CONFIG.minimums.attendanceBaseline, 0, 1),
        eventCount: baselineAttendance.events,
        minimumEvents: AIE_CONFIG.minimums.minEventsGeneral,
        stabilityScore: computeStabilityScore(attendanceSeries),
      })
      const adjustedSurge = Math.max(0, rawDelta * confidence)
      if (adjustedSurge >= AIE_CONFIG.thresholds.attendanceSurgeHigh) {
        const impact = impactFromRatio(
          adjustedSurge,
          AIE_CONFIG.thresholds.attendanceSurgeHigh,
          AIE_CONFIG.thresholds.attendanceSurgeCritical,
        )
        const severity = adjustedSurge >= AIE_CONFIG.thresholds.attendanceSurgeCritical ? 'critical' : 'high'
        pushAlertIfConfident(
          alerts,
          'attendance_surge',
          confidence,
          severity === 'critical' ? 1 + impact : 0.75 + impact,
          () =>
            makeAlert(
              organizationId,
              'attendance_surge',
              'Aumento de atendimentos',
              'A demanda de atendimentos subiu acima do esperado no histórico recente.',
              severity,
              {
                measuredAt,
                currentDays: AIE_CONFIG.windows.currentDays,
                baselineDays: attendanceBaselineDays,
                currentBeneficiaries: round(currentAttendance.beneficiaries),
                expectedBeneficiaries: round(expectedAttendance),
                adjustedSurge: round(adjustedSurge, 4),
                confidenceScore: round(confidence, 3),
                impactScore: round(impact, 3),
                recommendedAction:
                  'Revisar capacidade operacional para os próximos dias e ajustar recursos.',
              },
              {
                currentBeneficiaries: round(currentAttendance.beneficiaries),
                expectedBeneficiaries: round(expectedAttendance),
                adjustedSurge: round(adjustedSurge, 2),
              },
            ),
        )
      }
    }
  }

  const categoryRange = makeTrailingRange(today, AIE_CONFIG.windows.categoryDays)
  const byCategory = summarizeByCategory(donations, categoryRange)

  for (const [category, values] of Object.entries(byCategory)) {
    const entry = values.entry
    const exit = values.exit
    const deficitAmount = Math.max(0, exit.amount - entry.amount)
    const deficitQuantity = Math.max(0, exit.quantity - entry.quantity)
    const missingEntryAmount = entry.amount <= 0 && exit.amount > 0
    const missingEntryQuantity = entry.quantity <= 0 && exit.quantity > 0
    const ratioAmount = entry.amount > 0 ? safeDivide(exit.amount, entry.amount, 1) : missingEntryAmount ? 0 : 1
    const ratioQuantity =
      entry.quantity > 0 ? safeDivide(exit.quantity, entry.quantity, 1) : missingEntryQuantity ? 0 : 1
    const imbalanceRatio = Math.max(ratioAmount, ratioQuantity)
    const hasActivity =
      exit.events >= AIE_CONFIG.minimums.minEventsCategory &&
      (exit.amount >= AIE_CONFIG.minimums.categoryFlowAmount || exit.quantity >= AIE_CONFIG.minimums.categoryFlowQuantity)
    const hasDeficit =
      deficitAmount >= AIE_CONFIG.minimums.categoryDeficitAmount ||
      deficitQuantity >= AIE_CONFIG.minimums.categoryDeficitQuantity

    const severeMissingEntry = missingEntryAmount || missingEntryQuantity
    const categoryConfidence = computeConfidence({
      volumeConfidence: Math.max(
        clamp(exit.amount / AIE_CONFIG.minimums.categoryFlowAmount, 0, 1),
        clamp(exit.quantity / AIE_CONFIG.minimums.categoryFlowQuantity, 0, 1),
      ),
      eventCount: exit.events,
      minimumEvents: AIE_CONFIG.minimums.minEventsCategory,
      stabilityScore: 0.85,
      eventCountScale: computeConfidenceScale('donation_imbalance'),
    })

    if (
      hasActivity &&
      hasDeficit &&
      (imbalanceRatio >= AIE_CONFIG.thresholds.categoryImbalanceHighRatio || severeMissingEntry)
    ) {
      const severity =
        imbalanceRatio >= AIE_CONFIG.thresholds.categoryImbalanceCriticalRatio ||
        severeMissingEntry
          ? 'critical'
          : 'medium'
      const impact = clamp(
        Math.max(
          severeMissingEntry
            ? 1
            : safeDivide(
                ratioAmount - 1,
                AIE_CONFIG.thresholds.categoryImbalanceCriticalRatio - 1,
              ),
          severeMissingEntry
            ? 1
            : safeDivide(
                ratioQuantity - 1,
                AIE_CONFIG.thresholds.categoryImbalanceCriticalRatio - 1,
              ),
          safeDivide(deficitAmount, AIE_CONFIG.minimums.stockDeficitAmountCritical),
          safeDivide(deficitQuantity, AIE_CONFIG.minimums.stockDeficitQuantityCritical),
        ),
          0,
          1,
      )
      const base = severity === 'critical' ? 1 : 0.5
      pushAlertIfConfident(
        alerts,
        'donation_imbalance',
        categoryConfidence,
        base + impact,
        () =>
          makeAlert(
            organizationId,
            'donation_imbalance',
            'Saídas acima das entradas',
            `Na categoria ${category}, as saídas superaram as entradas na janela recente.`,
            severity,
            {
              measuredAt,
              category,
              windowDays: AIE_CONFIG.windows.categoryDays,
              entryAmount: round(entry.amount),
              entryQuantity: round(entry.quantity),
              exitAmount: round(exit.amount),
              exitQuantity: round(exit.quantity),
              deficitAmount: round(deficitAmount),
              deficitQuantity: round(deficitQuantity),
              confidenceScore: round(categoryConfidence, 3),
              impactScore: round(impact, 3),
              recommendedAction:
                'Priorizar reposição da categoria e revisar distribuição de curto prazo.',
            },
            {
              category,
              deficitAmount: round(deficitAmount),
              deficitQuantity: round(deficitQuantity),
              ratioAmount: missingEntryAmount ? 'sem_entrada' : round(ratioAmount, 2),
              ratioQuantity: missingEntryQuantity ? 'sem_entrada' : round(ratioQuantity, 2),
            },
          ),
      )
    }

    const stockPressureAmount = exit.amount > 0 ? deficitAmount / exit.amount : 0
    const stockPressureQuantity = exit.quantity > 0 ? deficitQuantity / exit.quantity : 0
    const stockPressure = Math.max(stockPressureAmount, stockPressureQuantity)
    const severeAbsoluteDeficit =
      deficitAmount >= AIE_CONFIG.minimums.stockDeficitAmountHigh ||
      deficitQuantity >= AIE_CONFIG.minimums.stockDeficitQuantityHigh

    if (hasActivity && severeAbsoluteDeficit && stockPressure >= AIE_CONFIG.thresholds.stockRiskPressureHigh) {
      const severity =
        stockPressure >= AIE_CONFIG.thresholds.stockRiskPressureCritical ||
        deficitAmount >= AIE_CONFIG.minimums.stockDeficitAmountCritical ||
        deficitQuantity >= AIE_CONFIG.minimums.stockDeficitQuantityCritical
          ? 'critical'
          : 'high'
      const impact = clamp(
        Math.max(
          safeDivide(stockPressure, AIE_CONFIG.thresholds.stockRiskPressureCritical),
          safeDivide(deficitAmount, AIE_CONFIG.minimums.stockDeficitAmountCritical),
          safeDivide(deficitQuantity, AIE_CONFIG.minimums.stockDeficitQuantityCritical),
        ),
        0,
        1,
      )
      pushAlertIfConfident(
        alerts,
        'stock_risk',
        categoryConfidence,
        (severity === 'critical' ? 1 : 0.75) + impact,
        () =>
          makeAlert(
            organizationId,
            'stock_risk',
            'Pode faltar item',
            `A categoria ${category} apresenta risco de ruptura no ritmo atual.`,
            severity,
            {
              measuredAt,
              category,
              stockPressure: round(stockPressure, 4),
              deficitAmount: round(deficitAmount),
              deficitQuantity: round(deficitQuantity),
              confidenceScore: round(categoryConfidence, 3),
              impactScore: round(impact, 3),
              recommendedAction:
                'Executar reposição prioritária da categoria e controlar saídas até estabilizar.',
            },
            {
              category,
              stockPressure: round(stockPressure, 2),
              deficitAmount: round(deficitAmount),
              deficitQuantity: round(deficitQuantity),
            },
          ),
      )
    }
  }

  const trendRange = makeTrailingRange(today, AIE_CONFIG.windows.trendDays)
  const donationTrendAmountSeries = buildDailySeries(
    trendRange,
    donations
      .filter((item) => item.direction === 'entry')
      .map((item) => ({ date: safeParseIso(item.happenedOn), value: item.amountBrl }))
      .filter((item): item is { date: Date; value: number } => Boolean(item.date)),
  )
  const donationTrendQuantitySeries = buildDailySeries(
    trendRange,
    donations
      .filter((item) => item.direction === 'entry')
      .map((item) => ({ date: safeParseIso(item.happenedOn), value: item.quantity }))
      .filter((item): item is { date: Date; value: number } => Boolean(item.date)),
  )
  const amountMean = mean(donationTrendAmountSeries)
  const quantityMean = mean(donationTrendQuantitySeries)
  const hasAmountSignal = amountMean > 0
  const hasQuantitySignal = quantityMean > 0
  const donationTrendSeries = donationTrendAmountSeries.map((value, index) => {
    const parts: number[] = []
    if (hasAmountSignal) parts.push(safeDivide(value, amountMean))
    if (hasQuantitySignal) parts.push(safeDivide(donationTrendQuantitySeries[index] ?? 0, quantityMean))
    return parts.length === 0 ? 0 : mean(parts)
  })
  const activeDonationTrendDays = donationTrendSeries.filter((value) => value > 0).length
  if (activeDonationTrendDays >= AIE_CONFIG.minimums.minTrendActiveDays) {
    const slope = linearRegressionSlope(donationTrendSeries)
    if (slope <= AIE_CONFIG.thresholds.trendDonationDeclineSlopeHigh) {
      const impact = clamp(
        safeDivide(
          Math.abs(slope),
          Math.abs(AIE_CONFIG.thresholds.trendDonationDeclineSlopeHigh * 2),
        ),
        0,
        1,
      )
      const confidence = computeConfidence({
        volumeConfidence: clamp(mean(donationTrendSeries), 0, 1),
        eventCount: activeDonationTrendDays,
        minimumEvents: AIE_CONFIG.minimums.minTrendActiveDays,
        stabilityScore: computeStabilityScore(donationTrendSeries),
        eventCountScale: computeConfidenceScale('donation_trend_decline'),
      })
      pushAlertIfConfident(
        alerts,
        'donation_trend_decline',
        confidence,
        0.5 + impact,
        () =>
          makeAlert(
            organizationId,
            'donation_trend_decline',
            'Tendência de queda nas entradas',
            'As entradas mostram deterioração progressiva no período recente.',
            impact >= 0.75 ? 'high' : 'medium',
            {
              measuredAt,
              trendWindowDays: AIE_CONFIG.windows.trendDays,
              slope: round(slope, 5),
              activeTrendDays: activeDonationTrendDays,
              confidenceScore: round(confidence, 3),
              impactScore: round(impact, 3),
              recommendedAction:
                'Reforçar captação preventiva para reduzir risco de queda sustentada.',
            },
          ),
      )
    }
  }

  const attendanceTrendRawSeries = buildDailySeries(
    trendRange,
    attendances
      .map((item) => ({ date: safeParseIso(item.attendedOn), value: item.beneficiaryCount }))
      .filter((item): item is { date: Date; value: number } => Boolean(item.date)),
  )
  const attendanceMean = mean(attendanceTrendRawSeries)
  const attendanceTrendSeries =
    attendanceMean > 0
      ? attendanceTrendRawSeries.map((value) => safeDivide(value, attendanceMean))
      : attendanceTrendRawSeries.map(() => 0)
  const activeAttendanceTrendDays = attendanceTrendSeries.filter((value) => value > 0).length
  if (activeAttendanceTrendDays >= AIE_CONFIG.minimums.minTrendActiveDays) {
    const slope = linearRegressionSlope(attendanceTrendSeries)
    if (slope >= AIE_CONFIG.thresholds.trendAttendanceGrowthSlopeHigh) {
      const impact = clamp(
        safeDivide(
          Math.abs(slope),
          Math.abs(AIE_CONFIG.thresholds.trendAttendanceGrowthSlopeHigh * 2),
        ),
        0,
        1,
      )
      const confidence = computeConfidence({
        volumeConfidence: clamp(mean(attendanceTrendSeries), 0, 1),
        eventCount: activeAttendanceTrendDays,
        minimumEvents: AIE_CONFIG.minimums.minTrendActiveDays,
        stabilityScore: computeStabilityScore(attendanceTrendSeries),
        eventCountScale: computeConfidenceScale('attendance_trend_growth'),
      })
      pushAlertIfConfident(
        alerts,
        'attendance_trend_growth',
        confidence,
        0.5 + impact,
        () =>
          makeAlert(
            organizationId,
            'attendance_trend_growth',
            'Tendência de crescimento nos atendimentos',
            'A demanda de atendimentos mostra crescimento progressivo no período recente.',
            impact >= 0.75 ? 'high' : 'medium',
            {
              measuredAt,
              trendWindowDays: AIE_CONFIG.windows.trendDays,
              slope: round(slope, 5),
              activeTrendDays: activeAttendanceTrendDays,
              confidenceScore: round(confidence, 3),
              impactScore: round(impact, 3),
              recommendedAction:
                'Planejar reforço operacional para absorver aumento de demanda.',
            },
          ),
      )
    }
  }

  return alerts
    .sort((left, right) => {
      if (right._rank !== left._rank) return right._rank - left._rank
      return left.ruleKey.localeCompare(right.ruleKey)
    })
    .map(({ _rank, ...alert }) => {
      void _rank
      return alert
    })
}
