"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { aprovarPartes, responderParte, responderVersao } from "@/actions/feed";
import { dataHoraSaoPauloParaUtc, validarAgendamento } from "@/lib/agendamento";
import type { Parte } from "@/lib/conteudos";

export interface ItemFeed {
  id: string;
  titulo: string;
  tipo: "video" | "imagem" | "carrossel";
  estado: "pendente" | "reprovado" | "aprovado";
  versaoId: string;
  numero: number;
  url: string | null;
  /** Só vídeo: capa (imagem parada) da miniatura; pode não existir (vídeos antigos). */
  capaUrl?: string | null;
  /** Só carrossel: imagens em ordem (leitura + download). */
  slides?: { url: string; urlBaixar: string }[];
  /** Link que força o download do arquivo. */
  urlBaixar?: string | null;
  /** Dias até o arquivo expirar (null = sem arquivo). */
  diasRestantes?: number | null;
  expirada: boolean;
  historico: { numero: number; motivo: string }[];
  /** Legenda atual (última revisão). */
  legenda?: string;
  /** Data de postagem atual (ISO UTC). */
  agendadoPara?: string;
  /** Estado de cada parte; null = conteúdo antigo, parte não exigida. */
  partes?: { midia: "pendente" | "reprovado" | "aprovado"; legenda: "pendente" | "reprovado" | "aprovado" | null; data: "pendente" | "reprovado" | "aprovado" | null };
  /** Motivo da última legenda reprovada. */
  motivoLegenda?: string | null;
  /** Data que o cliente sugeriu (quando reprovou a data) e o recado. */
  sugestaoData?: { para: string; recado: string | null } | null;
  /** Andamento da postagem no Instagram (só painel da equipe). */
  postagem?: {
    estado: "agendada" | "postando" | "postada" | "falhou" | "perdeu_horario" | "cancelada";
    permalink: string | null;
    erro: string | null;
  } | null;
}

/** Selo do andamento da postagem: texto + cor. */
export const SELO_POSTAGEM = {
  agendada: { texto: "Agendado", cls: "bg-navy-900 text-white" },
  postando: { texto: "Postando…", cls: "bg-copper-600 text-white" },
  postada: { texto: "Postado", cls: "bg-ok text-white" },
  falhou: { texto: "Falhou", cls: "bg-danger text-white" },
  perdeu_horario: { texto: "Perdeu o horário", cls: "bg-warn text-white" },
  cancelada: { texto: "Aguardando aprovação", cls: "bg-slate-500 text-white" },
} as const;

export const ETIQUETA = {
  pendente: { texto: "Pendente", cls: "bg-warn text-white" },
  reprovado: { texto: "Reprovado", cls: "bg-danger text-white" },
  aprovado: { texto: "Aprovado", cls: "bg-ok text-white" },
} as const;

const PONTO = { pendente: "bg-warn", reprovado: "bg-danger", aprovado: "bg-ok" } as const;

const FOCO = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-copper-500 focus-visible:ring-offset-2";
const TOQUE = "transition-transform duration-150 motion-safe:active:scale-[0.97]";
const BOTAO_PRIMARIO = `inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-950 disabled:opacity-50 ${TOQUE} ${FOCO}`;
const BOTAO_APROVAR = `inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#1B8A4B] px-4 text-sm font-semibold text-white hover:bg-[#157A40] disabled:opacity-50 ${TOQUE} ${FOCO}`;
const BOTAO_SECUNDARIO = `inline-flex min-h-[48px] items-center justify-center rounded-xl border border-line bg-white px-4 text-sm font-semibold text-navy-900 hover:border-navy-700/40 disabled:opacity-50 ${TOQUE} ${FOCO}`;

function reduzMovimento() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Marca a mídia como pronta (onLoad, cache já carregado antes da hidratação, erro ou tempo limite). */
function useCarregada(src: string | null) {
  const [pronto, setPronto] = useState(false);
  useEffect(() => {
    if (!src) return;
    // iOS nem sempre dispara eventos de vídeo sem interação: não deixa o esqueleto eterno.
    const t = setTimeout(() => setPronto(true), 4000);
    return () => clearTimeout(t);
  }, [src]);
  const ok = () => setPronto(true);
  return {
    pronto,
    img: {
      onLoad: ok,
      onError: ok,
      ref: (el: HTMLImageElement | null) => {
        if (el?.complete) ok();
      },
    },
    video: {
      onLoadedData: ok,
      onLoadedMetadata: ok,
      onError: ok,
      ref: (el: HTMLVideoElement | null) => {
        if (el && el.readyState >= 1) ok();
      },
    },
  };
}

