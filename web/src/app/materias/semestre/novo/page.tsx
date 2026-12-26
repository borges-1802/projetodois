import type { Metadata } from "next";
import { SemesterForm } from "@/components/subjects/forms";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Novo semestre" };

export default function NewSemesterPage() {
  return (
    <Page>
      <PageHeader title="Novo semestre" side={{ href: "/materias", label: "Cancelar" }} />
      <SemesterForm />
    </Page>
  );
}
