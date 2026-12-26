import { ButtonLink } from "@/components/ui/button-link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-4 px-4 py-10 text-center">
      <h1 className="font-display text-title">Página não encontrada</h1>
      <ButtonLink href="/" variant="secondary">
        Voltar ao início
      </ButtonLink>
    </main>
  );
}
