import type { FormEvent } from 'react'
import { DEFAULT_DONATION_CATEGORIES, DEFAULT_DONATION_UNITS } from '../lib/constants'
import type { DonationRecord } from '../types/domain'

interface DonationsTabProps {
  donationDirection: 'entry' | 'exit'
  setDonationDirection: (value: 'entry' | 'exit') => void
  donationCategory: string
  setDonationCategory: (value: string) => void
  donationQuantityInput: string
  setDonationQuantityInput: (value: string) => void
  donationAmountInput: string
  setDonationAmountInput: (value: string) => void
  donationUnit: string
  setDonationUnit: (value: string) => void
  donationDate: string
  setDonationDate: (value: string) => void
  donationNote: string
  setDonationNote: (value: string) => void
  records: DonationRecord[]
  onDeleteRecord: (record: DonationRecord) => void
  onSubmit: (event: FormEvent) => void
}

export function DonationsTab({
  donationDirection,
  setDonationDirection,
  donationCategory,
  setDonationCategory,
  donationQuantityInput,
  setDonationQuantityInput,
  donationAmountInput,
  setDonationAmountInput,
  donationUnit,
  setDonationUnit,
  donationDate,
  setDonationDate,
  donationNote,
  setDonationNote,
  records,
  onDeleteRecord,
  onSubmit,
}: DonationsTabProps) {
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[370px,1fr]">
      <form
        onSubmit={onSubmit}
        className="atlas-enter-soft atlas-elevate min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900"
      >
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Nova doação</h3>

        <label className="mt-3 block text-sm">
          Tipo
          <select
            value={donationDirection}
            onChange={(event) => setDonationDirection(event.target.value as 'entry' | 'exit')}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-cyan-700"
          >
            <option value="entry">entrada</option>
            <option value="exit">saída</option>
          </select>
        </label>

        <label className="mt-3 block text-sm">
          Categoria
          <select
            value={donationCategory}
            onChange={(event) => setDonationCategory(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-cyan-700"
          >
            {DEFAULT_DONATION_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>

        <label className="mt-3 block text-sm">
          Quantidade
          <input
            type="text"
            inputMode="decimal"
            value={donationQuantityInput}
            onChange={(event) => setDonationQuantityInput(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-cyan-700"
            placeholder="0"
          />
        </label>

        <label className="mt-3 block text-sm">
          Valor (R$)
          <input
            type="number"
            min={0}
            step="0.01"
            value={donationAmountInput}
            onChange={(event) => setDonationAmountInput(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-cyan-700"
          />
        </label>

        <label className="mt-3 block text-sm">
          Unidade
          <input
            list="atlas-units"
            value={donationUnit}
            onChange={(event) => setDonationUnit(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-cyan-700"
            placeholder="itens, kg, litros, cestas..."
          />
          <datalist id="atlas-units">
            {DEFAULT_DONATION_UNITS.map((unit) => (
              <option key={unit} value={unit} />
            ))}
          </datalist>
          <div className="mt-2 flex flex-wrap gap-2">
            {DEFAULT_DONATION_UNITS.map((unit) => (
              <button
                key={unit}
                type="button"
                onClick={() => setDonationUnit(unit)}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition active:scale-[0.98] ${
                  donationUnit === unit
                    ? 'border-cyan-500 bg-cyan-50 text-cyan-700 dark:border-cyan-400 dark:bg-cyan-950/40 dark:text-cyan-100'
                    : 'border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {unit}
              </button>
            ))}
          </div>
        </label>

        <label className="mt-3 block text-sm">
          Data
          <input
            type="date"
            value={donationDate}
            onChange={(event) => setDonationDate(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-cyan-700"
            required
          />
        </label>

        <label className="mt-3 block text-sm">
          Anotação (opcional)
          <textarea
            value={donationNote}
            onChange={(event) => setDonationNote(event.target.value)}
            className="mt-1 h-24 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-cyan-700"
            placeholder="Não coloque dados sensíveis."
          />
        </label>

        <button className="mt-3 w-full rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white transition hover:scale-[1.01] hover:bg-slate-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:bg-cyan-700 dark:hover:bg-cyan-600 dark:focus-visible:ring-cyan-700">
          Salvar doação
        </button>
      </form>

      <article className="atlas-enter-soft atlas-elevate min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Últimas doações
        </h3>
        <div className="mt-3 max-w-full overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm dark:text-slate-100 md:min-w-[720px]">
            <thead className="text-left text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2">Data</th>
                <th className="py-2">Direção</th>
                <th className="py-2">Categoria</th>
                <th className="py-2">Qtd.</th>
                <th className="py-2">R$</th>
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
                  <td className="py-2">{record.happenedOn}</td>
                  <td className="py-2">{record.direction === 'entry' ? 'entrada' : 'saída'}</td>
                  <td className="py-2">{record.category}</td>
                  <td className="py-2">{record.quantity}</td>
                  <td className="py-2">{record.amountBrl.toFixed(2)}</td>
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

