import { describe, expect, it } from "vitest";
import { EXEMPLO, FAIXAS } from "./constantes";
import { tabelaDe } from "./calculo";
import { degraus, escalaY, geometria, minutoNoPonto } from "./escada";

const tabela = tabelaDe(EXEMPLO);

describe("degraus", () => {
  it("tabela do exemplo: tolerância, 1ª hora, adicionais e o teto no fim", () => {
    const d = degraus(tabela);
    expect(d[0]).toEqual({ de: 0, ate: 10, valor: 0, motivo: "tolerancia" });
    expect(d[1]).toMatchObject({ de: 10, ate: 60, valor: 12 });
    expect(d[2]).toMatchObject({ de: 60, ate: 120, valor: 18 });
    // 10 h = 12 + 9 × 6 = 66; a partir de 10h01 a soma (72) passa do teto.
    expect(d.at(-2)).toMatchObject({ de: 540, ate: 600, valor: 66 });
    expect(d.at(-1)).toEqual({ de: 600, ate: 720, valor: 70, motivo: "tetoDiaria" });
    expect(d).toHaveLength(12);
  });

  it("frações de 15 min sem teto", () => {
    const d = degraus({ ...tabela, fiMin: 15, fiVal: 4, faMin: 15, faVal: 3, teto: 0 });
    expect(d).toHaveLength(49);
    expect(d.at(-1)).toMatchObject({ ate: 720, valor: 4 + 47 * 3 });
  });

  it("sem tolerância começa pago", () => {
    expect(degraus({ ...tabela, tol: 0 })[0]).toMatchObject({ de: 0, ate: 60, valor: 12 });
  });

  it("teto abaixo da 1ª fração vira um degrau só no teto", () => {
    const d = degraus({ ...tabela, teto: 8 });
    expect(d).toEqual([
      { de: 0, ate: 10, valor: 0, motivo: "tolerancia" },
      { de: 10, ate: 720, valor: 8, motivo: "tetoDiaria" },
    ]);
  });

  it("os degraus cobrem 0 a 720 sem buraco", () => {
    const d = degraus({ ...tabela, fiMin: 25, faMin: 7 });
    expect(d[0].de).toBe(0);
    expect(d.at(-1)!.ate).toBe(720);
    for (let i = 1; i < d.length; i++) expect(d[i].de).toBe(d[i - 1].ate);
  });
});

describe("escalaY", () => {
  it("passo 'bonito' e topo acima do máximo", () => {
    expect(escalaY(70)).toEqual({ topo: 80, passo: 20, ticks: [0, 20, 40, 60, 80] });
    expect(escalaY(80).topo).toBeGreaterThan(80);
    expect(escalaY(145).passo).toBe(50);
  });

  it("tabela toda grátis ainda desenha um eixo", () => {
    expect(escalaY(0).topo).toBeGreaterThan(0);
  });
});

describe("geometria", () => {
  it("largura de desktop: 13 marcas de hora, teto, tolerância e 4 marcadores", () => {
    const g = geometria(tabela, 640);
    expect(g.altura).toBe(333);
    expect(g.ticksX.map((t) => t.horas)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(g.teto).not.toBeNull();
    expect(g.tolerancia).not.toBeNull();
    expect(g.marcadores.map((m) => m.id)).toEqual(FAIXAS.map((f) => f.id));
    expect(g.marcadores.map((m) => m.valor)).toEqual([12, 18, 36, 66]);
    const xs = g.marcadores.map((m) => m.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(g.linha.startsWith("M")).toBe(true);
    expect(g.area.endsWith("Z")).toBe(true);
  });

  it("celular: marcas a cada 2 h e altura mínima", () => {
    const g = geometria(tabela, 320);
    expect(g.ticksX.map((t) => t.horas)).toEqual([0, 2, 4, 6, 8, 10, 12]);
    expect(g.altura).toBe(240);
  });

  it("sem teto e sem tolerância não desenha as duas marcas", () => {
    const g = geometria({ ...tabela, teto: 0, tol: 0 }, 640);
    expect(g.teto).toBeNull();
    expect(g.tolerancia).toBeNull();
  });

  it("o ponto do cursor volta ao minuto de origem", () => {
    const g = geometria(tabela, 640);
    const m = g.marcadores[2];
    expect(minutoNoPonto(g, m.x)).toBe(270);
    expect(minutoNoPonto(g, -50)).toBe(1);
    expect(minutoNoPonto(g, 9999)).toBe(720);
  });

  it("o marcador fica na altura do degrau que ele representa", () => {
    const g = geometria(tabela, 640);
    const y12 = g.y(12);
    expect(g.marcadores[0].y).toBe(y12);
  });
});
