import { format } from 'date-fns'
import type { AieAlert, GptInsight } from '../types/domain'

interface InsightsTabProps {
  alerts: AieAlert[]
  insights: GptInsight[]
  organizationId: string
  periodicDays: number
}

function sanitizeInsightText(text: string): string {
  return text.replace(/\uFFFD/g, '')
}

export function InsightsTab({
  alerts,
  insights,
  organizationId,
  periodicDays,
}: InsightsTabProps) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <article className="atlas-enter-soft atlas-elevate rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Monitoramento Operacional
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Acompanhamento contínuo de riscos e tendências.
        </p>

        {alerts.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            Nenhum alerta operacional no momento.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {alerts.map((alert) => (
              <li key={alert.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {alert.title}{' '}
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    [{alert.severity}]
                  </span>
                </p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{alert.description}</p>
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="atlas-enter-soft atlas-elevate rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Recomenda\u00E7\u00F5es Inteligentes
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Gera\u00E7\u00E3o autom\u00E1tica em evento cr\u00EDtico ou a cada {periodicDays} dias.
        </p>

        {insights.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            Ainda não há sugestões.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {insights
              .filter((item) => item.organizationId === organizationId)
              .slice(0, 8)
              .map((insight) => (
                <li key={insight.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {insight.reason === 'critical'
                      ? 'Atualiza\u00E7\u00E3o por evento cr\u00EDtico'
                      : 'Resumo autom\u00E1tico'}
                  </p>
                  <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                    {sanitizeInsightText(insight.summary)}
                  </p>
                  <ul className="mt-2 list-disc pl-5 text-sm text-slate-600 dark:text-slate-300">
                    {insight.actions.map((action) => (
                      <li key={action}>{sanitizeInsightText(action)}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    prioridade: {insight.urgency} | custo: R${insight.costBrl.toFixed(2)} | criado em{' '}
                    {format(new Date(insight.generatedAt), 'dd/MM/yyyy HH:mm')}
                  </p>
                </li>
              ))}
          </ul>
        )}
      </article>
    </div>
  )
}
