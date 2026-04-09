import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import {
  isUuid,
  normalizeIsoDate,
  normalizeIsoTimestamp,
  normalizeText,
} from '../_shared/security.ts'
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

interface RejectedEvent {
  id: string
  reason: string
}

type EventType = IncomingEvent['type']

interface ValidatedEventBase {
  id: string
  organizationId: string
  type: EventType
  occurredAt: string
}

interface ValidatedAttendanceUpsert extends ValidatedEventBase {
  type: 'attendance.upsert'
  serviceType: string
  beneficiaryCount: number
  attendedOn: string
  note: string | null
  updatedAt: string
}

interface ValidatedAttendanceDelete extends ValidatedEventBase {
  type: 'attendance.delete'
  updatedAt: string
}

interface ValidatedDonationUpsert extends ValidatedEventBase {
  type: 'donation_entry.upsert' | 'donation_exit.upsert'
  category: string
  quantity: number
  amountBrl: number
  unit: string
  happenedOn: string
  note: string | null
  updatedAt: string
}

interface ValidatedDonationDelete extends ValidatedEventBase {
  type: 'donation_entry.delete' | 'donation_exit.delete'
  updatedAt: string
}

type ValidatedSyncEvent =
  | ValidatedAttendanceUpsert
  | ValidatedAttendanceDelete
  | ValidatedDonationUpsert
  | ValidatedDonationDelete

const MAX_EVENTS_PER_REQUEST = 100
const MAX_NOTE_LENGTH = 500
const MAX_SERVICE_TYPE_LENGTH = 80
const MAX_CATEGORY_LENGTH = 80
const MAX_UNIT_LENGTH = 32
const MAX_AMOUNT_BRL = 999999999
const MAX_QUANTITY = 999999999

function isEventType(value: unknown): value is EventType {
  return (
    value === 'attendance.upsert' ||
    value === 'attendance.delete' ||
    value === 'donation_entry.upsert' ||
    value === 'donation_entry.delete' ||
    value === 'donation_exit.upsert' ||
    value === 'donation_exit.delete'
  )
}

function getObjectPayload(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  return value as Record<string, unknown>
}

function rejectEvent(id: string, reason: string, rejectedEvents: RejectedEvent[]) {
  rejectedEvents.push({ id, reason })
}