function SemArquivo({ item, className }: { item: ItemFeed; className: string }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-1.5 bg-[#F1ECE7] px-2 text-center text-muted-ink ${className}`}>
      <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 text-muted">
        <path
          d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5zM4 15l4.5-4 4 3.5L15 12l5 4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </svg>
      <span className="text-[11px] font-medium leading-tight">
        {item.expirada ? "Arquivo expirado" : "Prévia indisponível"}
      </span>
    </div>
  );
}

function SetaCarrossel({ lado, onClick }: { lado: "esq" | "dir"; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={lado === "esq" ? "Imagem anterior" : "Próxima imagem"}
      className={`absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-navy-900 shadow-md backdrop-blur hover:bg-white sm:flex ${
        lado === "esq" ? "left-2" : "right-2"
      } ${TOQUE} ${FOCO}`}
    >
      <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4">
        <path
          d={lado === "esq" ? "M10 3L5 8l5 5" : "M6 3l5 5-5 5"}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

/** Carrossel no estilo do Instagram: a próxima imagem aparece pela metade, setas e arraste. */
function Carrossel({
  slides,
  titulo,
  preencher,
}: {
  slides: { url: string }[];
  titulo: string;
  preencher?: boolean;
}) {
  const faixa = useRef<HTMLDivElement>(null);
  const [atual, setAtual] = useState(0);
  const arrasto = useRef<{ x: number; rolagem: number; ativo: boolean } | null>(null);

  function passo() {
    const el = faixa.current;
    const primeiro = el?.firstElementChild as HTMLElement | null;
    return primeiro ? primeiro.offsetWidth + 8 : 0;
  }

  function ir(delta: number) {
    const el = faixa.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, el.scrollLeft + delta * passo()), behavior: "smooth" });
  }

  function aoRolar() {
    const el = faixa.current;
    const p = passo();
    if (!el || !p) return;
    setAtual(Math.min(slides.length - 1, Math.round(el.scrollLeft / p)));
  }

  // mouse: arrastar com o botão (toque já rola nativamente)
  function down(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || !faixa.current) return;
    arrasto.current = { x: e.clientX, rolagem: faixa.current.scrollLeft, ativo: true };
    faixa.current.style.scrollSnapType = "none";
    faixa.current.setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent<HTMLDivElement>) {
    const a = arrasto.current;
    if (!a?.ativo || !faixa.current) return;
    faixa.current.scrollLeft = a.rolagem - (e.clientX - a.x);
  }
  function up() {
    const el = faixa.current;
    if (!arrasto.current?.ativo || !el) return;
    arrasto.current = null;
    const p = passo();
    const alvo = p ? Math.round(el.scrollLeft / p) * p : el.scrollLeft;
    el.scrollTo({ left: alvo, behavior: "smooth" });
    setTimeout(() => {
      if (el) el.style.scrollSnapType = "";
    }, 350);
  }

  return (
    <div className={preencher ? "absolute inset-0 flex flex-col bg-navy-950" : "relative"}>
      <div className="relative min-h-0 flex-1">
        <div
          ref={faixa}
          onScroll={aoRolar}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          className={`flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
            preencher ? "h-full" : ""
          } cursor-grab active:cursor-grabbing`}
        >
          {slides.map((s, i) => (
            <div
              key={s.url}
              className={`relative shrink-0 snap-start overflow-hidden ${
                preencher ? "h-full w-[72%]" : "aspect-[4/5] w-[72%] rounded-xl"
              } bg-[#F4F0EC]`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={s.url}
                alt={`${titulo} — imagem ${i + 1} de ${slides.length}`}
                draggable={false}
                className="h-full w-full select-none object-contain"
              />
            </div>
          ))}
          <div aria-hidden className="w-[28%] shrink-0" />
        </div>
        {atual > 0 && <SetaCarrossel lado="esq" onClick={() => ir(-1)} />}
        {atual < slides.length - 1 && <SetaCarrossel lado="dir" onClick={() => ir(1)} />}
        <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-navy-950/60 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur">
          {atual + 1}/{slides.length}
        </span>
      </div>
      <div className={`flex justify-center gap-1.5 ${preencher ? "py-3" : "pt-2"}`} aria-hidden>
        {slides.map((s, i) => (
          <span
            key={s.url}
            className={`h-1.5 w-1.5 rounded-full transition-colors ${i === atual ? "bg-copper-500" : "bg-white/40 " + (preencher ? "" : "!bg-line")}`}
          />
        ))}
      </div>
    </div>
  );
}

