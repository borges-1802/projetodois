-- UC25 (#50, #51): aparelhos que recebem notificação (Web Push).
--
-- Cada linha é um aparelho: o endereço do serviço de push e as chaves para cifrar a mensagem. Só o dono lê,
-- cria e apaga. O envio de um toque para o outro (#56) lê pelo servidor, com a chave de serviço.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- O servidor faz uma requisição para este endereço: só serviços de push conhecidos (Google, Mozilla, Apple,
  -- Microsoft). A mesma expressão de src/lib/push/schema.ts.
  endpoint text not null unique check (
    char_length(endpoint) <= 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/[A-Za-z0-9._~%:/?&=+-]+$'
  ),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  created_at timestamptz not null default clock_timestamp()
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id, created_at);

alter table public.push_subscriptions enable row level security;

revoke all on public.push_subscriptions from public, anon, authenticated, service_role;
grant select, delete on public.push_subscriptions to authenticated;
grant insert (endpoint, p256dh, auth) on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;

create policy "read own push subscriptions"
  on public.push_subscriptions for select
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()));

create policy "add own push subscriptions"
  on public.push_subscriptions for insert
  to authenticated
  with check ((select private.is_allowed()) and user_id = (select auth.uid()));

create policy "remove own push subscriptions"
  on public.push_subscriptions for delete
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()));

-- No máximo 10 aparelhos por pessoa: ao passar, sai o mais antigo (ativar nunca falha por causa do limite).
create function private.trim_push_subscriptions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.push_subscriptions
  where id in (
    select s.id from public.push_subscriptions s
    where s.user_id = new.user_id
    order by s.created_at desc
    offset 10
  );
  return null;
end;
$$;

revoke all on function private.trim_push_subscriptions() from public, anon, authenticated, service_role;

create trigger trim_push_subscriptions
  after insert on public.push_subscriptions
  for each row execute function private.trim_push_subscriptions();
