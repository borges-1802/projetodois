// O que ainda não foi salvo no servidor. Enquanto houver algo, fechar a aba pede confirmação e nenhuma tela recarrega
// sozinha: sem rede, recarregar levaria o texto embora.

const pending = new Set<object>();

const warn = (event: BeforeUnloadEvent) => event.preventDefault();

export function setUnsaved(owner: object, unsaved: boolean) {
  if (unsaved === pending.has(owner)) return;
  if (unsaved) pending.add(owner);
  else pending.delete(owner);
  if (typeof window === "undefined") return;
  if (pending.size > 0) window.addEventListener("beforeunload", warn);
  else window.removeEventListener("beforeunload", warn);
}

export const hasUnsaved = () => pending.size > 0;
