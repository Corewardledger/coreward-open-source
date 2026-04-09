const ALLOWED_HEADERS = 'authorization, x-client-info, apikey, content-type, x-session-token'
const ALLOWED_METHODS = 'GET,POST,OPTIONS'
const LOCAL_ORIGIN_REGEX = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i

function isLocalDevServer(request: Request): boolean {
  try {
    const hostname = new URL(request.url).hostname.toLowerCase()
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1'
  } catch {
    return false
  }
}

function allowedOrigins(): string[] {
  const raw = Deno.env.get('ALLOWED_ORIGINS')
  if (!raw) return []
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
}

function resolveAllowedOrigin(request: Request): string | null {
  const origin = request.headers.get('origin')
  if (!origin) return null

  const configuredOrigins = allowedOrigins()
  if (configuredOrigins.includes(origin)) {
    return origin
  }

  if (configuredOrigins.length === 0 && isLocalDevServer(request) && LOCAL_ORIGIN_REGEX.test(origin)) {
    return origin
  }

  return null
}

export function corsHeaders(request: Request): HeadersInit {
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    'Access-Control-Allow-Methods': ALLOWED_METHODS,
  }

  const allowedOrigin = resolveAllowedOrigin(request)
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin
  }

  return headers
}

export function jsonResponse(request: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(request),
      'Content-Type': 'application/json',
    },
  })
}
