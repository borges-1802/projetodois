import type { Db } from "./db";

// Auditoria genérica do banco: olha TODAS as tabelas, views, políticas e funções, não só as que
// já conhecemos. Uma tabela nova que esqueça RLS, `revoke` ou `is_allowed()` faz o teste falhar
// sozinho, sem ninguém lembrar de atualizar o teste. Regras: CLAUDE.md, "Convenções".

const TABLE_PRIVILEGES = "select,insert,update,delete,truncate,references,trigger";

// Objetos que pertencem a uma extensão (não são nossos) ficam fora da auditoria.
const NOT_EXTENSION = (alias: string) =>
  `not exists (select 1 from pg_depend d where d.objid = ${alias}.oid and d.deptype = 'e')`;

export type AuditResult = {
  violations: string[];
  audited: { tables: number; views: number; policies: number; functions: number };
};

// O Postgres devolve a condição normalizada, por exemplo "(( SELECT private.is_allowed() AS is_allowed) AND (...))".
// A proteção só vale se is_allowed() for um dos termos de um AND no nível mais alto. Se houver um OR
// no nível mais alto, o outro lado do OR libera o acesso sem passar por is_allowed().
export function checkIsAllowedGuard(expr: string | null): "ok" | "missing" | "bypassable" {
  if (!expr || !/is_allowed/.test(expr)) return "missing";
  let body = expr.trim();
  // Tira os parênteses externos enquanto um único par envolver a expressão inteira.
  while (body.startsWith("(") && closingIndex(body, 0) === body.length - 1) body = body.slice(1, -1).trim();

  const terms: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (depth === 0) {
      if (body.startsWith(" OR ", i)) return "bypassable";
      if (body.startsWith(" AND ", i)) {
        terms.push(body.slice(start, i));
        start = i + 5;
        i += 4;
      }
    }
  }
  terms.push(body.slice(start));
  // O termo precisa SER a chamada (não apenas conter uma, escondida dentro de um OR mais para dentro).
  const isGuardTerm = (term: string) => {
    let t = term.trim();
    while (t.startsWith("(") && closingIndex(t, 0) === t.length - 1) t = t.slice(1, -1).trim();
    return /^(SELECT\s+)?private\.is_allowed\(\)(\s+AS\s+is_allowed)?$/i.test(t);
  };
  return terms.some(isGuardTerm) ? "ok" : "bypassable";
}

function closingIndex(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) return i;
  }
  return -1;
}

