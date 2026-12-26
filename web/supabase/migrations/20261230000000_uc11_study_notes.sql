-- UC11 (#161): anotação de estudo, privada, em um item do plano (sub-bloco, ou bloco sem sub-blocos).
--
-- Só o dono lê, sempre: compartilhar o plano não mostra a anotação. Fica fora do Realtime e do progresso do outro.
-- save_study_note() é o único caminho para gravar: confere o dono do item e não deixa uma tela antiga sobrescrever um
-- texto mais novo (cada gravação troca a versão). Texto vazio apaga a linha de verdade.
--
-- Marcar um item não precisa de função: o dono já pode alterar o status (20261228000000), e o "desfazer" da marcação
-- confere o updated_at que a tela recebeu.

create table public.study_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  block_id uuid,
  subblock_id uuid,
  body text not null check (char_length(body) <= 10000 and body ~ '\S' and private.is_plain_text(body)),
  version uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint study_notes_one_item_check check (num_nonnulls(block_id, subblock_id) = 1),
  -- sem cascata: enquanto há anotação, o item não pode ser apagado
  constraint study_notes_block_owner_fkey
    foreign key (block_id, user_id) references public.study_blocks (id, user_id) on delete no action,
  constraint study_notes_subblock_owner_fkey
    foreign key (subblock_id, user_id) references public.study_subblocks (id, user_id) on delete no action,
  constraint study_notes_block_key unique (block_id),
  constraint study_notes_subblock_key unique (subblock_id)
);

create index study_notes_user_idx on public.study_notes (user_id, updated_at desc);

create trigger study_notes_set_updated_at
  before update on public.study_notes
  for each row execute function private.set_updated_at();

alter table public.study_notes enable row level security;
revoke all on public.study_notes from public, anon, authenticated, service_role;
grant select on public.study_notes to authenticated;

create policy "read own study notes"
  on public.study_notes for select
  to authenticated
  using ((select private.is_allowed()) and user_id = (select auth.uid()));

-- p_version: a versão que a tela tinha (nula = não havia anotação).
-- Retorno: status 'ok' (com a versão nova, nula se apagou), 'conflict' (com o texto e a versão que estão valendo) ou
-- 'unavailable' (o item não existe ou não é da pessoa).
create function private.save_study_note(p_block_id uuid, p_subblock_id uuid, p_body text, p_version uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_blank boolean := p_body !~ '\S';
  v_note public.study_notes;
begin
  if v_me is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_body is null or num_nonnulls(p_block_id, p_subblock_id) <> 1 then
    raise exception 'invalid argument' using errcode = '22023';
  end if;

  -- segura o item: o desfazer da importação espera esta gravação, ou ela não encontra mais o item
  if p_subblock_id is not null then
    perform 1 from public.study_subblocks where id = p_subblock_id and user_id = v_me for key share;
  else
    perform 1 from public.study_blocks where id = p_block_id and user_id = v_me for key share;
  end if;
  if not found then
    return jsonb_build_object('status', 'unavailable');
  end if;
  -- uma gravação por vez em cada item
  perform pg_advisory_xact_lock(hashtextextended('study-note:' || coalesce(p_subblock_id, p_block_id)::text, 0));

  select * into v_note from public.study_notes n
   where n.user_id = v_me and (n.subblock_id = p_subblock_id or n.block_id = p_block_id);

  -- a mesma gravação de novo (a resposta se perdeu): já está como a pessoa quer
  if (v_note.id is null and v_blank) or v_note.body = p_body then
    return jsonb_build_object('status', 'ok', 'version', v_note.version);
  end if;
  if v_note.version is distinct from p_version then
    return jsonb_build_object('status', 'conflict', 'body', coalesce(v_note.body, ''), 'version', v_note.version);
  end if;

  if v_blank then
    delete from public.study_notes where id = v_note.id;
    return jsonb_build_object('status', 'ok', 'version', null);
  elsif v_note.id is null then
    insert into public.study_notes (user_id, block_id, subblock_id, body)
    values (v_me, p_block_id, p_subblock_id, p_body) returning * into v_note;
  else
    update public.study_notes set body = p_body, version = gen_random_uuid() where id = v_note.id returning * into v_note;
  end if;
  return jsonb_build_object('status', 'ok', 'version', v_note.version);
end;
$$;

create function public.save_study_note(p_block_id uuid, p_subblock_id uuid, p_body text, p_version uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.save_study_note(p_block_id, p_subblock_id, p_body, p_version) $$;

revoke all on function private.save_study_note(uuid, uuid, text, uuid), public.save_study_note(uuid, uuid, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.save_study_note(uuid, uuid, text, uuid), public.save_study_note(uuid, uuid, text, uuid)
  to authenticated;

-- Igual à de 20261229000000, com uma recusa a mais: 'has_notes'. As permissões da função continuam as mesmas.
create or replace function private.undo_plan_import(p_plan_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not private.is_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform 1 from public.study_plans where id = p_plan_id and user_id = v_me for update;
  if not found then
    return 'unavailable';
  end if;
  -- trava antes de conferir, na ordem em que uma marcação trava (sub-bloco e depois bloco): a marcação ou anotação que
  -- chegou antes é vista, e a que chegou depois espera e não encontra mais o item
  perform 1 from public.study_subblocks s
    join public.study_blocks b on b.id = s.block_id
   where b.plan_id = p_plan_id order by s.id for update of s;
  perform 1 from public.study_blocks where plan_id = p_plan_id order by id for update;

  if exists (select 1 from public.study_blocks where plan_id = p_plan_id and updated_at <> created_at)
     or exists (
       select 1 from public.study_subblocks s
         join public.study_blocks b on b.id = s.block_id
        where b.plan_id = p_plan_id and s.updated_at <> s.created_at
     ) then
    return 'has_progress';
  end if;
  if exists (
    select 1 from public.study_notes n
      left join public.study_subblocks s on s.id = n.subblock_id
      join public.study_blocks b on b.id = coalesce(n.block_id, s.block_id)
     where b.plan_id = p_plan_id
  ) then
    return 'has_notes';
  end if;

  delete from public.study_plans where id = p_plan_id;
  return 'ok';
end;
$$;
