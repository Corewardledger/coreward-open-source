import type { FormEvent } from 'react'

interface AccessScreenProps {
  codeInput: string
  setCodeInput: (value: string) => void
  orgNameInput: string
  setOrgNameInput: (value: string) => void
  segmentInput: string
  setSegmentInput: (value: string) => void
  needsProfile: boolean
  accessLoading: boolean
  flashMessage: string
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  onSubmit: (event: FormEvent) => void
}

export function AccessScreen({
  codeInput,
  setCodeInput,
  orgNameInput,
  setOrgNameInput,
  segmentInput,
  setSegmentInput,
  needsProfile,
  accessLoading,
  flashMessage,
  theme,
  onToggleTheme,
  onSubmit,
}: AccessScreenProps) {
  const shellClass =
    theme === 'dark'
      ? 'min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 px-4 py-8 text-slate-100 transition-colors'
      : 'min-h-screen bg-gradient-to-b from-slate-100 via-white to-slate-100 px-4 py-8 text-slate-900 transition-colors'

  return (
    <main className={shellClass}>
      <div className="mx-auto mb-4 flex w-full max-w-5xl justify-end">
        <button
          onClick={onToggleTheme}
          className="rounded-lg border border-slate-300 bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:border-slate-300 dark:hover:text-white"
        >
          Tema: {theme === 'dark' ? 'escuro' : 'claro'}
        </button>
      </div>
      <div className="mx-auto grid w-full max-w-5xl gap-6 md:grid-cols-2">
        <section className="atlas-enter rounded-2xl border border-slate-300 bg-gradient-to-br from-white to-slate-100 p-6 shadow-xl transition-colors dark:border-slate-800 dark:from-slate-900 dark:to-slate-800">
          <p className="text-xs uppercase tracking-[0.24em] text-cyan-700 dark:text-cyan-300">
            CoreWard Atlas
          </p>
          <h2 className="mt-3 text-3xl font-bold">Painel simples para ONGs locais</h2>
          <p className="mt-4 text-sm text-slate-700 dark:text-slate-300">
            Funciona sem internet e ajuda sua ONG a decidir rápido.
          </p>
          <ul className="mt-6 space-y-2 text-sm text-slate-700 dark:text-slate-300">
            <li>- Registre atendimentos em até 30 segundos</li>
            <li>- Controle entradas e saídas de doações</li>
            <li>- Receba alertas automáticos do AIE</li>
          </ul>
        </section>

        <section className="atlas-enter rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl transition-colors dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <h3 className="text-lg font-semibold">Entrar com código</h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Digite um código ATLAS. No primeiro acesso, informe nome e área da ONG.
          </p>

          <form className="mt-5 space-y-3" onSubmit={onSubmit}>
            <label className="block">
              <span className="text-sm font-medium">Código de acesso</span>
              <input
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:focus-visible:ring-cyan-700 dark:bg-slate-950 dark:text-slate-100"
                placeholder="ATLAS-XXXX-XXXX-XXXX"
                value={codeInput}
                onChange={(event) => setCodeInput(event.target.value.toUpperCase())}
                required
              />
            </label>

            {needsProfile && (
              <>
                <label className="block">
                  <span className="text-sm font-medium">Nome da ONG</span>
                  <input
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:focus-visible:ring-cyan-700 dark:bg-slate-950 dark:text-slate-100"
                    placeholder="Ex.: Amigos da Comunidade"
                    value={orgNameInput}
                    onChange={(event) => setOrgNameInput(event.target.value)}
                    required
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-medium">Área da ONG</span>
                  <input
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 transition focus:border-slate-900 dark:focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:focus-visible:ring-cyan-700 dark:bg-slate-950 dark:text-slate-100"
                    placeholder="Ex.: resgate animal, educação, social"
                    value={segmentInput}
                    onChange={(event) => setSegmentInput(event.target.value)}
                    required
                  />
                </label>
              </>
            )}

            <button
              type="submit"
              disabled={accessLoading}
              className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:scale-[1.01] hover:bg-slate-800 disabled:opacity-60 dark:bg-cyan-700 dark:hover:bg-cyan-600"
            >
              {accessLoading ? 'entrando...' : 'entrar'}
            </button>
          </form>
        </section>
      </div>

      {flashMessage && (
        <p className="atlas-fade mx-auto mt-5 w-full max-w-5xl rounded-lg border border-slate-300 bg-white/80 px-4 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-100">
          {flashMessage}
        </p>
      )}
    </main>
  )
}

