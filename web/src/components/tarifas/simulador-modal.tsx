"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Clock, Gauge, Moon, ShieldCheck, X } from "lucide-react";
import { calcularTarifa, type ResultadoSim, type TarifaSim } from "@/lib/tarifa-engine";
import {
  cenariosDoSimulador,
  corRegra,
  deInputBrasilia,
  explicarTrecho,
  paraInputBrasilia,
  regrasDoBanco,
  regrasListradas,
  type RegraJson,
} from "@/lib/regras-horario";
import { LISTRA_BASE, fundoRegra } from "./estilos";

const moeda = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

// ── Tokens do painel (fiéis ao protótipo Claude Design) ──
const cssLabel: React.CSSProperties = {
  display: "block",
  fontSize: 11,
  fontWeight: 700,
  color: "#6B7280",
  marginBottom: 6,
};
const cssInput: React.CSSProperties = {
  width: "100%",
  height: 42,
  borderRadius: 11,
  border: "1px solid #E4E8EC",
  background: "#FAFBFC",
  fontSize: 13,
  color: "#1F2937",
  padding: "0 13px",
  outline: "none",
};

// Os campos de data são lidos no horário de Brasília (UTC−3 fixo), o mesmo
// relógio do motor para o pernoite e as regras (spec req. 9) — assim o
// navegador em outro fuso não desalinha campos, dia da semana e trechos.
const toLocalInput = paraInputBrasilia;

const diaSemanaBrasilia = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "long",
});
const horaBrasilia = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});
const diaCurtoBrasilia = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "short",
});

function formatarPermanencia(min: number): string {
  if (min < 60) return `${min}min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h${String(min % 60).padStart(2, "0")}`;
  return `${Math.floor(h / 24)}d ${h % 24}h${String(min % 60).padStart(2, "0")}`;
}

/**
 * Simulador de cobrança — usa o porte fiel do TarifaEngine do app
 * (lib/tarifa-engine.ts). Aceita qualquer TarifaSim: tarifa salva ou os
 * valores ainda não salvos de um formulário.
 */
