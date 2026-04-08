interface SettingsTabProps {
  isPlatformAdmin: boolean
  periodicDays: number
  theme: 'light' | 'dark'
  onToggleTheme: () => void
}

export function SettingsTab({
  isPlatformAdmin,
  theme,
  onToggleTheme,
}: SettingsTabProps) {
  return (
    <article className="atlas-enter-soft atlas-elevate rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900">
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
        Ajustes e segurança
      </h3>

      <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
        <p className="text-sm text-slate-700 dark:text-slate-200">
          Tema atual: <strong>{theme === 'dark' ? 'escuro' : 'claro'}</strong>
        </p>
        <button
          type="button"
          onClick={onToggleTheme}
          className="mt-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700 dark:focus-visible:ring-cyan-700"
        >
          Alternar para {theme === 'dark' ? 'tema claro' : 'tema escuro'}
        </button>
      </div>

      <ul className="mt-3 space-y-2 text-sm text-slate-700 dark:text-slate-300">
        <li>- O sistema bloqueia dados sensíveis antes de salvar.</li>
        <li>- Quando a internet volta, os dados sobem sozinhos.</li>
        <li>- Se houver conflito, vale a última alteração.</li>
        {!isPlatformAdmin && (
          <li>
            - Você pode trocar o código de acesso. Sessões antigas podem ser encerradas.
          </li>
        )}
      </ul>
    </article>
  )
}
