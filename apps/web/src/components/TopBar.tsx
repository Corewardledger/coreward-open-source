import clsx from 'clsx'

interface TopBarProps {
  organizationName: string
  online: boolean
  onRotateCode: () => void
  isPlatformAdmin: boolean
  theme: 'light' | 'dark'
  onToggleTheme: () => void
}

export function TopBar({
  organizationName,
  online,
  onRotateCode,
  isPlatformAdmin,
  theme,
  onToggleTheme,
}: TopBarProps) {
  const headerClass =
    theme === 'dark'
      ? 'sticky top-0 z-30 border-b border-slate-800 bg-slate-900/85 backdrop-blur transition-colors'
      : 'sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur transition-colors'

  return (
    <header className={headerClass}>
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
            CoreWard Atlas
          </p>
          <h1 className="max-w-[52vw] truncate text-base font-semibold text-slate-900 dark:text-slate-100 sm:max-w-none">
            {organizationName}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={clsx(
              'rounded-full px-3 py-1 text-xs font-semibold',
              online
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
            )}
          >
            {online ? 'com internet' : 'sem internet'}
          </span>

          <button
            onClick={onToggleTheme}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:text-slate-200 dark:hover:border-slate-300 dark:hover:text-white dark:focus-visible:ring-cyan-700"
          >
            Tema: {theme === 'dark' ? 'escuro' : 'claro'}
          </button>

          {!isPlatformAdmin && (
            <button
              onClick={onRotateCode}
              className="hidden rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:text-slate-200 dark:hover:border-slate-300 dark:hover:text-white dark:focus-visible:ring-cyan-700 sm:block"
            >
              trocar código
            </button>
          )}
        </div>
      </div>
    </header>
  )
}

