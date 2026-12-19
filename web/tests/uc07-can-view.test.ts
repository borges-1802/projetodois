import { describe, expect, it } from "vitest";
import { asAnon, asUser, createAllowedUser, databaseUrl, expectDenied, withRollback, type Db } from "./db";

// UC07 (#23, #24): preferências de privacidade e a função can_view(owner, category, item_hidden), D14.
// Testa a função isolada: ainda não há tabela de dados que a use. As políticas das tabelas que usarem
// can_view ganham o próprio teste quando forem criadas (fases seguintes).

const CATEGORIES = ["status", "hours", "performance", "mistakes", "plan_progress"] as const;
type Category = (typeof CATEGORIES)[number];

const COLUMN: Record<Category, string> = {
  status: "hide_status",
  hours: "hide_hours",
  performance: "hide_performance",
  mistakes: "hide_mistakes",
  plan_progress: "hide_plan_progress",
};

// Como o administrador faria: altera a preferência direto, fora do papel authenticated.
async function setHidden(db: Db, userId: string, category: Category, value = true) {
  await db.query(`update public.privacy_settings set ${COLUMN[category]} = $2 where user_id = $1`, [userId, value]);
}

async function hideAll(db: Db, userId: string) {
  for (const category of CATEGORIES) await setHidden(db, userId, category);
}

// Roda com o papel atual (asUser, asAnon...). Sem terceiro argumento usa o padrão da função (item visível).
async function canView(db: Db, owner: string | null, category: string | null, itemHidden?: boolean | null) {
  const r =
    itemHidden === undefined
      ? await db.query("select private.can_view($1::uuid, $2::text) as ok", [owner, category])
      : await db.query("select private.can_view($1::uuid, $2::text, $3::boolean) as ok", [owner, category, itemHidden]);
  return r.rows[0].ok as boolean | null;
}

async function moveToNewGroup(db: Db, userId: string) {
  const g = await db.query("insert into public.study_groups (name) values ('Outro grupo') returning id");
  await db.query("update public.group_members set left_at = now() where user_id = $1", [userId]);
  await db.query("insert into public.group_members (group_id, user_id) values ($1, $2)", [g.rows[0].id, userId]);
}

const block = (db: Db, email: string) =>
  db.query("update private.allowed_emails set blocked_at = now() where email = $1", [email]);

describe.skipIf(!databaseUrl)("UC07: can_view, a regra", () => {
  it("o outro do grupo vê tudo quando nada está oculto (padrão), com e sem o terceiro argumento", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await asUser(db, bia.id, async () => {
        for (const category of CATEGORIES) {
          expect(await canView(db, ana.id, category), category).toBe(true);
          expect(await canView(db, ana.id, category, false), category).toBe(true);
        }
      });
    }));

  it("categoria oculta nega só aquela categoria; as outras seguem visíveis", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      for (const hidden of CATEGORIES) {
        await db.query("update public.privacy_settings set hide_status = false, hide_hours = false, hide_performance = false, hide_mistakes = false, hide_plan_progress = false where user_id = $1", [ana.id]);
        await setHidden(db, ana.id, hidden);
        await asUser(db, bia.id, async () => {
          for (const category of CATEGORIES) {
            expect(await canView(db, ana.id, category), `${hidden} oculta, perguntando ${category}`).toBe(category !== hidden);
          }
        });
      }
    }));

  it("item oculto nega para o outro, mesmo com a categoria visível; item nulo também nega", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await asUser(db, bia.id, async () => {
        for (const category of CATEGORIES) {
          expect(await canView(db, ana.id, category, true), category).toBe(false);
          expect(await canView(db, ana.id, category, null), category).toBe(false);
        }
      });
    }));

  it("categoria e item precisam estar visíveis ao mesmo tempo", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await setHidden(db, ana.id, "hours");
      await asUser(db, bia.id, async () => {
        expect(await canView(db, ana.id, "hours", false)).toBe(false); // categoria oculta, item visível
        expect(await canView(db, ana.id, "hours", true)).toBe(false); // os dois ocultos
        expect(await canView(db, ana.id, "mistakes", true)).toBe(false); // categoria visível, item oculto
        expect(await canView(db, ana.id, "mistakes", false)).toBe(true);
      });
    }));

  it("o dono sempre vê o que é dele, com tudo oculto e qualquer valor de item", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await hideAll(db, ana.id);
      await asUser(db, ana.id, async () => {
        for (const category of CATEGORIES) {
          expect(await canView(db, ana.id, category), category).toBe(true);
          expect(await canView(db, ana.id, category, true), category).toBe(true);
          expect(await canView(db, ana.id, category, false), category).toBe(true);
          expect(await canView(db, ana.id, category, null), category).toBe(true);
        }
      });
    }));

  it("a ocultação de uma pessoa não afeta a outra", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await hideAll(db, ana.id);
      await asUser(db, ana.id, async () => {
        expect(await canView(db, bia.id, "hours")).toBe(true);
      });
      await asUser(db, bia.id, async () => {
        expect(await canView(db, ana.id, "hours")).toBe(false);
      });
    }));

  it("categoria desconhecida, nula, vazia ou com outra caixa nega, até para o dono", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      const invalid = ["horas", "", " hours", "Hours", "HOURS", "hours ", "hide_hours", "subjects", null];
      await asUser(db, ana.id, async () => {
        for (const category of invalid) expect(await canView(db, ana.id, category), String(category)).toBe(false);
      });
      await asUser(db, bia.id, async () => {
        for (const category of invalid) expect(await canView(db, ana.id, category), String(category)).toBe(false);
      });
    }));

  it("dono nulo nega", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await asUser(db, ana.id, async () => {
        expect(await canView(db, null, "hours")).toBe(false);
      });
    }));

  it("sem linha de preferências, o outro não vê nada (a ausência não libera); o dono continua vendo", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await db.query("delete from public.privacy_settings where user_id = $1", [ana.id]);
      await asUser(db, bia.id, async () => {
        for (const category of CATEGORIES) expect(await canView(db, ana.id, category), category).toBe(false);
      });
      await asUser(db, ana.id, async () => {
        for (const category of CATEGORIES) expect(await canView(db, ana.id, category), category).toBe(true);
      });
    }));
});

