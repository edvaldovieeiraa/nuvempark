"use client";

import { AlertTriangle } from "lucide-react";
import {
  buracosCurtos,
  choquesDoMapa,
  corRegra,
  descricaoDoMapa,
  DIAS_CURTOS,
  faixasDoMapa,
  hhmm,
  regrasListradas,
  resumoDias,
  type RegraJson,
} from "@/lib/regras-horario";
import { COR_TEXTO_2, LISTRA_BASE, LISTRA_CHOQUE, fundoRegra } from "./estilos";

const DIA = 24 * 60;
const pct = (min: number) => `${(min / DIA) * 100}%`;
const ate = (min: number) => (min >= DIA ? "00:00" : hhmm(min));

/**
 * Mapa da semana (design, tela 1): 7 linhas × 24 h. Preço base listrado em
 * cinza, cada regra na sua cor (listrada quando a cor se repete), choque
 * hachurado em vermelho. Só aparece com pelo menos uma regra.
 */
export function MapaSemana({ regras }: { regras: RegraJson[] }) {
  if (regras.length === 0) return null;
  const mapa = faixasDoMapa(regras);
  const choques = choquesDoMapa(regras);
  const listradas = regrasListradas(regras);
  const nomes = new Map(regras.map((r) => [r.id, r.nome.trim() || "Regra sem nome"]));
  const temChoque = Object.values(choques).some((l) => l.length > 0);

  // Buracos curtos agrupados por horário: "Entre 23:59 e 00:00 vale o preço base (Seg–Sex)".
  const buracos = new Map<string, number[]>();
  for (const b of buracosCurtos(regras)) {
    const chave = `Entre ${hhmm(b.inicio)} e ${ate(b.fim)} vale o preço base`;
    buracos.set(chave, [...(buracos.get(chave) ?? []), b.dia]);
  }

  return (
    <div
      style={{
        marginTop: 14,
        border: "1px solid #E4E8EC",
        borderRadius: 12,
        padding: "14px 16px",
        background: "#fff",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "6px 14px",
          fontSize: 12,
          color: COR_TEXTO_2,
        }}
      >
        <span style={{ fontWeight: 700, color: "#1F2937" }}>Mapa da semana</span>
        {regras.map((r) => (
          <span key={r.id} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Amostra fundo={fundoRegra(corRegra(r.id), listradas.has(r.id))} />
            {nomes.get(r.id)}
          </span>
        ))}
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Amostra fundo={LISTRA_BASE} borda />
          Preço base
        </span>
        {temChoque && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Amostra fundo={LISTRA_CHOQUE} />
            Choque entre regras
          </span>
        )}
      </div>

      <div
        role="img"
        aria-label={descricaoDoMapa(regras)}
        style={{
          display: "grid",
          gridTemplateColumns: "36px minmax(0, 1fr)",
          columnGap: 10,
          rowGap: 5,
          alignItems: "center",
        }}
      >
        <div />
        <div
          className="mono"
          aria-hidden="true"
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 10,
            color: COR_TEXTO_2,
          }}
        >
          <span>0h</span>
          <span>6h</span>
          <span>12h</span>
          <span>18h</span>
          <span>24h</span>
        </div>
        {[1, 2, 3, 4, 5, 6, 7].map((d) => (
          <Linha key={d} dia={d}>
            {mapa[d]!.map((f) => (
              <span
                key={`${f.inicio}-${f.regraId ?? "base"}`}
                title={`${hhmm(f.inicio)}–${ate(f.fim)} · ${f.regraId ? nomes.get(f.regraId) : "Preço base"}`}
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: pct(f.inicio),
                  width: pct(f.fim - f.inicio),
                  background: f.regraId
                    ? fundoRegra(corRegra(f.regraId), listradas.has(f.regraId))
                    : LISTRA_BASE,
                }}
              />
            ))}
            {choques[d]!.map((c) => (
              <span
                key={`choque-${c.inicio}`}
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: pct(c.inicio),
                  width: pct(c.fim - c.inicio),
                  background: LISTRA_CHOQUE,
                }}
              />
            ))}
          </Linha>
        ))}
      </div>

      {buracos.size > 0 && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            padding: "10px 12px",
            borderRadius: 10,
            background: "#FFFBEB",
            border: "1px solid #FDE68A",
            color: "#78350F",
            fontSize: 12,
            lineHeight: 1.5,
          }}
        >
          {[...buracos].map(([texto, dias]) => (
            <div key={texto} style={{ display: "flex", gap: 8 }}>
              <AlertTriangle aria-hidden="true" style={{ width: 14, height: 14, flexShrink: 0, marginTop: 2 }} />
              <span>
                {texto} ({resumoDias(dias)}). Se não foi de propósito, ajuste o horário de uma das regras.
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Linha({ dia, children }: { dia: number; children: React.ReactNode }) {
  return (
    <>
      <div style={{ fontSize: 12, fontWeight: 600, color: COR_TEXTO_2 }}>{DIAS_CURTOS[dia]}</div>
      <div
        style={{
          position: "relative",
          height: 18,
          borderRadius: 5,
          overflow: "hidden",
          background: LISTRA_BASE,
        }}
      >
        {children}
      </div>
    </>
  );
}

function Amostra({ fundo, borda }: { fundo: string; borda?: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: 12,
        height: 12,
        borderRadius: 3,
        background: fundo,
        border: borda ? "1px solid #D5DED7" : undefined,
        flexShrink: 0,
      }}
    />
  );
}
