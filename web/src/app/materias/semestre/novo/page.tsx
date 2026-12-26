import type { Metadata } from "next";
import { SemesterForm } from "@/components/subjects/forms";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Novo semestre" };

export default function NewSemesterPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-4 py-10">
      <PageHeader title="Novo semestre" href="/materias" link="Cancelar" />
      <SemesterForm />
    </main>
  );
}
