import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ArchiveForm } from "@/components/subjects/archive-form";
import { SemesterForm } from "@/components/subjects/forms";
import { PageHeader } from "@/components/ui/page-header";
import { Waiting } from "@/components/ui/waiting";
import { idSchema } from "@/lib/subjects/schema";
import { requireSession, type SemesterRow } from "@/lib/subjects/load";

export const metadata: Metadata = { title: "Editar semestre" };

type Params = Promise<{ id: string }>;

export default function EditSemesterPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-4 py-10">
      <PageHeader title="Editar semestre" href="/materias" link="Cancelar" />
      <Suspense fallback={<Waiting label="Carregando" />}>
        <Editor params={params} />
      </Suspense>
    </main>
  );
}

async function Editor({ params }: { params: Params }) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();

  const { supabase, userId } = await requireSession();
  const { data, error } = await supabase
    .from("semesters")
    .select("id, name, starts_on, ends_on, archived_at")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("Não foi possível carregar o semestre.");
  const semester = data as SemesterRow | null;
  if (!semester) notFound();

  const archived = semester.archived_at !== null;

  return (
    <>
      <SemesterForm initial={semester} />
      <ArchiveForm kind="semester" id={semester.id} archived={archived} />
    </>
  );
}
