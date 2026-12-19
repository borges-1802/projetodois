import type { Metadata } from "next";
import Link from "next/link";
import { SemesterForm } from "@/components/subjects/forms";

export const metadata: Metadata = { title: "Novo semestre" };

export default function NewSemesterPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-title">Novo semestre</h1>
        <Link href="/materias" className="inline-flex min-h-11 items-center rounded-md px-3 text-label text-ink-muted hover:bg-surface-inset">
          Cancelar
        </Link>
      </header>
      <SemesterForm />
    </main>
  );
}