describe.skipIf(!databaseUrl)("UC07: can_view, quem pergunta", () => {
  it("quem está em outro grupo não vê, mesmo com tudo visível", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const caio = await createAllowedUser(db, "caio");
      await moveToNewGroup(db, caio.id);
      await asUser(db, caio.id, async () => {
        for (const category of CATEGORIES) expect(await canView(db, ana.id, category), category).toBe(false);
      });
    }));

  it("quem saiu do grupo perde o acesso na hora", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await db.query("update public.group_members set left_at = now() where user_id = $1", [bia.id]);
      await asUser(db, bia.id, async () => {
        expect(await canView(db, ana.id, "hours")).toBe(false);
      });
      await asUser(db, ana.id, async () => {
        expect(await canView(db, bia.id, "hours")).toBe(false);
      });
    }));

  it("e-mail bloqueado não vê nada, nem o que é dele; quem não está bloqueado segue normal", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await block(db, bia.email);
      await asUser(db, bia.id, async () => {
        for (const category of CATEGORIES) {
          expect(await canView(db, ana.id, category), `outro: ${category}`).toBe(false);
          expect(await canView(db, bia.id, category), `próprio: ${category}`).toBe(false);
        }
      });
      await asUser(db, ana.id, async () => {
        expect(await canView(db, ana.id, "hours")).toBe(true);
      });
    }));

  it("dono bloqueado some para o outro; ao desbloquear, tudo volta (nada foi apagado)", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await block(db, ana.email);
      await asUser(db, bia.id, async () => {
        for (const category of CATEGORIES) {
          expect(await canView(db, ana.id, category), category).toBe(false);
          expect(await canView(db, ana.id, category, false), category).toBe(false);
        }
        expect(await canView(db, bia.id, "hours")).toBe(true); // o próprio dado de quem não está bloqueado
      });

      await db.query("update private.allowed_emails set blocked_at = null where email = $1", [ana.email]);
      await asUser(db, bia.id, async () => {
        for (const category of CATEGORIES) expect(await canView(db, ana.id, category), category).toBe(true);
      });
    }));

  it("a função de apoio is_user_allowed não é executável por visitante nem estudante", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await asUser(db, ana.id, async () => {
        await expectDenied(db, "select private.is_user_allowed($1)", [ana.id]);
      });
      await asAnon(db, async () => {
        await expectDenied(db, "select private.is_user_allowed($1)", [ana.id]);
      });
    }));

  it("visitante (anon) não executa a função", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await asAnon(db, async () => {
        await expectDenied(db, "select private.can_view($1::uuid, 'hours')", [ana.id]);
      });
    }));

  it("sessão sem usuário (sem sub no token) nega, em vez de errar", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await db.query("savepoint no_user");
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', '{\"role\":\"authenticated\"}', true)");
      expect(await canView(db, ana.id, "hours")).toBe(false);
      await db.query("reset role");
      await db.query("release savepoint no_user");
    }));

  it("a função não é um oráculo: o resultado é só verdadeiro ou falso, nunca nulo", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await asUser(db, bia.id, async () => {
        for (const category of [...CATEGORIES, "xyz", null]) {
          for (const item of [undefined, true, false, null]) {
            const result = await canView(db, ana.id, category, item);
            expect(typeof result, `${category}/${item}`).toBe("boolean");
          }
        }
      });
    }));
});

