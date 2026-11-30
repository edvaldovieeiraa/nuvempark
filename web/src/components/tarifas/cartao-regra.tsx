"use client";

import { useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, Check, ChevronDown, ChevronUp, Plus, Trash2, X } from "lucide-react";
import {
  corRegra,
  diaInteiro,
  DIAS_CURTOS,
  DIAS_LONGOS,
  duracao,
  avisoSemAdicional,
  exemploDaRegra,
  momentoNaSemana,
  normalizarRegra,
  resumoRegra,
  validarRegras,
  viraODia,
  type DegrauJson,
  type ErroRegra,
  type RegraJson,
  MAX_TEXTO,
} from "@/lib/regras-horario";
import { calcularTarifa, type TarifaSim } from "@/lib/tarifa-engine";
import { COR_TEXTO_2, cssInput, cssInputErro, cssLabel, fundoRegra } from "./estilos";

/** Degrau com uma chave local (só para o React; sai antes de gravar). */
export type DegrauEdit = DegrauJson & { k?: string };

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const horaBrasilia = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

const ALVO = 44; // px — alvo de toque (design, Acessibilidade)

const cssBtnIcone: React.CSSProperties = {
  width: ALVO,
  height: ALVO,
  borderRadius: 10,
  border: "1px solid #E4E8EC",
  background: "#fff",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  color: "#6B7280",
  cursor: "pointer",
  flexShrink: 0,
};
const cssBtnAtalho: React.CSSProperties = {
  height: ALVO,
  padding: "0 14px",
  borderRadius: 11,
  border: "1px solid #E4E8EC",
  background: "#fff",
  fontSize: 12,
  fontWeight: 700,
  color: COR_TEXTO_2,
  cursor: "pointer",
};
const cssMini: React.CSSProperties = {
  ...cssInput,
  height: 40,
  borderRadius: 10,
  textAlign: "center",
  padding: "0 8px",
};

/**
 * Campo de número com rascunho local: guarda o texto digitado ("12," ou
 * vazio) e devolve o número. Texto e não `type="number"`, para aceitar
 * vírgula e não cair na validação nativa do navegador.
 */
function CampoNumero({
  valor,
  aoMudar,
  decimal,
  vazioVale,
  style,
  ...resto
}: {
  valor: number;
  aoMudar: (n: number) => void;
  decimal?: boolean;
  /** Valor de um campo vazio (NaN = vazio é erro). */
  vazioVale?: number;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const formatar = (n: number) =>
    Number.isFinite(n) ? (decimal ? n.toFixed(2).replace(".", ",") : String(n)) : "";
  const ler = (t: string) => {
    const s = t.trim().replace(",", ".");
    if (s === "") return vazioVale ?? Number.NaN;
    return decimal ? Number(s) : Number.parseInt(s, 10);
  };
  const [rascunho, setRascunho] = useState({ texto: formatar(valor), valor });
  // O valor mudou por fora (desfazer, "O dia todo", ...): mostra o novo.
  const mesmo = (a: number, b: number) => a === b || (Number.isNaN(a) && Number.isNaN(b));
  if (!mesmo(rascunho.valor, valor)) {
    setRascunho({ texto: formatar(valor), valor });
  }
  return (
    <input
      {...resto}
      type="text"
      inputMode={decimal ? "decimal" : "numeric"}
      className="mono"
      value={rascunho.texto}
      onChange={(e) => {
        const n = ler(e.target.value);
        setRascunho({ texto: e.target.value, valor: n });
        aoMudar(n);
      }}
      style={style}
    />
  );
}

function MsgErro({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <div id={id} style={{ display: "flex", gap: 8, fontSize: 12, color: "#B91C1C", lineHeight: 1.5 }}>
      <AlertCircle aria-hidden="true" style={{ width: 14, height: 14, flexShrink: 0, marginTop: 2 }} />
      <span>{children}</span>
    </div>
  );
}

function SeloAviso({ children }: { children: React.ReactNode }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 999,
        background: "#FFFBEB",
        border: "1px solid #FDE68A",
        color: "#78350F",
        fontSize: 11,
        fontWeight: 700,
        lineHeight: 1.4,
      }}
    >
      <AlertTriangle aria-hidden="true" style={{ width: 12, height: 12, flexShrink: 0 }} />
      {children}
    </span>
  );
}

