import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { chaveMidiaValida } from "@/lib/capa-servidor";
import { lerObjeto } from "@/lib/r2";

export const dynamic = "force-dynamic";

/**
 * Entrega um vídeo do R2 pelo próprio site (mesma origem), só para a equipe logada.
 * Serve para tirar o quadro de capa dos vídeos antigos no navegador: o R2 não libera a leitura
 * direta (CORS) e sem isso o navegador não deixa desenhar o vídeo num canvas.
 */
export async function GET(req: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 });

  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!chaveMidiaValida(key)) return NextResponse.json({ erro: "Arquivo inválido." }, { status: 400 });

  const r = await lerObjeto(key, req.headers.get("range"));
  if (!r.ok && r.status !== 206) return NextResponse.json({ erro: "Arquivo não encontrado." }, { status: 404 });

  const h = new Headers({ "Cache-Control": "private, max-age=300", "Accept-Ranges": "bytes" });
  for (const nome of ["content-type", "content-length", "content-range"]) {
    const v = r.headers.get(nome);
    if (v) h.set(nome, v);
  }
  return new Response(r.body, { status: r.status, headers: h });
}
