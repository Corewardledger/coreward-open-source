# CoreWard Atlas Web

Frontend React + Vite do CoreWard Atlas.

## Rodar localmente

```bash
cp .env.example .env
npm.cmd install
npm.cmd run dev
```

## Variaveis

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_ALLOW_INSECURE_LOCAL_AUTH=false`

`VITE_ALLOW_INSECURE_LOCAL_AUTH=true` so deve ser usado em desenvolvimento local controlado.
Nao expor segredo de plataforma no client.

## Scripts

```bash
npm.cmd run lint
npm.cmd run test:run
npm.cmd run build
```