function SeloProblemas({ n }: { n: number }) {
  return (
    <span
      style={{
        flexShrink: 0,
        fontSize: 11,
        fontWeight: 700,
        color: "#991B1B",
        background: "#FEE2E2",
        borderRadius: 999,
        padding: "4px 10px",
      }}
    >
      {n} {n === 1 ? "problema" : "problemas"}
    </span>
  );
}

function textoSemAdicional(r: RegraJson): string {
  const ultimo = [...r.degraus].sort((a, b) => a.ate_minutos - b.ate_minutos).at(-1);
  const valor = ultimo && Number.isFinite(ultimo.valor) ? moeda.format(ultimo.valor) : "o último degrau";
  return `Quem entrar neste horário paga ${valor} mesmo ficando vários dias`;
}

/**
 * Exemplo que compara as duas opções de cobrança (design, tela 1): uma
 * estadia que passa do fim da regra, calculada pelo motor do painel. Só com
 * a lista sem erros — com erro o motor ignoraria a regra e o exemplo mentiria.
 */
function Exemplo({ regra, regras, base }: { regra: RegraJson; regras: RegraJson[]; base: TarifaSim }) {
  const calculo = useMemo(() => {
    if (validarRegras(regras).length > 0) return null;
    const ex = exemploDaRegra(regra);
    if (!ex) return null;
    const entrada = momentoNaSemana(ex.entrada);
    const saida = momentoNaSemana(ex.saida);
    const tarifa = (cobrar: boolean): TarifaSim => ({
      ...base,
      // Só os trechos: tolerância, teto e pernoite confundiriam a comparação.
      tolerancia_minutos: 0,
      teto_diaria: 0,
      pernoite_valor: 0,
      // Normalizada como é gravada: o motor descarta regra com número inválido.
      regras_horario: regras.map((r) => normalizarRegra(r.id === regra.id ? { ...r, cobrar_do_inicio: cobrar } : r)),
    });
    const linha = (cobrar: boolean) => {
      const res = calcularTarifa(entrada, saida, tarifa(cobrar));
      const partes = res.trechos.map(
        (t) =>
          `${t.regraNome ?? "Preço base"} ${horaBrasilia.format(t.inicio)}–${horaBrasilia.format(t.fim)} ${moeda.format(t.centavos / 100)}${t.pelaAdicional ? " (só o adicional)" : ""}`,
      );
      return { partes, total: moeda.format(res.valor) };
    };
    return { ex, sim: linha(true), nao: linha(false) };
  }, [regra, regras, base]);

  if (!calculo) return null;
  const { ex, sim, nao } = calculo;
  const diaEntrada = Math.floor(ex.entrada / 1440) % 7 + 1;
  return (
    <div
      style={{
        fontSize: 12,
        color: COR_TEXTO_2,
        display: "flex",
        flexDirection: "column",
        gap: 6,
        padding: "12px 14px",
        borderRadius: 12,
        background: "#FAFBFC",
        border: "1px solid #EEF1F3",
        lineHeight: 1.5,
      }}
    >
      <div style={{ fontWeight: 700, color: "#1F2937" }}>
        Exemplo: entrou {horaBrasilia.format(momentoNaSemana(ex.entrada))}, saiu{" "}
        {horaBrasilia.format(momentoNaSemana(ex.saida))} ({DIAS_LONGOS[diaEntrada]})
      </div>
      <div>
        Com a 1ª opção: {sim.partes.join(" + ")} ={" "}
        <strong className="mono" style={{ color: "#1F2937" }}>{sim.total}</strong>
      </div>
      <div>
        Com a 2ª opção: {nao.partes.join(" + ")} ={" "}
        <strong className="mono" style={{ color: "#1F2937" }}>{nao.total}</strong>
      </div>
    </div>
  );
}

/**
 * Cartão de uma regra de horário (design, telas 1 e 2). Aberto: todos os
 * campos do req. 1. Fechado: o resumo, a cor e o selo de problemas.
 */
