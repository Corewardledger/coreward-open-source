Use este script no SQL Editor do projeto CoreWard Atlas para recuperar acesso com segurança.

Objetivo:
1) Reativar/criar codigo de plataforma (hash, sem plaintext).
2) Reativar/criar os codigos ATLAS fornecidos (hash, sem plaintext).
3) Nao apagar dados e nao alterar RLS/policies.

Regras de seguranca:
- Executar com role de dashboard/service role.
- Nao inserir segredo de API no SQL.
- Nao dropar tabela e nao truncar dados.
- Validar so por `code_preview` e contagens no final.

Ordem:
1) Abra o arquivo `supabase/sql_editor_recover_access_safe.sql`.
2) Cole no SQL Editor do projeto correto.
3) Execute tudo.
4) Confira os dois blocos de POST-CHECKS no final.
5) Teste login no app com um codigo ATLAS da lista.

Se falhar:
- Verifique se o projeto aberto no dashboard e o mesmo `project_ref` usado no frontend.
- Verifique se a Edge Function `activate_code` esta deployada.
