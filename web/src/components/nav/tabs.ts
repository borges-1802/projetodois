import type { NavIconName } from "./icons";

export const TABS: { href: string; icon: NavIconName; name: string; also?: string[] }[] = [
  { href: "/hoje", icon: "today", name: "Hoje" },
  { href: "/materias", icon: "subjects", name: "Matérias", also: ["/planos"] },
  { href: "/juntos", icon: "together", name: "Juntos" },
  { href: "/eu", icon: "me", name: "Eu", also: ["/perfil", "/privacidade", "/notificacoes"] },
];

// A aba de uma tela, inclusive das que ficam dentro dela.
export function tabOf(pathname: string): string | undefined {
  return TABS.find(({ href, also = [] }) => [href, ...also].some((path) => pathname === path || pathname.startsWith(`${path}/`)))?.href;
}