export function CartaoRegra({
  regra,
  regras,
  erros,
  listrada,
  aberto,
  aoAlternar,
  aoMudar,
  aoRemover,
  aoRemoverDegrau,
  base,
}: {
  regra: RegraJson;
  /** A lista inteira (para o exemplo, que roda o motor com todas). */
  regras: RegraJson[];
  /** Erros DESTA regra. */
  erros: ErroRegra[];
  listrada: boolean;
  aberto: boolean;
  aoAlternar: () => void;
  aoMudar: (r: RegraJson) => void;
  aoRemover: () => void;
  aoRemoverDegrau: (i: number) => void;
  base: TarifaSim;
}) {
  const [horarioAntes, setHorarioAntes] = useState<[string, string]>(["08:00", "18:00"]);
  const id = regra.id;
  const nome = regra.nome.trim() || "Regra sem nome";
  const cor = corRegra(id);
  const fundo = fundoRegra(cor, listrada);
  // A caixa "O dia todo" é 00:00–00:00. Outro início igual ao fim também vale
  // o dia todo no motor, mas não trava os campos no meio da digitação.
  const todoDia = regra.hora_inicio === "00:00" && regra.hora_fim === "00:00";
  const iguais = diaInteiro(regra) && !todoDia;

  const errosDe = (campo: ErroRegra["campo"]) => erros.filter((e) => e.campo === campo);
  const eNome = errosDe("nome");
  const eDias = errosDe("dias");
  const eHorario = [...errosDe("horario"), ...errosDe("sobreposicao")];
  const eDegraus = errosDe("degraus");
  const eAdicional = errosDe("adicional");
  const idErro = (campo: string, i?: number) => `erro-${id}-${campo}${i === undefined ? "" : `-${i}`}`;

  const mudar = (parcial: Partial<RegraJson>) => aoMudar({ ...regra, ...parcial });
  const degraus = regra.degraus as DegrauEdit[];
  const mudarDegrau = (i: number, parcial: Partial<DegrauJson>) =>
    mudar({ degraus: degraus.map((d, j) => (j === i ? { ...d, ...parcial } : d)) });

  const temAdicional = Number(regra.adicional_valor) > 0;
  const ultimoAte = [...regra.degraus]
    .map((d) => d.ate_minutos)
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b)
    .at(-1);

  if (!aberto) {
    return (
      <button
        type="button"
        id={`regra-${id}`}
        aria-expanded={false}
        onClick={aoAlternar}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          width: "100%",
          minHeight: ALVO,
          padding: "14px 16px",
          border: erros.length > 0 ? "1.5px solid #FCA5A5" : "1px solid #E4E8EC",
          borderRadius: 14,
          background: "#fff",
          textAlign: "left",
          cursor: "pointer",
        }}
      >
        <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 3, background: fundo, flexShrink: 0 }} />
        <span style={{ flexGrow: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: "#1F2937" }}>{nome}</span>
          <span style={{ fontSize: 12, color: COR_TEXTO_2, lineHeight: 1.5 }}>
            {resumoRegra(regra)}
            {regra.cobrar_do_inicio ? " · quem entrar paga tudo por ela" : ""}
          </span>
          {avisoSemAdicional(regra) && (
            <span>
              <SeloAviso>{textoSemAdicional(regra)}</SeloAviso>
            </span>
          )}
        </span>
        {erros.length > 0 && <SeloProblemas n={erros.length} />}
        <ChevronDown aria-hidden="true" style={{ width: 16, height: 16, color: "#6B7280", flexShrink: 0 }} />
      </button>
    );
  }

  return (
    <div
      id={`regra-${id}`}
      style={{
        border: erros.length > 0 ? "1.5px solid #FCA5A5" : `1.5px solid ${cor}`,
        borderRadius: 14,
        overflow: "hidden",
        background: "#fff",
      }}
    >
      {/* Cabeçalho */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "8px 8px 8px 16px",
          background: erros.length > 0 ? "#FEF2F2" : "#FAFBFC",
          borderBottom: "1px solid #EEF1F3",
        }}
      >
        <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 3, background: fundo, flexShrink: 0 }} />
        <div style={{ flexGrow: 1, minWidth: 0, fontSize: 14, fontWeight: 700, color: "#1F2937", overflowWrap: "anywhere" }}>
          {nome}
        </div>
        {erros.length > 0 && <SeloProblemas n={erros.length} />}
        <button type="button" onClick={aoRemover} aria-label={`Remover regra ${nome}`} title="Remover regra" style={cssBtnIcone}>
          <Trash2 style={{ width: 16, height: 16 }} />
        </button>
        <button type="button" onClick={aoAlternar} aria-expanded={true} aria-label={`Recolher regra ${nome}`} title="Recolher" style={cssBtnIcone}>
          <ChevronUp style={{ width: 16, height: 16 }} />
        </button>
      </div>

      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 18 }}>
        {/* Nome e horário */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 14 }}>
          <div>
            <label htmlFor={`${id}-nome`} style={cssLabel}>Nome da regra</label>
            <input
              id={`${id}-nome`}
              value={regra.nome}
              placeholder="Comercial"
              maxLength={MAX_TEXTO}
              onChange={(e) => mudar({ nome: e.target.value })}
              aria-invalid={eNome.length > 0 || undefined}
              aria-describedby={eNome.length > 0 ? idErro("nome") : undefined}
              style={{ ...cssInput, fontWeight: 600, ...(eNome.length > 0 ? cssInputErro : {}) }}
            />
          </div>
          {(["hora_inicio", "hora_fim"] as const).map((campo) => {
            const valor = regra[campo];
            const minutos = Number(valor.slice(3, 5));
            return (
              <div key={campo}>
                <label htmlFor={`${id}-${campo}`} style={cssLabel}>
                  {campo === "hora_inicio" ? "Começa às" : "Termina às"}
                  {campo === "hora_fim" && viraODia(regra) && (
                    <span style={{ fontWeight: 600, color: COR_TEXTO_2 }}> (vira o dia)</span>
                  )}
                  {campo === "hora_fim" && iguais && (
                    <span style={{ fontWeight: 600, color: COR_TEXTO_2 }}> (igual ao início: vale o dia todo)</span>
                  )}
                </label>
                <input
                  id={`${id}-${campo}`}
                  type="time"
                  // Passo de 15 min; um horário salvo fora do passo (ex.: 23:59)
                  // não pode travar o envio pela validação do navegador.
                  step={Number.isFinite(minutos) && minutos % 15 === 0 ? 900 : 60}
                  value={valor}
                  disabled={todoDia}
                  onChange={(e) => mudar({ [campo]: e.target.value })}
                  aria-invalid={eHorario.length > 0 || undefined}
                  aria-describedby={eHorario.length > 0 ? idErro("horario") : undefined}
                  className="mono"
                  style={{
                    ...cssInput,
                    ...(eHorario.length > 0 ? cssInputErro : {}),
                    ...(todoDia ? { opacity: 0.55 } : {}),
                  }}
                />
              </div>
            );
          })}
        </div>
        {eNome.length > 0 && <MsgErro id={idErro("nome")}>{eNome[0]!.mensagem}</MsgErro>}

        <label style={{ display: "inline-flex", alignItems: "center", gap: 10, minHeight: ALVO, fontSize: 13, color: "#1F2937", cursor: "pointer", marginTop: -8 }}>
          <input
            type="checkbox"
            checked={todoDia}
            onChange={(e) => {
              if (e.target.checked) {
                setHorarioAntes([regra.hora_inicio, regra.hora_fim]);
                mudar({ hora_inicio: "00:00", hora_fim: "00:00" });
              } else {
                const [i, f] = horarioAntes[0] === horarioAntes[1] ? ["08:00", "18:00"] : horarioAntes;
                mudar({ hora_inicio: i, hora_fim: f });
              }
            }}
            style={{ width: 20, height: 20, accentColor: "#15803D" }}
          />
          O dia todo (00:00 às 24:00)
        </label>
        {eHorario.length > 0 && (
          <div id={idErro("horario")} style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: -8 }}>
            {eHorario.map((e, i) => (
              <MsgErro key={i} id={`${idErro("horario")}-${i}`}>{e.mensagem}</MsgErro>
            ))}
          </div>
        )}

        {/* Dias */}
        <fieldset
          aria-describedby={eDias.length > 0 ? idErro("dias") : undefined}
          style={{ border: "none", margin: 0, padding: 0, minWidth: 0 }}
        >
          <legend style={{ ...cssLabel, padding: 0, marginBottom: 8 }}>Dias da semana</legend>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {[1, 2, 3, 4, 5, 6, 7].map((d) => {
              const marcado = regra.dias.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={marcado}
                  aria-label={DIAS_LONGOS[d]}
                  onClick={() =>
                    mudar({
                      dias: marcado
                        ? regra.dias.filter((x) => x !== d)
                        : [...regra.dias, d].sort((a, b) => a - b),
                    })
                  }
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    height: ALVO,
                    minWidth: ALVO,
                    padding: "0 14px",
                    borderRadius: 999,
                    border: marcado ? "1px solid #15803D" : "1px solid #D5DED7",
                    background: marcado ? "#15803D" : "#fff",
                    color: marcado ? "#fff" : COR_TEXTO_2,
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {marcado && <Check aria-hidden="true" style={{ width: 13, height: 13 }} strokeWidth={3} />}
                  {DIAS_CURTOS[d]}
                </button>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            <button type="button" style={cssBtnAtalho} onClick={() => mudar({ dias: [1, 2, 3, 4, 5] })}>Dias úteis</button>
            <button type="button" style={cssBtnAtalho} onClick={() => mudar({ dias: [6, 7] })}>Fim de semana</button>
            <button type="button" style={cssBtnAtalho} onClick={() => mudar({ dias: [1, 2, 3, 4, 5, 6, 7] })}>Todos os dias</button>
          </div>
        </fieldset>
        {eDias.length > 0 && <MsgErro id={idErro("dias")}>{eDias[0]!.mensagem}</MsgErro>}

        {/* Degraus */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={cssLabel}>Preço por tempo de permanência</div>
          {degraus.map((d, i) => {
            const eD = eDegraus.filter((e) => e.degrau === i);
            const n = i + 1;
            const h = Number.isFinite(d.ate_minutos) ? Math.floor(d.ate_minutos / 60) : 0;
            const m = Number.isFinite(d.ate_minutos) ? d.ate_minutos % 60 : 0;
            const desc = eD.length > 0 ? idErro("deg", i) : undefined;
            const estilo = (largura: number) => ({ ...cssMini, width: largura, ...(eD.length > 0 ? cssInputErro : {}) });
            return (
              <div key={d.k ?? i} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13, color: COR_TEXTO_2 }}>
                  <span>Até</span>
                  <CampoNumero aria-label={`Degrau ${n}, horas`} valor={h} vazioVale={0} aoMudar={(x) => mudarDegrau(i, { ate_minutos: x * 60 + m })} aria-invalid={eD.length > 0 || undefined} aria-describedby={desc} style={estilo(52)} />
                  <span>h</span>
                  <CampoNumero aria-label={`Degrau ${n}, minutos`} valor={m} vazioVale={0} aoMudar={(x) => mudarDegrau(i, { ate_minutos: h * 60 + x })} aria-invalid={eD.length > 0 || undefined} aria-describedby={desc} style={estilo(52)} />
                  <span>min, cobrar R$</span>
                  <CampoNumero aria-label={`Degrau ${n}, valor em reais`} decimal valor={d.valor} aoMudar={(x) => mudarDegrau(i, { valor: x })} aria-invalid={eD.length > 0 || undefined} aria-describedby={desc} style={{ ...estilo(96), textAlign: "left", padding: "0 12px" }} />
                  {degraus.length > 1 && (
                    <button type="button" onClick={() => aoRemoverDegrau(i)} aria-label={`Remover degrau ${n}`} title="Remover degrau" style={cssBtnIcone}>
                      <X style={{ width: 16, height: 16 }} />
                    </button>
                  )}
                </div>
                {eD.map((e, j) => (
                  <MsgErro key={j} id={j === 0 && desc ? desc : `${desc}-${j}`}>{e.mensagem}</MsgErro>
                ))}
              </div>
            );
          })}
          {eDegraus
            .filter((e) => e.degrau === undefined)
            .map((e, j) => (
              <MsgErro key={j} id={idErro("deg-lista", j)}>{e.mensagem}</MsgErro>
            ))}
          <div>
            <button
              type="button"
              style={{ ...cssBtnAtalho, display: "inline-flex", alignItems: "center", gap: 6 }}
              onClick={() => {
                const ultimo = [...regra.degraus].sort((a, b) => a.ate_minutos - b.ate_minutos).at(-1);
                const ate = (Number.isFinite(ultimo?.ate_minutos) ? ultimo!.ate_minutos : 0) + 60;
                const valor = Number.isFinite(ultimo?.valor) ? ultimo!.valor : 0;
                mudar({ degraus: [...degraus, { ate_minutos: ate, valor, k: crypto.randomUUID() } as DegrauEdit] });
              }}
            >
              <Plus aria-hidden="true" style={{ width: 14, height: 14 }} />
              Adicionar degrau
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13, color: COR_TEXTO_2, paddingTop: 10, borderTop: "1px dashed #E3EAE4" }}>
            <span>{ultimoAte ? `Depois de ${duracao(ultimoAte)}, cobrar mais R$` : "Depois disso, cobrar mais R$"}</span>
            <CampoNumero
              aria-label="Valor adicional em reais"
              decimal
              valor={regra.adicional_valor}
              aoMudar={(x) => mudar({ adicional_valor: x })}
              aria-invalid={eAdicional.length > 0 || undefined}
              aria-describedby={eAdicional.length > 0 ? idErro("adicional") : undefined}
              style={{ ...cssMini, width: 96, textAlign: "left", padding: "0 12px", ...(eAdicional.length > 0 ? cssInputErro : {}) }}
            />
            {temAdicional ? (
              <>
                <span>a cada</span>
                <CampoNumero
                  aria-label="Minutos do adicional"
                  valor={regra.adicional_minutos}
                  aoMudar={(x) => mudar({ adicional_minutos: x })}
                  aria-invalid={eAdicional.length > 0 || undefined}
                  aria-describedby={eAdicional.length > 0 ? idErro("adicional") : undefined}
                  style={{ ...cssMini, width: 64, ...(eAdicional.length > 0 ? cssInputErro : {}) }}
                />
                <span>min</span>
              </>
            ) : (
              <span>(R$ 0,00: depois, não cobra mais)</span>
            )}
          </div>
          {eAdicional.length > 0 && <MsgErro id={idErro("adicional")}>{eAdicional[0]!.mensagem}</MsgErro>}
        </div>

        {/* Cobrar do início: duas opções descritas no lugar do interruptor */}
        <fieldset style={{ border: "none", margin: 0, padding: 0, minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          <legend style={{ ...cssLabel, padding: 0, marginBottom: 8 }}>Quando o carro passa do horário desta regra</legend>
          {[true, false].map((opcao) => {
            const marcada = regra.cobrar_do_inicio === opcao;
            const titulo = opcao
              ? "Quem entrar neste horário paga a estadia toda por esta regra"
              : "Esta regra cobra só o tempo dentro do seu horário";
            const descricao = opcao
              ? diaInteiro(regra)
                ? `Entrou num dia da ${nome}: ela cobra até a saída, mesmo nos dias seguintes.`
                : `Entrou entre ${regra.hora_inicio} e ${regra.hora_fim}: a ${nome} cobra até a saída, mesmo depois das ${regra.hora_fim}. Quem chegou antes das ${regra.hora_inicio} paga só o trecho dela.`
              : diaInteiro(regra)
                ? `No fim do dia da ${nome} ela para de cobrar e o resto vai para a regra seguinte (ou para o preço base). Os valores somam.`
                : `Às ${regra.hora_fim} a ${nome} para de cobrar e o resto vai para a regra seguinte (ou para o preço base). Os valores somam.`;
            return (
              <label
                key={String(opcao)}
                style={{
                  display: "flex",
                  gap: 12,
                  alignItems: "flex-start",
                  padding: "12px 14px",
                  border: marcada ? "1.5px solid #15803D" : "1px solid #E4E8EC",
                  borderRadius: 12,
                  background: marcada ? "#F0FDF4" : "#fff",
                  cursor: "pointer",
                }}
              >
                <input
                  type="radio"
                  name={`regra_${id}_cobranca`}
                  checked={marcada}
                  onChange={() => mudar({ cobrar_do_inicio: opcao })}
                  style={{ width: 20, height: 20, margin: "1px 0 0", accentColor: "#15803D", flexShrink: 0 }}
                />
                <span>
                  <span style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1F2937" }}>{titulo}</span>
                  <span style={{ display: "block", fontSize: 12, color: COR_TEXTO_2, marginTop: 2, lineHeight: 1.5 }}>{descricao}</span>
                </span>
              </label>
            );
          })}
        </fieldset>

        {avisoSemAdicional(regra) && (
          <div>
            <SeloAviso>{textoSemAdicional(regra)}</SeloAviso>
          </div>
        )}

        <Exemplo regra={regra} regras={regras} base={base} />
      </div>
    </div>
  );
}
