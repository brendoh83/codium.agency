// Lógica pura do preenchimento de capas dos vídeos antigos (sem R2 nem banco: testável).
import { chavePrevia } from "./r2.ts";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
// vídeo original (clientes/<cliente>/<id>.mp4|mov|webm) ou a prévia leve dele (previa/…​.mp4)
const MIDIA = new RegExp(`^(previa/)?clientes/${UUID}/${UUID}\\.(mp4|mov|webm)(\\.mp4)?$`, "i");

export const chaveMidiaValida = (k: string) => MIDIA.test(k);

interface ConteudoComVersoes {
  id: string;
  tipo: string;
  conteudo_versoes?: { numero: number; r2_key: string; expira_em?: string | null; previa_ok?: boolean | null }[];
}

/** Vídeos da versão mais nova, ainda não expirados: `key` é a chave do original; `fonte`, de onde tirar o quadro. */
export function escolherSemCapa(conteudos: ConteudoComVersoes[], agora: Date): { key: string; fonte: string }[] {
  const saida: { key: string; fonte: string }[] = [];
  for (const c of conteudos) {
    if (c.tipo !== "video") continue;
    const atual = [...(c.conteudo_versoes ?? [])].sort((a, b) => b.numero - a.numero)[0];
    if (!atual) continue;
    if (atual.expira_em && new Date(atual.expira_em) < agora) continue;
    saida.push({ key: atual.r2_key, fonte: atual.previa_ok ? chavePrevia(atual.r2_key) : atual.r2_key });
  }
  return saida;
}
