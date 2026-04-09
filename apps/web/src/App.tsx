import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { differenceInHours } from 'date-fns'
import { AccessScreen } from './components/AccessScreen'
import { AttendancesTab } from './components/AttendancesTab'
import { DashboardTab } from './components/DashboardTab'
import { DonationsTab } from './components/DonationsTab'
import { InsightsTab } from './components/InsightsTab'
import { PlatformTab } from './components/PlatformTab'
import { ReportsTab } from './components/ReportsTab'
import { SettingsTab } from './components/SettingsTab'
import { TopBar } from './components/TopBar'
import { useOnlineStatus } from './hooks/useOnlineStatus'
import { runAie } from './lib/aie'
import {
  activateCode,
  fetchPlatformMetrics,
  generateGptInsight,
  rotateCode,
  syncEvents,
} from './lib/api'
import {
  DEFAULT_DONATION_CATEGORIES,
  DEFAULT_SERVICE_TYPES,
  GPT_PERIODIC_DAYS,
  STORAGE_KEYS,
} from './lib/constants'
import {
  clearAllQueuedEvents,
  enqueueEvent,
  listQueuedEvents,
  removeQueuedEvents,
} from './lib/offline'
import { detectSensitiveContent } from './lib/pii'
import {
  exportAttendancesCsv,
  exportDonationsCsv,
  exportSummaryPdf,
} from './lib/report'
import { readJson, removeKey, writeJson } from './lib/storage'
import type {
  AttendanceRecord,
  DonationRecord,
  GptInsight,
  PlatformMetrics,
  Session,
  SyncEvent,
} from './types/domain'

type TabKey =
  | 'dashboard'
  | 'attendances'
  | 'donations'
  | 'insights'
  | 'reports'
  | 'settings'
  | 'platform'

type ThemeMode = 'light' | 'dark'

const TAB_SHORT_LABEL: Record<TabKey, string> = {
  dashboard: 'resumo',
  attendances: 'atend.',
  donations: 'doações',
  insights: 'ideias',
  reports: 'relat.',
  settings: 'ajustes',
  platform: 'central',
}

const DEVICE_ID_KEY = 'atlas.deviceId'
const LAST_CRITICAL_FINGERPRINT_KEY = 'atlas.lastCriticalFingerprint'

function todayYmd(): string {
  return new Date().toISOString().slice(0, 10)
}

function orgScopedKey(baseKey: string, organizationId: string): string {
  return `${baseKey}:${organizationId}`
}

function getOrCreateDeviceId(): string {
  const existing = localStorage.getItem(DEVICE_ID_KEY)
  if (existing) return existing
  const next = crypto.randomUUID()
  localStorage.setItem(DEVICE_ID_KEY, next)
  return next
}

function clearKeysByPrefix(prefix: string): void {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i)
    if (key?.startsWith(prefix)) {
      keys.push(key)
    }
  }
  for (const key of keys) {
    localStorage.removeItem(key)
  }
}