export function ModalSimulador({
  nome,
  tarifa,
  fechar,
}: {
  nome: string;
  tarifa: TarifaSim;
  fechar: () => void;
}) {
  const agora = useMemo(() => new Date(), []);
  const [entrada, setEntrada] = useState(
    toLocalInput(new Date(agora.getTime() - 2 * 3_600_000)),
  );
  const [saida, setSaida] = useState(toLocalInput(agora));

  const regras = useMemo(() => regrasDoBanco(tarifa.regras_horario), [tarifa]);
  const comRegras = regras.length > 0;
  const cenarios = useMemo(() => cenariosDoSimulador(regras, agora), [regras, agora]);

  const resultado = useMemo(() => {
    const e = deInputBrasilia(entrada);
    const s = deInputBrasilia(saida);
    if (!e || !s || s <= e) return null;
    return calcularTarifa(e, s, tarifa);
  }, [entrada, saida, tarifa]);
  const diaEntrada = deInputBrasilia(entrada);
  const diaSaida = deInputBrasilia(saida);

  const MOTIVO = {
    tolerancia: {
      rotulo: "Dentro da tolerância",
      fg: "#0369A1",
      bg: "#EFF6FF",
      bd: "#BFDBFE",
      Icone: ShieldCheck,
    },
    pernoite: {
      rotulo: "Pernoite",
      fg: "#7C3AED",
      bg: "#F5F3FF",
      bd: "#DDD6FE",
      Icone: Moon,
    },
    normal: {
      rotulo: "Cobrança por tempo",
      fg: "#15803D",
      bg: "#F0FDF4",
      bd: "#BBF7D0",
      Icone: Clock,
    },
    tetoDiaria: {
      rotulo: "Teto de diária atingido",
      fg: "#B45309",
      bg: "#FEF7E6",
      bd: "#FCE3A6",
      Icone: ShieldCheck,
    },
  } as const;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[90] grid place-items-center p-4"
      style={{ background: "rgba(16,27,20,.5)", backdropFilter: "blur(4px)" }}
      onClick={fechar}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 16 }}
        transition={{ type: "spring", stiffness: 380, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${comRegras ? "max-w-xl" : "max-w-md"} max-h-[85dvh] overflow-y-auto`}
        style={{
          background: "#fff",
          border: "1px solid #E4E8EC",
          borderRadius: 16,
          boxShadow: "0 4px 16px -4px rgba(16,27,20,.06)",
          padding: 22,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <h3
            style={{
              margin: 0,
              fontSize: 16,
              fontWeight: 700,
              letterSpacing: "-.02em",
              display: "flex",
              alignItems: "center",
              gap: 8,
              color: "#1F2937",
            }}
          >
            <Gauge style={{ width: 18, height: 18, color: "#16A34A" }} />
            Simular cobrança
          </h3>
          <button
            onClick={fechar}
            aria-label="Fechar"
            style={{
              display: "grid",
              placeItems: "center",
              width: 34,
              height: 34,
              borderRadius: 9,
              border: "none",
              background: "transparent",
              color: "#8695A0",
              cursor: "pointer",
            }}
          >
            <X style={{ width: 18, height: 18 }} />
          </button>
        </div>
        <p style={{ margin: "3px 0 18px", fontSize: 12, color: "#6B7280" }}>
          Tarifa <b style={{ color: "#1F2937" }}>{nome}</b> · mesmas regras que o
          app usa na saída.{comRegras && " Horários de Brasília."}
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 16,
          }}
        >
          <div>
            <label style={cssLabel}>Entrada</label>
            <input
              type="datetime-local"
              value={entrada}
              onChange={(e) => setEntrada(e.target.value)}
              className="mono"
              style={cssInput}
            />
            {comRegras && <DiaPorExtenso data={diaEntrada} />}
          </div>
          <div>
            <label style={cssLabel}>Saída</label>
            <input
              type="datetime-local"
              value={saida}
              onChange={(e) => setSaida(e.target.value)}
              className="mono"
              style={cssInput}
            />
            {comRegras && <DiaPorExtenso data={diaSaida} />}
          </div>
        </div>

        {cenarios.length > 0 && (
          <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 12, color: "#56655B" }}>Testar:</span>
            {cenarios.map((c) => (
              <button
                key={c.rotulo}
                type="button"
                onClick={() => {
                  setEntrada(toLocalInput(c.entrada));
                  setSaida(toLocalInput(c.saida));
                }}
                style={{
                  height: 44,
                  padding: "0 14px",
                  borderRadius: 999,
                  border: "1px solid #D5DED7",
                  background: "#fff",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#56655B",
                  cursor: "pointer",
                }}
              >
                {c.rotulo}
              </button>
            ))}
          </div>
        )}

        <div style={{ marginTop: 18 }}>
          {resultado == null ? (
            <p
              style={{
                margin: 0,
                fontSize: 13,
                fontWeight: 600,
                color: "#B91C1C",
                background: "#FEF2F2",
                border: "1px solid #FECACA",
                borderRadius: 11,
                padding: "10px 14px",
              }}
            >
              A saída precisa ser depois da entrada.
            </p>
          ) : (
            <div
              style={{
                borderRadius: 12,
                border: "1px solid #E4E8EC",
                background: "#FAFBFC",
                padding: 18,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "3px 10px",
                    borderRadius: 999,
                    color: MOTIVO[resultado.motivo].fg,
                    background: MOTIVO[resultado.motivo].bg,
                    border: `1px solid ${MOTIVO[resultado.motivo].bd}`,
                  }}
                >
                  {(() => {
                    const I = MOTIVO[resultado.motivo].Icone;
                    return <I style={{ width: 13, height: 13 }} />;
                  })()}
                  {MOTIVO[resultado.motivo].rotulo}
                </span>
                <span
                  className="mono"
                  style={{ fontSize: 12, fontWeight: 600, color: "#6B7280" }}
                >
                  Permanência: {formatarPermanencia(resultado.duracaoMinutos)}
                </span>
                {comRegras && resultado.trechos.length > 0 && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "3px 10px",
                      borderRadius: 999,
                      color: "#1F2937",
                      background: "#fff",
                      border: "1px solid #E4E8EC",
                    }}
                  >
                    {resultado.trechos.length} {resultado.trechos.length === 1 ? "trecho" : "trechos"}
                  </span>
                )}
              </div>

              <div
                className="mono"
                style={{
                  marginTop: 12,
                  fontSize: 34,
                  fontWeight: 700,
                  color: "#1F2937",
                }}
              >
                {moeda.format(resultado.valor)}
              </div>

{comRegras ? (
                <ComoSaiuOValor resultado={resultado} tarifa={tarifa} regras={regras} />
              ) : (
                            <p
                style={{
                  marginTop: 12,
                  fontSize: 12,
                  color: "#8695A0",
                  lineHeight: 1.6,
                }}
              >
                {resultado.motivo === "tolerancia" &&
                  `Permanência de até ${tarifa.tolerancia_minutos}min não é cobrada.`}
                {resultado.motivo === "pernoite" &&
                  `O veículo atravessou a janela de pernoite (${tarifa.pernoite_hora_inicio}h às ${tarifa.pernoite_hora_fim}h do dia seguinte) — cobra o valor fixo no lugar do tempo.`}
                {resultado.motivo === "normal" &&
                  (resultado.fracoesAdicionais === 0
                    ? `Fração inicial (${tarifa.fracao_inicial_minutos}min) = ${moeda.format(tarifa.fracao_inicial_valor)}.`
                    : `Fração inicial (${tarifa.fracao_inicial_minutos}min) = ${moeda.format(tarifa.fracao_inicial_valor)} + ${resultado.fracoesAdicionais} ${resultado.fracoesAdicionais === 1 ? "fração adicional" : "frações adicionais"} de ${tarifa.fracao_adicional_minutos}min × ${moeda.format(tarifa.fracao_adicional_valor)}.`)}
                {resultado.motivo === "tetoDiaria" &&
                  `Por tempo daria ${moeda.format(resultado.valorSemTeto)}, mas o teto de diária limita a cobrança a ${moeda.format(tarifa.teto_diaria)}.`}
              </p>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

function DiaPorExtenso({ data }: { data: Date | null }) {
  return (
    <div style={{ marginTop: 4, fontSize: 12, color: "#56655B" }}>
      {data ? diaSemanaBrasilia.format(data) : "\u00a0"}
    </div>
  );
}

const corTexto2 = "#56655B";

/**
 * Tabela com regras de horário: "De onde vem o valor" (os trechos do motor)
 * e as notas que explicam a decisão (design, tela 5).
 */
function ComoSaiuOValor({
  resultado,
  tarifa,
  regras,
}: {
  resultado: ResultadoSim;
  tarifa: TarifaSim;
  regras: RegraJson[];
}) {
  const porId = new Map(regras.map((r) => [r.id, r]));
  const listradas = regrasListradas(regras);
  const { trechos } = resultado;
  const primeiro = trechos[0];
  const ultimo = trechos[trechos.length - 1];
  const variosDias =
    primeiro && ultimo
      ? diaCurtoBrasilia.format(primeiro.inicio) !== diaCurtoBrasilia.format(ultimo.fim) ||
        ultimo.fim.getTime() - primeiro.inicio.getTime() >= 86_400_000
      : false;
  const hora = (d: Date) =>
    variosDias ? `${diaCurtoBrasilia.format(d).replace(".", "")} ${horaBrasilia.format(d)}` : horaBrasilia.format(d);

  const notas: string[] = [];
  if (resultado.motivo === "tolerancia") {
    notas.push(`Permanência de até ${tarifa.tolerancia_minutos} min não é cobrada.`);
  } else if (tarifa.tolerancia_minutos > 0) {
    notas.push(
      `Tolerância de ${tarifa.tolerancia_minutos} min não se aplica (${formatarPermanencia(resultado.duracaoMinutos)}).`,
    );
  }
  if (resultado.motivo === "pernoite") {
    notas.push(
      `O pernoite vale antes das regras de horário: o veículo ficou no pátio durante a janela (${tarifa.pernoite_hora_inicio}h às ${tarifa.pernoite_hora_fim}h do dia seguinte), então paga o valor fixo e as regras não entram.`,
    );
  }
  trechos.forEach((t, i) => {
    const r = t.regraId ? porId.get(t.regraId) : undefined;
    if (r?.cobrar_do_inicio) {
      notas.push(
        i === 0
          ? `Entrou durante a ${r.nome}, que cobra a estadia toda de quem entra no horário dela: ela cobrou até a saída.`
          : `A ${r.nome} cobra a estadia inteira só para quem entra no horário dela. Este carro entrou às ${horaBrasilia.format(trechos[0]!.inicio)}, então ela cobrou só o trecho dela.`,
      );
    }
    if (trechos.length > 1 && t.minutos <= 15) {
      const degraus = r
        ? [...r.degraus].sort((a, b) => a.ate_minutos - b.ate_minutos)
        : [{ ate_minutos: tarifa.fracao_inicial_minutos, valor: tarifa.fracao_inicial_valor }];
      const d1 = degraus[0];
      if (d1 && t.minutos < d1.ate_minutos) {
        notas.push(
          r
            ? `O ${r.nome} cobrou o 1º degrau inteiro, ${moeda.format(t.centavos / 100)}, por ${formatarPermanencia(t.minutos)}.`
            : `O preço base cobrou a fração inicial inteira, ${moeda.format(t.centavos / 100)}, por ${formatarPermanencia(t.minutos)}.`,
        );
      }
    }
  });
  if (resultado.motivo === "tetoDiaria") {
    notas.push(
      `Os trechos somam ${moeda.format(resultado.valorSemTeto)}, mas o teto de diária limita a cobrança a ${moeda.format(tarifa.teto_diaria)}.`,
    );
  } else if (tarifa.teto_diaria > 0 && resultado.motivo === "normal") {
    notas.push(`Teto de ${moeda.format(tarifa.teto_diaria)} não atingido.`);
  }

  return (
    <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 12 }}>
      {trechos.length > 0 && (
        <div>
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: ".06em",
              textTransform: "uppercase",
              color: corTexto2,
              marginBottom: 8,
            }}
          >
            De onde vem o valor
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, background: "#fff", borderRadius: 10, overflow: "hidden" }}>
            <thead>
              <tr style={{ textAlign: "left", color: corTexto2, fontSize: 11 }}>
                <th scope="col" style={{ padding: "8px 10px", fontWeight: 700 }}>Horário</th>
                <th scope="col" style={{ padding: "8px 10px", fontWeight: 700 }}>Regra</th>
                <th scope="col" style={{ padding: "8px 10px", fontWeight: 700, textAlign: "right" }}>Valor</th>
              </tr>
            </thead>
            <tbody>
              {trechos.map((t, i) => {
                const r = t.regraId ? porId.get(t.regraId) : undefined;
                const detalhe = r
                  ? explicarTrecho(t.minutos, r.degraus, r.adicional_minutos, r.adicional_valor, t.pelaAdicional)
                  : explicarTrecho(
                      t.minutos,
                      [{ ate_minutos: tarifa.fracao_inicial_minutos, valor: tarifa.fracao_inicial_valor }],
                      tarifa.fracao_adicional_minutos,
                      tarifa.fracao_adicional_valor,
                      t.pelaAdicional,
                    );
                return (
                  <tr key={i} style={{ borderTop: "1px solid #EEF1F3", verticalAlign: "top" }}>
                    <td className="mono" style={{ padding: "10px", whiteSpace: variosDias ? "normal" : "nowrap" }}>
                      {hora(t.inicio)} → {hora(t.fim)}
                    </td>
                    <td style={{ padding: "10px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "#1F2937" }}>
                        <span
                          aria-hidden="true"
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 2,
                            flexShrink: 0,
                            background: t.regraId
                              ? fundoRegra(corRegra(t.regraId), listradas.has(t.regraId))
                              : LISTRA_BASE,
                            border: t.regraId ? undefined : "1px solid #C9D4CC",
                          }}
                        />
                        {t.regraNome ?? "Preço base"}
                      </div>
                      <div style={{ fontSize: 12, color: corTexto2, marginTop: 2 }}>{detalhe}</div>
                    </td>
                    <td className="mono" style={{ padding: "10px", textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" }}>
                      {moeda.format(t.centavos / 100)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {notas.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: corTexto2, lineHeight: 1.6 }}>
          {[...new Set(notas)].map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
