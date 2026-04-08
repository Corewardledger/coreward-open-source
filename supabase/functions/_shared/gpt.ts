interface GptInsightOutput {
  summary: string
  actions: string[]
  urgency: 'baixa' | 'media' | 'alta'
  costBrl: number
}

function fallbackInsight(reason: 'critical' | 'periodic', alerts: Array<{ description: string }>): GptInsightOutput {
  const combined = alerts.map((item) => item.description).join(' ')
  const isCritical = reason === 'critical'

  return {
    summary: isCritical
      ? `Foram detectados riscos operacionais. ${combined.slice(0, 180)}`
      : 'Operacao estavel. Mantenha consistencia de registro e foco em categorias de maior consumo.',
    actions: isCritical
      ? [
          'Reforcar captacao nas categorias com saldo negativo.',
          'Priorizar distribuicao com base no risco de ruptura das proximas 72h.',
          'Monitorar entradas e saidas diariamente ate estabilizar.',
        ]
      : [
          'Padronizar rotina de registro diario para previsibilidade.',
          'Atualizar dashboard com foco nos 5 indicadores principais.',
          'Revisar tendencia semanal para agir antes de alertas criticos.',
        ],
    urgency: isCritical ? 'alta' : 'media',
    costBrl: 0,
  }
}

export async function generateInsightWithGpt(
  reason: 'critical' | 'periodic',
  organizationName: string,
  alerts: Array<{ title: string; description: string; severity: string }>,
): Promise<GptInsightOutput> {
  const apiKey = Deno.env.get('OPENAI_API_KEY')
  const model = Deno.env.get('OPENAI_MODEL') ?? 'gpt-4.1-mini'

  if (!apiKey) {
    return fallbackInsight(reason, alerts)
  }

  const prompt = `
Voce e um analista de operacao para ONGs pequenas. Gere resposta em JSON:
{
  "summary": "texto curto",
  "actions": ["acao 1", "acao 2", "acao 3"],
  "urgency": "baixa|media|alta"
}

Contexto:
- ONG: ${organizationName}
- Motivo: ${reason}
- Alertas: ${JSON.stringify(alerts)}

Regras:
- portugues brasileiro
- maximo 5 acoes
- acao pratica e objetiva
- nao incluir dados sensiveis
  `.trim()

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input: prompt,
      text: {
        format: {
          type: 'json_schema',
          name: 'atlas_insight',
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              summary: { type: 'string' },
              actions: {
                type: 'array',
                minItems: 3,
                maxItems: 5,
                items: { type: 'string' },
              },
              urgency: { type: 'string', enum: ['baixa', 'media', 'alta'] },
            },
            required: ['summary', 'actions', 'urgency'],
          },
        },
      },
    }),
  })

  if (!response.ok) {
    return fallbackInsight(reason, alerts)
  }

  const payload = await response.json()
  const text = payload.output_text as string | undefined

  if (!text) {
    return fallbackInsight(reason, alerts)
  }

  try {
    const parsed = JSON.parse(text) as {
      summary: string
      actions: string[]
      urgency: 'baixa' | 'media' | 'alta'
    }

    const usage = (payload.usage?.total_tokens as number | undefined) ?? 0
    const estimatedCost = Number((usage * 0.0000025).toFixed(4))

    return {
      summary: parsed.summary,
      actions: parsed.actions,
      urgency: parsed.urgency,
      costBrl: estimatedCost,
    }
  } catch {
    return fallbackInsight(reason, alerts)
  }
}