function App() {
  const online = useOnlineStatus()
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard')
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'light'
    const stored = window.localStorage.getItem(STORAGE_KEYS.theme)
    if (stored === 'light' || stored === 'dark') return stored
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })
  const [session, setSession] = useState<Session | null>(() =>
    readJson<Session | null>(STORAGE_KEYS.session, null),
  )

  const [attendances, setAttendances] = useState<AttendanceRecord[]>(() =>
    readJson<AttendanceRecord[]>(STORAGE_KEYS.attendances, []),
  )
  const [donations, setDonations] = useState<DonationRecord[]>(() =>
    readJson<DonationRecord[]>(STORAGE_KEYS.donations, []),
  )
  const [insights, setInsights] = useState<GptInsight[]>(() =>
    readJson<GptInsight[]>(STORAGE_KEYS.insights, []),
  )
  const [platformMetrics, setPlatformMetrics] = useState<PlatformMetrics | null>(null)
  const [flashMessage, setFlashMessage] = useState('')

  const [codeInput, setCodeInput] = useState('')
  const [orgNameInput, setOrgNameInput] = useState('')
  const [segmentInput, setSegmentInput] = useState('')
  const [needsProfile, setNeedsProfile] = useState(false)
  const [accessLoading, setAccessLoading] = useState(false)

  const [attendanceType, setAttendanceType] = useState(DEFAULT_SERVICE_TYPES[0] ?? 'outros')
  const [attendanceCount, setAttendanceCount] = useState(1)
  const [attendanceDate, setAttendanceDate] = useState(todayYmd())
  const [attendanceNote, setAttendanceNote] = useState('')

  const [donationDirection, setDonationDirection] = useState<'entry' | 'exit'>('entry')
  const [donationCategory, setDonationCategory] = useState(
    DEFAULT_DONATION_CATEGORIES[0] ?? 'outros',
  )
  const [donationQuantityInput, setDonationQuantityInput] = useState('')
  const [donationAmountInput, setDonationAmountInput] = useState('0')
  const [donationUnit, setDonationUnit] = useState('itens')
  const [donationDate, setDonationDate] = useState(todayYmd())
  const [donationNote, setDonationNote] = useState('')

  const gptRunningRef = useRef(false)

  useEffect(() => {
    writeJson(STORAGE_KEYS.attendances, attendances)
  }, [attendances])

  useEffect(() => {
    writeJson(STORAGE_KEYS.donations, donations)
  }, [donations])

  useEffect(() => {
    writeJson(STORAGE_KEYS.insights, insights)
  }, [insights])

  useEffect(() => {
    if (!session) {
      removeKey(STORAGE_KEYS.session)
      return
    }
    writeJson(STORAGE_KEYS.session, session)
  }, [session])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.documentElement.classList.toggle('light', theme === 'light')
    document.documentElement.setAttribute('data-theme', theme)
    document.body.classList.toggle('dark', theme === 'dark')
    document.body.classList.toggle('light', theme === 'light')
    document.body.setAttribute('data-theme', theme)
    localStorage.setItem(STORAGE_KEYS.theme, theme)
  }, [theme])

  const orgAttendances = useMemo(() => {
    if (!session?.organizationId) return []
    return attendances.filter((item) => item.organizationId === session.organizationId)
  }, [attendances, session?.organizationId])

  const orgDonations = useMemo(() => {
    if (!session?.organizationId) return []
    return donations.filter((item) => item.organizationId === session.organizationId)
  }, [donations, session?.organizationId])

  const alerts = useMemo(() => {
    if (!session?.organizationId || session.isPlatformAdmin) return []
    return runAie(session.organizationId, orgAttendances, orgDonations)
  }, [session?.organizationId, session?.isPlatformAdmin, orgAttendances, orgDonations])

  const attendanceBeneficiaries = orgAttendances.reduce(
    (sum, item) => sum + item.beneficiaryCount,
    0,
  )
  const entriesTotal = orgDonations
    .filter((item) => item.direction === 'entry')
    .reduce((sum, item) => sum + item.quantity + item.amountBrl, 0)
  const exitsTotal = orgDonations
    .filter((item) => item.direction === 'exit')
    .reduce((sum, item) => sum + item.quantity + item.amountBrl, 0)

  const flushQueue = useCallback(async () => {
    if (!session?.organizationId || !online || session.isPlatformAdmin) return

    const queued = await listQueuedEvents(session.organizationId)
    if (queued.length === 0) return

    try {
      const response = await syncEvents(session.sessionToken, queued)
      const rejectedDropIds = (response.rejectedEvents ?? [])
        .filter((item) => item.reason !== 'db_error' && item.reason !== 'log_failed')
        .map((item) => item.id)
      const idsToRemove = Array.from(new Set([...response.appliedEventIds, ...rejectedDropIds]))

      await removeQueuedEvents(idsToRemove)
      setFlashMessage(
        `Dados enviados (${response.appliedEventIds.length} registros, ${rejectedDropIds.length} rejeitados).`,
      )
    } catch {
      setFlashMessage('Sem internet agora. Seus dados estão salvos e vão subir depois.')
    }
  }, [online, session?.isPlatformAdmin, session?.organizationId, session?.sessionToken])

  useEffect(() => {
    void flushQueue()
  }, [flushQueue])

  useEffect(() => {
    if (!session?.organizationId || !online || session.isPlatformAdmin) return
    if (gptRunningRef.current) return

    const lastRunKey = orgScopedKey(STORAGE_KEYS.lastGptRunAt, session.organizationId)
    const lastFingerprintKey = orgScopedKey(
      LAST_CRITICAL_FINGERPRINT_KEY,
      session.organizationId,
    )

    const lastRunRaw = localStorage.getItem(lastRunKey)
    const lastRun = lastRunRaw ? new Date(lastRunRaw) : null
    const periodicDue =
      !lastRun || differenceInHours(new Date(), lastRun) >= GPT_PERIODIC_DAYS * 24

    const critical = alerts.filter((item) => item.severity === 'critical')
    const criticalFingerprint = critical.map((item) => item.id).sort().join('|')
    const lastFingerprint = localStorage.getItem(lastFingerprintKey)
    const criticalChanged = Boolean(criticalFingerprint) && criticalFingerprint !== lastFingerprint

    if (!criticalChanged && !periodicDue) return

    gptRunningRef.current = true
    void generateGptInsight(
      session.sessionToken,
      session.organizationId,
      criticalChanged ? 'critical' : 'periodic',
      alerts,
    )
      .then((response) => {
        if (response.frozenByBudget) {
          setFlashMessage(
            'Limite de IA atingido. O AIE continua ativo até o próximo ciclo.',
          )
          return
        }

        if (response.insight) {
          setInsights((current) => [response.insight!, ...current].slice(0, 20))
          setFlashMessage('Recomendações atualizadas automaticamente.')
          localStorage.setItem(lastRunKey, new Date().toISOString())
        }

        if (criticalChanged) {
          localStorage.setItem(lastFingerprintKey, criticalFingerprint)
        }
      })
      .catch(() =>
        setFlashMessage('Não foi possível atualizar as recomendações agora.'),
      )
      .finally(() => {
        gptRunningRef.current = false
      })
  }, [alerts, online, session])

  useEffect(() => {
    if (!session?.isPlatformAdmin || !online) return
    void fetchPlatformMetrics(session.sessionToken)
      .then((data) => setPlatformMetrics(data))
      .catch(() => setPlatformMetrics(null))
  }, [session?.isPlatformAdmin, session?.sessionToken, online])

  async function handleAccessSubmit(event: FormEvent) {
    event.preventDefault()
    setAccessLoading(true)
    setFlashMessage('')

    try {
      const response = await activateCode({
        code: codeInput,
        deviceId: getOrCreateDeviceId(),
        organizationName: orgNameInput,
        segmentText: segmentInput,
      })

      if (!response.success) {
        setFlashMessage(response.message ?? 'Não deu para validar o código.')
        return
      }

      if (response.needsProfile) {
        setNeedsProfile(true)
        setFlashMessage('Primeiro acesso. Informe nome e área da ONG.')
        return
      }

      if (response.session) {
        setSession(response.session)
        setActiveTab(response.session.isPlatformAdmin ? 'platform' : 'dashboard')
        setFlashMessage('Entrada feita com sucesso.')
      }
    } catch {
      setFlashMessage(
        online
          ? 'Não foi possível validar o código agora. Tente novamente em instantes.'
          : 'Sem internet agora. Conecte-se para validar o código.',
      )
    } finally {
      setAccessLoading(false)
    }
  }

  async function handleAddAttendance(event: FormEvent) {
    event.preventDefault()
    if (!session?.organizationId) return

    const findings = detectSensitiveContent(attendanceNote)
    if (findings.length > 0) {
      setFlashMessage(`Não foi salvo: dados sensíveis encontrados (${findings.join(' ')}).`)
      return
    }

    if (!Number.isFinite(attendanceCount) || attendanceCount < 1 || attendanceCount > 100000) {
      setFlashMessage('Quantidade inválida. Use um número entre 1 e 100000.')
      return
    }

    const now = new Date().toISOString()
    const record: AttendanceRecord = {
      id: crypto.randomUUID(),
      organizationId: session.organizationId,
      serviceType: attendanceType,
      beneficiaryCount: attendanceCount,
      attendedOn: attendanceDate,
      note: attendanceNote.trim() || undefined,
      updatedAt: now,
    }

    const eventPayload: SyncEvent = {
      id: crypto.randomUUID(),
      organizationId: session.organizationId,
      type: 'attendance.upsert',
      payload: record as unknown as Record<string, unknown>,
      occurredAt: now,
    }

    try {
      await enqueueEvent(eventPayload)
      setAttendances((current) => [record, ...current])
      setAttendanceCount(1)
      setAttendanceNote('')
      await flushQueue()
      setFlashMessage('Atendimento salvo.')
    } catch {
      setFlashMessage(
        'Não foi possível salvar no navegador. Verifique a permissão de armazenamento.',
      )
    }
  }

  async function handleAddDonation(event: FormEvent) {
    event.preventDefault()
    if (!session?.organizationId) return
    const parsedDonationQuantity =
      donationQuantityInput.trim() === '' ? 0 : Number(donationQuantityInput.replace(',', '.'))
    const parsedDonationAmount =
      donationAmountInput.trim() === '' ? 0 : Number(donationAmountInput.replace(',', '.'))

    const findings = detectSensitiveContent(donationNote)
    if (findings.length > 0) {
      setFlashMessage(`Não foi salvo: dados sensíveis encontrados (${findings.join(' ')}).`)
      return
    }

    if (
      !Number.isFinite(parsedDonationQuantity) ||
      parsedDonationQuantity < 0 ||
      !Number.isFinite(parsedDonationAmount) ||
      parsedDonationAmount < 0
    ) {
      setFlashMessage('Quantidade ou valor inválido. Use só números positivos.')
      return
    }

    if (parsedDonationQuantity === 0 && parsedDonationAmount === 0) {
      setFlashMessage('Informe quantidade ou valor para salvar a doação.')
      return
    }

    const now = new Date().toISOString()
    const record: DonationRecord = {
      id: crypto.randomUUID(),
      organizationId: session.organizationId,
      direction: donationDirection,
      category: donationCategory,
      quantity: parsedDonationQuantity,
      amountBrl: parsedDonationAmount,
      unit: donationUnit,
      happenedOn: donationDate,
      note: donationNote.trim() || undefined,
      updatedAt: now,
    }

    const eventPayload: SyncEvent = {
      id: crypto.randomUUID(),
      organizationId: session.organizationId,
      type: record.direction === 'entry' ? 'donation_entry.upsert' : 'donation_exit.upsert',
      payload: record as unknown as Record<string, unknown>,
      occurredAt: now,
    }

    try {
      await enqueueEvent(eventPayload)
      setDonations((current) => [record, ...current])
      setDonationQuantityInput('')
      setDonationAmountInput('0')
      setDonationNote('')
      await flushQueue()
      setFlashMessage('Doação salva.')
    } catch {
      setFlashMessage(
        'Não foi possível salvar no navegador. Verifique a permissão de armazenamento.',
      )
    }
  }

  async function handleDeleteAttendance(record: AttendanceRecord) {
    if (!session?.organizationId) return
    if (!window.confirm('Deseja excluir este atendimento?')) return

    const now = new Date().toISOString()
    const eventPayload: SyncEvent = {
      id: crypto.randomUUID(),
      organizationId: session.organizationId,
      type: 'attendance.delete',
      payload: {
        id: record.id,
        updatedAt: now,
      },
      occurredAt: now,
    }

    try {
      await enqueueEvent(eventPayload)
      setAttendances((current) => current.filter((item) => item.id !== record.id))
      await flushQueue()
      setFlashMessage('Atendimento removido.')
    } catch {
      setFlashMessage(
        'Não foi possível remover no navegador. Verifique a permissão de armazenamento.',
      )
    }
  }

  async function handleDeleteDonation(record: DonationRecord) {
    if (!session?.organizationId) return
    if (!window.confirm('Deseja excluir esta doação?')) return

    const now = new Date().toISOString()
    const eventPayload: SyncEvent = {
      id: crypto.randomUUID(),
      organizationId: session.organizationId,
      type: record.direction === 'entry' ? 'donation_entry.delete' : 'donation_exit.delete',
      payload: {
        id: record.id,
        updatedAt: now,
      },
      occurredAt: now,
    }

    try {
      await enqueueEvent(eventPayload)
      setDonations((current) => current.filter((item) => item.id !== record.id))
      await flushQueue()
      setFlashMessage('Doação removida.')
    } catch {
      setFlashMessage(
        'Não foi possível remover no navegador. Verifique a permissão de armazenamento.',
      )
    }
  }

  async function handleRotateCode() {
    if (!session) return
    try {
      const response = await rotateCode(session.sessionToken)
      setFlashMessage(
        `Código trocado. Novo código: ${response.newCode}. Compartilhe só com pessoas autorizadas.`,
      )
    } catch {
      setFlashMessage('Não foi possível trocar o código agora.')
    }
  }

  function handleToggleTheme() {
    setTheme((current) => (current === 'dark' ? 'light' : 'dark'))
  }

  async function handleLogout() {
    const currentTheme = theme
    await clearAllQueuedEvents()
    clearKeysByPrefix('atlas.')
    localStorage.setItem(STORAGE_KEYS.theme, currentTheme)
    setSession(null)
    setNeedsProfile(false)
    setCodeInput('')
    setOrgNameInput('')
    setSegmentInput('')
    setAttendances([])
    setDonations([])
    setInsights([])
  }

  const navItems: Array<{ key: TabKey; label: string }> = session?.isPlatformAdmin
    ? [{ key: 'platform', label: 'Painel geral' }, { key: 'settings', label: 'Ajustes' }]
    : [
        { key: 'dashboard', label: 'Resumo' },
        { key: 'attendances', label: 'Atendimentos' },
        { key: 'donations', label: 'Doações' },
        { key: 'insights', label: 'Ideias' },
        { key: 'reports', label: 'Relatórios' },
        { key: 'settings', label: 'Ajustes' },
      ]

  const mobileQuickNavItems = session?.isPlatformAdmin
    ? navItems
    : navItems.filter((item) =>
        ['dashboard', 'attendances', 'donations', 'insights'].includes(item.key),
      )

  if (!session) {
    return (
      <AccessScreen
        codeInput={codeInput}
        setCodeInput={setCodeInput}
        orgNameInput={orgNameInput}
        setOrgNameInput={setOrgNameInput}
        segmentInput={segmentInput}
        setSegmentInput={setSegmentInput}
        needsProfile={needsProfile}
        accessLoading={accessLoading}
        flashMessage={flashMessage}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onSubmit={handleAccessSubmit}
      />
    )
  }

  return (
    <main
        className={`min-h-screen transition-colors ${
          theme === 'dark'
            ? 'bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-slate-100'
            : 'bg-gradient-to-b from-slate-100 via-slate-50 to-slate-100 text-slate-900'
        }`}
      >
        <TopBar
          organizationName={session.organizationName}
          online={online}
          onRotateCode={handleRotateCode}
          isPlatformAdmin={session.isPlatformAdmin}
          theme={theme}
          onToggleTheme={handleToggleTheme}
        />

        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-4 pb-24 lg:flex-row lg:pb-4">
          <aside className="hidden w-full rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900 lg:block lg:w-64">
            <nav className="grid gap-1">
              {navItems.map((item) => (
                <button
                  key={item.key}
                  onClick={() => setActiveTab(item.key)}
                  className={`rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                    activeTab === item.key
                      ? 'bg-slate-900 text-white dark:bg-cyan-700'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <button
              onClick={handleLogout}
              className="mt-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Sair
            </button>
          </aside>

          <section className="min-w-0 flex-1 space-y-4">
            <div className="atlas-fade space-y-2 lg:hidden">
              <nav className="-mx-1 overflow-x-auto pb-1">
                <div className="flex min-w-max gap-2 px-1">
                  {navItems.map((item) => (
                    <button
                      key={item.key}
                      onClick={() => setActiveTab(item.key)}
                      className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        activeTab === item.key
                          ? 'bg-slate-900 text-white dark:bg-cyan-700'
                          : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </nav>

              <div className="grid gap-2 sm:grid-cols-2">
                {!session.isPlatformAdmin && (
                  <button
                    onClick={handleRotateCode}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:ring-cyan-700"
                  >
                    Trocar código
                  </button>
                )}
                <button
                  onClick={handleToggleTheme}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:ring-cyan-700"
                >
                  tema: {theme === 'dark' ? 'escuro' : 'claro'}
                </button>
                <button
                  onClick={handleLogout}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:ring-cyan-700"
                >
                  sair
                </button>
              </div>
            </div>

            {flashMessage && (
              <p className="atlas-fade rounded-lg border border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-800 dark:border-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-100">
                {flashMessage}
              </p>
            )}

            <div key={activeTab} className="atlas-enter-soft">
              {activeTab === 'dashboard' && !session.isPlatformAdmin && (
                <DashboardTab
                  attendancesCount={orgAttendances.length}
                  beneficiaries={attendanceBeneficiaries}
                  entriesTotal={entriesTotal}
                  exitsTotal={exitsTotal}
                  alerts={alerts}
                />
              )}

              {activeTab === 'attendances' && !session.isPlatformAdmin && (
                <AttendancesTab
                  attendanceType={attendanceType}
                  setAttendanceType={setAttendanceType}
                  attendanceCount={attendanceCount}
                  setAttendanceCount={setAttendanceCount}
                  attendanceDate={attendanceDate}
                  setAttendanceDate={setAttendanceDate}
                  attendanceNote={attendanceNote}
                  setAttendanceNote={setAttendanceNote}
                  records={orgAttendances}
                  onDeleteRecord={handleDeleteAttendance}
                  onSubmit={handleAddAttendance}
                />
              )}

              {activeTab === 'donations' && !session.isPlatformAdmin && (
                <DonationsTab
                  donationDirection={donationDirection}
                  setDonationDirection={setDonationDirection}
                  donationCategory={donationCategory}
                  setDonationCategory={setDonationCategory}
                  donationQuantityInput={donationQuantityInput}
                  setDonationQuantityInput={setDonationQuantityInput}
                  donationAmountInput={donationAmountInput}
                  setDonationAmountInput={setDonationAmountInput}
                  donationUnit={donationUnit}
                  setDonationUnit={setDonationUnit}
                  donationDate={donationDate}
                  setDonationDate={setDonationDate}
                  donationNote={donationNote}
                  setDonationNote={setDonationNote}
                  records={orgDonations}
                  onDeleteRecord={handleDeleteDonation}
                  onSubmit={handleAddDonation}
                />
              )}

              {activeTab === 'insights' && !session.isPlatformAdmin && (
                <InsightsTab
                  alerts={alerts}
                  insights={insights}
                  organizationId={session.organizationId ?? ''}
                  periodicDays={GPT_PERIODIC_DAYS}
                />
              )}

              {activeTab === 'reports' && !session.isPlatformAdmin && (
                <ReportsTab
                  onExportAttendanceCsv={() => exportAttendancesCsv(orgAttendances)}
                  onExportDonationCsv={() => exportDonationsCsv(orgDonations)}
                  onExportPdf={() =>
                    exportSummaryPdf(session.organizationName, orgAttendances, orgDonations)
                  }
                />
              )}

              {activeTab === 'settings' && (
                <SettingsTab
                  isPlatformAdmin={session.isPlatformAdmin}
                  periodicDays={GPT_PERIODIC_DAYS}
                  theme={theme}
                  onToggleTheme={handleToggleTheme}
                />
              )}

              {activeTab === 'platform' && session.isPlatformAdmin && (
                <PlatformTab metrics={platformMetrics} />
              )}
            </div>
          </section>
        </div>

        <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 px-3 py-2 backdrop-blur transition-colors dark:border-slate-800 dark:bg-slate-950/95 lg:hidden">
          <div
            className={`mx-auto grid w-full max-w-7xl gap-2 ${
              session.isPlatformAdmin ? 'grid-cols-2' : 'grid-cols-4'
            }`}
          >
            {mobileQuickNavItems.map((item) => (
              <button
                key={item.key}
                onClick={() => setActiveTab(item.key)}
                className={`rounded-lg px-2 py-2 text-xs font-semibold uppercase tracking-[0.06em] transition ${
                  activeTab === item.key
                    ? 'bg-slate-900 text-white dark:bg-cyan-700'
                    : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                }`}
              >
                {TAB_SHORT_LABEL[item.key]}
              </button>
            ))}
          </div>
        </nav>
      </main>
  )
}

export default App