export function Midia({
  item,
  grande,
  preencher,
}: {
  item: ItemFeed;
  grande?: boolean;
  /** Ocupa toda a área do pai (o pai precisa ter altura): mídia inteira, sem moldura. */
  preencher?: boolean;
}) {
  const c = useCarregada(item.expirada ? null : item.url);
  if (item.expirada || !item.url) {
    return (
      <SemArquivo
        item={item}
        className={preencher ? "absolute inset-0 text-sm" : "aspect-video rounded-xl text-sm"}
      />
    );
  }
  if (item.tipo === "carrossel" && item.slides && item.slides.length > 0) {
    return <Carrossel slides={item.slides} titulo={item.titulo} preencher={preencher} />;
  }
  const fade = `relative transition-opacity duration-500 ${c.pronto ? "opacity-100" : "opacity-0"}`;
  if (preencher) {
    return (
      <div className="absolute inset-0 overflow-hidden bg-navy-950">
        {!c.pronto && <div aria-hidden className="skeleton absolute inset-0" />}
        {item.tipo !== "video" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            {...c.img}
            src={item.url}
            alt={item.titulo}
            className={`absolute inset-0 h-full w-full object-contain ${fade}`}
          />
        ) : (
          <video
            {...c.video}
            src={item.url}
            controls
            playsInline
            preload="auto"
            className={`absolute inset-0 h-full w-full bg-navy-950 object-contain ${fade}`}
          />
        )}
      </div>
    );
  }
  return (
    <div className={`relative overflow-hidden rounded-xl bg-[#F4F0EC] ${c.pronto ? "" : "min-h-[45vh]"}`}>
      {!c.pronto && <div aria-hidden className="skeleton absolute inset-0" />}
      {item.tipo !== "video" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img {...c.img} src={item.url} alt={item.titulo} className={`max-h-[60vh] w-full object-contain ${fade}`} />
      ) : (
        <video
          {...c.video}
          src={item.url}
          controls
          playsInline
          preload={grande ? "auto" : "metadata"}
          className={`max-h-[60vh] w-full bg-black ${fade}`}
        />
      )}
    </div>
  );
}

/** Baixa uma imagem após a outra (o navegador pode pedir para permitir vários downloads). */
function baixarTodas(urls: string[]) {
  urls.forEach((u, i) => {
    setTimeout(() => {
      const a = document.createElement("a");
      a.href = u;
      a.download = "";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }, i * 600);
  });
}

function textoExpira(dias: number) {
  return dias === 0 ? "Expira hoje" : dias === 1 ? "Expira em 1 dia" : `Expira em ${dias} dias`;
}

function Selo({ estado, className = "" }: { estado: ItemFeed["estado"]; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2 py-0.5 text-[10.5px] font-medium text-navy-900 shadow-sm backdrop-blur ${className}`}
    >
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${PONTO[estado]}`} />
      {ETIQUETA[estado].texto}
    </span>
  );
}

