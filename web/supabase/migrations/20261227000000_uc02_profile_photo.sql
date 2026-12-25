-- UC02 (#18, #19): foto do perfil num bucket privado e preferências de notificação.
-- A foto é guardada como caminho do arquivo ("<user_id>/<uuid>.webp"), nunca como URL: quem abre recebe um
-- link temporário. A foto do Google (avatar_url) continua valendo enquanto não houver foto própria.

alter table public.profiles
  add column avatar_path text,
  add column notification_prefs jsonb not null default '{"nudges": true, "reviews": true}';

alter table public.profiles add constraint profiles_avatar_path_check check (
  avatar_path is null
  or avatar_path ~ ('^' || user_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$')
);

-- Só as duas chaves, as duas presentes e booleanas.
alter table public.profiles add constraint profiles_notification_prefs_check check (
  jsonb_typeof(notification_prefs) = 'object'
  and notification_prefs - array['nudges', 'reviews'] = '{}'::jsonb
  and coalesce(jsonb_typeof(notification_prefs -> 'nudges'), '') = 'boolean'
  and coalesce(jsonb_typeof(notification_prefs -> 'reviews'), '') = 'boolean'
);

grant update (avatar_path, notification_prefs) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Bucket privado. O tamanho e o tipo também são conferidos pelo próprio Storage.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 524288, array['image/webp'])
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Leitura: a própria pessoa e quem está no grupo dela.
create policy "avatars: ver as do grupo"
  on storage.objects for select to authenticated
  using (
    (select private.is_allowed())
    and bucket_id = 'avatars'
    and case
      when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
      then split_part(name, '/', 1) = (select auth.uid())::text
        or private.shares_group(split_part(name, '/', 1)::uuid)
      else false
    end
  );

-- Escrita: só na própria pasta. Sem política de update: cada troca grava um arquivo novo e apaga o antigo.
create policy "avatars: enviar a própria"
  on storage.objects for insert to authenticated
  with check (
    (select private.is_allowed())
    and bucket_id = 'avatars'
    and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$')
  );

create policy "avatars: apagar a própria"
  on storage.objects for delete to authenticated
  using (
    (select private.is_allowed())
    and bucket_id = 'avatars'
    and split_part(name, '/', 1) = (select auth.uid())::text
  );
