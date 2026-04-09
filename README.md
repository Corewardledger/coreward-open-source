# CoreWard Atlas (CoreWard Civic Lite v1)

Painel web open-source para pequenas e medias ONGs com:
- atendimentos rapidos
- doacoes (entrada e saida)
- dashboard com alertas AIE
- insights GPT com controle de custo (R$5 por ONG / 30 dias)
- PWA instalavel (mobile + desktop)

## Estrutura

- `apps/web`: frontend React + Tailwind + Vite (PWA)
- `supabase/migrations`: schema SQL + RLS + visao agregada
- `supabase/functions`: Edge Functions (`activate_code`, `rotate_code`, `sync_events`, `generate_gpt_insight`, `export_report`)

## Requisitos

- Node.js 22+
- Supabase CLI (para rodar local e deploy)

## Frontend local

```bash
cd apps/web
cp .env.example .env
npm install
npm run dev
```

Variaveis em `apps/web/.env`:

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_ALLOW_INSECURE_LOCAL_AUTH=false
```

`VITE_ALLOW_INSECURE_LOCAL_AUTH=true` deve ficar restrito a desenvolvimento local e nunca ir para producao.
O acesso de plataforma fica do lado do backend, nao do client.

## Supabase local (opcional)

```bash
supabase start
supabase db reset
supabase functions serve activate_code --env-file .env
supabase functions serve rotate_code --env-file .env
supabase functions serve sync_events --env-file .env
supabase functions serve generate_gpt_insight --env-file .env
supabase functions serve export_report --env-file .env
```

Variaveis esperadas no Supabase (Edge Functions):
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ALLOWED_ORIGINS` (csv com origens permitidas, ex: `https://app.coreward.com,https://admin.coreward.com`)
- `OPENAI_API_KEY` (opcional, para GPT real)
- `OPENAI_MODEL` (opcional, default: `gpt-4.1-mini`)
- `ALLOW_PLATFORM_MASTER_CODE_ENV` (opcional, default `false`)
- `PLATFORM_MASTER_CODE` (usar apenas se `ALLOW_PLATFORM_MASTER_CODE_ENV=true`)

## Decisoes-chave implementadas

- Multi-ONG com isolamento por `organization_id`
- Login por codigo de acesso reutilizavel
- Primeiro acesso cria ONG com nome + segmento livre
- Sem dados sensiveis: bloqueio de CPF, telefone, e-mail e endereco em campos livres
- Offline-first: fila local + sincronizacao automatica
- Resolucao de conflito: ultima edicao vence (LWW)
- AIE sempre ativo (regras/tendencias)
- GPT automatico em alerta critico ou ciclo periodico
- Congelamento GPT ao atingir teto de custo por ONG
- Painel central com metricas agregadas (sem dados detalhados de ONG)

## Scripts frontend

```bash
npm run dev
npm run lint
npm run build
npm run preview
```

## Observacoes

- Em modo sem Supabase configurado, o frontend nao habilita autenticacao insegura por padrao.
- Para producao, usar Supabase + Edge Functions + RLS.
