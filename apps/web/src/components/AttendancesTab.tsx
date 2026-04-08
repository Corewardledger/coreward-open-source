import type { FormEvent } from 'react'
import { DEFAULT_SERVICE_TYPES } from '../lib/constants'
import type { AttendanceRecord } from '../types/domain'

interface AttendancesTabProps {
  attendanceType: string
  setAttendanceType: (value: string) => void
  attendanceCount: number
  setAttendanceCount: (value: number) => void
  attendanceDate: string
  setAttendanceDate: (value: string) => void
  attendanceNote: string
  setAttendanceNote: (value: string) => void
  records: AttendanceRecord[]
  onDeleteRecord: (record: AttendanceRecord) => void
  onSubmit: (event: FormEvent) => void
}

export function AttendancesTab({
  attendanceType,
  setAttendanceType,
  attendanceCount,
  setAttendanceCount,
  attendanceDate,
  setAttendanceDate,
  attendanceNote,
  setAttendanceNote,
  records,
  onDeleteRecord,
  onSubmit,
}: AttendancesTabProps) {
  return (
    <div className="grid gap-4 xl:grid-cols-[370px,1fr]">
      <form
        onSubmit={onSubmit}
        className="atlas-enter-soft atlas-elevate rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900"
      >
        <h3 className="text-base font-semibold dark:text-slate-100">Novo atendimento</h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Leva cerca de 30 segundos.
        </p>

        <label className="mt-3 block text-sm">
          Tipo de atendimento
          <select
            value={attendanceType}
            onChange={(event) => setAttendanceType(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-cyan-700"
          >
            {DEFAULT_SERVICE_TYPES.map((serviceType) => (
              <option key={serviceType} value={serviceType}>
                {serviceType}
              </option>
            ))}
          </select>
        </label>

        <label className="mt-3 block text-sm">
          Quantidade atendida
          <input
            type="number"
            min={1}
            value={attendanceCount}
            onChange={(event) => setAttendanceCount(Number(event.target.value))}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-cyan-700"
            required
          />
        </label>

        <label className="mt-3 block text-sm">
          Data
          <input
            type="date"
            value={attendanceDate}
            onChange={(event) => setAttendanceDate(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-cyan-700"
            required
          />
        </label>

        <label className="mt-3 block text-sm">
          Anotação (opcional)
          <textarea
            value={attendanceNote}
            onChange={(event) => setAttendanceNote(event.target.value)}
            className="mt-1 h-24 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-cyan-700"
            placeholder="Não coloque CPF, telefone, e-mail ou endereço."
          />
        </label>

        <button className="mt-3 w-full rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white transition hover:scale-[1.01] hover:bg-slate-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:bg-cyan-700 dark:hover:bg-cyan-600 dark:focus-visible:ring-cyan-700">
          salvar atendimento
        </button>
      </form>

      <article className="atlas-enter-soft atlas-elevate rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900">
        <h3 className="text-base font-semibold dark:text-slate-100">Últimos atendimentos</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm dark:text-slate-100">
            <thead className="text-left text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2">Data</th>
                <th className="py-2">Tipo</th>
                <th className="py-2">Qtd.</th>
                <th className="py-2">Nota</th>
                <th className="py-2 text-right">Ação</th>
              </tr>
            </thead>
            <tbody>
              {records.slice(0, 50).map((record) => (
                <tr
                  key={record.id}
                  className="border-t border-slate-100 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40"
                >
                  <td className="py-2">{record.attendedOn}</td>
                  <td className="py-2">{record.serviceType}</td>
                  <td className="py-2">{record.beneficiaryCount}</td>
                  <td className="py-2 text-slate-600 dark:text-slate-300">{record.note ?? '-'}</td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteRecord(record)}
                      className="rounded-md border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/30 dark:focus-visible:ring-rose-700"
                    >
                      excluir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </div>
  )
}

