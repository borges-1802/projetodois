// UC25 (#52): o iPhone não oferece a instalação sozinho; só nele, e fora do app instalado, mostramos o passo a passo.

export function needsIosInstallHint(userAgent: string, maxTouchPoints: number, standalone: boolean): boolean {
  if (standalone) return false;
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}
