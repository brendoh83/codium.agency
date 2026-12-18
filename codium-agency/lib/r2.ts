// somente servidor
import { AwsClient } from "aws4fetch";

function config() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) {
    throw new Error("R2 não configurado: faltam variáveis de ambiente R2_*");
  }
  return {
    aws: new AwsClient({
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
      service: "s3",
      region: "auto",
    }),
    base: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}`,
  };
}

async function assinar(
  method: "PUT" | "GET",
  key: string,
  expiraSeg: number,
  params: Record<string, string> = {}
): Promise<string> {
  const { aws, base } = config();
  const caminho = key.split("/").map(encodeURIComponent).join("/");
  const url = new URL(`${base}/${caminho}`);
  url.searchParams.set("X-Amz-Expires", String(expiraSeg));
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const assinada = await aws.sign(new Request(url, { method }), { aws: { signQuery: true } });
  return assinada.url;
}

export async function apagarObjeto(key: string): Promise<void> {
  const { aws, base } = config();
  const caminho = key.split("/").map(encodeURIComponent).join("/");
  const r = await aws.fetch(`${base}/${caminho}`, { method: "DELETE" });
  if (!r.ok) throw new Error(`R2 recusou apagar o arquivo (${r.status})`);
}

/** HEAD assinado: o objeto existe? (qualquer resposta que não seja 2xx conta como "não") */
export async function existeObjeto(key: string): Promise<boolean> {
  const { aws, base } = config();
  const caminho = key.split("/").map(encodeURIComponent).join("/");
  const r = await aws.fetch(`${base}/${caminho}`, { method: "HEAD" });
  return r.ok;
}

/** Lê o objeto pelo servidor (sem CORS), repassando o Range que o player do navegador pedir. */
export async function lerObjeto(key: string, range?: string | null): Promise<Response> {
  const { aws, base } = config();
  const caminho = key.split("/").map(encodeURIComponent).join("/");
  return aws.fetch(`${base}/${caminho}`, { headers: range ? { Range: range } : {} });
}

export const urlUpload = (key: string) => assinar("PUT", key, 900);
export const urlLeitura = (key: string) => assinar("GET", key, 3600);

/** Link de leitura que força o download com o nome informado. */
export function urlDownload(key: string, nomeArquivo: string) {
  const nome = Array.from(nomeArquivo)
    .map((ch) => (ch === '"' || ch === "\\" || ch < " " ? "_" : ch))
    .join("");
  return assinar("GET", key, 3600, {
    "response-content-disposition": `attachment; filename="${nome}"`,
  });
}

/** Chave da prévia leve de um vídeo (gerada pelo servidor). */
export const chavePrevia = (key: string) => `previa/${key}.mp4`;

/** Chave da capa (imagem parada) de um vídeo: gerada no navegador de quem sobe e enviada junto. */
export const chaveCapa = (key: string) => `capa/${key}.jpg`;

/** Marca de que não deu para tirar a capa deste vídeo (ex.: formato que o navegador não abre): não tenta de novo. */
export const chaveCapaFalha = (key: string) => `capa/${key}.falhou`;