export function Miniatura({
  item,
  onAbrir,
  indice,
}: {
  item: ItemFeed;
  onAbrir: () => void;
  /** Posição na grade: quando informado, entra com fade-up escalonado. */
  indice?: number;
}) {
  // Vídeo na grade NÃO baixa o vídeo: só a capa (imagem leve) ou, sem capa, um bloco com play.
  // O vídeo só carrega quando a pessoa abre o conteúdo (componente Midia).
  const ehVideo = item.tipo === "video";
  // guarda QUAL endereço falhou: quando a capa é gerada depois (link novo), tenta de novo sem recarregar
  const [capaFalhou, setCapaFalhou] = useState<string | null>(null);
  const capa = ehVideo && item.capaUrl && item.capaUrl !== capaFalhou ? item.capaUrl : null;
  const c = useCarregada(item.expirada ? null : ehVideo ? capa : item.url);
  const semArquivo = item.expirada || !item.url;
  const fade = `transition-[opacity,transform] duration-700 ease-out ${c.pronto ? "opacity-100" : "opacity-0"} motion-safe:group-hover:scale-[1.03]`;
  return (
    <div className="min-w-0">
      <p className="h-4 truncate px-0.5 text-[10px] leading-4 text-muted-ink">
        {item.diasRestantes != null ? textoExpira(item.diasRestantes) : ""}
      </p>
    <button
      type="button"
      onClick={onAbrir}
      aria-label={`Abrir ${item.titulo} (${ETIQUETA[item.estado].texto.toLowerCase()})`}
      style={indice === undefined ? undefined : { animationDelay: `${Math.min(indice, 12) * 45 + 280}ms` }}
      className={`group relative aspect-[4/5] w-full overflow-hidden rounded-lg bg-[#EFE8E2] text-left transition-transform duration-150 motion-safe:active:scale-[0.98] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-copper-500 ${
        indice === undefined ? "" : "motion-safe:animate-fade-up"
      }`}
    >
      {semArquivo ? (
        <SemArquivo item={item} className="absolute inset-0" />
      ) : (
        <>
          {ehVideo && !capa ? (
            <span aria-hidden className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-navy-900 to-navy-950">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 backdrop-blur">
                <svg viewBox="0 0 12 12" className="ml-0.5 h-5 w-5 fill-white">
                  <path d="M2.5 1.5v9l8-4.5z" />
                </svg>
              </span>
            </span>
          ) : (
            <>
              {!c.pronto && <span aria-hidden className="skeleton absolute inset-0" />}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                {...c.img}
                onError={() => (ehVideo ? setCapaFalhou(capa) : c.img.onError())}
                src={ehVideo ? (capa as string) : item.url!}
                alt=""
                loading="lazy"
                className={`h-full w-full object-cover ${fade}`}
              />
            </>
          )}
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-navy-950/35 to-transparent" />
        </>
      )}

      {item.tipo === "carrossel" && (
        <span
          aria-hidden
          className="absolute right-1.5 top-1.5 flex h-6 items-center gap-1 rounded-full bg-navy-950/55 px-1.5 text-[10px] font-semibold text-white backdrop-blur"
        >
          <svg viewBox="0 0 12 12" className="h-2.5 w-2.5">
            <rect x="3.5" y="1" width="7.5" height="7.5" rx="1.2" fill="none" stroke="white" strokeWidth="1.1" />
            <path d="M1 3.5v6.2A1.3 1.3 0 0 0 2.3 11h6.2" fill="none" stroke="white" strokeWidth="1.1" />
          </svg>
          {item.slides?.length ?? ""}
        </span>
      )}
      {item.tipo === "video" && (
        <span aria-hidden className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-navy-950/55 backdrop-blur">
          <svg viewBox="0 0 12 12" className="ml-0.5 h-2.5 w-2.5 fill-white">
            <path d="M2.5 1.5v9l8-4.5z" />
          </svg>
        </span>
      )}
      {item.postagem && (
        <span
          className={`absolute bottom-1.5 left-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${SELO_POSTAGEM[item.postagem.estado].cls}`}
        >
          {SELO_POSTAGEM[item.postagem.estado].texto}
        </span>
      )}
      {item.estado === "pendente" && item.numero > 1 && (
        <span className="absolute left-1.5 top-1.5 rounded-full bg-copper-600 px-2 py-0.5 text-[10px] font-semibold text-white">
          Nova versão
        </span>
      )}
      <Selo estado={item.estado} className="absolute bottom-1.5 left-1.5" />
    </button>
    </div>
  );
}

function Verificado() {
  return (
    <svg aria-hidden viewBox="0 0 56 56" className="h-14 w-14 text-ok motion-safe:animate-pop">
      <circle
        cx="28"
        cy="28"
        r="26"
        pathLength={1}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray="1"
        className="motion-safe:animate-draw"
      />
      <path
        d="M18 28.5l7 7 13-14"
        pathLength={1}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="1"
        className="motion-safe:animate-draw motion-safe:[animation-delay:260ms]"
      />
    </svg>
  );
}

