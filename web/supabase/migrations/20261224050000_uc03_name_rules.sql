-- #108: nomes aceitavam caracteres que invertem o sentido do texto, e nomes só com caracteres invisíveis.
-- Vale para semestre, matéria, professor e nome do perfil (inclusive o que vem do Google).

-- ---------------------------------------------------------------------------
-- A mesma regra de src/lib/subjects/schema.ts (isPlainName), com os intervalos escritos por extenso:
-- o Postgres não tem as classes Unicode do JavaScript. O teste uc03-name-rules compara os dois em
-- todos os caracteres.
-- 1. nenhum controle (inclui quebra de linha), separador de linha ou controle de direção
-- 2. pelo menos um caractere que apareça na tela (emojis compostos, unidos por U+200D, continuam valendo)
-- ---------------------------------------------------------------------------

create function private.is_plain_name(p_value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_value !~ '[\u0001-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]'
     and p_value ~ (
       '[^' ||
       -- espaços
       '\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\u2800' ||
       -- caracteres ignoráveis (Default_Ignorable_Code_Point do Unicode)
       '\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F' ||
       '\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFF8\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A' ||
       '\U000E0000-\U000E0FFF' ||
       ']'
     );
$$;

-- Os CHECKs rodam com o papel de quem grava, que precisa poder executar a função.
revoke all on function private.is_plain_name(text) from public, anon, authenticated;
grant execute on function private.is_plain_name(text) to authenticated, service_role;

-- Tira os caracteres proibidos e corta no limite. Devolve nulo quando não sobra nada visível.
create function private.clean_name(p_value text, p_max integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when private.is_plain_name(cleaned) then cleaned end
  from (
    select btrim(left(btrim(regexp_replace(
      p_value, '[\u0001-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]', '', 'g'
    )), p_max)) as cleaned
  ) as s;
$$;

revoke all on function private.clean_name(text, integer) from public, anon, authenticated;

-- O nome vindo do Google é limpo antes de gravar: recusar travaria o login.
create or replace function private.profile_name(p_meta jsonb, p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    private.clean_name(p_meta ->> 'full_name', 60),
    private.clean_name(p_meta ->> 'name', 60),
    private.clean_name(split_part(p_email, '@', 1), 60),
    'Sem nome'
  );
$$;

revoke all on function private.profile_name(jsonb, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- O que já existe e não passa na regra é limpo; se não sobrar nada, vira "Sem nome" (professor: vazio).
-- ---------------------------------------------------------------------------

update public.profiles
set display_name = coalesce(private.clean_name(display_name, 60), 'Sem nome')
where not private.is_plain_name(display_name);

update public.semesters
set name = coalesce(private.clean_name(name, 60), 'Sem nome')
where not private.is_plain_name(name);

update public.subjects
set name = coalesce(private.clean_name(name, 80), 'Sem nome')
where not private.is_plain_name(name);

update public.subjects
set teacher = private.clean_name(teacher, 80)
where teacher is not null and not private.is_plain_name(teacher);

-- ---------------------------------------------------------------------------
-- As restrições trocam [[:cntrl:]] pela regra nova, que também cobre o nome vazio ou só com espaços.
-- ---------------------------------------------------------------------------

alter table public.profiles drop constraint profiles_display_name_check;
alter table public.profiles add constraint profiles_display_name_check check (
  char_length(display_name) <= 60 and private.is_plain_name(display_name)
);

alter table public.semesters drop constraint semesters_name_check;
alter table public.semesters add constraint semesters_name_check check (
  char_length(name) <= 60 and private.is_plain_name(name)
);

alter table public.subjects drop constraint subjects_name_check;
alter table public.subjects add constraint subjects_name_check check (
  char_length(name) <= 80 and private.is_plain_name(name)
);

alter table public.subjects drop constraint subjects_teacher_check;
alter table public.subjects add constraint subjects_teacher_check check (
  teacher is null or (char_length(teacher) <= 80 and private.is_plain_name(teacher))
);
