# Nossa Sala (web)

Next.js 16 + Supabase.

## Rodar

```powershell
npm.cmd install
copy .env.example .env.local 
npm.cmd run dev
```

Comandos úteis: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build`.

## Configurar o Supabase (uma vez)

1. Crie um projeto em supabase.com e copie **Project URL** e **Publishable key** para o `.env.local`.
2. Aplique as migrations de `supabase/migrations`. Rode de dentro de `web/` e use `--remote`; sem ele, a CLI tenta o Supabase local:
   ```powershell
   npx.cmd supabase login
   npx.cmd supabase link --project-ref <ref-do-projeto>
   npx.cmd supabase db push --remote
   ```
3. **Authentication > Sign In / Providers**: ligue **Google** (Client ID e Secret do Google Cloud Console) e desligue **Email**.
4. **Authentication > URL Configuration**: Site URL `http://localhost:3000` e Redirect URL `http://localhost:3000/auth/callback` (depois, as da Vercel).
5. **Authentication > Hooks > Before User Created**: tipo Postgres, função `private.before_user_created`.
6. Libere os e-mails no **SQL Editor**:
   ```sql
   insert into private.allowed_emails (email) values ('pessoa1@gmail.com'), ('pessoa2@gmail.com');
   ```
   Bloquear sem apagar: `update private.allowed_emails set blocked_at = now() where email = '...';`

## Notificações e toque (opcional)

Sem estas variáveis o app funciona, só não envia notificações.

1. Gere o par de chaves uma vez: `npx.cmd web-push generate-vapid-keys`.
2. No `.env.local` (e na Vercel), preencha `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` (o endereço do site, com `https://`, ou um `mailto:`).
3. Para o toque, preencha também `SUPABASE_SERVICE_ROLE_KEY` com a chave secreta do **mesmo** projeto. Só no servidor: nunca com `NEXT_PUBLIC_` e nunca no Git.

O *service worker* só é registrado no build de produção (ou ao ativar as notificações). No iPhone, o app precisa estar instalado pela Tela de Início (iOS 16.4 ou mais novo).

## Testes de permissão

Rodam direto no Postgres, cada teste numa transação desfeita no fim. Use um banco de **teste**:
crie `.env.test.local` com `TEST_DATABASE_URL` (Supabase local via `npx.cmd supabase start`, que exige Docker, ou um projeto Supabase só para testes). Sem a variável, os testes são pulados.
