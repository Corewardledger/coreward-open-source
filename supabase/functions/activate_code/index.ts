import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import {
  getClientIp,
  normalizeText,
  sha256,
} from '../_shared/security.ts'
import { adminClient } from '../_shared/supabase.ts'

interface ActivateCodeBody {
  code?: string
  deviceId?: string
  organizationName?: string
  segmentText?: string
}

interface ActivationRateLimitRow {
  fingerprint_hash: string
  device_id_hash: string
  ip_hash: string
  attempt_count: number
  window_started_at: string
  blocked_until: string | null
  last_attempt_at: string
  last_success_at: string | null
}

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
const RATE_LIMIT_BLOCK_MS = 15 * 60 * 1000
const RATE_LIMIT_MAX_ATTEMPTS = 8
const MAX_CODE_LENGTH = 64
const MAX_DEVICE_ID_LENGTH = 128
const MAX_ORG_NAME_LENGTH = 120
const MAX_SEGMENT_TEXT_LENGTH = 500
const CODE_REGEX = /^[A-Z0-9-]{6,64}$/
const DEVICE_ID_REGEX = /^[A-Za-z0-9_-]{8,128}$/
const RATE_LIMIT_MESSAGE = 'Muitas tentativas. Tente novamente mais tarde.'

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

async function getClientRateLimitData(request: Request, deviceId: string) {
  const rawIp = getClientIp(request) ?? 'unknown'
  const [deviceIdHash, ipHash] = await Promise.all([sha256(deviceId), sha256(rawIp)])
  const pairFingerprintHash = await sha256(`pair:${deviceIdHash}:${ipHash}`)
  const ipFingerprintHash = await sha256(`ip:${ipHash}`)

  return {
    deviceIdHash,
    ipHash,
    pairFingerprintHash,
    ipFingerprintHash,
  }
}

async function readRateLimitRow(
  supabase: ReturnType<typeof adminClient>,
  fingerprintHash: string,
): Promise<ActivationRateLimitRow | null> {
  const { data, error } = await supabase
    .from('activation_rate_limits')
    .select('fingerprint_hash, device_id_hash, ip_hash, attempt_count, window_started_at, blocked_until, last_attempt_at, last_success_at')
    .eq('fingerprint_hash', fingerprintHash)
    .maybeSingle()

  if (error || !data) return null
  return data as ActivationRateLimitRow
}

async function writeRateLimitRow(
  supabase: ReturnType<typeof adminClient>,
  row: ActivationRateLimitRow,
): Promise<void> {
  await supabase.from('activation_rate_limits').upsert(row, {
    onConflict: 'fingerprint_hash',
  })
}

async function recordActivationFailure(
  supabase: ReturnType<typeof adminClient>,
  fingerprintHash: string,
  deviceIdHash: string,
  ipHash: string,
): Promise<{ blocked: boolean; retryAfter: string | null }> {
  const now = new Date()
  const nowIso = now.toISOString()
  const existing = await readRateLimitRow(supabase, fingerprintHash)

  if (existing?.blocked_until) {
    const blockedUntilMs = Date.parse(existing.blocked_until)
    if (Number.isFinite(blockedUntilMs) && blockedUntilMs > now.getTime()) {
      return { blocked: true, retryAfter: existing.blocked_until }
    }
  }

  const windowStartedAtMs = existing?.window_started_at ? Date.parse(existing.window_started_at) : NaN
  const windowIsActive =
    Number.isFinite(windowStartedAtMs) && now.getTime() - windowStartedAtMs < RATE_LIMIT_WINDOW_MS

  const attemptCount = windowIsActive ? Number(existing?.attempt_count ?? 0) + 1 : 1
  const blockedUntil =
    attemptCount >= RATE_LIMIT_MAX_ATTEMPTS
      ? new Date(now.getTime() + RATE_LIMIT_BLOCK_MS).toISOString()
      : null

  await writeRateLimitRow(supabase, {
    fingerprint_hash: fingerprintHash,
    device_id_hash: deviceIdHash,
    ip_hash: ipHash,
    attempt_count: attemptCount,
    window_started_at: windowIsActive && existing?.window_started_at ? existing.window_started_at : nowIso,
    blocked_until: blockedUntil,
    last_attempt_at: nowIso,
    last_success_at: existing?.last_success_at ?? null,
  })

  return { blocked: Boolean(blockedUntil), retryAfter: blockedUntil }
}

async function recordActivationSuccess(
  supabase: ReturnType<typeof adminClient>,
  fingerprintHash: string,
  deviceIdHash: string,
  ipHash: string,
): Promise<void> {
  const nowIso = new Date().toISOString()
  await writeRateLimitRow(supabase, {
    fingerprint_hash: fingerprintHash,
    device_id_hash: deviceIdHash,
    ip_hash: ipHash,
    attempt_count: 0,
    window_started_at: nowIso,
    blocked_until: null,
    last_attempt_at: nowIso,
    last_success_at: nowIso,
  })
}

async function recordActivationFailureForBuckets(
  supabase: ReturnType<typeof adminClient>,
  bucketHashes: string[],
  deviceIdHash: string,
  ipHash: string,
): Promise<{ blocked: boolean; retryAfter: string | null }> {
  let blocked = false
  let retryAfter: string | null = null

  for (const bucketHash of bucketHashes) {
    const result = await recordActivationFailure(supabase, bucketHash, deviceIdHash, ipHash)
    if (result.blocked) {
      blocked = true
      retryAfter = retryAfter ?? result.retryAfter
    }
  }

  return { blocked, retryAfter }
}

