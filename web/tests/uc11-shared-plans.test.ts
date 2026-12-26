import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setPlanVisibility } from "@/app/planos/actions";
import { OtherPlansSection } from "@/components/juntos/other-plans";
import { PlanVisibility } from "@/components/plans/plan-visibility";
import { SharedPlan } from "@/components/plans/shared-plan";
import { loadOtherPlans } from "@/lib/juntos/load-plans";
import { buildPlans, type ProgressRow } from "@/lib/juntos/plans";
import { loadSharedPlan } from "@/lib/plans/load";
import type { Block } from "@/lib/plans/outline";
import { COLUMNS, seesText, visibilityOf, type Visibility } from "@/lib/plans/visibility";
import { asUser, createAllowedUser, databaseUrl, withRollback, type Db } from "./db";

// UC11 (#142, #143, #144): o que a outra pessoa vê dos planos. Primeiro as ações e as telas, com banco de mentira;
// no fim, cada escolha contra o banco de teste.

type Answer = { data: unknown; error: unknown };
const db = vi.hoisted(() => ({ answers: {} as Record<string, unknown>, calls: [] as string[][], refresh: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: db.refresh }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {}, push() {} }) }));
vi.mock("@/lib/subjects/load", () => {
  const query = (name: string) => {
    const call = [name];
    db.calls.push(call);
    const note = (text: string) => (call.push(text), chain);
    const chain = {
      update: (values: object) => note(`set ${JSON.stringify(values)}`),
      select: (columns: string) => note(`select ${columns}`),
      eq: (column: string, value: string) => note(`${column}=${value}`),
      neq: (column: string, value: string) => note(`${column}<>${value}`),
      order: () => chain,
      maybeSingle: () => chain,
      then: (done: (answer: unknown) => unknown) => Promise.resolve(db.answers[name] ?? { data: [], error: null }).then(done),
    };
    return chain;
  };
  return { requireSession: async () => ({ userId: "ana", supabase: { from: query, rpc: query } }) };
});

const ID = "0b0f6f0e-5a55-4a35-9d3e-0f6f5b1f2c11";
const PEOPLE = [
  { user_id: "ana", display_name: "Ana", created_at: "2026-12-08T10:00:00Z" },
  { user_id: "bia", display_name: "Bia", created_at: "2026-12-09T10:00:00Z" },
];
const answer = (name: string, data: unknown, error: unknown = null) => (db.answers[name] = { data, error } satisfies Answer);
const html = renderToStaticMarkup;

beforeEach(() => {
  db.answers = {};
  db.calls = [];
  db.refresh.mockReset();
  answer("profiles", PEOPLE);
});

describe("UC11: escolher o que a outra pessoa vê", () => {
  it.each([
    ["nothing", '{"is_hidden":true,"share_content":false}'],
    ["progress", '{"is_hidden":false,"share_content":false}'],
    ["all", '{"is_hidden":false,"share_content":true}'],
  ] as const)("%s grava as duas colunas juntas, só no plano da própria pessoa", async (shown, columns) => {
    answer("study_plans", [{ id: ID }]);
    expect(await setPlanVisibility(ID, shown)).toBeNull();
    expect(db.calls).toEqual([["study_plans", `set ${columns}`, `id=${ID}`, "user_id=ana", "select id"]]);
    expect(db.refresh).toHaveBeenCalledOnce();
  });

  it("sem linha alterada ou com erro, avisa que não salvou", async () => {
    answer("study_plans", []);
    expect((await setPlanVisibility(ID, "nothing"))?.tone).toBe("danger");
    answer("study_plans", null, { message: "segredo" });
    expect(JSON.stringify(await setPlanVisibility(ID, "nothing"))).not.toContain("segredo");
    expect(db.refresh).not.toHaveBeenCalled();
  });

  it("entrada ruim não chega ao banco", async () => {
    for (const [id, shown] of [["x", "all"], [ID, "tudo"], [ID, null]]) {
      expect((await setPlanVisibility(id as string, shown as Visibility))?.tone).toBe("danger");
    }
    expect(db.calls).toEqual([]);
  });

  it("ocultar vence compartilhar, como no banco", () => {
    expect(visibilityOf({ is_hidden: true, share_content: true })).toBe("nothing");
    for (const shown of ["nothing", "progress", "all"] as const) expect(visibilityOf(COLUMNS[shown])).toBe(shown);
    expect(seesText("Bia", "nothing")).toBe("Bia não vê este plano.");
    expect(seesText("Bia", "progress")).toBe("Bia vê só o progresso.");
  });

  const draw = (saved: Visibility, hiddenByPrivacy = false) =>
    html(h(PlanVisibility, { planId: ID, saved, viewer: { name: "Bia", hiddenByPrivacy } }));
  const switches = (out: string) => out.match(/aria-checked="(true|false)"( disabled="")?/g);

  it("os interruptores acompanham a escolha; sem progresso, o conteúdo não liga", () => {
    expect(switches(draw("progress"))).toEqual(['aria-checked="true"', 'aria-checked="false"']);
    expect(switches(draw("all"))).toEqual(['aria-checked="true"', 'aria-checked="true"']);
    expect(switches(draw("nothing"))).toEqual(['aria-checked="false"', 'aria-checked="false" disabled=""']);
  });

  it("oculto em Privacidade: diz que nada aparece, mesmo com o plano compartilhado", () => {
    const out = draw("all", true);
    expect(switches(out)).toEqual(Array(2).fill('aria-checked="false" disabled=""'));
    expect(out).toContain(">nada<");
    expect(out).toContain('href="/privacidade"');
  });
});

