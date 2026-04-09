import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { generateInsightWithGpt } from '../_shared/gpt.ts'
import { isUuid, normalizeText, resolveSession } from '../_shared/security.ts'
import { adminClient } from '../_shared/supabase.ts'

const ORG_MONTHLY_BUDGET_BRL = 5
const MIN_BILLABLE_GPT_COST_BRL = 0.12
const MAX_ALERTS_PER_REQUEST = 50
const MAX_ALERT_TITLE_LENGTH = 120
const MAX_ALERT_DESCRIPTION_LENGTH = 500
const MAX_ALERT_RULE_KEY_LENGTH = 80

interface Body {
  organizationId?: string
  reason?: 'critical' | 'periodic'
  alerts?: Array<{
    id?: string
    ruleKey?: string
    title?: string
    description?: string
    severity?: 'low' | 'medium' | 'high' | 'critical'
    evidence?: Record<string, unknown>
  }>
}

function asUuidOrRandom(value?: string): string {
  const raw = value?.trim().toLowerCase()
  if (
    raw &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      raw,
    )
  ) {
    return raw
  }
  return crypto.randomUUID()
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(request) })
  }

  try {
    const session = await resolveSession(request)
    if (!session?.organizationId) {
      return jsonResponse(request, { message: 'Sessao invalida.' }, 401)
    }

    const body = (await request.json().catch(() => null)) as Body | null
    if (!body || !isUuid(body.organizationId) || body.organizationId !== session.organizationId) {
      return jsonResponse(request, { message: 'organizationId invalido.' }, 400)
    }

    if (body.reason !== undefined && body.reason !== 'critical' && body.reason !== 'periodic') {
      return jsonResponse(request, { message: 'reason invalido.' }, 400)
    }

    if (body.alerts !== undefined && !Array.isArray(body.alerts)) {
      return jsonResponse(request, { message: 'alerts invalido.' }, 400)
    }

    const reason = body.reason ?? 'periodic'
    const incomingAlerts = body.alerts ?? []

    if (incomingAlerts.length > MAX_ALERTS_PER_REQUEST) {
      return jsonResponse(request, { message: 'Muitos alertas por requisicao.' }, 413)
    }

    const supabase = adminClient()

    const { data: org } = await supabase
      .from('organizations')
      .select('name')
      .eq('id', session.organizationId)
      .single()

    for (const alert of incomingAlerts) {
      const normalizedRuleKey = normalizeText(alert.ruleKey, MAX_ALERT_RULE_KEY_LENGTH) ?? 'unknown'
      const normalizedTitle = normalizeText(alert.title, MAX_ALERT_TITLE_LENGTH) ?? 'Alerta'
      const normalizedDescription =
        normalizeText(alert.description, MAX_ALERT_DESCRIPTION_LENGTH) ?? 'Sem descricao'
      const severity =
        alert.severity === 'medium' ||
        alert.severity === 'high' ||
        alert.severity === 'critical'
          ? alert.severity
          : 'low'

      const { error: alertError } = await supabase.from('aie_alerts').upsert({
        id: asUuidOrRandom(alert.id),
        organization_id: session.organizationId,
        rule_key: normalizedRuleKey,
        title: normalizedTitle,
        description: normalizedDescription,
        severity,
        evidence:
          alert.evidence && typeof alert.evidence === 'object' && !Array.isArray(alert.evidence)
            ? alert.evidence
            : {},
      })

      if (alertError) {
        return jsonResponse(request, { message: 'Falha ao registrar alertas do AIE.' }, 500)
      }
    }

    const { data: ledgerRows } = await supabase
      .from('ai_cost_ledger')
      .select('amount_brl')
      .eq('organization_id', session.organizationId)
      .gte('created_at', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())

    const spent = (ledgerRows ?? []).reduce(
      (sum, row) => sum + Number(row.amount_brl ?? 0),
      0,
    )

    if (spent >= ORG_MONTHLY_BUDGET_BRL) {
      return jsonResponse(request, { frozenByBudget: true })
    }

    const hasGptKey = Boolean(Deno.env.get('OPENAI_API_KEY'))
    if (hasGptKey && spent + MIN_BILLABLE_GPT_COST_BRL > ORG_MONTHLY_BUDGET_BRL) {
      return jsonResponse(request, { frozenByBudget: true })
    }

    const generated = await generateInsightWithGpt(
      reason,
      org?.name ?? 'ONG',
      incomingAlerts.map((item) => ({
        title: item.title ?? 'Alerta',
        description: item.description ?? 'Sem descricao',
        severity: item.severity ?? 'low',
      })),
    )

    const projectedCost =
      generated.costBrl > 0 ? Math.max(generated.costBrl, MIN_BILLABLE_GPT_COST_BRL) : 0
    if (spent + projectedCost > ORG_MONTHLY_BUDGET_BRL) {
      return jsonResponse(request, { frozenByBudget: true })
    }

    const { data: insight, error: insightError } = await supabase
      .from('gpt_insights')
      .insert({
        organization_id: session.organizationId,
        reason,
        summary: generated.summary,
        actions: generated.actions,
        urgency: generated.urgency,
        cost_brl: projectedCost,
      })
      .select('id, reason, summary, actions, urgency, cost_brl, generated_at')
      .single()

    if (insightError) {
      return jsonResponse(request, { message: 'Falha ao registrar insight GPT.' }, 500)
    }

    if (projectedCost > 0) {
      const { error: ledgerError } = await supabase.from('ai_cost_ledger').insert({
        organization_id: session.organizationId,
        amount_brl: projectedCost,
        source: `gpt_${reason}`,
      })

      if (ledgerError) {
        return jsonResponse(request, { message: 'Falha ao registrar custo de IA.' }, 500)
      }
    }

    return jsonResponse(request, {
      frozenByBudget: false,
      insight: {
        id: insight?.id,
        organizationId: session.organizationId,
        reason: insight?.reason,
        summary: insight?.summary,
        actions: insight?.actions ?? [],
        urgency: insight?.urgency,
        costBrl: Number(insight?.cost_brl ?? projectedCost),
        generatedAt: insight?.generated_at,
      },
    })
  } catch (error) {
    return jsonResponse(request, { message: (error as Error).message }, 500)
  }
})
