import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { resolveSession } from '../_shared/security.ts'
import { adminClient } from '../_shared/supabase.ts'

interface IncomingEvent {
  id: string
  organizationId: string
  type:
    | 'attendance.upsert'
    | 'attendance.delete'
    | 'donation_entry.upsert'
    | 'donation_entry.delete'
    | 'donation_exit.upsert'
    | 'donation_exit.delete'
  payload: Record<string, unknown>
  occurredAt: string
}

function redactedPayload(eventType: IncomingEvent['type'], payload: Record<string, unknown>) {
  if (
    eventType === 'attendance.delete' ||
    eventType === 'donation_entry.delete' ||
    eventType === 'donation_exit.delete'
  ) {
    return {
      id: payload.id,
      updatedAt: payload.updatedAt,
      deleted: true,
    }
  }

  if (eventType === 'attendance.upsert') {
    return {
      id: payload.id,
      serviceType: payload.serviceType,
      beneficiaryCount: payload.beneficiaryCount,
      attendedOn: payload.attendedOn,
      updatedAt: payload.updatedAt,
      noteRedacted: Boolean(payload.note),
    }
  }

  return {
    id: payload.id,
    category: payload.category,
    quantity: payload.quantity,
    amountBrl: payload.amountBrl,
    unit: payload.unit,
    happenedOn: payload.happenedOn,
    updatedAt: payload.updatedAt,
    noteRedacted: Boolean(payload.note),
  }
}

async function upsertAttendance(
  supabase: ReturnType<typeof adminClient>,
  payload: Record<string, unknown>,
  organizationId: string,
) {
  const id = String(payload.id)
  const updatedAt = new Date(String(payload.updatedAt)).toISOString()

  const { data: existing } = await supabase
    .from('attendances')
    .select('updated_at')
    .eq('id', id)
    .maybeSingle()

  if (existing?.updated_at && new Date(existing.updated_at) > new Date(updatedAt)) {
    return
  }

  const { error } = await supabase.from('attendances').upsert({
    id,
    organization_id: organizationId,
    service_type: String(payload.serviceType),
    beneficiary_count: Number(payload.beneficiaryCount),
    attended_on: String(payload.attendedOn),
    note: payload.note ? String(payload.note) : null,
    updated_at: updatedAt,
  })

  if (error) {
    throw new Error(`Falha ao atualizar atendimento ${id}.`)
  }
}

async function upsertDonation(
  table: 'donation_entries' | 'donation_exits',
  supabase: ReturnType<typeof adminClient>,
  payload: Record<string, unknown>,
  organizationId: string,
) {
  const id = String(payload.id)
  const updatedAt = new Date(String(payload.updatedAt)).toISOString()

  const { data: existing } = await supabase
    .from(table)
    .select('updated_at')
    .eq('id', id)
    .maybeSingle()

  if (existing?.updated_at && new Date(existing.updated_at) > new Date(updatedAt)) {
    return
  }

  const { error } = await supabase.from(table).upsert({
    id,
    organization_id: organizationId,
    category: String(payload.category),
    quantity: Number(payload.quantity ?? 0),
    amount_brl: Number(payload.amountBrl ?? 0),
    unit: String(payload.unit ?? 'itens'),
    happened_on: String(payload.happenedOn),
    note: payload.note ? String(payload.note) : null,
    updated_at: updatedAt,
  })

  if (error) {
    throw new Error(`Falha ao atualizar doacao ${id}.`)
  }
}

async function deleteAttendance(
  supabase: ReturnType<typeof adminClient>,
  payload: Record<string, unknown>,
  organizationId: string,
) {
  const id = String(payload.id)
  const updatedAt = new Date(String(payload.updatedAt)).toISOString()

  const { data: existing } = await supabase
    .from('attendances')
    .select('updated_at')
    .eq('id', id)
    .maybeSingle()

  if (existing?.updated_at && new Date(existing.updated_at) > new Date(updatedAt)) {
    return
  }

  const { error } = await supabase
    .from('attendances')
    .delete()
    .eq('id', id)
    .eq('organization_id', organizationId)

  if (error) {
    throw new Error(`Falha ao excluir atendimento ${id}.`)
  }
}

async function deleteDonation(
  table: 'donation_entries' | 'donation_exits',
  supabase: ReturnType<typeof adminClient>,
  payload: Record<string, unknown>,
  organizationId: string,
) {
  const id = String(payload.id)
  const updatedAt = new Date(String(payload.updatedAt)).toISOString()

  const { data: existing } = await supabase
    .from(table)
    .select('updated_at')
    .eq('id', id)
    .maybeSingle()

  if (existing?.updated_at && new Date(existing.updated_at) > new Date(updatedAt)) {
    return
  }

  const { error } = await supabase
    .from(table)
    .delete()
    .eq('id', id)
    .eq('organization_id', organizationId)

  if (error) {
    throw new Error(`Falha ao excluir doacao ${id}.`)
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const session = await resolveSession(request)
    if (!session?.organizationId) {
      return jsonResponse({ message: 'Sessao invalida.' }, 401)
    }

    const body = (await request.json()) as { events?: IncomingEvent[] }
    const events = body.events ?? []
    const supabase = adminClient()

    const appliedEventIds: string[] = []

    for (const event of events) {
      if (event.organizationId !== session.organizationId) {
        continue
      }

      const { data: insertedEvent, error: syncEventError } = await supabase
        .from('sync_events')
        .upsert(
        {
          id: event.id,
          organization_id: session.organizationId,
          event_type: event.type,
          payload: redactedPayload(event.type, event.payload),
          event_timestamp: event.occurredAt,
          applied_at: new Date().toISOString(),
        },
        { onConflict: 'id', ignoreDuplicates: true },
      )
        .select('id')
        .maybeSingle()

      if (syncEventError) {
        throw new Error(`Falha ao registrar evento ${event.id}.`)
      }

      if (!insertedEvent?.id) {
        continue
      }

      if (event.type === 'attendance.upsert') {
        await upsertAttendance(supabase, event.payload, session.organizationId)
      }

      if (event.type === 'attendance.delete') {
        await deleteAttendance(supabase, event.payload, session.organizationId)
      }

      if (event.type === 'donation_entry.upsert') {
        await upsertDonation('donation_entries', supabase, event.payload, session.organizationId)
      }

      if (event.type === 'donation_entry.delete') {
        await deleteDonation('donation_entries', supabase, event.payload, session.organizationId)
      }

      if (event.type === 'donation_exit.upsert') {
        await upsertDonation('donation_exits', supabase, event.payload, session.organizationId)
      }

      if (event.type === 'donation_exit.delete') {
        await deleteDonation('donation_exits', supabase, event.payload, session.organizationId)
      }

      appliedEventIds.push(event.id)
    }

    return jsonResponse({ appliedEventIds })
  } catch (error) {
    return jsonResponse({ message: (error as Error).message }, 500)
  }
})
