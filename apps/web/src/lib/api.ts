import type {
  AieAlert,
  GptInsight,
  PlatformMetrics,
  Session,
  SyncEvent,
} from '../types/domain'
import { supabase, hasSupabase } from './supabase'
import { readJson, writeJson } from './storage'

interface ActivateCodePayload {
  code: string
  deviceId: string
  organizationName?: string
  segmentText?: string
}

interface ActivateCodeResponse {
  success: boolean
  needsProfile?: boolean
  message?: string
  session?: Session
}

interface SyncEventsResponse {
  appliedEventIds: string[]
}

interface SupabaseInvokeError {
  message?: string
  context?: {
    status?: number
  }
}

const LOCAL_CODE_MAP_KEY = 'atlas.localCodeMap'
const allowInsecureFallback =
  import.meta.env.DEV || import.meta.env.VITE_ALLOW_INSECURE_LOCAL_AUTH === 'true'

function shouldUseLocalAuthFallback(
  error: SupabaseInvokeError | null,
  response?: Response,
): boolean {
  if (!allowInsecureFallback || !error) return false

  const status = response?.status ?? error.context?.status
  const hasNotFoundMessage = error.message?.toUpperCase().includes('NOT_FOUND') === true
  return status === 404 || (status == null && hasNotFoundMessage)
}

function randomToken() {
  return crypto.randomUUID().replace(/-/g, '')
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase()
}

function fallbackClassifySegment(text?: string): string {
  if (!text) return 'geral'
  const value = text.toLowerCase()
  if (value.includes('animal') || value.includes('pet')) return 'animal'
  if (value.includes('crianca') || value.includes('educacao')) return 'educacao'
  if (value.includes('idos') || value.includes('social')) return 'assistencia social'
  return 'geral'
}

export async function activateCode(
  payload: ActivateCodePayload,
): Promise<ActivateCodeResponse> {
  if (hasSupabase && supabase) {
    const { data, error, response } = await supabase.functions.invoke('activate_code', {
      body: payload,
    })

    if (!error) {
      return data as ActivateCodeResponse
    }

    if (!shouldUseLocalAuthFallback(error, response)) {
      return {
        success: false,
        message: error.message,
      }
    }
  }

  if (!allowInsecureFallback) {
    return {
      success: false,
      message:
        'Este ambiente precisa de conexão com Supabase. Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.',
    }
  }

  const platformCode = import.meta.env.VITE_PLATFORM_MASTER_CODE
  const code = normalizeCode(payload.code)

  if (platformCode && code === platformCode.toUpperCase()) {
    return {
      success: true,
      session: {
        sessionToken: randomToken(),
        organizationId: null,
        organizationName: 'Plataforma CoreWard Atlas',
        isPlatformAdmin: true,
      },
    }
  }

  if (!code.startsWith('ATLAS-')) {
    return {
      success: false,
      message: 'Código inválido. Use o formato ATLAS-XXXX-XXXX-XXXX.',
    }
  }

  const codeMap = readJson<Record<string, Session>>(LOCAL_CODE_MAP_KEY, {})
  const existing = codeMap[code]

  if (!existing && (!payload.organizationName || !payload.segmentText)) {
    return {
      success: true,
      needsProfile: true,
      message: 'Primeiro acesso: informe nome da ONG e área de atuação.',
    }
  }

  if (!existing) {
    const session: Session = {
      sessionToken: randomToken(),
      organizationId: crypto.randomUUID(),
      organizationName: payload.organizationName ?? 'ONG sem nome',
      isPlatformAdmin: false,
      segmentText: payload.segmentText,
      segmentClassification: fallbackClassifySegment(payload.segmentText),
    }
    codeMap[code] = session
    writeJson(LOCAL_CODE_MAP_KEY, codeMap)
    return { success: true, session }
  }

  return {
    success: true,
    session: {
      ...existing,
      sessionToken: randomToken(),
    },
  }
}

export async function rotateCode(sessionToken: string): Promise<{ newCode: string }> {
  if (hasSupabase && supabase) {
    const { data, error } = await supabase.functions.invoke('rotate_code', {
      body: {},
      headers: {
        'x-session-token': sessionToken,
      },
    })
    if (error) {
      throw new Error(error.message)
    }
    return data as { newCode: string }
  }

  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const chunk = () =>
    Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')

  return {
    newCode: `ATLAS-${chunk()}-${chunk()}-${chunk()}`,
  }
}

export async function syncEvents(
  sessionToken: string,
  events: SyncEvent[],
): Promise<SyncEventsResponse> {
  if (events.length === 0) {
    return { appliedEventIds: [] }
  }

  if (hasSupabase && supabase) {
    const { data, error } = await supabase.functions.invoke('sync_events', {
      body: { events },
      headers: {
        'x-session-token': sessionToken,
      },
    })

    if (error) {
      throw new Error(error.message)
    }

    return data as SyncEventsResponse
  }

  return {
    appliedEventIds: events.map((event) => event.id),
  }
}

export async function generateGptInsight(
  sessionToken: string,
  organizationId: string,
  reason: 'critical' | 'periodic',
  alerts: AieAlert[],
): Promise<{ frozenByBudget: boolean; insight?: GptInsight }> {
  if (hasSupabase && supabase) {
    const { data, error } = await supabase.functions.invoke('generate_gpt_insight', {
      body: {
        organizationId,
        reason,
        alerts,
      },
      headers: {
        'x-session-token': sessionToken,
      },
    })

    if (error) {
      throw new Error(error.message)
    }

    return data as { frozenByBudget: boolean; insight?: GptInsight }
  }

  const criticalCount = alerts.filter((alert) => alert.severity === 'critical').length
  const insight: GptInsight = {
    id: crypto.randomUUID(),
    organizationId,
    reason,
    summary:
      criticalCount > 0
        ? 'Há risco de faltar recurso. Reponha os itens mais críticos hoje.'
        : 'Tudo está estável, mas ainda dá para melhorar entradas e saídas.',
    actions:
      criticalCount > 0
        ? [
            'Repor hoje as categorias com saldo negativo.',
            'Ajustar a distribuição para não faltar itens nos próximos 3 dias.',
            'Pedir ajuda a doadores com meta simples por categoria.',
          ]
        : [
            'Registrar todo dia para melhorar previsão.',
            'Buscar doações nas categorias mais usadas.',
            'Revisar a demanda da semana para evitar oscilação.',
          ],
    urgency: criticalCount > 0 ? 'alta' : 'media',
    costBrl: 0,
    generatedAt: new Date().toISOString(),
  }

  return { frozenByBudget: false, insight }
}

export async function fetchPlatformMetrics(
  sessionToken: string,
): Promise<PlatformMetrics | null> {
  if (hasSupabase && supabase) {
    const { data, error } = await supabase.functions.invoke('export_report', {
      body: {
        mode: 'platform_metrics',
      },
      headers: {
        'x-session-token': sessionToken,
      },
    })

    if (error) {
      throw new Error(error.message)
    }

    return (data?.platformMetrics ?? null) as PlatformMetrics | null
  }

  return null
}
