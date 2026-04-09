import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { generateAccessCode, resolveSession, sha256 } from '../_shared/security.ts'
import { adminClient } from '../_shared/supabase.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(request) })
  }

  try {
    const session = await resolveSession(request)
    if (!session?.organizationId) {
      return jsonResponse(request, { message: 'Sessao invalida.' }, 401)
    }

    const supabase = adminClient()
    const newCode = generateAccessCode()
    const codeHash = await sha256(newCode)

    const { error: deactivateError } = await supabase
      .from('access_codes')
      .update({ is_active: false, rotated_at: new Date().toISOString() })
      .eq('organization_id', session.organizationId)
      .eq('is_active', true)
    if (deactivateError) {
      return jsonResponse(request, { message: 'Falha ao desativar codigo atual.' }, 500)
    }

    const { error: insertError } = await supabase.from('access_codes').insert({
      organization_id: session.organizationId,
      code_hash: codeHash,
      code_preview: `${newCode.slice(0, 6)}...`,
      is_active: true,
    })
    if (insertError) {
      return jsonResponse(request, { message: 'Falha ao criar novo codigo.' }, 500)
    }

    const { error: revokeError } = await supabase
      .from('org_sessions')
      .update({ is_active: false, revoked_at: new Date().toISOString() })
      .eq('organization_id', session.organizationId)
      .neq('session_token', session.sessionToken)
    if (revokeError) {
      return jsonResponse(request, { message: 'Falha ao invalidar sessoes antigas.' }, 500)
    }

    return jsonResponse(request, { newCode })
  } catch (error) {
    return jsonResponse(request, { message: (error as Error).message }, 500)
  }
})