const row = (plan: string, position: number, status: ProgressRow["status"], done: number, total: number): ProgressRow => ({
  plan_id: plan,
  subject_id: "s1",
  plan_title: `Plano ${plan}`,
  block_id: `${plan}-${position}`,
  block_position: position,
  block_title: `Bloco <b>${position}</b>`,
  status,
  done,
  total,
});
const SUBJECTS = [{ id: "s1", name: "Anatomia", color: "green" }];
const BIA = { userId: "bia", name: "Bia", identity: "user-two" } as const;

describe("UC11: planos da outra pessoa no Juntos", () => {
  it("soma os blocos de cada plano e só marca como aberto o compartilhado", () => {
    const plans = buildPlans(
      [row("p1", 1, "done", 4, 4), row("p1", 2, "studying", 1, 3), row("p2", 1, "pending", 0, 2)],
      [{ id: "p1", subject_id: "s1", title: "Plano p1" }],
      SUBJECTS,
    );
    expect(plans.map((plan) => [plan.id, plan.shared, plan.progress?.done, plan.progress?.total])).toEqual([
      ["p1", true, 5, 7],
      ["p2", false, 0, 2],
    ]);
    expect(plans[0].progress?.summary).toBe("1 bloco concluído e 1 em estudo.");
    const out = html(h(OtherPlansSection, { person: BIA, plans }));
    expect(out.match(/href="[^"]*"/g)).toEqual(['href="/juntos/planos/p1"']);
    expect(out).toContain("Bloco &lt;b&gt;1");
    expect(out).toContain("4 de 4 itens");
    expect(out).not.toContain("style=");
  });

  it("plano compartilhado só com blocos de apoio aparece, sem progresso", () => {
    const plans = buildPlans([], [{ id: "p3", subject_id: "s1", title: "Resumo" }], SUBJECTS);
    expect(plans).toMatchObject([{ title: "Resumo", progress: null, shared: true }]);
    expect(html(h(OtherPlansSection, { person: BIA, plans }))).toContain("Abrir o plano");
  });

  it("nada para mostrar: o mesmo texto para qualquer causa, sem dizer o motivo", () => {
    const out = html(h(OtherPlansSection, { person: BIA, plans: [] }));
    expect(out).toContain("Nada para mostrar.");
    for (const word of ["ocult", "arquiv", "compartilh", "privacidade"]) expect(out.toLowerCase()).not.toContain(word);
  });

  it("pede só o que é da outra pessoa; sem ela, não pergunta nada; com erro, avisa", async () => {
    answer("plan_progress", [row("p1", 1, "done", 1, 1)]);
    expect(await loadOtherPlans()).toMatchObject({ person: { name: "Bia" }, plans: [{ id: "p1", shared: false }] });
    for (const call of db.calls.slice(1)) expect(call).toContain("user_id=bia");

    answer("plan_progress", null, { message: "fora do ar" });
    expect(await loadOtherPlans()).toBe("failed");

    db.calls = [];
    answer("profiles", [PEOPLE[0]]);
    expect(await loadOtherPlans()).toBeNull();
    expect(db.calls).toHaveLength(1);
  });
});

describe("UC11: plano compartilhado, só para ler", () => {
  const BLOCKS: Block[] = [
    { id: "b1", title: "Ossos", status: "studying", materials: "Atlas", subblocks: [{ id: "i1", title: "Ombro", status: "done", details: "Ver $x^2$" }, { id: "i2", title: "Mão" }] },
    { id: "b2", title: "Revisão", status: "pending" },
  ];

  it("mostra o plano sem marcar, sem anotação e sem botão", () => {
    const out = html(h(SharedPlan, { blocks: BLOCKS, notes: "Rever <i>tudo</i>", color: null }));
    for (const text of ["Ombro", "Onde estudar", "Atlas", "<math>", "Rever &lt;i&gt;"]) expect(out).toContain(text);
    for (const no of ["<button", "<input", "<textarea", "anotação", "style="]) expect(out).not.toContain(no);
    // o item sem texto não abre
    expect(out.match(/<details class="group\/item"/g)).toHaveLength(1);
  });

  it("a leitura não pede anotações nem datas, e nunca devolve o plano da própria pessoa", async () => {
    answer("study_plans", { user_id: "bia", title: "Prova 1", notes: null, subjects: null, study_blocks: [] });
    expect(await loadSharedPlan(ID)).toMatchObject({ title: "Prova 1", owner: { name: "Bia" } });
    const [table, columns, ...filters] = db.calls[0];
    expect(table).toBe("study_plans");
    expect(columns).not.toMatch(/study_notes|created_at|updated_at|is_hidden|share_content/);
    expect(filters).toEqual(["user_id<>ana", `id=${ID}`]);
  });

  it("sem plano, ou de quem não está entre as duas pessoas: nulo, sem dizer por quê", async () => {
    answer("study_plans", null);
    expect(await loadSharedPlan(ID)).toBeNull();
    answer("study_plans", { user_id: "outra", title: "x", notes: null, subjects: null, study_blocks: [] });
    expect(await loadSharedPlan(ID)).toBeNull();
  });
});

describe.skipIf(!databaseUrl)("UC11: cada escolha contra o banco", () => {
  async function setup(real: Db) {
    const ana = await createAllowedUser(real, "ana");
    const bia = await createAllowedUser(real, "bia");
    const add = async (sql: string, params: unknown[]) => (await real.query(`${sql} returning id`, params)).rows[0].id as string;
    const semester = await add("insert into public.semesters (user_id, name, starts_on, ends_on) values ($1, '2027.1', '2027-02-01', '2027-06-30')", [ana.id]);
    const subject = await add("insert into public.subjects (user_id, semester_id, name) values ($1, $2, 'Álgebra')", [ana.id, semester]);
    const plan = await add("insert into public.study_plans (user_id, subject_id, title) values ($1, $2, 'ALA')", [ana.id, subject]);
    const block = await add("insert into public.study_blocks (user_id, plan_id, position, title) values ($1, $2, 1, 'Gauss')", [ana.id, plan]);
    await add("insert into public.study_subblocks (user_id, block_id, position, title) values ($1, $2, 1, 'Pivôs')", [ana.id, block]);
    return { ana, bia, plan };
  }
  const choose = (real: Db, userId: string, plan: string, shown: Visibility) =>
    asUser(real, userId, async () => {
      const { is_hidden, share_content } = COLUMNS[shown];
      return (await real.query("update public.study_plans set is_hidden = $2, share_content = $3 where id = $1", [plan, is_hidden, share_content])).rowCount;
    });
  const sees = (real: Db, userId: string, plan: string) =>
    asUser(real, userId, async () => {
      const count = async (sql: string) => (await real.query(sql, [plan])).rowCount;
      return {
        progress: await count("select 1 from public.plan_progress() where plan_id = $1"),
        plan: await count("select 1 from public.study_plans where id = $1"),
        items: await count("select 1 from public.study_subblocks s join public.study_blocks b on b.id = s.block_id where b.plan_id = $1"),
      };
    });

  it("cada escolha mostra só o que promete, e desligar esconde na hora", () =>
    withRollback(async (real) => {
      const { ana, bia, plan } = await setup(real);
      const ONLY_PROGRESS = { progress: 1, plan: 0, items: 0 };
      const ALL = { progress: 1, plan: 1, items: 1 };
      expect(await sees(real, bia.id, plan)).toEqual(ONLY_PROGRESS);
      for (const [shown, expected] of [
        ["all", ALL],
        ["progress", ONLY_PROGRESS],
        ["all", ALL],
        ["nothing", { progress: 0, plan: 0, items: 0 }],
        ["progress", ONLY_PROGRESS],
      ] as const) {
        expect(await choose(real, ana.id, plan, shown)).toBe(1);
        expect(await sees(real, bia.id, plan)).toEqual(expected);
        expect(await sees(real, ana.id, plan)).toMatchObject({ plan: 1, items: 1 });
      }
    }));

  it("a outra pessoa não muda a escolha, nem com o plano compartilhado", () =>
    withRollback(async (real) => {
      const { ana, bia, plan } = await setup(real);
      expect(await choose(real, bia.id, plan, "all")).toBe(0);
      await choose(real, ana.id, plan, "all");
      expect(await choose(real, bia.id, plan, "nothing")).toBe(0);
      expect(await sees(real, bia.id, plan)).toEqual({ progress: 1, plan: 1, items: 1 });
    }));
});
