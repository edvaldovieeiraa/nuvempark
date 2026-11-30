/**
 * Dados do assistente de primeiro acesso → linha de `tarifas` (spec req. 25, 26).
 *
 * Sem os três campos novos, o resultado é EXATAMENTE o de antes da Fase 2:
 * 60 / 60 min, teto 0, hora adicional 0 vira o valor da primeira.
 *
 * Com eles, a tabela veio da calculadora (cookie `np_simulacao`). Como o
 * cliente pode mandar qualquer coisa, todos os valores são validados pelos
 * LIMITES do simulador. Um erro, ou só parte dos campos novos, e a tarifa não
 * é criada: melhor o aviso de sempre do que uma tabela misturada com o padrão.
 *
 * TS puro: roda na server action e no vitest.
 */
import type { Campo } from "./constantes";
import { validarCampo } from "./limites";

export type TarifaOnboarding = {
  /** Valor da 1ª fração (nome mantido de antes da Fase 2). */
  primeiraHora: number;
  /** Valor da fração adicional (nome mantido). */
  horaAdicional: number;
  toleranciaMinutos: number;
  fracaoInicialMinutos?: number;
  fracaoAdicionalMinutos?: number;
  tetoDiaria?: number;
};

export type LinhaTarifa = {
  fracao_inicial_minutos: number;
  fracao_inicial_valor: number;
  fracao_adicional_minutos: number;
  fracao_adicional_valor: number;
  tolerancia_minutos: number;
  teto_diaria: number;
};

export type MapaTarifa =
  | { tipo: "pular" }
  | { tipo: "invalida" }
  | { tipo: "ok"; linha: LinhaTarifa; daCalculadora: boolean };

const valido = (campo: Campo, v: unknown): v is number => typeof v === "number" && validarCampo(campo, v).ok;

export function mapearTarifa(t: TarifaOnboarding | undefined): MapaTarifa {
  if (!t) return { tipo: "pular" };

  const novos = [t.fracaoInicialMinutos, t.fracaoAdicionalMinutos, t.tetoDiaria];
  if (novos.every((n) => n === undefined)) {
    if (!(t.primeiraHora > 0)) return { tipo: "pular" };
    return {
      tipo: "ok",
      daCalculadora: false,
      linha: {
        fracao_inicial_minutos: 60,
        fracao_inicial_valor: t.primeiraHora,
        fracao_adicional_minutos: 60,
        fracao_adicional_valor: t.horaAdicional > 0 ? t.horaAdicional : t.primeiraHora,
        tolerancia_minutos: Math.max(0, Math.floor(t.toleranciaMinutos || 0)),
        teto_diaria: 0,
      },
    };
  }

  if (
    !valido("fiMin", t.fracaoInicialMinutos) ||
    !valido("faMin", t.fracaoAdicionalMinutos) ||
    !valido("teto", t.tetoDiaria) ||
    !valido("fiVal", t.primeiraHora) ||
    !valido("faVal", t.horaAdicional) ||
    !valido("tol", t.toleranciaMinutos) ||
    !(t.primeiraHora > 0)
  ) {
    return { tipo: "invalida" };
  }

  return {
    tipo: "ok",
    daCalculadora: true,
    linha: {
      fracao_inicial_minutos: t.fracaoInicialMinutos,
      fracao_inicial_valor: t.primeiraHora,
      fracao_adicional_minutos: t.fracaoAdicionalMinutos,
      fracao_adicional_valor: t.horaAdicional,
      tolerancia_minutos: t.toleranciaMinutos,
      teto_diaria: t.tetoDiaria,
    },
  };
}
