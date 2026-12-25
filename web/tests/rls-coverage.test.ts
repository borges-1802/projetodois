import { describe, expect, it } from "vitest";
import { databaseUrl, withRollback } from "./db";
import { auditRls, checkIsAllowedGuard } from "./rls-audit";

describe("Segurança: leitura da condição das políticas", () => {
  const g = "( SELECT private.is_allowed() AS is_allowed)";
  it.each([
    [`(${g} AND (user_id = ( SELECT auth.uid() AS uid)))`, "ok"],
    [`(${g} AND ((user_id = x) OR private.is_group_member(a, b)))`, "ok"],
    [`((user_id = x) AND ${g})`, "ok"],
    [g, "ok"],
    ["(user_id = ( SELECT auth.uid() AS uid))", "missing"],
    [null, "missing"],
    [`(${g} OR (user_id = x))`, "bypassable"],
    [`((user_id = x) OR ${g})`, "bypassable"],
    [`((user_id = x) AND (${g} OR (y = 1)))`, "bypassable"],
  ])("%s → %s", (expr, expected) => {
    expect(checkIsAllowedGuard(expr)).toBe(expected);
  });
});

// #68: teste genérico de cobertura de RLS. Falha se QUALQUER tabela de public estiver sem RLS, sem
// política, aberta para anon, ou com política que ignore o bloqueio de e-mail (is_allowed).
describe.skipIf(!databaseUrl)("Segurança: cobertura genérica de RLS", () => {
  it("o banco inteiro segue as regras (nenhuma tabela, política ou função fora do padrão)", async () => {
    await withRollback(async (db) => {
      const { violations, audited } = await auditRls(db);
      // Evita passar "no vazio": se a auditoria não enxergar nada, algo está errado com a própria consulta.
      expect(audited.tables, "nenhuma tabela auditada").toBeGreaterThan(0);
      expect(audited.policies, "nenhuma política auditada").toBeGreaterThan(0);
      expect(violations, `\n${violations.join("\n")}\n`).toEqual([]);
    });
  });

  // "Teste do teste": cria de propósito cada tipo de erro e confere que a auditoria o pega.
  // Tudo dentro da transação que é desfeita no fim.
  it("a auditoria detecta cada tipo de erro", async () => {
    await withRollback(async (db) => {
      await db.query(`
        -- sem RLS e aberta para anon e service_role (o alter garante o RLS desligado mesmo se o projeto ligar sozinho)
        create table public.zz_sem_rls (id int);
        alter table public.zz_sem_rls disable row level security;
        grant all on public.zz_sem_rls to anon, authenticated, service_role;

        -- RLS ligado, mas sem nenhuma política
        create table public.zz_sem_politica (id int);
        alter table public.zz_sem_politica enable row level security;
        revoke all on public.zz_sem_politica from anon, authenticated, service_role;

        -- política aberta para anon, com "true" e sem is_allowed
        create table public.zz_politica_aberta (id int);
        alter table public.zz_politica_aberta enable row level security;
        revoke all on public.zz_politica_aberta from anon, authenticated, service_role;
        create policy "aberta" on public.zz_politica_aberta for select to anon, authenticated using (true);

        -- política para authenticated que esquece is_allowed
        create table public.zz_sem_is_allowed (id int, user_id uuid);
        alter table public.zz_sem_is_allowed enable row level security;
        revoke all on public.zz_sem_is_allowed from anon, authenticated, service_role;
        create policy "esquece" on public.zz_sem_is_allowed for select to authenticated using (user_id = (select auth.uid()));
        create policy "insere" on public.zz_sem_is_allowed for insert to authenticated with check (user_id = (select auth.uid()));

        -- is_allowed() presente, mas contornável: "OR" no nível mais alto libera quem é dono mesmo bloqueado
        create table public.zz_or_contorna (id int, user_id uuid);
        alter table public.zz_or_contorna enable row level security;
        revoke all on public.zz_or_contorna from anon, authenticated, service_role;
        create policy "contorna" on public.zz_or_contorna for select to authenticated
          using ((select private.is_allowed()) or user_id = (select auth.uid()));

        -- política de canal do Realtime que libera qualquer pessoa logada
        create policy "zz_canal" on realtime.messages for select to authenticated using (true);

        -- view sem security_invoker e view materializada
        create view public.zz_view as select 1 as x;
        create materialized view public.zz_matview as select 1 as x;

        -- funções: definer executável por authenticated e função comum executável por anon
        create function public.zz_definer() returns int language sql security definer set search_path = '' as 'select 1';
        grant execute on function public.zz_definer() to authenticated;
        create function public.zz_aberta() returns int language sql set search_path = '' as 'select 1';
        grant execute on function public.zz_aberta() to anon;

        -- schema private: tabela legível por authenticated
        create table private.zz_vazada (id int);
        alter table private.zz_vazada disable row level security;
        grant select on private.zz_vazada to authenticated;
      `);

      const { violations } = await auditRls(db);
      const has = (fragment: string) => violations.some((v) => v.includes(fragment));

      expect(has("public.zz_sem_rls: RLS desligado")).toBe(true);
      expect(has("public.zz_sem_rls: o papel anon")).toBe(true);
      expect(has("public.zz_sem_rls: service_role pode truncar")).toBe(true);
      expect(has("public.zz_sem_politica: nenhuma política")).toBe(true);
      expect(has('public.zz_politica_aberta / política "aberta": vale para')).toBe(true);
      expect(has('política "aberta": condição "true"')).toBe(true);
      expect(has('public.zz_politica_aberta / política "aberta": não chama')).toBe(true);
      expect(has('public.zz_sem_is_allowed / política "esquece": não chama')).toBe(true);
      expect(has('public.zz_sem_is_allowed / política "insere": não chama')).toBe(true);
      expect(has('public.zz_or_contorna / política "contorna"')).toBe(true);
      expect(has('realtime.messages / política "zz_canal": condição "true"')).toBe(true);
      expect(has('realtime.messages / política "zz_canal": não chama')).toBe(true);
      expect(has("public.zz_view: view sem security_invoker")).toBe(true);
      expect(has("public.zz_matview: view materializada")).toBe(true);
      expect(has("public.zz_definer(): SECURITY DEFINER")).toBe(true);
      expect(has("public.zz_aberta(): o papel anon pode executar")).toBe(true);
      expect(has("private.zz_vazada: anon ou authenticated")).toBe(true);
      expect(has("private.zz_vazada: RLS desligado")).toBe(true);

      // Os objetos corretos do projeto não aparecem na lista de erros por engano.
      expect(violations.some((v) => /public\.(profiles|study_groups|group_members|am_i_allowed)/.test(v))).toBe(false);
    });
  });
});
