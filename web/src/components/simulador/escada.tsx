"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { precoPorTempo, type Tabela } from "@/lib/simulador/calculo";
import { geometria, minutoNoPonto } from "@/lib/simulador/escada";
import { brl, duracao, numBR } from "@/lib/simulador/limites";

/**
 * A escada de preço. O servidor desenha em 640 de largura (o HTML já sai com a
 * escada do exemplo); no navegador, o ResizeObserver mede a largura real e a
 * geometria é refeita — os textos ficam em 12 px de verdade em qualquer tela.
 *
 * O cursor é um `slider`: mouse, dedo e setas do teclado movem a leitura.
 */
const LARGURA_SERVIDOR = 640;
const PASSO_TECLADO = 15;

export function Escada({ tabela, children }: { tabela: Tabela; children?: ReactNode }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(LARGURA_SERVIDOR);
  const [cursor, setCursor] = useState(270);

  useEffect(() => {
    const el = caixa.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setLargura(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const g = useMemo(() => geometria(tabela, largura), [tabela, largura]);
  const leitura = precoPorTempo(tabela, cursor);
  const motivo =
    leitura.motivo === "tolerancia" ? "Dentro da tolerância" : leitura.motivo === "tetoDiaria" ? "Chegou na diária máxima" : "";

  function mover(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    setCursor(minutoNoPonto(g, ((e.clientX - r.left) / r.width) * g.largura));
  }

  function teclar(e: KeyboardEvent<SVGSVGElement>) {
    const passos: Record<string, number> = {
      ArrowRight: PASSO_TECLADO,
      ArrowUp: PASSO_TECLADO,
      ArrowLeft: -PASSO_TECLADO,
      ArrowDown: -PASSO_TECLADO,
      PageUp: 60,
      PageDown: -60,
    };
    let novo: number | null = null;
    if (e.key in passos) novo = cursor + passos[e.key];
    else if (e.key === "Home") novo = 1;
    else if (e.key === "End") novo = g.horizonte;
    if (novo === null) return;
    e.preventDefault();
    setCursor(Math.min(g.horizonte, Math.max(1, novo)));
  }

  const cx = g.x(cursor);
  const cy = g.y(leitura.valor);

  return (
    <div className="painel escada">
      <div className="cab-escada">
        <div>
          <h2>Quanto o cliente paga</h2>
          <p>Passe o dedo ou o mouse pela escada.</p>
        </div>
        <div className="leitura" aria-hidden>
          <div className="t">Ficou {duracao(cursor)}</div>
          <div className="v num">{brl(leitura.valor)}</div>
          <div className="m">{motivo}</div>
        </div>
      </div>

      <div className="grafico" ref={caixa}>
        <svg
          viewBox={`0 0 ${g.largura} ${g.altura}`}
          role="slider"
          tabIndex={0}
          aria-label="Tempo de permanência na escada de preço"
          aria-valuemin={1}
          aria-valuemax={g.horizonte}
          aria-valuenow={cursor}
          aria-valuetext={`${duracao(cursor)}: ${brl(leitura.valor)}${motivo ? `, ${motivo.toLowerCase()}` : ""}`}
          onPointerMove={mover}
          onPointerDown={mover}
          onKeyDown={teclar}
        >
          <defs>
            <linearGradient id="sim-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#4ADE80" stopOpacity={0.28} />
              <stop offset="1" stopColor="#4ADE80" stopOpacity={0} />
            </linearGradient>
          </defs>
          {g.ticksY.map((t) => (
            <g key={`y${t.valor}`}>
              <line x1={g.margem.l} x2={g.largura - g.margem.r} y1={t.y} y2={t.y} stroke={`rgba(255,255,255,${t.valor === 0 ? 0.22 : 0.07})`} />
              <text x={g.margem.l - 10} y={t.y + 4} textAnchor="end" fontSize={12} fill="rgba(236,244,240,.6)">
                R$ {numBR(t.valor)}
              </text>
            </g>
          ))}
          {g.ticksX.map((t, i) => (
            <text
              key={`x${t.horas}`}
              x={t.x}
              y={g.altura - g.margem.b + 20}
              textAnchor={i === 0 ? "start" : i === g.ticksX.length - 1 ? "end" : "middle"}
              fontSize={12}
              fill="rgba(236,244,240,.6)"
            >
              {t.horas}h
            </text>
          ))}
          {g.tolerancia ? (
            <g>
              <rect
                x={g.tolerancia.x0}
                y={g.margem.t}
                width={Math.max(0, g.tolerancia.x1 - g.tolerancia.x0)}
                height={g.y(0) - g.margem.t}
                fill="rgba(74,222,128,.10)"
                stroke="rgba(74,222,128,.35)"
                strokeDasharray="3 3"
              />
              {g.tolerancia.x1 - g.tolerancia.x0 > 34 ? (
                <text x={(g.tolerancia.x0 + g.tolerancia.x1) / 2} y={g.margem.t + 14} textAnchor="middle" fontSize={11} fill="#86EFAC">
                  grátis
                </text>
              ) : null}
            </g>
          ) : null}
          {g.teto ? (
            <g>
              <line x1={g.margem.l} x2={g.largura - g.margem.r} y1={g.teto.y} y2={g.teto.y} stroke="#F59E0B" strokeWidth={1.5} strokeDasharray="6 5" />
            </g>
          ) : null}
          <path className="degraus" d={g.area} fill="url(#sim-area)" />
          <path className="degraus" d={g.linha} fill="none" stroke="#4ADE80" strokeWidth={2.5} strokeLinejoin="round" />
          {g.marcadores.map((m) => (
            <g key={m.id}>
              <line x1={m.x} x2={m.x} y1={m.y} y2={g.y(0)} stroke={m.cor} strokeOpacity={0.5} strokeDasharray="2 3" />
              <rect x={m.x - 4} y={g.y(0) - 2} width={8} height={4} rx={1} fill={m.cor} />
              <circle cx={m.x} cy={m.y} r={6} fill="#0B1220" stroke={m.cor} strokeWidth={2.5} />
            </g>
          ))}
          <line x1={cx} x2={cx} y1={g.margem.t - 6} y2={g.y(0)} stroke="rgba(255,255,255,.5)" />
          <circle cx={cx} cy={cy} r={5} fill="#fff" />
          {g.teto ? (
            // Por cima do cursor, com contorno na cor do painel: a linha do cursor não corta o texto.
            <text
              x={g.margem.l + 8}
              y={g.teto.y - 8}
              fontSize={12}
              fill="#FCD34D"
              stroke="#111B1C"
              strokeWidth={4}
              paintOrder="stroke"
              strokeLinejoin="round"
            >
              diária máx. {brl(g.teto.valor)}
            </text>
          ) : null}
        </svg>
      </div>

      <div className="legenda" aria-hidden>
        <span>
          <svg width="16" height="10"><rect width="16" height="10" rx="2" fill="rgba(74,222,128,.22)" stroke="rgba(74,222,128,.5)" /></svg>
          Tolerância (grátis)
        </span>
        <span>
          <svg width="18" height="4"><line x1="0" x2="18" y1="2" y2="2" stroke="#F59E0B" strokeWidth="2" strokeDasharray="4 3" /></svg>
          Diária máxima
        </span>
        <span>
          <svg width="16" height="4"><rect width="16" height="3" fill="#4ADE80" /></svg>
          Preço cobrado
        </span>
      </div>
      {children}
    </div>
  );
}
