import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-4 px-4 py-10 text-center">
      <h1 className="font-display text-title">Página não encontrada</h1>
      <Link href="/" className="inline-flex min-h-11 items-center rounded-md px-4 text-label text-primary-text hover:bg-surface-inset">
        Voltar ao início
      </Link>
    </main>
  );
}
