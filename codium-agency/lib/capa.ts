// Só navegador: tira um quadro do vídeo escolhido e devolve um JPEG pequeno (a "capa" da miniatura).
// Melhor esforço: se o navegador não decodifica o vídeo (ex.: HEVC no Chrome), devolve null e a
// miniatura mostra um bloco com o ícone de play.

const LARGURA_MAX = 480;
const TEMPO_MAX_MS = 10_000;

/** `fonte`: o arquivo escolhido no envio, ou um endereço do próprio site (vídeos antigos). */
export function gerarCapa(fonte: File | string): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = typeof fonte === "string" ? fonte : URL.createObjectURL(fonte);
    const v = document.createElement("video");
    let fim = false;
    const terminar = (b: Blob | null) => {
      if (fim) return;
      fim = true;
      clearTimeout(limite);
      v.removeAttribute("src");
      v.load();
      if (typeof fonte !== "string") URL.revokeObjectURL(url);
      resolve(b);
    };
    const limite = setTimeout(() => terminar(null), TEMPO_MAX_MS);

    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.onerror = () => terminar(null);
    v.onloadedmetadata = () => {
      // um pouco depois do início: o primeiro quadro costuma ser preto
      v.currentTime = Math.min(1, (v.duration || 1) * 0.1);
    };
    v.onseeked = () => {
      if (!v.videoWidth || !v.videoHeight) return terminar(null);
      const esc = Math.min(1, LARGURA_MAX / v.videoWidth);
      const c = document.createElement("canvas");
      c.width = Math.round(v.videoWidth * esc);
      c.height = Math.round(v.videoHeight * esc);
      const ctx = c.getContext("2d");
      if (!ctx) return terminar(null);
      ctx.drawImage(v, 0, 0, c.width, c.height);
      c.toBlob((b) => terminar(b), "image/jpeg", 0.75);
    };
    v.src = url;
  });
}

/** Gera a capa e envia para o link assinado. Nunca lança: sem capa, a miniatura usa o bloco com play. */
export async function enviarCapa(arquivo: File, capaUrl: string | undefined): Promise<void> {
  if (!capaUrl) return;
  try {
    const blob = await gerarCapa(arquivo);
    if (!blob) return;
    await fetch(capaUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: blob });
  } catch {
    // sem capa não é erro
  }
}
