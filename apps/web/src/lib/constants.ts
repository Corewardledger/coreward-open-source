export const STORAGE_KEYS = {
  session: 'atlas.session',
  theme: 'atlas.theme',
  introSeen: 'atlas.introSeen',
  attendances: 'atlas.attendances',
  donations: 'atlas.donations',
  alerts: 'atlas.alerts',
  insights: 'atlas.insights',
  lastGptRunAt: 'atlas.lastGptRunAt',
} as const

export const GPT_BUDGET_BRL = 5
export const GPT_PERIODIC_DAYS = 3

export const DEFAULT_DONATION_CATEGORIES = [
  'alimentação',
  'medicamento',
  'higiene',
  'financeiro',
  'ração',
  'vacina',
  'outros',
]

export const DEFAULT_DONATION_UNITS = [
  'itens',
  'unidades',
  'kg',
  'g',
  'litros',
  'ml',
  'caixas',
  'pacotes',
  'cestas',
  'sacos',
]

export const DEFAULT_SERVICE_TYPES = [
  'distribuição de alimentos',
  'atendimento social',
  'apoio educacional',
  'resgate animal',
  'consulta veterinária',
  'outros',
]
