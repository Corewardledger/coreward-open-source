import { adminClient } from './supabase.ts'

const MAX_INACTIVITY_MS = 30 * 24 * 60 * 60 * 1000
const MAX_SESSION_AGE_MS = 90 * 24 * 60 * 60 * 1000
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/
const SESSION_TOKEN_REGEX = /^[a-f0-9]{32}$/

export async function sha256(value: string): Promise<string> {
  const encoder = new TextEncoder()
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value.trim().toUpperCase()))
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function generateAccessCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const chunk = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(4)))
      .map((n) => chars[n % chars.length])
      .join('')
  return `ATLAS-${chunk()}-${chunk()}-${chunk()}`
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim())
}

export function isSessionToken(value: unknown): value is string {
  return typeof value === 'string' && SESSION_TOKEN_REGEX.test(value.trim().toLowerCase())
}

export function normalizeText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > maxLength) return null
  return trimmed
}

export function normalizeIsoTimestamp(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed.length < 10 || trimmed.length > 40) return null
  const timestamp = Date.parse(trimmed)
  if (!Number.isFinite(timestamp)) return null
  return new Date(timestamp).toISOString()
}

export function normalizeIsoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!ISO_DATE_REGEX.test(trimmed)) return null

  const timestamp = Date.parse(`${trimmed}T00:00:00.000Z`)
  if (!Number.isFinite(timestamp)) return null

  return new Date(timestamp).toISOString().slice(0, 10)
}

export function getClientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for')
  const candidates = [
    request.headers.get('cf-connecting-ip'),
    forwarded?.split(',')[0]?.trim(),
    request.headers.get('x-real-ip'),
  ]

  for (const candidate of candidates) {
    if (candidate && candidate.trim()) {
      return candidate.trim()
    }
  }

  return null
}

export async function resolveSession(request: Request) {
  const rawToken = request.headers.get('x-session-token')
  const token = rawToken?.trim().toLowerCase()
  if (!token || !isSessionToken(token)) return null

  const supabase = adminClient()
  const { data, error } = await supabase
    .from('org_sessions')
    .select('id, organization_id, is_active, created_at, last_seen_at')
    .eq('session_token', token)
    .eq('is_active', true)
    .maybeSingle()

  if (error || !data) return null

  const now = Date.now()
  const createdAt = new Date(String(data.created_at)).getTime()
  const lastSeenAt = new Date(String(data.last_seen_at)).getTime()

  const expiredByAge = !Number.isFinite(createdAt) || now - createdAt > MAX_SESSION_AGE_MS
  const expiredByInactivity =
    !Number.isFinite(lastSeenAt) || now - lastSeenAt > MAX_INACTIVITY_MS

  if (expiredByAge || expiredByInactivity) {
    await supabase
      .from('org_sessions')
      .update({ is_active: false, revoked_at: new Date().toISOString() })
      .eq('id', data.id)
    return null
  }

  await supabase
    .from('org_sessions')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('id', data.id)
    .catch(() => undefined)

  return {
    sessionToken: token,
    sessionId: data.id as string,
    organizationId: (data.organization_id as string | null) ?? null,
  }
}
