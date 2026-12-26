import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NoteSaver, SAVE_AFTER_MS, type SaveResult } from "@/lib/plans/note-saver";
import { hasUnsaved } from "@/lib/unsaved";

// UC11 (#161): quando a anotação salva, o que a tela diz e o que nunca se perde. Servidor de mentira.

type Call = { body: string; version: string | null; answer: (result: SaveResult) => void; fail: () => void };

function setup(note: { body: string; version: string } | null = null) {
  const calls: Call[] = [];
  const saver = new NoteSaver(note, (body, version) => new Promise((answer, reject) => calls.push({ body, version, answer, fail: () => reject(new TypeError("offline")) })));
  return { saver, calls, phase: () => saver.getState().phase, text: () => saver.getState().text };
}
const settle = () => vi.advanceTimersByTimeAsync(0);
const pause = () => vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("UC11: anotação que salva sozinha", () => {
  it("salva depois da pausa, e só diz 'salvo' depois da resposta", async () => {
    const { saver, calls, phase } = setup();
    saver.type("po");
    saver.type("posto");
    expect(calls).toHaveLength(0);
    expect(hasUnsaved()).toBe(true);
    await pause();
    expect(calls.map((call) => [call.body, call.version])).toEqual([["posto", null]]);
    expect(phase()).toBe("saving");
    calls[0].answer({ status: "ok", version: "v1" });
    await settle();
    expect(phase()).toBe("saved");
    expect(hasUnsaved()).toBe(false);
  });

  it("o que foi digitado durante a gravação entra na seguinte, com a versão nova", async () => {
    const { saver, calls, phase, text } = setup({ body: "a", version: "v1" });
    saver.type("ab");
    await pause();
    saver.type("abc");
    await pause();
    expect(calls).toHaveLength(1);
    calls[0].answer({ status: "ok", version: "v2" });
    await settle();
    expect(phase()).toBe("saving");
    expect([calls[1].body, calls[1].version, text()]).toEqual(["abc", "v2", "abc"]);
    calls[1].answer({ status: "ok", version: "v3" });
    await settle();
    expect(phase()).toBe("saved");
  });

  it("sem rede, o texto fica e tentar de novo salva", async () => {
    const { saver, calls, phase, text } = setup();
    saver.type("dúvida");
    await pause();
    calls[0].fail();
    await settle();
    expect([phase(), text(), hasUnsaved()]).toEqual(["failed", "dúvida", true]);
    const done = saver.flush();
    calls[1].answer({ status: "ok", version: "v1" });
    await done;
    expect([phase(), hasUnsaved()]).toEqual(["saved", false]);
  });

  it("mudou em outra tela: mostra as duas e só grava depois da escolha", async () => {
    const { saver, calls, phase, text } = setup({ body: "velha", version: "v1" });
    saver.type("minha");
    await pause();
    calls[0].answer({ status: "conflict", note: { body: "outra", version: "v2" } });
    await settle();
    expect(saver.getState()).toMatchObject({ phase: "conflict", text: "minha", other: { body: "outra" } });
    saver.type("minha!");
    await pause();
    await saver.flush();
    expect(calls).toHaveLength(1);

    void saver.keepMine();
    expect([calls[1].body, calls[1].version]).toEqual(["minha!", "v2"]);
    calls[1].answer({ status: "conflict", note: null });
    await settle();
    saver.takeOther();
    expect([phase(), text(), hasUnsaved()]).toEqual(["saved", "", false]);
  });

  it("apagar grava o texto vazio", async () => {
    const { saver, calls } = setup({ body: "x", version: "v1" });
    void saver.remove();
    expect([calls[0].body, calls[0].version]).toEqual(["", "v1"]);
    calls[0].answer({ status: "ok", version: null });
    await settle();
    expect(saver.getState()).toMatchObject({ text: "", phase: "saved" });
  });

  it("leitura do servidor: aceita a nova, ignora a antiga e nunca troca texto por salvar", async () => {
    const { saver, calls, text } = setup({ body: "um", version: "v1" });
    saver.receive({ body: "dois", version: "v2" });
    expect(text()).toBe("dois");
    saver.receive({ body: "um", version: "v1" });
    expect(text()).toBe("dois");
    saver.type("três");
    saver.receive({ body: "quatro", version: "v3" });
    expect(text()).toBe("três");
    await pause();
    calls[0].answer({ status: "ok", version: "v4" });
    await settle();
    saver.discard();
    expect([text(), hasUnsaved()]).toEqual(["três", false]);
  });
});