export async function auditRls(db: Db): Promise<AuditResult> {
  const violations: string[] = [];
  const add = (msg: string) => violations.push(msg);

  // ---- public: expostas pela API --------------------------------------------------------------
  const rels = await db.query<{
    name: string;
    kind: string;
    rls: boolean;
    options: string | null;
    anon_any: boolean;
    svc_truncate: boolean;
    policies: string;
  }>(
    `select c.relname as name, c.relkind as kind, c.relrowsecurity as rls, c.reloptions::text as options,
            has_table_privilege('anon', c.oid, '${TABLE_PRIVILEGES}') as anon_any,
            has_table_privilege('service_role', c.oid, 'truncate') as svc_truncate,
            (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policies
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r','p','v','m','f') and ${NOT_EXTENSION("c")}
      order by c.relname`,
  );

  let tables = 0;
  let views = 0;
  for (const r of rels.rows) {
    const name = `public.${r.name}`;
    if (r.anon_any) add(`${name}: o papel anon tem permissão (revoke all ... from anon)`);

    if (r.kind === "r" || r.kind === "p") {
      tables++;
      if (!r.rls) add(`${name}: RLS desligado (alter table ... enable row level security)`);
      if (Number(r.policies) === 0) add(`${name}: nenhuma política (RLS sem política nega tudo, mas toda tabela de public precisa de uma)`);
      if (r.svc_truncate) add(`${name}: service_role pode truncar (revoke truncate ... from service_role)`);
    } else if (r.kind === "v") {
      views++;
      if (!/security_invoker=(true|on)/.test(r.options ?? "")) {
        add(`${name}: view sem security_invoker (ela leria as tabelas ignorando o RLS)`);
      }
    } else {
      // Views materializadas e tabelas externas não respeitam RLS: não devem existir em public.
      add(`${name}: ${r.kind === "m" ? "view materializada" : "tabela externa"} em public ignora o RLS`);
    }
  }

  // ---- políticas ------------------------------------------------------------------------------
  // As nossas de public, as de realtime.messages (quem entra num canal privado) e as de storage.objects (arquivos).
  const policies = await db.query<{
    schema: string;
    table: string;
    name: string;
    cmd: string;
    roles: string[];
    qual: string | null;
    check: string | null;
  }>(
    `select schemaname as "schema", tablename as "table", policyname as name, cmd, roles::text[] as roles,
            qual, with_check as "check"
       from pg_policies
      where schemaname = 'public' or (schemaname = 'realtime' and tablename = 'messages')
         or (schemaname = 'storage' and tablename = 'objects')
      order by schemaname, tablename, policyname`,
  );
  for (const p of policies.rows) {
    const label = `${p.schema}.${p.table} / política "${p.name}"`;
    if (p.roles.some((role) => role === "public" || role === "anon")) {
      add(`${label}: vale para ${p.roles.join(", ")}; use "to authenticated"`);
    }
    if (p.qual?.trim() === "true" || p.check?.trim() === "true") {
      add(`${label}: condição "true" libera tudo`);
    }
    // INSERT só tem WITH CHECK; as demais (SELECT, UPDATE, DELETE, ALL) filtram pelo USING.
    const decisive = p.cmd === "INSERT" ? p.check : p.qual;
    const guard = checkIsAllowedGuard(decisive);
    if (guard === "missing") {
      add(`${label}: não chama (select private.is_allowed()); e-mail bloqueado continuaria com acesso`);
    } else if (guard === "bypassable") {
      add(`${label}: usa is_allowed() com OR no nível mais alto; e-mail bloqueado passaria pelo outro lado do OR`);
    }
  }

  // ---- funções em public ----------------------------------------------------------------------
  const fns = await db.query<{ name: string; definer: boolean; anon_exec: boolean; auth_exec: boolean }>(
    `select p.proname as name, p.prosecdef as definer,
            has_function_privilege('anon', p.oid, 'execute') as anon_exec,
            has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and ${NOT_EXTENSION("p")}
      order by p.proname`,
  );
  for (const f of fns.rows) {
    const name = `public.${f.name}()`;
    if (f.anon_exec) add(`${name}: o papel anon pode executar (revoke execute ... from public, anon)`);
    if (f.definer && f.auth_exec) {
      add(`${name}: SECURITY DEFINER executável por authenticated; funções definer ficam no schema private`);
    }
  }

  // ---- private: não exposto, mas nada deve ser acessível por anon nem authenticated ------------
  const priv = await db.query<{ name: string; rls: boolean; any_client: boolean; svc_truncate: boolean }>(
    `select c.relname as name, c.relrowsecurity as rls,
            (has_table_privilege('anon', c.oid, '${TABLE_PRIVILEGES}')
             or has_table_privilege('authenticated', c.oid, '${TABLE_PRIVILEGES}')) as any_client,
            has_table_privilege('service_role', c.oid, 'truncate') as svc_truncate
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'private' and c.relkind in ('r','p','v','m','f') and ${NOT_EXTENSION("c")}
      order by c.relname`,
  );
  for (const r of priv.rows) {
    const name = `private.${r.name}`;
    if (r.any_client) add(`${name}: anon ou authenticated têm permissão numa tabela do schema private`);
    if (!r.rls) add(`${name}: RLS desligado`);
    if (r.svc_truncate) add(`${name}: service_role pode truncar`);
  }

  return {
    violations,
    audited: { tables, views, policies: policies.rows.length, functions: fns.rows.length },
  };
}