function validateEvent(event: IncomingEvent, sessionOrganizationId: string): {
  event: ValidatedSyncEvent | null
  rejectionReason: string | null
} {
  const payload = getObjectPayload(event.payload)
  if (!payload) {
    return { event: null, rejectionReason: 'invalid_payload' }
  }

  if (!isUuid(event.id)) {
    return { event: null, rejectionReason: 'invalid_uuid' }
  }

  if (!isUuid(event.organizationId)) {
    return { event: null, rejectionReason: 'invalid_uuid' }
  }

  if (event.organizationId !== sessionOrganizationId) {
    return { event: null, rejectionReason: 'org_mismatch' }
  }

  if (!isEventType(event.type)) {
    return { event: null, rejectionReason: 'invalid_type' }
  }

  const occurredAt = normalizeIsoTimestamp(event.occurredAt)
  if (!occurredAt) {
    return { event: null, rejectionReason: 'invalid_date' }
  }

  const payloadId = payload.id
  if (payloadId !== undefined) {
    if (!isUuid(payloadId)) {
      return { event: null, rejectionReason: 'invalid_uuid' }
    }
    if (payloadId !== event.id) {
      return { event: null, rejectionReason: 'id_mismatch' }
    }
  }

  const base: ValidatedEventBase = {
    id: event.id,
    organizationId: sessionOrganizationId,
    type: event.type,
    occurredAt,
  }

  if (event.type === 'attendance.upsert') {
    const serviceType = normalizeText(payload.serviceType, MAX_SERVICE_TYPE_LENGTH)
    const updatedAt = normalizeIsoTimestamp(payload.updatedAt)
    const attendedOn = normalizeIsoDate(payload.attendedOn)
    const note =
      payload.note === undefined ? null : normalizeText(payload.note, MAX_NOTE_LENGTH)

    const beneficiaryCount = Number(payload.beneficiaryCount)
    const validBeneficiaryCount =
      Number.isInteger(beneficiaryCount) &&
      beneficiaryCount > 0 &&
      beneficiaryCount <= MAX_AMOUNT_BRL

    if (
      !serviceType ||
      !updatedAt ||
      !attendedOn ||
      !validBeneficiaryCount ||
      (payload.note !== undefined && note === null)
    ) {
      return { event: null, rejectionReason: 'invalid_value' }
    }

    return {
      event: {
        ...base,
        type: 'attendance.upsert',
        serviceType,
        beneficiaryCount,
        attendedOn,
        note,
        updatedAt,
      },
      rejectionReason: null,
    }
  }

  if (event.type === 'attendance.delete') {
    const updatedAt = normalizeIsoTimestamp(payload.updatedAt)
    if (!updatedAt) {
      return { event: null, rejectionReason: 'invalid_date' }
    }

    return {
      event: {
        ...base,
        type: 'attendance.delete',
        updatedAt,
      },
      rejectionReason: null,
    }
  }

  if (event.type === 'donation_entry.upsert' || event.type === 'donation_exit.upsert') {
    const category = normalizeText(payload.category, MAX_CATEGORY_LENGTH)
    const unit = payload.unit === undefined ? 'itens' : normalizeText(payload.unit, MAX_UNIT_LENGTH)
    const updatedAt = normalizeIsoTimestamp(payload.updatedAt)
    const happenedOn = normalizeIsoDate(payload.happenedOn)
    const note =
      payload.note === undefined ? null : normalizeText(payload.note, MAX_NOTE_LENGTH)

    const quantity = Number(payload.quantity ?? 0)
    const amountBrl = Number(payload.amountBrl ?? 0)
    const validQuantity = Number.isFinite(quantity) && quantity >= 0 && quantity <= MAX_QUANTITY
    const validAmount = Number.isFinite(amountBrl) && amountBrl >= 0 && amountBrl <= MAX_AMOUNT_BRL

    if (
      !category ||
      !updatedAt ||
      !happenedOn ||
      !validQuantity ||
      !validAmount ||
      (payload.unit !== undefined && !unit) ||
      (payload.note !== undefined && note === null)
    ) {
      return { event: null, rejectionReason: 'invalid_value' }
    }

    return {
      event: {
        ...base,
        type: event.type,
        category,
        quantity,
        amountBrl,
        unit: unit ?? 'itens',
        happenedOn,
        note,
        updatedAt,
      },
      rejectionReason: null,
    }
  }

  const updatedAt = normalizeIsoTimestamp(payload.updatedAt)
  if (!updatedAt) {
    return { event: null, rejectionReason: 'invalid_date' }
  }

  return {
    event: {
      ...base,
      type: event.type,
      updatedAt,
    },
    rejectionReason: null,
  }
}

function redactedPayload(event: ValidatedSyncEvent) {
  if (event.type === 'attendance.delete' || event.type === 'donation_entry.delete' || event.type === 'donation_exit.delete') {
    return {
      id: event.id,
      updatedAt: event.updatedAt,
      deleted: true,
    }
  }

  if (event.type === 'attendance.upsert') {
    return {
      id: event.id,
      serviceType: event.serviceType,
      beneficiaryCount: event.beneficiaryCount,
      attendedOn: event.attendedOn,
      updatedAt: event.updatedAt,
      noteRedacted: Boolean(event.note),
    }
  }

  return {
    id: event.id,
    category: event.category,
    quantity: event.quantity,
    amountBrl: event.amountBrl,
    unit: event.unit,
    happenedOn: event.happenedOn,
    updatedAt: event.updatedAt,
    noteRedacted: Boolean(event.note),
  }
}

async function upsertAttendance(
  supabase: ReturnType<typeof adminClient>,
  event: ValidatedAttendanceUpsert,
) {
  const { data: existing } = await supabase
    .from('attendances')
    .select('updated_at')
    .eq('id', event.id)
    .maybeSingle()

  if (existing?.updated_at && new Date(existing.updated_at) > new Date(event.updatedAt)) {
    return
  }

  const { error } = await supabase.from('attendances').upsert({
    id: event.id,
    organization_id: event.organizationId,
    service_type: event.serviceType,
    beneficiary_count: event.beneficiaryCount,
    attended_on: event.attendedOn,
    note: event.note,
    updated_at: event.updatedAt,
  })

  if (error) {
    throw new Error(`Falha ao atualizar atendimento ${event.id}.`)
  }
}

async function upsertDonation(
  table: 'donation_entries' | 'donation_exits',
  supabase: ReturnType<typeof adminClient>,
  event: ValidatedDonationUpsert,
) {
  const { data: existing } = await supabase
    .from(table)
    .select('updated_at')
    .eq('id', event.id)
    .maybeSingle()

  if (existing?.updated_at && new Date(existing.updated_at) > new Date(event.updatedAt)) {
    return
  }

  const { error } = await supabase.from(table).upsert({
    id: event.id,
    organization_id: event.organizationId,
    category: event.category,
    quantity: event.quantity,
    amount_brl: event.amountBrl,
    unit: event.unit,
    happened_on: event.happenedOn,
    note: event.note,
    updated_at: event.updatedAt,
  })

  if (error) {
    throw new Error(`Falha ao atualizar doacao ${event.id}.`)
  }
}

