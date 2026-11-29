"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Cog, ImageOff, Loader2, Mail, MessageCircle, Phone, RefreshCw, StickyNote, Users, type LucideIcon } from "lucide-react";
import { carregarLinhaDoTempo } from "@/app/master/(console)/crm/actions";
import { ROTULO_TIPO } from "@/lib/crm/rotulos";
import type { InteracaoCrm, TipoInteracao } from "@/lib/crm/tipos";
import { formatarDataHora } from "@/lib/format-data";
import { chamarAction } from "@/components/master/crm/chamar-action";
import { BTN_PEQUENO, ERRO, SECAO_TITULO } from "@/components/master/crm/estilos";
import { FOCO } from "@/components/master/crm/cores-estagio";
import { VisualizadorPrint } from "@/components/master/crm/visualizador-print";

const ICONE: Record<TipoInteracao, LucideIcon> = {
  nota: StickyNote,
  ligacao: Phone,
  whatsapp: MessageCircle,
  email: Mail,
  reuniao: Users,
  sistema: Cog,
};

type Estado =
  | { fase: "carregando" }
  | { fase: "erro"; msg: string }
  | { fase: "pronto"; itens: InteracaoCrm[]; temMais: boolean };

/**
 * Linha do tempo do lead, 20 por vez, da mais nova para a mais antiga
 * (req. 14). Carrega ao montar: quem muda o histórico remonta este
 * componente com outra `key` (o `revalidatePath` não chega aqui, que é
 * buscado pelo navegador). Itens `sistema` ficam discretos.
 */
