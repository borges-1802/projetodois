import { redirect } from "next/navigation";

// O app abre no Hoje. O endereço "/" continua sendo o do aplicativo instalado.
export default function HomePage() {
  redirect("/hoje");
}
