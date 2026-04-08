import { StatCard } from './StatCard'
import type { AieAlert } from '../types/domain'

interface DashboardTabProps {
  attendancesCount: number
  beneficiaries: number
  entriesTotal: number
  exitsTotal: number
  alerts: AieAlert[]
}

export function DashboardTab({
  attendancesCount,
  beneficiaries,
  entriesTotal,
  exitsTotal,
  alerts,
}: DashboardTabProps) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Atendimentos"
          value={String(attendancesCount)}
          hint={`${beneficiaries} pessoas ou animais no período`}
        />
        <StatCard
          label="Entradas"
          value={entriesTotal.toFixed(2)}
          hint="valor + quantidade"
        />
        <StatCard
          label="Saídas"
          value={exitsTotal.toFixed(2)}
          hint="valor + quantidade"
        />
        <StatCard
          label="Saldo"
          value={(entriesTotal - exitsTotal).toFixed(2)}
          hint="saldo do período"
        />
      </div>

      <article className="atlas-enter-soft atlas-elevate rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Alertas do AIE
        </h3>
        {alerts.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Sem avisos agora.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {alerts.slice(0, 8).map((alert) => (
              <li key={alert.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {alert.title}{' '}
                  <span className="text-xs text-slate-500 dark:text-slate-400">[{alert.severity}]</span>
                </p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{alert.description}</p>
              </li>
            ))}
          </ul>
        )}
      </article>
    </div>
  )
}
