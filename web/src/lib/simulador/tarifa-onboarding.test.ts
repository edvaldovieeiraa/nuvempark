import { describe, expect, it } from "vitest";
import { mapearTarifa } from "./tarifa-onboarding";

const SIMPLES = { primeiraHora: 10, horaAdicional: 5, toleranciaMinutos: 10 };
const DA_CALCULADORA = {
  primeiraHora: 12,
  horaAdicional: 6,
  toleranciaMinutos: 10,
  fracaoInicialMinutos: 60,
  fracaoAdicionalMinutos: 60,
  tetoDiaria: 70,
};

describe("mapearTarifa — sem os campos novos, igual a antes da Fase 2 (req. 25)", () => {
  it("sem tarifa: pula", () => {
    expect(mapearTarifa(undefined)).toEqual({ tipo: "pular" });
  });

  it("60 / 60 / teto 0", () => {
    expect(mapearTarifa(SIMPLES)).toEqual({
      tipo: "ok",
      daCalculadora: false,
      linha: {
        fracao_inicial_minutos: 60,
        fracao_inicial_valor: 10,
        fracao_adicional_minutos: 60,
        fracao_adicional_valor: 5,
        tolerancia_minutos: 10,
        teto_diaria: 0,
      },
    });
  });

  it("hora adicional 0 vira o valor da primeira, e tolerância quebrada vira inteiro ≥ 0", () => {
    const r = mapearTarifa({ primeiraHora: 10, horaAdicional: 0, toleranciaMinutos: -3.7 });
    expect(r).toMatchObject({ tipo: "ok", linha: { fracao_adicional_valor: 10, tolerancia_minutos: 0 } });
  });

  it("primeira hora 0: pula sem aviso", () => {
    expect(mapearTarifa({ ...SIMPLES, primeiraHora: 0 })).toEqual({ tipo: "pular" });
  });
});

describe("mapearTarifa — tabela da calculadora (req. 25, 26)", () => {
  it("usa os valores da calculadora: 60 / 60 / 70", () => {
    expect(mapearTarifa(DA_CALCULADORA)).toEqual({
      tipo: "ok",
      daCalculadora: true,
      linha: {
        fracao_inicial_minutos: 60,
        fracao_inicial_valor: 12,
        fracao_adicional_minutos: 60,
        fracao_adicional_valor: 6,
        tolerancia_minutos: 10,
        teto_diaria: 70,
      },
    });
  });

  it("frações de 15 min e adicional grátis passam como vieram", () => {
    const r = mapearTarifa({ ...DA_CALCULADORA, fracaoInicialMinutos: 15, fracaoAdicionalMinutos: 15, horaAdicional: 0 });
    expect(r).toMatchObject({
      tipo: "ok",
      linha: { fracao_inicial_minutos: 15, fracao_adicional_minutos: 15, fracao_adicional_valor: 0 },
    });
  });

  it("fração adicional de 0 min: não cria a tarifa", () => {
    expect(mapearTarifa({ ...DA_CALCULADORA, fracaoAdicionalMinutos: 0 })).toEqual({ tipo: "invalida" });
  });

  it("qualquer campo fora dos limites: não cria a tarifa", () => {
    expect(mapearTarifa({ ...DA_CALCULADORA, fracaoInicialMinutos: 1441 })).toEqual({ tipo: "invalida" });
    expect(mapearTarifa({ ...DA_CALCULADORA, tetoDiaria: -1 })).toEqual({ tipo: "invalida" });
    expect(mapearTarifa({ ...DA_CALCULADORA, toleranciaMinutos: 121 })).toEqual({ tipo: "invalida" });
    expect(mapearTarifa({ ...DA_CALCULADORA, horaAdicional: 10000 })).toEqual({ tipo: "invalida" });
    expect(mapearTarifa({ ...DA_CALCULADORA, primeiraHora: 0 })).toEqual({ tipo: "invalida" });
  });

  it("só parte dos campos novos: não mistura com o padrão", () => {
    expect(mapearTarifa({ ...SIMPLES, tetoDiaria: 70 })).toEqual({ tipo: "invalida" });
  });

  it("número em texto (cliente adulterado): não cria a tarifa", () => {
    const t = { ...DA_CALCULADORA, tetoDiaria: "70" } as unknown as typeof DA_CALCULADORA;
    expect(mapearTarifa(t)).toEqual({ tipo: "invalida" });
  });
});
