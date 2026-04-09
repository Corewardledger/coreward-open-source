import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { resolveSession } from '../_shared/security.ts'
import { adminClient } from '../_shared/supabase.ts'

interface ExportBody {
  mode?: 'platform_metrics' | 'organization_report'
  startDate?: string
  endDate?: string
}

function buildCsv(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return ''
  const headers = Object.keys(rows[0])
  const lines = [headers.join(',')]

  for (const row of rows) {
    const line = headers
      .map((header) => {
        const value = row[header] ?? ''
        return `"${String(value).replaceAll('"', '""')}"`
      })
      .join(',')
    lines.push(line)
  }

  return lines.join('\n')
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(request) })
  }

  try {
    const session = await resolveSession(request)
    if (!session) {
      return jsonResponse(request, { message: 'Sessao invalida.' }, 401)
    }

    const body = (await request.json().catch(() => ({}))) as ExportBody
    if (body.mode !== undefined && body.mode !== 'platform_metrics' && body.mode !== 'organization_report') {
      return jsonResponse(request, { message: 'mode invalido.' }, 400)
    }
    const mode = body.mode ?? 'organization_report'

    const supabase = adminClient()

    if (mode === 'platform_metrics') {
      if (session.organizationId) {
        return jsonResponse(request, { message: 'Acesso negado ao painel central.' }, 403)
      }

      const { data } = await supabase.from('platform_metrics_v').select('*').single()
      return jsonResponse(request, { platformMetrics: data })
    }

    if (!session.organizationId) {
      return jsonResponse(request, { message: 'Sessao de ONG obrigatoria.' }, 403)
    }

    const startDate = body.startDate ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    const endDate = body.endDate ?? new Date().toISOString()

    const { data: attendances } = await supabase
      .from('attendances')
      .select('id, service_type, beneficiary_count, attended_on, note')
      .eq('organization_id', session.organizationId)
      .gte('attended_on', startDate.slice(0, 10))
      .lte('attended_on', endDate.slice(0, 10))

    const { data: entries } = await supabase
      .from('donation_entries')
      .select('id, category, quantity, amount_brl, unit, happened_on, note')
      .eq('organization_id', session.organizationId)
      .gte('happened_on', startDate.slice(0, 10))
      .lte('happened_on', endDate.slice(0, 10))

    const { data: exits } = await supabase
      .from('donation_exits')
      .select('id, category, quantity, amount_brl, unit, happened_on, note')
      .eq('organization_id', session.organizationId)
      .gte('happened_on', startDate.slice(0, 10))
      .lte('happened_on', endDate.slice(0, 10))

    const csv = buildCsv([
      ...(attendances ?? []).map((item) => ({
        tipo: 'atendimento',
        ...item,
      })),
      ...(entries ?? []).map((item) => ({
        tipo: 'doacao_entrada',
        ...item,
      })),
      ...(exits ?? []).map((item) => ({
        tipo: 'doacao_saida',
        ...item,
      })),
    ])

    return jsonResponse(request, {
      period: { startDate, endDate },
      attendances: attendances ?? [],
      donationEntries: entries ?? [],
      donationExits: exits ?? [],
      csv,
    })
  } catch (error) {
    return jsonResponse(request, { message: (error as Error).message }, 500)
  }
})
