import { setUnsaved } from "@/lib/unsaved";
import type { Note } from "./outline";

// Uma anotação na tela: salva sozinha depois de uma pausa, uma gravação por vez, para uma resposta atrasada nunca passar
// por cima de um texto mais novo. Fica só na memória da página, nunca no aparelho.

export type SaveResult =
  | { status: "ok"; version: string | null }
  | { status: "conflict"; note: Note | null }
  | { status: "unavailable" }
  | { status: "failed" };

export type NoteState = {
  text: string;
  // "idle": nada mudou nesta visita; "typing": há mudança esperando a pausa
  phase: "idle" | "typing" | "saving" | "saved" | "failed" | "unavailable" | "conflict";
  // o que está valendo no servidor, quando outra tela mudou (nulo = foi apagada)
  other?: Note | null;
};

export const SAVE_AFTER_MS = 1200;

type Save = (body: string, version: string | null) => Promise<SaveResult>;

export class NoteSaver {
  private state: NoteState;
  private version: string | null;
  private saved: string;
  // versões que esta tela já viu: uma leitura antiga do servidor não volta para a tela
  private readonly seen = new Set<string | null>();
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;

  constructor(
    note: Note | null,
    private readonly save: Save,
  ) {
    this.version = note?.version ?? null;
    this.saved = note?.body ?? "";
    this.seen.add(this.version);
    this.state = { text: this.saved, phase: "idle" };
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly getState = () => this.state;

  private get dirty() {
    return this.state.text !== this.saved;
  }

  get unsaved() {
    return this.dirty || this.running !== null || this.state.phase === "conflict";
  }

  private set(next: NoteState) {
    this.state = next;
    setUnsaved(this, this.unsaved);
    for (const listener of this.listeners) listener();
  }

  readonly type = (text: string) => {
    if (this.state.phase === "conflict") return this.set({ ...this.state, text });
    this.set({ text, phase: this.running ? "saving" : "typing" });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_AFTER_MS);
  };

  // Salva já o que falta. Termina quando não há mais nada para gravar, ou quando não deu certo.
  readonly flush = async (): Promise<void> => {
    clearTimeout(this.timer);
    if (this.running) return this.running;
    if (this.state.phase === "conflict") return;
    if (!this.dirty) {
      if (this.state.phase === "typing") this.set({ ...this.state, phase: "saved" });
      return;
    }
    this.running = this.run();
    this.set({ ...this.state, phase: "saving" });
    await this.running;
  };

  private async run() {
    let phase: NoteState["phase"] = "saved";
    let other: Note | null | undefined;
    // o que foi digitado durante uma gravação entra na seguinte
    while (this.dirty) {
      const body = this.state.text;
      let result: SaveResult;
      try {
        result = await this.save(body, this.version);
      } catch {
        result = { status: "failed" };
      }
      if (result.status === "ok") {
        this.version = result.version;
        this.seen.add(result.version);
        this.saved = body;
        continue;
      }
      phase = result.status;
      if (result.status === "conflict") other = result.note;
      break;
    }
    clearTimeout(this.timer);
    this.running = null;
    this.set({ text: this.state.text, phase, other });
  }

  // As duas versões estão na tela: a escolhida passa a valer.
  readonly keepMine = () => {
    this.accept(this.state.other ?? null);
    this.set({ text: this.state.text, phase: "typing" });
    return this.flush();
  };

  readonly takeOther = () => {
    const other = this.state.other ?? null;
    this.accept(other);
    this.set({ text: other?.body ?? "", phase: "saved" });
  };

  private accept(note: Note | null) {
    this.version = note?.version ?? null;
    this.saved = note?.body ?? "";
    this.seen.add(this.version);
  }

  readonly remove = () => {
    this.type("");
    return this.flush();
  };

  readonly discard = () => {
    clearTimeout(this.timer);
    this.set({ text: this.saved, phase: "idle" });
  };

  // O que o servidor mandou ao abrir ou atualizar a página. Texto por salvar não é trocado: a gravação avisa do conflito.
  readonly receive = (note: Note | null) => {
    if (this.unsaved || this.seen.has(note?.version ?? null)) return;
    this.accept(note);
    this.set({ text: this.saved, phase: "idle" });
  };
}
