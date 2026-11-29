import { describe, expect, it } from "vitest";
import { EXEMPLO, FAIXAS } from "./constantes";
import { calcularMes, equilibrio, movimentoDe, precoPorTempo, tabelaDe, ticketPorFaixas } from "./calculo";

const tabela = tabelaDe(EXEMPLO);
const pctsPadrao = [EXEMPLO.f0, EXEMPLO.f1, EXEMPLO.f2, EXEMPLO.f3];

describe("precoPorTempo (motor do app)", () => {
  it("cobra a tabela do exemplo como o motor", () => {
    expect(precoPorTempo(tabela, 5)).toEqual({ valor: 0, motivo: "tolerancia" });
    expect(precoPorTempo(tabela, 10)).toEqual({ valor: 0, motivo: "tolerancia" });
    expect(precoPorTempo(tabela, 15).valor).toBe(12);
    expect(precoPorTempo(tabela, 60).valor).toBe(12);
    expect(precoPorTempo(tabela, 80).valor).toBe(18);
    expect(precoPorTempo(tabela, 270).valor).toBe(36);
    expect(precoPorTempo(tabela, 600).valor).toBe(66);
    expect(precoPorTempo(tabela, 720)).toEqual({ valor: 70, motivo: "tetoDiaria" });
  });

  it("teto abaixo da 1ª fração cobra o teto já na 1ª fração", () => {
    expect(precoPorTempo({ ...tabela, teto: 8 }, 30)).toEqual({ valor: 8, motivo: "tetoDiaria" });
  });

  it("tolerância maior que a faixa deixa a faixa grátis", () => {
    expect(precoPorTempo({ ...tabela, tol: 60 }, 45).valor).toBe(0);
  });

  it("frações de 15 min", () => {
    const t = { ...tabela, fiMin: 15, fiVal: 4, faMin: 15, faVal: 3, teto: 0 };
    expect(precoPorTempo(t, 15).valor).toBe(4);
    expect(precoPorTempo(t, 16).valor).toBe(7);
    expect(precoPorTempo(t, 60).valor).toBe(13);
  });
});

describe("ticketPorFaixas", () => {
  it("faixas padrão dão R$ 12 / 18 / 36 / 66 e ticket R$ 23,40", () => {
    const r = ticketPorFaixas(tabela, pctsPadrao);
    expect(r.precos).toEqual([12, 18, 36, 66]);
    expect(r).toMatchObject({ ok: true, ticket: 23.4 });
  });

  it("soma diferente de 100 é inválida e informa a diferença", () => {
    expect(ticketPorFaixas(tabela, [30, 40, 15, 5])).toMatchObject({ ok: false, diferenca: -10 });
    expect(ticketPorFaixas(tabela, [40, 40, 20, 10])).toMatchObject({ ok: false, diferenca: 10 });
  });

  it("usa as durações declaradas em FAIXAS", () => {
    expect(FAIXAS.map((f) => f.minutos)).toEqual([45, 120, 270, 600]);
  });
});

describe("calcularMes", () => {
  it("post 'quanto fatura': 60 vagas, giro 1,8, ticket R$ 15, 26 dias = R$ 42.120", () => {
    const m = movimentoDe({ ...EXEMPLO, giro: 1.8, pct: 0 });
    expect(calcularMes(m, 15).rotativo).toBe(42120);
  });

  it("20 mensalistas a R$ 250: R$ 5.000 + R$ 28.080 = R$ 33.080", () => {
    const m = movimentoDe({ ...EXEMPLO, giro: 1.8, pct: 0, mens: 20, mensalidade: 250 });
    const r = calcularMes(m, 15);
    expect(r).toMatchObject({ vagasRotativas: 40, mensalistas: 5000, rotativo: 28080, faturamento: 33080 });
  });

  it("exemplo D9: R$ 36.504,00 − R$ 3.650,40 − R$ 18.000 = R$ 14.853,60", () => {
    const r = calcularMes(movimentoDe(EXEMPLO), 23.4);
    expect(r).toEqual({
      vagasRotativas: 60,
      rotativo: 36504,
      mensalistas: 0,
      faturamento: 36504,
      descontos: 3650.4,
      resultado: 14853.6,
    });
  });

  it("resultado negativo quando os custos passam do faturamento", () => {
    expect(calcularMes(movimentoDe({ ...EXEMPLO, custos: 50000 }), 23.4).resultado).toBe(-17146.4);
  });

  it("mensalistas = vagas deixa o rotativo em 0", () => {
    const r = calcularMes(movimentoDe({ ...EXEMPLO, vagas: 20, mens: 20 }), 23.4);
    expect(r.vagasRotativas).toBe(0);
    expect(r.rotativo).toBe(0);
  });
});

describe("equilibrio", () => {
  it("exemplo D9: giro 0,5479… exibido 0,6 e 33 atendimentos por dia", () => {
    const e = equilibrio(movimentoDe(EXEMPLO), 23.4);
    expect(e.tipo).toBe("giro");
    if (e.tipo !== "giro") return;
    expect(e.giro).toBeCloseTo(0.5479, 4);
    expect(e.giroExibido).toBe(0.6);
    expect(e.atendimentos).toBe(33);
  });

  it("post 'quanto fatura': 0,769… exibido 0,8 (para cima, nunca para baixo)", () => {
    const e = equilibrio(movimentoDe({ ...EXEMPLO, pct: 0 }), 15);
    expect(e).toMatchObject({ tipo: "giro", giroExibido: 0.8, atendimentos: 47 });
  });

  it("valor exato não sobe uma casa por erro de ponto flutuante", () => {
    // 15.600 ÷ (60 × 10 × 26) = 1,0 exato
    const e = equilibrio(movimentoDe({ ...EXEMPLO, custos: 15600, pct: 0 }), 10);
    expect(e).toMatchObject({ tipo: "giro", giroExibido: 1, atendimentos: 60 });
  });

  it("mensalistas que já cobrem os custos", () => {
    const m = movimentoDe({ ...EXEMPLO, mens: 60, mensalidade: 500, custos: 18000, pct: 10 });
    expect(equilibrio(m, 23.4)).toEqual({ tipo: "mensalistasCobrem" });
  });

  it("rotativo que não fecha: vagas rotativas, ticket ou dias zerados, ou % = 100", () => {
    expect(equilibrio(movimentoDe({ ...EXEMPLO, vagas: 0 }), 23.4)).toEqual({ tipo: "naoFecha" });
    expect(equilibrio(movimentoDe(EXEMPLO), 0)).toEqual({ tipo: "naoFecha" });
    expect(equilibrio(movimentoDe({ ...EXEMPLO, dias: 0 }), 23.4)).toEqual({ tipo: "naoFecha" });
    expect(equilibrio(movimentoDe({ ...EXEMPLO, pct: 100 }), 23.4)).toEqual({ tipo: "naoFecha" });
  });
});
