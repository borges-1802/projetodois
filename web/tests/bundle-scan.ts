import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// #70: procura chaves de serviço dentro do pacote que vai para o navegador (.next/static).
// Três tipos de pista, do mais específico ao mais geral:
//  1. o "canário": valor fictício que o CI injeta no build como se fosse a chave de serviço;
//  2. o formato novo das chaves secretas do Supabase (sb_secret_...);
//  3. qualquer JWT cujo papel (role) seja service_role (formato antigo da chave).

export const CANARY_ENV = "SERVICE_KEY_CANARY";

export type Leak = { file: string; kind: "canário" | "sb_secret" | "jwt service_role" };

export function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...listFiles(path));
    else out.push(path);
  }
  return out;
}

const SB_SECRET = /sb_secret_[A-Za-z0-9_-]{10,}/;
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;

function hasServiceRoleJwt(text: string): boolean {
  for (const match of text.matchAll(JWT)) {
    try {
      const payload = JSON.parse(Buffer.from(match[1], "base64url").toString("utf8"));
      if (payload?.role === "service_role") return true;
    } catch {
      // não era um JWT de verdade
    }
  }
  return false;
}

// `include` permite varrer só parte de uma pasta (ex.: em .next/server/app, só o que o navegador recebe).
export function scanForServiceKey(dir: string, canary?: string, include?: (file: string) => boolean): Leak[] {
  const leaks: Leak[] = [];
  for (const file of listFiles(dir)) {
    if (include && !include(file)) continue;
    const text = readFileSync(file, "utf8");
    if (canary && text.includes(canary)) leaks.push({ file, kind: "canário" });
    if (SB_SECRET.test(text)) leaks.push({ file, kind: "sb_secret" });
    if (hasServiceRoleJwt(text)) leaks.push({ file, kind: "jwt service_role" });
  }
  return leaks;
}