async function deleteAttendance(
  supabase: ReturnType<typeof adminClient>,
  event: ValidatedAttendanceDelete,
) {
  const { data: existing } = await supabase
    .from('attendances')
    .select('updated_at')
    .eq('id', event.id)
    .maybeSingle()

  if (existing?.updated_at && new Date(existing.updated_at) > new Date(event.updatedAt)) {
    return
  }

  const { error } = await supabase
    .from('attendances')
    .delete()
    .eq('id', event.id)
    .eq('organization_id', event.organizationId)

  if (error) {
    throw new Error(`Falha ao excluir atendimento ${event.id}.`)
  }
}

async function deleteDonation(
  table: 'donation_entries' | 'donation_exits',
  supabase: ReturnType<typeof adminClient>,
  event: ValidatedDonationDelete,
) {
  const { data: existing } = await supabase
    .from(table)
    .select('updated_at')
    .eq('id', event.id)
    .maybeSingle()

  if (existing?.updated_at && new Date(existing.updated_at) > new Date(event.updatedAt)) {
    return
  }

  const { error } = await supabase
    .from(table)
    .delete()
    .eq('id', event.id)
    .eq('organization_id', event.organizationId)

  if (error) {
    throw new Error(`Falha ao excluir doacao ${event.id}.`)
  }
}

async function deleteSyncEventLog(
  supabase: ReturnType<typeof adminClient>,
  event: ValidatedSyncEvent,
) {
  await supabase
    .from('sync_events')
    .delete()
    .eq('id', event.id)
    .eq('organization_id', event.organizationId)
    .catch(() => undefined)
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

    const body = (await request.json().catch(() => null)) as { events?: IncomingEvent[] } | null
    if (!body || !Array.isArray(body.events)) {
      return jsonResponse(request, { message: 'Formato invalido.' }, 400)
    }

    if (body.events.length > MAX_EVENTS_PER_REQUEST) {
      return jsonResponse(
        request,
        { message: `Maximo de ${MAX_EVENTS_PER_REQUEST} eventos por requisicao.` },
        413,
      )
    }

    const supabase = adminClient()
    const appliedEventIds: string[] = []
    const rejectedEvents: RejectedEvent[] = []

    for (const rawEvent of body.events) {
      const eventId = isUuid(rawEvent?.id) ? rawEvent.id : 'unknown'

      try {
        const validation = validateEvent(rawEvent, session.organizationId)
        if (!validation.event) {
          rejectEvent(eventId, validation.rejectionReason ?? 'invalid_event', rejectedEvents)
          continue
        }

        const event = validation.event
        const { error: syncEventError } = await supabase.from('sync_events').insert({
          id: event.id,
          organization_id: session.organizationId,
          event_type: event.type,
          payload: redactedPayload(event),
          event_timestamp: event.occurredAt,
          applied_at: new Date().toISOString(),
        })

        if (syncEventError) {
          if (syncEventError.code === '23505') {
            appliedEventIds.push(event.id)
            continue
          }

          rejectEvent(event.id, 'log_failed', rejectedEvents)
          continue
        }

        try {
          if (event.type === 'attendance.upsert') {
            await upsertAttendance(supabase, event)
          } else if (event.type === 'attendance.delete') {
            await deleteAttendance(supabase, event)
          } else if (event.type === 'donation_entry.upsert') {
            await upsertDonation('donation_entries', supabase, event)
          } else if (event.type === 'donation_entry.delete') {
            await deleteDonation('donation_entries', supabase, event)
          } else if (event.type === 'donation_exit.upsert') {
            await upsertDonation('donation_exits', supabase, event)
          } else if (event.type === 'donation_exit.delete') {
            await deleteDonation('donation_exits', supabase, event)
          }

          appliedEventIds.push(event.id)
        } catch {
          await deleteSyncEventLog(supabase, event)
          rejectEvent(event.id, 'db_error', rejectedEvents)
        }
      } catch {
        rejectEvent(eventId, 'invalid_event', rejectedEvents)
      }
    }

    return jsonResponse(request, { appliedEventIds, rejectedEvents })
  } catch {
    return jsonResponse(request, { message: 'Erro inesperado.' }, 500)
  }
})
