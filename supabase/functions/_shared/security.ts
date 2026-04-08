import { adminClient } from './supabase.ts'

const MAX_INACTIVITY_MS = 30 * 24 * 60 * 60 * 1000
const MAX_SESSION_AGE_MS = 90 * 24 * 60 * 60 * 1000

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

export async function resolveSession(request: Request) {
  const token = request.headers.get('x-session-token')
  if (!token) return null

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

  return {
    sessionToken: token,
    sessionId: data.id as string,
    organizationId: (data.organization_id as string | null) ?? null,
  }
}