async function recordActivationSuccessForBuckets(
  supabase: ReturnType<typeof adminClient>,
  bucketHashes: string[],
  deviceIdHash: string,
  ipHash: string,
): Promise<void> {
  for (const bucketHash of bucketHashes) {
    await recordActivationSuccess(supabase, bucketHash, deviceIdHash, ipHash).catch(() => undefined)
  }
}

function rateLimitedResponse(request: Request, retryAfter: string | null): Response {
  const headers = new Headers(corsHeaders(request))
  headers.set('Content-Type', 'application/json')

  if (retryAfter) {
    const retryAfterMs = Date.parse(retryAfter) - Date.now()
    if (Number.isFinite(retryAfterMs) && retryAfterMs > 0) {
      headers.set('Retry-After', String(Math.ceil(retryAfterMs / 1000)))
    }
  }

  return new Response(
    JSON.stringify({
      success: false,
      message: RATE_LIMIT_MESSAGE,
    }),
    {
      status: 429,
      headers,
    },
  )
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(request) })
  }

  try {
    const body = (await request.json().catch(() => null)) as ActivateCodeBody | null
    if (!body) {
      return jsonResponse(request, { success: false, message: 'JSON invalido.' }, 400)
    }

    const code = normalizeText(body.code, MAX_CODE_LENGTH)?.toUpperCase()
    const deviceId = normalizeText(body.deviceId, MAX_DEVICE_ID_LENGTH)
    const organizationName = normalizeText(body.organizationName, MAX_ORG_NAME_LENGTH)
    const segmentText = normalizeText(body.segmentText, MAX_SEGMENT_TEXT_LENGTH)
    const allowPlatformMasterCodeEnv = Deno.env.get('ALLOW_PLATFORM_MASTER_CODE_ENV') === 'true'
    const platformMasterCode = allowPlatformMasterCodeEnv
      ? normalizeText(Deno.env.get('PLATFORM_MASTER_CODE'), MAX_CODE_LENGTH)?.toUpperCase()
      : null

    if (!code || !deviceId || !CODE_REGEX.test(code) || !DEVICE_ID_REGEX.test(deviceId)) {
      return jsonResponse(
        request,
        { success: false, message: 'Codigo e deviceId sao obrigatorios.' },
        400,
      )
    }

    if (body.organizationName !== undefined && !organizationName) {
      return jsonResponse(request, { success: false, message: 'Nome da ONG invalido.' }, 400)
    }

    if (body.segmentText !== undefined && !segmentText) {
      return jsonResponse(request, { success: false, message: 'Segmento invalido.' }, 400)
    }

    const supabase = adminClient()
    const { deviceIdHash, ipHash, pairFingerprintHash, ipFingerprintHash } =
      await getClientRateLimitData(request, deviceId)

    for (const bucketHash of [pairFingerprintHash, ipFingerprintHash]) {
      const rateLimitState = await readRateLimitRow(supabase, bucketHash)
      if (rateLimitState?.blocked_until) {
        const blockedUntilMs = Date.parse(rateLimitState.blocked_until)
        if (Number.isFinite(blockedUntilMs) && blockedUntilMs > Date.now()) {
          return rateLimitedResponse(request, rateLimitState.blocked_until)
        }
      }
    }

    const codeHash = await sha256(code)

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
        return jsonResponse(request, { success: false, message: 'Falha ao criar sessao de plataforma.' }, 500)
      }

      await recordActivationSuccessForBuckets(
        supabase,
        [pairFingerprintHash, ipFingerprintHash],
        deviceIdHash,
        ipHash,
      )

      return jsonResponse(request, {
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
      const failure = await recordActivationFailureForBuckets(
        supabase,
        [pairFingerprintHash, ipFingerprintHash],
        deviceIdHash,
        ipHash,
      )
      if (failure.blocked) {
        return rateLimitedResponse(request, failure.retryAfter)
      }

      return jsonResponse(
        request,
        {
          success: false,
          message: 'Codigo invalido ou nao provisionado. Solicite um codigo ao administrador da plataforma.',
        },
        403,
      )
    }

    let organizationId: string | null = existingCode.organization_id ?? null

    if (!organizationId && (!organizationName || !segmentText)) {
      await recordActivationSuccessForBuckets(
        supabase,
        [pairFingerprintHash, ipFingerprintHash],
        deviceIdHash,
        ipHash,
      )

      return jsonResponse(
        request,
        {
          success: true,
          needsProfile: true,
          message: 'Primeiro acesso detectado. Informe nome da ONG e segmento.',
        },
      )
    }

    if (!organizationId) {
      const { data: newOrganization, error: orgError } = await supabase
        .from('organizations')
        .insert({
          name: organizationName,
          segment_text: segmentText,
          segment_classification: await classifySegment(segmentText),
        })
        .select('id, name, segment_text, segment_classification')
        .single()

      if (orgError || !newOrganization) {
        return jsonResponse(request, { success: false, message: 'Falha ao criar organizacao.' }, 500)
      }

      organizationId = newOrganization.id

      const { error: codeUpdateError } = await supabase
        .from('access_codes')
        .update({ organization_id: organizationId })
        .eq('id', existingCode.id)

      if (codeUpdateError) {
        return jsonResponse(
          request,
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
      return jsonResponse(request, { success: false, message: 'Falha ao criar sessao.' }, 500)
    }

    await recordActivationSuccessForBuckets(
      supabase,
      [pairFingerprintHash, ipFingerprintHash],
      deviceIdHash,
      ipHash,
    )

    return jsonResponse(request, {
      success: true,
      session: {
        sessionToken,
        organizationId,
        organizationName: organization?.name ?? organizationName,
        segmentText: organization?.segment_text,
        segmentClassification: organization?.segment_classification,
        isPlatformAdmin: false,
      },
    })
  } catch {
    return jsonResponse(request, { success: false, message: 'Erro inesperado.' }, 500)
  }
})