describe.skipIf(!databaseUrl)("UC07: preferências de privacidade (#23)", () => {
  const read = (db: Db, id: string) =>
    db
      .query("select hide_status, hide_hours, hide_performance, hide_mistakes, hide_plan_progress from public.privacy_settings where user_id = $1", [id])
      .then((r) => r.rows);

  it("todo perfil novo nasce com preferências e com tudo visível", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      expect(await read(db, ana.id)).toEqual([
        { hide_status: false, hide_hours: false, hide_performance: false, hide_mistakes: false, hide_plan_progress: false },
      ]);
    }));

  it("cada um lê e altera só as próprias preferências", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await asUser(db, ana.id, async () => {
        const mine = await db.query("select user_id from public.privacy_settings");
        expect(mine.rows).toEqual([{ user_id: ana.id }]);

        const updated = await db.query("update public.privacy_settings set hide_hours = true where user_id = $1", [ana.id]);
        expect(updated.rowCount).toBe(1);
      });
      expect((await read(db, ana.id))[0].hide_hours).toBe(true);
      expect((await read(db, bia.id))[0].hide_hours).toBe(false);
    }));

  it("o outro, mesmo do grupo, não lê nem altera as preferências alheias", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await asUser(db, bia.id, async () => {
        const seen = await db.query("select user_id from public.privacy_settings where user_id = $1", [ana.id]);
        expect(seen.rowCount).toBe(0);

        const changed = await db.query("update public.privacy_settings set hide_hours = true where user_id = $1", [ana.id]);
        expect(changed.rowCount).toBe(0);
      });
      expect((await read(db, ana.id))[0].hide_hours).toBe(false);
    }));

  it("ninguém cria, apaga, troca o dono nem mexe nas datas pelo app", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      const bia = await createAllowedUser(db, "bia");
      await asUser(db, ana.id, async () => {
        await expectDenied(db, "insert into public.privacy_settings (user_id) values (gen_random_uuid())");
        await expectDenied(db, "delete from public.privacy_settings where user_id = $1", [ana.id]);
        await expectDenied(db, "update public.privacy_settings set user_id = $1 where user_id = $2", [bia.id, ana.id]);
        await expectDenied(db, "update public.privacy_settings set created_at = now() - interval '1 year' where user_id = $1", [ana.id]);
        await expectDenied(db, "update public.privacy_settings set updated_at = now() where user_id = $1", [ana.id]);
      });
      expect(await read(db, ana.id)).toHaveLength(1);
    }));

  it("recusa valor nulo nas preferências", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await asUser(db, ana.id, async () => {
        await expectDenied(db, "update public.privacy_settings set hide_hours = null where user_id = $1", [ana.id]);
      });
    }));

  it("visitante (anon) não lê nem altera", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await asAnon(db, async () => {
        await expectDenied(db, "select * from public.privacy_settings");
        await expectDenied(db, "update public.privacy_settings set hide_hours = true where user_id = $1", [ana.id]);
      });
    }));

  it("e-mail bloqueado não lê nem altera as próprias preferências", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await block(db, ana.email);
      await asUser(db, ana.id, async () => {
        const seen = await db.query("select user_id from public.privacy_settings");
        expect(seen.rowCount).toBe(0);
        const changed = await db.query("update public.privacy_settings set hide_hours = true where user_id = $1", [ana.id]);
        expect(changed.rowCount).toBe(0);
      });
    }));

  it("atualiza updated_at sozinho", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await db.query("update public.privacy_settings set updated_at = now() - interval '1 day' where user_id = $1", [ana.id]);
      await asUser(db, ana.id, async () => {
        await db.query("update public.privacy_settings set hide_status = true where user_id = $1", [ana.id]);
      });
      const r = await db.query("select updated_at > now() - interval '1 minute' as fresh from public.privacy_settings where user_id = $1", [ana.id]);
      expect(r.rows[0].fresh).toBe(true);
    }));

  it("apagar o usuário apaga as preferências", () =>
    withRollback(async (db) => {
      const ana = await createAllowedUser(db, "ana");
      await db.query("delete from auth.users where id = $1", [ana.id]);
      expect(await read(db, ana.id)).toHaveLength(0);
    }));
});
