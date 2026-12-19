import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { archiveSemester } from "@/app/materias/actions";
import { SemesterForm } from "@/components/subjects/forms";
import { Button } from "@/components/ui/button";
import { idSchema } from "@/lib/subjects/schema";
import { requireSession, type SemesterRow } from "@/lib/subjects/load";

export const metadata: Metadata = { title: "Editar semestre" };

type Params = Promise<{ id: string }>;

export default function EditSemesterPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-title">Editar semestre</h1>
        <Link href="/materias" className="inline-flex min-h-11 items-center rounded-md px-3 text-label text-ink-muted hover:bg-surface-inset">
          Cancelar
        </Link>
      </header>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-md bg-surface" />}>
        <Editor params={params} />
      </Suspense>
    </main>
  );
}

async function Editor({ params }: { params: Params }) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();

  const { supabase, userId } = await requireSession();
  const { data } = await supabase
    .from("semesters")
    .select("id, name, starts_on, ends_on, archived_at")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  const semester = data as SemesterRow | null;
  if (!semester) notFound();

  const archived = semester.archived_at !== null;

  return (
    <>
      <SemesterForm initial={semester} />
      <form action={archiveSemester} className="space-y-2">
        <input type="hidden" name="id" value={semester.id} />
        <input type="hidden" name="archived" value={archived ? "0" : "1"} />
        <Button type="submit" variant="secondary" fullWidth>
          {archived ? "Desarquivar semestre" : "Arquivar semestre"}
        </Button>
        <p className="text-caption text-ink-muted">Nada é apagado: o semestre sai das listas, mas o histórico fica.</p>
      </form>
    </>
  );
}
