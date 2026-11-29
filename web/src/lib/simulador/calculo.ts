/**
 * Contas do simulador. O preço de cada permanência vem do MOTOR DO APP
 * (`lib/tarifa-engine.ts` → `tarifa-trechos.ts`, cópia idêntica da API e port
 * do Dart): o simulador nunca refaz a regra de cobrança (spec req. 2).
 *
 * Fórmulas do mês = as do post "quanto fatura um estacionamento" (spec req. 10).
 * Dinheiro arredondado a centavos em cada parcela, como o resto do sistema.
 */
import { calcularTarifa, type MotivoSim } from "@/lib/tarifa-engine";
import { FAIXAS, type Valores } from "./constantes";

export type Tabela = {
  tol: number;
  fiMin: number;
  fiVal: number;
  faMin: number;
  faVal: number;
  /** 0 = sem teto. */
  teto: number;
};

export type Movimento = {
  vagas: number;
  mens: number;
  mensalidade: number;
  giro: number;
  dias: number;
  custos: number;
  /** Impostos, taxas e perdas, em % do faturamento. */
  pct: number;
};

export const tabelaDe = (v: Valores): Tabela => ({
  tol: v.tol,
  fiMin: v.fiMin,
  fiVal: v.fiVal,
  faMin: v.faMin,
  faVal: v.faVal,
  teto: v.teto,
});

export const movimentoDe = (v: Valores): Movimento => ({
  vagas: v.vagas,
  mens: v.mens,
  mensalidade: v.mensalidade,
  giro: v.giro,
  dias: v.dias,
  custos: v.custos,
  pct: v.pct,
});

const centavos = (x: number) => Math.round(x * 100) / 100;

/**
 * Terça-feira, 01/12/2026, 09:00 em Brasília (12:00 UTC). Entrada fixa num dia
 * útil de manhã: nenhuma permanência de até 12 h atravessa a meia-noite, e o
 * pernoite fica desligado de qualquer jeito.
 */
const ENTRADA = Date.UTC(2026, 11, 1, 12, 0, 0);

export type Preco = { valor: number; motivo: MotivoSim };

export function precoPorTempo(t: Tabela, minutos: number): Preco {
  const r = calcularTarifa(new Date(ENTRADA), new Date(ENTRADA + minutos * 60_000), {
    tolerancia_minutos: t.tol,
    fracao_inicial_minutos: t.fiMin,
    fracao_inicial_valor: t.fiVal,
    fracao_adicional_minutos: t.faMin,
    fracao_adicional_valor: t.faVal,
    teto_diaria: t.teto,
    pernoite_valor: 0,
    pernoite_hora_inicio: 22,
    pernoite_hora_fim: 8,
  });
  return { valor: r.valor, motivo: r.motivo };
}

export type Ticket =
  | { ok: true; ticket: number; precos: number[] }
  /** `diferenca` = soma − 100 (negativa = falta). */
  | { ok: false; diferenca: number; precos: number[] };

/** Ticket médio = Σ (% da faixa × preço da faixa) (spec req. 5 e 6). */
export function ticketPorFaixas(t: Tabela, pcts: readonly number[]): Ticket {
  const precos = FAIXAS.map((f) => precoPorTempo(t, f.minutos).valor);
  const soma = pcts.reduce((a, b) => a + b, 0);
  if (soma !== 100) return { ok: false, diferenca: soma - 100, precos };
  const ticket = centavos(precos.reduce((a, p, i) => a + (p * pcts[i]) / 100, 0));
  return { ok: true, ticket, precos };
}

export type Mes = {
  vagasRotativas: number;
  rotativo: number;
  mensalistas: number;
  faturamento: number;
  descontos: number;
  resultado: number;
};

export function calcularMes(m: Movimento, ticket: number): Mes {
  const vagasRotativas = Math.max(0, m.vagas - m.mens);
  const rotativo = centavos(vagasRotativas * m.giro * ticket * m.dias);
  const mensalistas = centavos(m.mens * m.mensalidade);
  const faturamento = centavos(rotativo + mensalistas);
  const descontos = centavos((faturamento * m.pct) / 100);
  const resultado = centavos(faturamento - descontos - m.custos);
  return { vagasRotativas, rotativo, mensalistas, faturamento, descontos, resultado };
}

export type Equilibrio =
  | { tipo: "giro"; giro: number; giroExibido: number; atendimentos: number }
  | { tipo: "mensalistasCobrem" }
  | { tipo: "naoFecha" };

/** Folga para o ponto flutuante não empurrar um valor exato uma casa para cima. */
const EPS = 1e-9;

/**
 * Giro mínimo do rotativo para, somado aos mensalistas, pagar os custos fixos
 * depois dos descontos (spec req. 10–12). Sempre arredondado PARA CIMA:
 * arredondar para baixo mostraria um empate que não cobre os custos.
 */
export function equilibrio(m: Movimento, ticket: number): Equilibrio {
  const liquido = 1 - m.pct / 100;
  const vagasRotativas = Math.max(0, m.vagas - m.mens);
  const falta = m.custos - m.mens * m.mensalidade * liquido;
  if (falta <= 0) return { tipo: "mensalistasCobrem" };
  const porGiro = vagasRotativas * ticket * m.dias * liquido;
  if (!(porGiro > 0)) return { tipo: "naoFecha" };
  const giro = falta / porGiro;
  return {
    tipo: "giro",
    giro,
    giroExibido: Math.ceil(giro * 10 - EPS) / 10,
    atendimentos: Math.ceil(giro * vagasRotativas - EPS),
  };
}
