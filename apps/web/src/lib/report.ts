import jsPDF from 'jspdf'
import { format } from 'date-fns'
import type { AttendanceRecord, DonationRecord } from '../types/domain'

function sanitizeCsvCell(value: string | number): string {
  const raw = String(value)
  const normalized = raw.replaceAll('\r', ' ').replaceAll('\n', ' ')
  if (/^[=+\-@]/.test(normalized) || normalized.startsWith('\t')) {
    return `'${normalized}`
  }
  return normalized
}

function toCsvLine(values: Array<string | number>): string {
  return values
    .map((value) => `"${sanitizeCsvCell(value).replaceAll('"', '""')}"`)
    .join(',')
}

export function exportAttendancesCsv(records: AttendanceRecord[]): void {
  const header = toCsvLine([
    'id',
    'tipo_servico',
    'beneficiarios',
    'data',
    'observacao',
    'atualizado_em',
  ])
  const lines = records.map((record) =>
    toCsvLine([
      record.id,
      record.serviceType,
      record.beneficiaryCount,
      record.attendedOn,
      record.note ?? '',
      record.updatedAt,
    ]),
  )
  downloadBlob([
    [header, ...lines].join('\n')
  ], `atendimentos-${format(new Date(), 'yyyy-MM-dd')}.csv`, 'text/csv;charset=utf-8;')
}

export function exportDonationsCsv(records: DonationRecord[]): void {
  const header = toCsvLine([
    'id',
    'direcao',
    'categoria',
    'quantidade',
    'valor_brl',
    'unidade',
    'data',
    'observacao',
    'atualizado_em',
  ])
  const lines = records.map((record) =>
    toCsvLine([
      record.id,
      record.direction,
      record.category,
      record.quantity,
      record.amountBrl,
      record.unit,
      record.happenedOn,
      record.note ?? '',
      record.updatedAt,
    ]),
  )
  downloadBlob([
    [header, ...lines].join('\n')
  ], `doacoes-${format(new Date(), 'yyyy-MM-dd')}.csv`, 'text/csv;charset=utf-8;')
}

export function exportSummaryPdf(
  organizationName: string,
  attendances: AttendanceRecord[],
  donations: DonationRecord[],
): void {
  const doc = new jsPDF()
  const today = format(new Date(), 'dd/MM/yyyy HH:mm')

  const attendanceTotal = attendances.reduce(
    (sum, item) => sum + item.beneficiaryCount,
    0,
  )
  const totalEntries = donations
    .filter((item) => item.direction === 'entry')
    .reduce((sum, item) => sum + item.amountBrl + item.quantity, 0)

  const totalExits = donations
    .filter((item) => item.direction === 'exit')
    .reduce((sum, item) => sum + item.amountBrl + item.quantity, 0)

  doc.setFontSize(16)
  doc.text('CoreWard Atlas - Relatório da ONG', 14, 20)
  doc.setFontSize(11)
  doc.text(`ONG: ${organizationName}`, 14, 30)
  doc.text(`Gerado em: ${today}`, 14, 37)

  doc.setFontSize(12)
  doc.text(`Atendimentos registrados: ${attendances.length}`, 14, 50)
  doc.text(`Pessoas/animais atendidos: ${attendanceTotal}`, 14, 58)
  doc.text(`Entradas totais (valor+quantidade): ${totalEntries.toFixed(2)}`, 14, 66)
  doc.text(`Saídas totais (valor+quantidade): ${totalExits.toFixed(2)}`, 14, 74)
  doc.text(`Saldo estimado: ${(totalEntries - totalExits).toFixed(2)}`, 14, 82)

  doc.setFontSize(10)
  doc.text('Relatório simples gerado automaticamente pelo CoreWard Atlas.', 14, 95)

  doc.save(`relatorio-ong-${format(new Date(), 'yyyy-MM-dd')}.pdf`)
}

function downloadBlob(parts: BlobPart[], filename: string, mimeType: string): void {
  const blob = new Blob(parts, { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
