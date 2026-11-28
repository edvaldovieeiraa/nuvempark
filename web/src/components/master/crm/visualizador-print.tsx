"use client";

import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, ExternalLink, ImageOff, RefreshCw, Trash2, X } from "lucide-react";
import { removerAnexoCrm } from "@/app/master/(console)/crm/actions";
import type { AnexoCrm } from "@/lib/crm/tipos";
import { useToast } from "@/components/ui/toast";
import { chamarAction } from "@/components/master/crm/chamar-action";
import { ConfirmarAcao } from "@/components/master/crm/confirmar-acao";

/** Anel de foco claro: o brand-700 sobre o fundo escuro dá 2,76:1. */
const FOCO_CLARO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

function tamanho(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.round(bytes / 1024)} KB`;
}

/**
 * Visualizador do print (design, tela 4 e revisão 1, itens 6 e 7). Portal em
 * z-[90], por cima da Folha (z-[80]); a confirmação de remover vai em z-[95],
 * abaixo dos toasts (z-[100]).
 *
 * Esc e Tab são tratados aqui (preventDefault + stopPropagation), senão o Esc
 * subiria pela árvore do React até a Folha e fecharia o painel inteiro. O foco
 * entra no Fechar; setas ← → passam entre os prints da nota.
 *
 * Enquanto está aberto, o resto do <body> fica `inert` (como a Folha faz).
 * Isso também desliga o "Esc fora" da Folha, que olha se a raiz dela está
 * inerte: sem isso, um clique na imagem tirava o foco do diálogo e o Esc
 * seguinte fechava o painel por baixo.
 */
export function VisualizadorPrint({
  anexos,
  inicial,
  titulo,
  detalhe,
  podeRemover,
  onRemovido,
  onRecarregar,
  onFechar,
}: {
  anexos: AnexoCrm[];
  inicial: number;
  /** "Print 1 de 2 · {nome}" sem o "Print i de n". */
  titulo: string;
  /** Tipo e data da nota. */
  detalhe: string;
  podeRemover: boolean;
  onRemovido: (anexoId: string) => void;
  /** Link vencido ou que não veio: fecha e assina os links de novo. */
  onRecarregar: () => void;
  /** `foco`: o índice para onde o foco deve voltar na linha do tempo. */
  onFechar: (foco: number | null) => void;
}) {
  const toast = useToast();
  const [i, setI] = useState(Math.min(inicial, anexos.length - 1));
  const [confirmando, setConfirmando] = useState(false);
  const [removendo, comecar] = useTransition();
  const raizRef = useRef<HTMLDivElement>(null);
  const fecharRef = useRef<HTMLButtonElement>(null);
  const [quebrados, setQuebrados] = useState<ReadonlySet<string>>(new Set());
  const atual = anexos[i];
  const semImagem = !!atual && (!atual.url || quebrados.has(atual.id));

  // Para o Esc de fora (listener no document) ler o estado de agora.
  const vivoRef = useRef({ i, confirmando, onFechar });
  useEffect(() => {
    vivoRef.current = { i, confirmando, onFechar };
  });

  useEffect(() => {
    const raiz = raizRef.current;
    fecharRef.current?.focus({ preventScroll: true });
    if (!raiz) return;
    const mudados: HTMLElement[] = [];
    for (const el of Array.from(document.body.children)) {
      if (el === raiz || !(el instanceof HTMLElement) || el.inert) continue;
      el.inert = true;
      mudados.push(el);
    }
    // Rede de segurança: foco caiu no <body> (botão sumiu ou ficou desabilitado).
    function escFora(e: globalThis.KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented || !raiz || raiz.contains(document.activeElement)) return;
      if (vivoRef.current.confirmando) return;
      e.preventDefault();
      vivoRef.current.onFechar(vivoRef.current.i);
    }
    document.addEventListener("keydown", escFora);
    return () => {
      document.removeEventListener("keydown", escFora);
      for (const el of mudados) el.inert = false;
    };
  }, []);

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (confirmando) return; // a confirmação trata as próprias teclas
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onFechar(i);
      return;
    }
    if (e.key === "ArrowRight" && i < anexos.length - 1) {
      e.preventDefault();
      setI(i + 1);
      return;
    }
    if (e.key === "ArrowLeft" && i > 0) {
      e.preventDefault();
      setI(i - 1);
      return;
    }
    if (e.key !== "Tab") return;
    e.stopPropagation();
    const lista = Array.from(raizRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]") ?? []).filter(
      (el) => el.getClientRects().length > 0,
    );
    if (lista.length === 0) return;
    const primeiro = lista[0];
    const ultimo = lista[lista.length - 1];
    if (e.shiftKey && document.activeElement === primeiro) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primeiro.focus();
    } else if (!raizRef.current?.contains(document.activeElement)) {
      e.preventDefault();
      primeiro.focus();
    }
  }

  // Há dois "Remover print" (topo no computador, barra de baixo no celular): foca o visível.
  function focarRemover() {
    const botoes = raizRef.current?.querySelectorAll<HTMLElement>("[data-remover]") ?? [];
    const visivel = Array.from(botoes).find((b) => b.getClientRects().length > 0);
    (visivel ?? fecharRef.current)?.focus({ preventScroll: true });
  }

  function remover() {
    if (!atual) return;
    comecar(async () => {
      const r = await chamarAction(() => removerAnexoCrm(atual.id));
      setConfirmando(false);
      if (!r.ok) {
        toast.erro(r.msg);
        focarRemover();
        return;
      }
      toast.sucesso(r.msg);
      onRemovido(atual.id);
      if (anexos.length <= 1) onFechar(null);
      else {
        setI(Math.min(i, anexos.length - 2));
        fecharRef.current?.focus({ preventScroll: true });
      }
    });
  }

  if (!atual || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={raizRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-visualizador"
      tabIndex={-1}
      onKeyDown={aoTeclar}
      // Clique fora de botão/link não tira o foco do diálogo.
      onMouseDown={(e) => {
        if (!(e.target as HTMLElement).closest("button, a")) e.preventDefault();
      }}
      className="fixed inset-0 z-[90] flex flex-col bg-noite text-white outline-none"
    >
      <div className="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 h-16 shrink-0 pt-[env(safe-area-inset-top)]">
        <div className="flex-1 min-w-0">
          <h2 id="titulo-visualizador" className="text-[15px] font-bold truncate">
            Print {i + 1} de {anexos.length} · {titulo}
          </h2>
          <p className="text-xs text-[#C9D4CC] truncate">
            {detalhe} · {tamanho(atual.bytes)}
          </p>
        </div>
        <div className="hidden sm:flex items-center gap-2">
          <AcoesTopo url={atual.url} podeRemover={podeRemover} onRemover={() => setConfirmando(true)} />
        </div>
        <button
          ref={fecharRef}
          type="button"
          onClick={() => onFechar(i)}
          aria-label="Fechar (Esc)"
          className={`w-11 h-11 grid place-items-center rounded-lg bg-white/10 hover:bg-white/20 ${FOCO_CLARO}`}
        >
          <X className="w-5 h-5" aria-hidden />
        </button>
      </div>

      <div className="flex-1 min-h-0 flex items-center justify-center gap-3 sm:gap-6 px-2 sm:px-6 pb-4" onClick={(e) => e.target === e.currentTarget && onFechar(i)}>
        <button
          type="button"
          aria-label="Print anterior"
          disabled={i === 0}
          onClick={() => setI(i - 1)}
          className={`hidden sm:grid shrink-0 w-12 h-12 place-items-center rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-30 ${FOCO_CLARO}`}
        >
          <ChevronLeft className="w-6 h-6" aria-hidden />
        </button>
        {semImagem ? (
          <div role="alert" className="flex flex-col items-center gap-3 text-center text-sm text-[#C9D4CC] px-4">
            <ImageOff className="w-8 h-8" aria-hidden />
            <p>O link deste print venceu (vale 1 hora).</p>
            <button
              type="button"
              onClick={onRecarregar}
              className={`inline-flex items-center gap-1.5 h-11 px-4 rounded-lg bg-white text-noite text-[13px] font-semibold hover:bg-white/90 ${FOCO_CLARO}`}
            >
              <RefreshCw className="w-4 h-4" aria-hidden />
              Carregar os prints de novo
            </button>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- link assinado do Storage, sem otimização
          <img
            key={atual.id}
            src={atual.url}
            alt={`Print ${i + 1} de ${anexos.length}`}
            onError={() => setQuebrados((q) => new Set(q).add(atual.id))}
            className="max-w-full max-h-full object-contain rounded-lg shadow-[0_24px_64px_-16px_rgb(0_0_0/0.5)] [touch-action:pinch-zoom]"
          />
        )}
        <button
          type="button"
          aria-label="Próximo print"
          disabled={i >= anexos.length - 1}
          onClick={() => setI(i + 1)}
          className={`hidden sm:grid shrink-0 w-12 h-12 place-items-center rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-30 ${FOCO_CLARO}`}
        >
          <ChevronRight className="w-6 h-6" aria-hidden />
        </button>
      </div>

      {/* Celular: as ações numa barra de baixo (revisão 1, item 7), com as setas
          quando a nota tem mais de um print. */}
      <div className="sm:hidden flex flex-col gap-2 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-white/15">
        {anexos.length > 1 && (
          <div className="flex items-center justify-between">
            <button
              type="button"
              aria-label="Print anterior"
              disabled={i === 0}
              onClick={() => setI(i - 1)}
              className={`w-11 h-11 grid place-items-center rounded-lg bg-white/10 disabled:opacity-30 ${FOCO_CLARO}`}
            >
              <ChevronLeft className="w-5 h-5" aria-hidden />
            </button>
            <span aria-hidden className="text-[13px] font-semibold tabular-nums">
              {i + 1} de {anexos.length}
            </span>
            <button
              type="button"
              aria-label="Próximo print"
              disabled={i >= anexos.length - 1}
              onClick={() => setI(i + 1)}
              className={`w-11 h-11 grid place-items-center rounded-lg bg-white/10 disabled:opacity-30 ${FOCO_CLARO}`}
            >
              <ChevronRight className="w-5 h-5" aria-hidden />
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <AcoesTopo url={atual.url} podeRemover={podeRemover} onRemover={() => setConfirmando(true)} />
        </div>
      </div>

      {confirmando && (
        <ConfirmarAcao
          noLugar
          camada="z-[95]"
          titulo="Remover este print?"
          descricao="O arquivo é apagado e não volta. O texto da nota continua, com a marca “print removido”."
          rotuloConfirmar="Remover print"
          pendente={removendo}
          onCancelar={() => {
            setConfirmando(false);
            focarRemover();
          }}
          onConfirmar={remover}
        />
      )}
    </div>,
    document.body,
  );
}

function AcoesTopo({
  url,
  podeRemover,
  onRemover,
}: {
  url: string;
  podeRemover: boolean;
  onRemover: () => void;
}) {
  const BOTAO = `inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 h-11 px-3.5 rounded-lg border border-white/25 text-[13px] font-semibold hover:bg-white/10 ${FOCO_CLARO}`;
  return (
    <>
      {url && (
        <a href={url} target="_blank" rel="noopener noreferrer" className={`${BOTAO} text-white`}>
          <ExternalLink className="w-4 h-4" aria-hidden />
          Abrir em nova aba
        </a>
      )}
      {podeRemover && (
        <button data-remover type="button" onClick={onRemover} className={`${BOTAO} text-[#FECACA]`}>
          <Trash2 className="w-4 h-4" aria-hidden />
          Remover print
        </button>
      )}
    </>
  );
}