export function LinhaDoTempo({
  leadId,
  nomeLead,
  somenteLeitura = false,
}: {
  leadId: string;
  nomeLead: string;
  /** Lead excluído: os prints não podem ser removidos. */
  somenteLeitura?: boolean;
}) {
  const id = useId();
  const [estado, setEstado] = useState<Estado>({ fase: "carregando" });
  const [maisErro, setMaisErro] = useState<string | null>(null);
  const [carregandoMais, comecar] = useTransition();
  // Bumpa para assinar os links de novo (vencem em 1 h).
  const [recarga, setRecarga] = useState(0);
  const [linkVencido, setLinkVencido] = useState(false);
  const [vendo, setVendo] = useState<{ item: InteracaoCrm; indice: number } | null>(null);
  const miniaturasRef = useRef(new Map<string, HTMLButtonElement>());
  const focoAposRef = useRef<{ itemId: string; indice: number } | null>(null);

  useEffect(() => {
    let vivo = true;
    carregarLinhaDoTempo(leadId)
      .then((r) => {
        if (!vivo) return;
        setEstado(r.ok ? { fase: "pronto", itens: r.itens, temMais: r.temMais } : { fase: "erro", msg: r.msg });
      })
      .catch(() => {
        if (vivo) setEstado({ fase: "erro", msg: "Não foi possível carregar a linha do tempo." });
      });
    return () => {
      vivo = false;
    };
  }, [leadId, recarga]);

  // Link que não veio assinado (falha parcial do Storage) conta como vencido.
  const semLink = estado.fase === "pronto" && estado.itens.some((it) => it.anexos.some((a) => !a.url));

  function recarregar() {
    setLinkVencido(false);
    setEstado({ fase: "carregando" });
    setRecarga((v) => v + 1);
  }

  // Remover: a nota fica, com o contador (spec, req. 25a).
  function removido(itemId: string, anexoId: string) {
    setEstado((atual) =>
      atual.fase !== "pronto"
        ? atual
        : {
            ...atual,
            itens: atual.itens.map((it) =>
              it.id !== itemId
                ? it
                : { ...it, anexos: it.anexos.filter((a) => a.id !== anexoId), anexosRemovidos: it.anexosRemovidos + 1 },
            ),
          },
    );
  }

  function fecharVisualizador(item: InteracaoCrm, indice: number | null) {
    setVendo(null);
    focoAposRef.current = { itemId: item.id, indice: indice ?? 0 };
  }

  // O foco volta à miniatura vista (ou à que ficou no lugar dela, ou à nota).
  // Num efeito, e não num requestAnimationFrame: remover roda numa transição,
  // e o rAF disparava antes de a lista nova entrar na tela, focando a
  // miniatura que ia sumir (o foco caía no <body>).
  useEffect(() => {
    const focoApos = focoAposRef.current;
    if (!focoApos) return;
    focoAposRef.current = null;
    const restantes =
      estado.fase === "pronto" ? (estado.itens.find((i) => i.id === focoApos.itemId)?.anexos ?? []) : [];
    const alvo = restantes[Math.min(focoApos.indice, restantes.length - 1)];
    const botao = alvo ? miniaturasRef.current.get(alvo.id) : null;
    (botao?.isConnected ? botao : document.getElementById(`${id}-item-${focoApos.itemId}`))?.focus({ preventScroll: true });
  });

  function verAnteriores() {
    if (estado.fase !== "pronto" || estado.itens.length === 0) return;
    const ultimo = estado.itens[estado.itens.length - 1];
    const depoisDe = { criadoEm: ultimo.criadoEm, id: ultimo.id };
    setMaisErro(null);
    comecar(async () => {
      const r = await chamarAction(() => carregarLinhaDoTempo(leadId, depoisDe));
      if (!r.ok) {
        setMaisErro(r.msg);
        return;
      }
      setEstado((atual) => {
        if (atual.fase !== "pronto") return atual;
        const vistos = new Set(atual.itens.map((i) => i.id));
        return {
          fase: "pronto",
          itens: [...atual.itens, ...r.itens.filter((i) => !vistos.has(i.id))],
          temMais: r.temMais,
        };
      });
    });
  }

  return (
    <section aria-labelledby={`${id}-titulo`} aria-busy={estado.fase === "carregando" || undefined} className="flex flex-col gap-2">
      <h3 id={`${id}-titulo`} tabIndex={-1} className={`${SECAO_TITULO} outline-none`}>
        Linha do tempo
      </h3>

      {estado.fase === "carregando" && (
        <ul aria-hidden className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <li key={i} className="h-14 rounded-xl bg-fundo animate-pulse" />
          ))}
        </ul>
      )}

      {estado.fase === "erro" && (
        <p role="alert" className={ERRO}>
          {estado.msg}
        </p>
      )}

      {estado.fase === "pronto" &&
        (estado.itens.length === 0 ? (
          <p className="text-sm text-texto-2">Nenhuma interação ainda.</p>
        ) : (
          <>
            <ol className="flex flex-col">
              {estado.itens.map((it, i) => {
                const Icone = ICONE[it.tipo];
                const sistema = it.tipo === "sistema";
                const semTexto = !it.texto.trim();
                return (
                  <li key={it.id} id={`${id}-item-${it.id}`} tabIndex={-1} className="relative flex gap-3 pb-4 last:pb-0 outline-none">
                    {i < estado.itens.length - 1 && (
                      <span aria-hidden className="absolute left-[15px] top-8 bottom-0 w-px bg-borda" />
                    )}
                    <span
                      aria-hidden
                      className={`relative shrink-0 w-8 h-8 rounded-full grid place-items-center ${
                        sistema ? "bg-fundo text-texto-2" : "bg-brand-50 text-brand-700"
                      }`}
                    >
                      <Icone className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1 pt-1">
                      <p className="text-xs text-texto-2">
                        <b className={sistema ? "font-semibold" : "font-bold text-texto"}>{ROTULO_TIPO[it.tipo]}</b>
                        {" · "}
                        <time dateTime={it.criadoEm}>{formatarDataHora(it.criadoEm)}</time>
                      </p>
                      {!semTexto ? (
                        <p
                          className={`mt-0.5 whitespace-pre-wrap break-words ${
                            sistema ? "text-xs text-texto-2 italic" : "text-sm text-texto leading-relaxed"
                          }`}
                        >
                          {it.texto}
                        </p>
                      ) : (
                        it.anexos.length === 0 && (
                          <p className="mt-0.5 text-sm text-texto-2 italic">Nota com print removido</p>
                        )
                      )}
                      {it.anexos.length > 0 && (
                        <ul className="mt-2 flex flex-wrap gap-2" aria-label="Prints">
                          {it.anexos.map((a, n) => (
                            <li key={a.id}>
                              <button
                                ref={(el) => {
                                  if (el) miniaturasRef.current.set(a.id, el);
                                  else miniaturasRef.current.delete(a.id);
                                }}
                                type="button"
                                onClick={() => setVendo({ item: it, indice: n })}
                                aria-label={`Abrir print ${n + 1} de ${it.anexos.length} em tamanho grande`}
                                className={`grid place-items-center w-[72px] h-24 rounded-lg overflow-hidden border border-borda bg-fundo ${FOCO}`}
                              >
                                {a.url ? (
                                  // eslint-disable-next-line @next/next/no-img-element -- link assinado do Storage
                                  <img
                                    src={a.url}
                                    alt=""
                                    width={a.largura ?? undefined}
                                    height={a.altura ?? undefined}
                                    loading="lazy"
                                    onError={() => setLinkVencido(true)}
                                    className="w-full h-full object-cover object-top"
                                  />
                                ) : (
                                  <ImageOff className="w-5 h-5 m-auto text-texto-2" aria-hidden />
                                )}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {it.anexosRemovidos > 0 && (
                        <p className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-dashed border-borda-campo bg-fundo px-1.5 py-0.5 text-[11px] font-semibold text-texto-2">
                          <ImageOff className="w-3 h-3" aria-hidden />
                          {it.anexosRemovidos === 1 ? "1 print removido" : `${it.anexosRemovidos} prints removidos`}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
            {(linkVencido || semLink) && (
              <div role="status" className="flex flex-wrap items-center gap-2 text-xs text-texto-2">
                Os links dos prints vencem em 1 hora.
                <button type="button" onClick={recarregar} className={BTN_PEQUENO}>
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden />
                  Carregar os prints de novo
                </button>
              </div>
            )}
            {maisErro && (
              <p role="alert" className={ERRO}>
                {maisErro}
              </p>
            )}
            {estado.temMais && (
              <div>
                <button type="button" onClick={verAnteriores} disabled={carregandoMais} className={BTN_PEQUENO}>
                  {carregandoMais && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />}
                  Ver anteriores
                </button>
              </div>
            )}
          </>
        ))}
      {vendo && (
        <VisualizadorPrint
          anexos={(estado.fase === "pronto" ? estado.itens.find((i) => i.id === vendo.item.id)?.anexos : null) ?? []}
          inicial={vendo.indice}
          titulo={nomeLead}
          detalhe={`${ROTULO_TIPO[vendo.item.tipo]} · ${formatarDataHora(vendo.item.criadoEm)}`}
          podeRemover={!somenteLeitura}
          onRemovido={(anexoId) => removido(vendo.item.id, anexoId)}
          onRecarregar={() => {
            setVendo(null);
            recarregar();
            // A lista some enquanto carrega: o foco fica no título da seção.
            requestAnimationFrame(() => document.getElementById(`${id}-titulo`)?.focus({ preventScroll: true }));
          }}
          onFechar={(indice) => fecharVisualizador(vendo.item, indice)}
        />
      )}
    </section>
  );
}
