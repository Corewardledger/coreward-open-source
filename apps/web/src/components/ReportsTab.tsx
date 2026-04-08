interface ReportsTabProps {
  onExportAttendanceCsv: () => void
  onExportDonationCsv: () => void
  onExportPdf: () => void
}

export function ReportsTab({
  onExportAttendanceCsv,
  onExportDonationCsv,
  onExportPdf,
}: ReportsTabProps) {
  return (
    <article className="atlas-enter-soft atlas-elevate rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900">
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
        Relatórios
      </h3>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        Baixe PDF ou CSV com os dados da ONG.
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <button
          onClick={onExportAttendanceCsv}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Baixar CSV de atendimentos
        </button>
        <button
          onClick={onExportDonationCsv}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Baixar CSV de doações
        </button>
        <button
          onClick={onExportPdf}
          className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 dark:bg-cyan-700 dark:hover:bg-cyan-600"
        >
          Baixar PDF resumido
        </button>
      </div>
    </article>
  )
}
