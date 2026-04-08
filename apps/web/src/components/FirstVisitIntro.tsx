interface FirstVisitIntroProps {
  theme: 'light' | 'dark'
  exiting: boolean
  onSkip: () => void
}

export function FirstVisitIntro({ theme, exiting, onSkip }: FirstVisitIntroProps) {
  return (
    <div
      className={`atlas-intro-shell ${theme === 'dark' ? 'atlas-intro-shell-dark' : ''} ${
        exiting ? 'atlas-intro-exit' : ''
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="atlas-intro-grid" />
      <div className="atlas-intro-orb atlas-intro-orb-a" />
      <div className="atlas-intro-orb atlas-intro-orb-b" />
      <div className="atlas-intro-orb atlas-intro-orb-c" />
      <div className="atlas-intro-orbit-ring" />

      <div className="atlas-intro-content">
        <p className="atlas-intro-kicker">CoreWard AidFlow</p>
        <h2 className="atlas-intro-title">Design humano para gestão social eficiente</h2>
        <p className="atlas-intro-subtitle">
          Visual claro, movimento fluido e decisões orientadas por dados.
        </p>
        <button type="button" className="atlas-intro-skip" onClick={onSkip}>
          continuar
        </button>
      </div>
    </div>
  )
}
