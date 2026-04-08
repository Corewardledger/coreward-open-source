import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { sha256 } from '../_shared/security.ts'
import { adminClient } from '../_shared/supabase.ts'

interface ActivateCodeBody {
  code?: string
  deviceId?: string
  organizationName?: string
  segmentText?: string
}

function classifySegmentHeuristic(text?: string): string {
  if (!text) return 'geral'
  const value = text.toLowerCase()
  if (value.includes('animal') || value.includes('pet') || value.includes('racao')) return 'animal'
  if (value.includes('educacao') || value.includes('escola') || value.includes('crianca')) {
    return 'educacao'
  }
  if (value.includes('assistencia') || value.includes('social') || value.includes('familia')) {
    return 'assistencia social'
  }
  return 'geral'
}

async function classifySegment(text?: string): Promise<string> {
  const base = classifySegmentHeuristic(text)
  if (!text) return base

  const apiKey = Deno.env.get('OPENAI_API_KEY')
  const model = Deno.env.get('OPENAI_MODEL') ?? 'gpt-4.1-mini'
  if (!apiKey) return base

  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        input: `Classifique o segmento da ONG em uma das opcoes: animal, educacao, assistencia social, geral. Texto: ${text}`,
        max_output_tokens: 20,
      }),
    })

    if (!response.ok) return base
    const payload = await response.json()
    const output = String(payload.output_text ?? '').toLowerCase()
    if (output.includes('animal')) return 'animal'
    if (output.includes('educacao')) return 'educacao'
    if (output.includes('assistencia')) return 'assistencia social'
    return 'geral'
  } catch {
    return base
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body = (await request.json()) as ActivateCodeBody
    const code = body.code?.trim().toUpperCase()
    const deviceId = body.deviceId?.trim()

    if (!code || !deviceId) {
      return jsonResponse({ success: false, message: 'Codigo e deviceId sao obrigatorios.' }, 400)
    }

    const supabase = adminClient()
    const codeHash = await sha256(code)
    const platformMasterCode = Deno.env.get('PLATFORM_MASTER_CODE')?.trim().toUpperCase()

    const { data: platformCode } = await supabase
      .from('platform_admins')
      .select('id, active')
      .eq('code_hash', codeHash)
      .eq('active', true)
      .maybeSingle()

    if (platformCode?.id || (platformMasterCode && code === platformMasterCode)) {
      const sessionToken = crypto.randomUUID().replaceAll('-', '')
      const { error: platformSessionError } = await supabase.from('org_sessions').insert({
        organization_id: null,
        session_token: sessionToken,
        device_id: deviceId,
        is_active: true,
      })

      if (platformSessionError) {
        return jsonResponse({ success: false, message: 'Falha ao criar sessao de plataforma.' }, 500)
      }

      return jsonResponse({
        success: true,
        session: {
          sessionToken,
          organizationId: null,
          organizationName: 'Plataforma CoreWard Atlas',
          isPlatformAdmin: true,
        },
      })
    }

    const { data: existingCode } = await supabase
      .from('access_codes')
      .select('id, organization_id, is_active')
      .eq('code_hash', codeHash)
      .eq('is_active', true)
      .maybeSingle()

    if (!existingCode?.id) {
      return jsonResponse(
        {
          success: false,
          message: 'Codigo invalido ou nao provisionado. Solicite um codigo ao administrador da plataforma.',
        },
        403,
      )
    }

    let organizationId: string | null = existingCode?.organization_id ?? null

    if (!organizationId && (!body.organizationName || !body.segmentText)) {
      return jsonResponse({
        success: true,
        needsProfile: true,
        message: 'Primeiro acesso detectado. Informe nome da ONG e segmento.',
      })
    }

    if (!organizationId) {
      const { data: newOrganization, error: orgError } = await supabase
        .from('organizations')
        .insert({
          name: body.organizationName,
          segment_text: body.segmentText,
          segment_classification: await classifySegment(body.segmentText),
        })
        .select('id, name, segment_text, segment_classification')
        .single()

      if (orgError || !newOrganization) {
        return jsonResponse({ success: false, message: 'Falha ao criar organizacao.' }, 500)
      }

      organizationId = newOrganization.id

      const { error: codeUpdateError } = await supabase
        .from('access_codes')
        .update({ organization_id: organizationId })
        .eq('id', existingCode.id)

      if (codeUpdateError) {
        return jsonResponse(
          { success: false, message: 'Falha ao vincular codigo na organizacao.' },
          500,
        )
      }
    }

    const { data: organization } = await supabase
      .from('organizations')
      .select('id, name, segment_text, segment_classification')
      .eq('id', organizationId)
      .single()

    const sessionToken = crypto.randomUUID().replaceAll('-', '')

    const { error: sessionError } = await supabase.from('org_sessions').insert({
      organization_id: organizationId,
      session_token: sessionToken,
      device_id: deviceId,
      is_active: true,
    })

    if (sessionError) {
      return jsonResponse({ success: false, message: 'Falha ao criar sessao.' }, 500)
    }

    return jsonResponse({
      success: true,
      session: {
        sessionToken,
        organizationId,
        organizationName: organization?.name ?? body.organizationName,
        segmentText: organization?.segment_text,
        segmentClassification: organization?.segment_classification,
        isPlatformAdmin: false,
      },
    })
  } catch (error) {
    return jsonResponse(
      { success: false, message: `Erro inesperado: ${(error as Error).message}` },
      500,
    )
  }
})