const fmtPostagem = (iso: string) => {
  const p = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${v("weekday")}, ${v("day")}/${v("month")} às ${v("hour")}:${v("minute")}`;
};

function Detalhe({ item, token, onFechar }: { item: ItemFeed; token: string; onFechar: () => void }) {
  const router = useRouter();
  const [pendente, start] = useTransition();
  const [modo, setModo] = useState<null | "confirmar" | "reprovar" | "reprovarMidia" | "reprovarLegenda" | "data">(null);
  const [motivo, setMotivo] = useState("");
  const [novaData, setNovaData] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [saindo, setSaindo] = useState(false);
  const [aprovado, setAprovado] = useState(false);
  const [confirmaSaida, setConfirmaSaida] = useState(false);

  const porPartes = !!item.partes && item.partes.legenda !== null && item.partes.data !== null;
  const pendentes: Parte[] = porPartes
    ? (["midia", "legenda", "data"] as const).filter((p) => item.partes![p] === "pendente")
    : [];
  const podeResponder = porPartes ? pendentes.length > 0 && !item.expirada : item.estado === "pendente" && !item.expirada;

  function fechar() {
    if (reduzMovimento()) return onFechar();
    setSaindo(true);
    setTimeout(onFechar, 240);
  }

  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = antes;
    };
  }, []);

  /** Se o cliente ainda não respondeu, pergunta antes de sair. */
  function pedirSaida() {
    if (podeResponder && !aprovado) setConfirmaSaida(true);
    else fechar();
  }

  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (e.key !== "Escape" || pendente || aprovado) return;
      if (confirmaSaida) setConfirmaSaida(false);
      else if (modo === "confirmar") setModo(null);
      else pedirSaida();
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  function enviar(decisao: "aprovado" | "reprovado", parte?: Parte) {
    setErro(null);
    let sugerida: string | null = null;
    if (parte === "data" && decisao === "reprovado") {
      sugerida = dataHoraSaoPauloParaUtc(novaData);
      const e = sugerida ? validarAgendamento(sugerida, new Date()) : "Escolha o dia e a hora que prefere.";
      if (e) return setErro(e);
    }
    start(async () => {
      let r: { erro?: string };
      if (!porPartes) {
        r = await responderVersao(token, item.versaoId, decisao, decisao === "reprovado" ? motivo : null);
      } else if (parte) {
        r = await responderParte(token, item.id, item.versaoId, parte, decisao, decisao === "reprovado" ? motivo : null, sugerida);
      } else {
        r = await aprovarPartes(token, item.id, item.versaoId, pendentes);
      }
      if (r.erro) return setErro(r.erro);
      if (decisao === "aprovado") {
        // Mostra o "check" antes de atualizar a grade e fechar.
        setAprovado(true);
        setTimeout(() => {
          router.refresh();
          fechar();
        }, 1300);
        return;
      }
      router.refresh();
      fechar();
    });
  }

  return (
    <div
      className={`fixed inset-0 z-40 flex items-end justify-center bg-navy-950/60 backdrop-blur-[2px] sm:items-center sm:p-6 ${
        saindo ? "motion-safe:animate-fade-out" : "motion-safe:animate-fade-in"
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget && modo === null && !pendente) pedirSaida();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="detalhe-titulo"
        className={`flex h-[100dvh] w-full max-w-xl flex-col overflow-hidden bg-white shadow-sheet sm:h-[min(92vh,840px)] sm:rounded-2xl sm:shadow-dialog ${
          saindo
            ? "motion-safe:animate-sheet-out sm:motion-safe:animate-modal-out"
            : "motion-safe:animate-sheet-in sm:motion-safe:animate-modal-in"
        }`}
      >
        <header className="flex shrink-0 items-center justify-between gap-3 px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] sm:px-6 sm:pt-4">
          <div className="min-w-0">
            <h3 id="detalhe-titulo" className="truncate font-display text-[18px] font-medium leading-snug text-navy-900">
              {item.titulo}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Selo estado={item.estado} className="border border-line shadow-none" />
              {item.estado === "pendente" && item.numero > 1 && (
                <span className="rounded-full bg-copper-100 px-2 py-0.5 text-[10.5px] font-medium text-copper-700">
                  Nova versão atualizada
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={pedirSaida}
            aria-label="Fechar"
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-ink hover:bg-paper ${TOQUE} ${FOCO}`}
          >
            <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4">
              <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        {item.diasRestantes != null && (
          <p className="shrink-0 px-4 pb-1.5 text-[11px] leading-none text-muted-ink sm:px-6">
            {textoExpira(item.diasRestantes)}
          </p>
        )}

        <div className="relative min-h-0 flex-1 bg-navy-950">
          <Midia item={item} grande preencher />
        </div>

        <div className="max-h-[46dvh] shrink-0 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:px-6">
        {item.tipo === "carrossel" && item.slides && item.slides.length > 0 && (
          <button
            type="button"
            onClick={() => baixarTodas(item.slides!.map((x) => x.urlBaixar))}
            className={`mb-3 w-full ${BOTAO_SECUNDARIO}`}
          >
            <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4">
              <path d="M8 2v8m0 0L4.5 6.5M8 10l3.5-3.5M3 13h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Baixar as {item.slides.length} imagens
          </button>
        )}
        {item.urlBaixar && (
          <a href={item.urlBaixar} download className={`mb-3 w-full ${BOTAO_SECUNDARIO}`}>
            <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4">
              <path d="M8 2v8m0 0L4.5 6.5M8 10l3.5-3.5M3 13h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Baixar arquivo
          </a>
        )}
        {porPartes && item.agendadoPara && (
          <div className="mb-3 space-y-2 rounded-xl border border-line px-3.5 py-3">
            <p className="text-[10.5px] font-medium uppercase tracking-[0.22em] text-copper-700">Legenda</p>
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-navy-900">{item.legenda}</p>
            <p className="border-t border-line pt-2 text-sm text-muted-ink">
              Posta em <span className="font-medium text-navy-900">{fmtPostagem(item.agendadoPara)}</span>
            </p>
          </div>
        )}
        {item.estado === "reprovado" && (
          <p className="mb-3 flex items-center gap-2.5 rounded-xl bg-paper px-4 py-3 text-sm text-muted-ink">
            <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-copper-500" />
            {!porPartes || item.partes!.midia === "reprovado"
              ? "Aguardando a nova versão da agência."
              : item.partes!.legenda === "reprovado"
                ? "Aguardando a nova legenda da agência."
                : "Aguardando a agência confirmar a nova data."}
          </p>
        )}

        {item.historico.length > 0 && (
          <details className="mb-3 rounded-xl border border-line px-3.5 py-2.5">
            <summary className="cursor-pointer list-none text-[10.5px] font-medium uppercase tracking-[0.22em] text-copper-700">
              Histórico de ajustes ({item.historico.length})
            </summary>
            <ol className="mt-3 space-y-3 border-l border-line pl-4">
              {item.historico.map((h) => (
                <li key={h.numero} className="relative text-sm leading-relaxed text-muted-ink">
                  <span aria-hidden className="absolute -left-[21px] top-[7px] h-2 w-2 rounded-full border border-copper-500 bg-white" />
                  <span className="block text-[12px] font-semibold text-navy-900">Versão {h.numero} · reprovada</span>
                  <span className="whitespace-pre-line">{h.motivo}</span>
                </li>
              ))}
            </ol>
          </details>
        )}

        {podeResponder && porPartes && modo === null && (
          <div className="space-y-2.5">
            <button onClick={() => setModo("confirmar")} className={`w-full ${BOTAO_APROVAR}`}>
              <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4">
                <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Aprovar tudo
            </button>
            <div className="flex flex-wrap gap-2">
              {pendentes.includes("midia") && (
                <button onClick={() => { setMotivo(""); setModo("reprovarMidia"); }} className={`flex-1 ${BOTAO_SECUNDARIO}`}>
                  Reprovar mídia
                </button>
              )}
              {pendentes.includes("legenda") && (
                <button onClick={() => { setMotivo(""); setModo("reprovarLegenda"); }} className={`flex-1 ${BOTAO_SECUNDARIO}`}>
                  Reprovar legenda
                </button>
              )}
              {pendentes.includes("data") && (
                <button onClick={() => { setMotivo(""); setModo("data"); }} className={`flex-1 ${BOTAO_SECUNDARIO}`}>
                  Sugerir outra data
                </button>
              )}
            </div>
          </div>
        )}

        {podeResponder && porPartes && (modo === "reprovarMidia" || modo === "reprovarLegenda" || modo === "data") && (
          <div className="space-y-3 motion-safe:animate-fade-up">
            {modo === "data" && (
              <label className="block text-sm font-medium text-navy-900">
                Qual dia e hora você prefere? <span className="font-normal text-muted-ink">(horário de São Paulo)</span>
                <input
                  type="datetime-local"
                  value={novaData}
                  onChange={(e) => setNovaData(e.target.value)}
                  className="mt-1.5 block w-full rounded-xl border border-line bg-paper/60 p-3 text-[16px] text-navy-900"
                />
              </label>
            )}
            <label htmlFor="motivo" className="block text-sm font-medium text-navy-900">
              {modo === "data" ? "Recado (opcional)" : modo === "reprovarMidia" ? "O que precisa mudar na mídia?" : "O que precisa mudar na legenda?"}
              {modo !== "data" && <span className="ml-1 font-normal text-muted-ink">(obrigatório)</span>}
            </label>
            <textarea
              id="motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={3}
              maxLength={2000}
              className="w-full resize-none rounded-xl border border-line bg-paper/60 p-3.5 text-[16px] leading-relaxed text-navy-900 placeholder:text-muted focus:border-copper-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-copper-100"
            />
            <div className="flex gap-2.5">
              <button onClick={() => { setModo(null); setErro(null); }} className={BOTAO_SECUNDARIO}>
                Cancelar
              </button>
              <button
                onClick={() => enviar("reprovado", modo === "reprovarMidia" ? "midia" : modo === "reprovarLegenda" ? "legenda" : "data")}
                disabled={pendente || (modo !== "data" && motivo.trim().length === 0) || (modo === "data" && !novaData)}
                className={`flex-1 ${BOTAO_PRIMARIO}`}
              >
                {pendente ? "Enviando…" : modo === "data" ? "Enviar sugestão" : "Enviar reprovação"}
              </button>
            </div>
          </div>
        )}

        {podeResponder && !porPartes && modo !== "reprovar" && (
          <div className="flex gap-2.5">
            <button onClick={() => setModo("reprovar")} className={`flex-1 ${BOTAO_SECUNDARIO}`}>
              Reprovar
            </button>
            <button onClick={() => setModo("confirmar")} className={`flex-1 ${BOTAO_APROVAR}`}>
              <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4">
                <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Aprovar
            </button>
          </div>
        )}

        {podeResponder && modo === "reprovar" && (
          <div className="space-y-3 motion-safe:animate-fade-up">
            <label htmlFor="motivo" className="block text-sm font-medium text-navy-900">
              O que precisa mudar?
              <span className="ml-1 font-normal text-muted-ink">(obrigatório)</span>
            </label>
            <textarea
              id="motivo"
              autoFocus
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={4}
              maxLength={2000}
              placeholder="Ex.: trocar a foto de capa, ajustar o texto da legenda…"
              className="w-full resize-none rounded-xl border border-line bg-paper/60 p-3.5 text-[16px] leading-relaxed text-navy-900 placeholder:text-muted focus:border-copper-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-copper-100"
            />
            <div className="flex gap-2.5">
              <button
                onClick={() => {
                  setModo(null);
                  setErro(null);
                }}
                className={BOTAO_SECUNDARIO}
              >
                Cancelar
              </button>
              <button
                onClick={() => enviar("reprovado")}
                disabled={pendente || motivo.trim().length === 0}
                className={`flex-1 ${BOTAO_PRIMARIO}`}
              >
                {pendente ? "Enviando…" : "Enviar reprovação"}
              </button>
            </div>
          </div>
        )}

        {erro && modo !== "confirmar" && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {erro}
          </p>
        )}
        </div>
      </div>

      {confirmaSaida && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/40 p-5 motion-safe:animate-fade-in">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="sair-titulo"
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-dialog motion-safe:animate-modal-in"
          >
            <p id="sair-titulo" className="font-display text-xl font-medium leading-snug text-navy-900">
              Aprove ou reprove o conteúdo
            </p>
            <p className="mt-1.5 text-sm text-muted-ink">
              Você precisa tocar em Aprovar ou Reprovar. Tem certeza que deseja sair?
            </p>
            <div className="mt-6 flex gap-2.5">
              <button onClick={() => setConfirmaSaida(false)} className={`flex-1 ${BOTAO_APROVAR}`}>
                Voltar e responder
              </button>
              <button
                onClick={() => {
                  setConfirmaSaida(false);
                  fechar();
                }}
                className={`flex-1 ${BOTAO_SECUNDARIO}`}
              >
                Sair mesmo assim
              </button>
            </div>
          </div>
        </div>
      )}

      {modo === "confirmar" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/40 p-5 motion-safe:animate-fade-in">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirmar-titulo"
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-dialog motion-safe:animate-modal-in"
          >
            {aprovado ? (
              <div role="status" className="flex flex-col items-center py-3 text-center">
                <Verificado />
                <p id="confirmar-titulo" className="mt-4 font-display text-xl font-medium text-navy-900 motion-safe:animate-fade-up motion-safe:[animation-delay:300ms]">
                  Conteúdo aprovado
                </p>
                <p className="mt-1 text-sm text-muted-ink motion-safe:animate-fade-up motion-safe:[animation-delay:380ms]">
                  Obrigado pela confirmação.
                </p>
              </div>
            ) : (
              <>
                <p id="confirmar-titulo" className="font-display text-xl font-medium leading-snug text-navy-900">
                  {porPartes ? "Aprovar mídia, legenda e data?" : "Deseja aprovar este conteúdo?"}
                </p>
                <p className="mt-1.5 break-words text-sm text-muted-ink">{item.titulo}</p>
                {erro && (
                  <p role="alert" className="mt-3 text-sm text-danger">
                    {erro}
                  </p>
                )}
                <div className="mt-6 flex gap-2.5">
                  <button onClick={() => setModo(null)} disabled={pendente} className={`flex-1 ${BOTAO_SECUNDARIO}`}>
                    Não
                  </button>
                  <button onClick={() => enviar("aprovado")} disabled={pendente} className={`flex-1 ${BOTAO_APROVAR}`}>
                    {pendente ? "Aprovando…" : "Sim"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Secao({ titulo, total, children }: { titulo: string; total: number; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-baseline gap-3">
        <h2 className="font-display text-[19px] font-medium text-navy-900">{titulo}</h2>
        {total > 0 && <span className="text-xs tabular-nums text-muted-ink">{total}</span>}
        <span aria-hidden className="h-px flex-1 translate-y-[-4px] bg-line" />
      </div>
      {children}
    </section>
  );
}

function Grade({ itens, inicio, onAbrir }: { itens: ItemFeed[]; inicio: number; onAbrir: (id: string) => void }) {
  return (
    <div className="grid grid-cols-3 gap-x-[3px] gap-y-1.5">
      {itens.map((i, n) => (
        <Miniatura key={i.id} item={i} indice={inicio + n} onAbrir={() => onAbrir(i.id)} />
      ))}
    </div>
  );
}

export default function FeedCliente({
  token,
  topo,
  aprovados,
}: {
  token: string;
  topo: ItemFeed[];
  aprovados: ItemFeed[];
}) {
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const aberto = [...topo, ...aprovados].find((i) => i.id === abertoId) ?? null;

  return (
    <>
      <div className="space-y-9">
        <Secao titulo="Para aprovar" total={topo.length}>
          {topo.length === 0 ? (
            <p className="rounded-xl border border-line bg-white px-6 py-8 text-center text-sm text-muted-ink motion-safe:animate-fade-up motion-safe:[animation-delay:280ms]">
              Nenhum conteúdo aguardando você no momento.
            </p>
          ) : (
            <Grade itens={topo} inicio={0} onAbrir={setAbertoId} />
          )}
        </Secao>

        {aprovados.length > 0 && (
          <Secao titulo="Aprovados" total={aprovados.length}>
            <Grade itens={aprovados} inicio={topo.length} onAbrir={setAbertoId} />
          </Secao>
        )}
      </div>

      {aberto && <Detalhe key={aberto.id} item={aberto} token={token} onFechar={() => setAbertoId(null)} />}
    </>
  );
}
