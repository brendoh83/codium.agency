"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { gerarCapa } from "@/lib/capa";

const RODADAS_MAX = 8;

async function enviar(url: string, corpo: Blob, tipo: string) {
  await fetch(url, { method: "PUT", headers: { "Content-Type": tipo }, body: corpo });
}

/**
 * Painel da equipe: tira o quadro de capa dos vídeos antigos (de antes das capas existirem) e guarda
 * no R2. Roda sozinho ao abrir a página do cliente, poucos vídeos por vez; quando não há mais nada,
 * não faz nenhum envio. Falhar não quebra nada: a miniatura fica com o bloco de play.
 */
export default function GerarCapas({ clienteId }: { clienteId: string }) {
  const router = useRouter();
  useEffect(() => {
    let vivo = true;
    (async () => {
      let gerou = false;
      for (let rodada = 0; rodada < RODADAS_MAX && vivo; rodada++) {
        const r = await fetch("/api/conteudos/capas", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clienteId }),
        }).catch(() => null);
        if (!r?.ok) break;
        const { itens } = (await r.json()) as { itens: { origem: string; urlCapa: string; urlFalha: string }[] };
        if (!itens.length) break;
        for (const it of itens) {
          if (!vivo) return;
          try {
            const blob = await gerarCapa(it.origem);
            if (blob) {
              await enviar(it.urlCapa, blob, "image/jpeg");
              gerou = true;
            } else {
              await enviar(it.urlFalha, new Blob([""]), "text/plain");
            }
          } catch {
            // segue para o próximo; a próxima visita tenta de novo
          }
        }
      }
      if (gerou && vivo) router.refresh();
    })();
    return () => {
      vivo = false;
    };
  }, [clienteId, router]);
  return null;
}
