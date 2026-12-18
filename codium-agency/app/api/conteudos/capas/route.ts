import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { escolherSemCapa } from "@/lib/capa-servidor";
import { chaveCapa, chaveCapaFalha, existeObjeto, urlUpload } from "@/lib/r2";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POR_RODADA = 4;

/**
 * Vídeos do cliente que ainda não têm capa (os de antes dessa função existir). O navegador da equipe
 * gera o quadro e envia pelos links devolvidos aqui. Devolve poucos por vez; vazio = nada a fazer.
 */
export async function POST(req: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const clienteId = typeof body?.clienteId === "string" ? body.clienteId : "";
  if (!UUID.test(clienteId)) return NextResponse.json({ erro: "Cliente inválido." }, { status: 400 });

  const { data: conteudos } = await supabase
    .from("conteudos")
    .select("id, tipo, conteudo_versoes(numero, r2_key, expira_em, previa_ok)")
    .eq("cliente_id", clienteId)
    .eq("tipo", "video");

  const candidatos = escolherSemCapa(conteudos ?? [], new Date());
  const faltam: typeof candidatos = [];
  for (const c of candidatos) {
    if (faltam.length >= POR_RODADA) break;
    const [temCapa, falhou] = await Promise.all([
      existeObjeto(chaveCapa(c.key)),
      existeObjeto(chaveCapaFalha(c.key)),
    ]);
    if (!temCapa && !falhou) faltam.push(c);
  }

  const itens = await Promise.all(
    faltam.map(async (c) => ({
      origem: `/api/conteudos/midia?key=${encodeURIComponent(c.fonte)}`,
      urlCapa: await urlUpload(chaveCapa(c.key)),
      urlFalha: await urlUpload(chaveCapaFalha(c.key)),
    }))
  );
  return NextResponse.json({ itens });
}
