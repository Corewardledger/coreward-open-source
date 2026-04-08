import { StatCard } from './StatCard'
import type { PlatformMetrics } from '../types/domain'

interface PlatformTabProps {
  metrics: PlatformMetrics | null
}

export function PlatformTab({ metrics }: PlatformTabProps) {
  return (
    <article className="atlas-enter rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900">
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
        Painel geral
      </h3>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        Mostra só números gerais. Não mostra dados detalhados das ONGs.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="ONGs ativas"
          value={String(metrics?.organizations ?? 0)}
          hint="meta principal agora"
        />
        <StatCard
          label="Atendimentos 30d"
          value={String(metrics?.attendancesLast30Days ?? 0)}
        />
        <StatCard
          label="Entradas 30d"
          value={String(metrics?.donationsEntriesLast30Days ?? 0)}
        />
        <StatCard label="Saídas 30d" value={String(metrics?.donationsExitsLast30Days ?? 0)} />
        <StatCard
          label="Alertas graves"
          value={String(metrics?.criticalAlertsLast30Days ?? 0)}
        />
      </div>
    </article>
  )
}
