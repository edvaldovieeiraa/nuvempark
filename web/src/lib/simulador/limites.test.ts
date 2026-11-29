import { describe, expect, it } from "vitest";
import { EXEMPLO } from "./constantes";
import { brl, duracao, errosCruzados, formatarCampo, lerNumeroBR, validarCampo } from "./limites";

describe("lerNumeroBR", () => {
  it("aceita vírgula e ponto como decimal", () => {
    expect(lerNumeroBR("12,50")).toBe(12.5);
    expect(lerNumeroBR("12.50")).toBe(12.5);
    expect(lerNumeroBR("6")).toBe(6);
    expect(lerNumeroBR(" 1,8 ")).toBe(1.8);
  });

  it("lê ponto seguido de grupos de 3 dígitos como milhar", () => {
    expect(lerNumeroBR("18.000")).toBe(18000);
    expect(lerNumeroBR("1.234.567")).toBe(1234567);
    expect(lerNumeroBR("18.000,00")).toBe(18000);
    expect(lerNumeroBR("R$ 18.000,50")).toBe(18000.5);
  });

  it("devolve null para vazio e texto", () => {
    expect(lerNumeroBR("")).toBeNull();
    expect(lerNumeroBR("   ")).toBeNull();
    expect(lerNumeroBR("abc")).toBeNull();
    expect(lerNumeroBR("12,5,0")).toBeNull();
    expect(lerNumeroBR("1e3")).toBeNull();
  });

  it("lê negativo (para o validador recusar com mensagem própria)", () => {
    expect(lerNumeroBR("-5")).toBe(-5);
  });
});

describe("validarCampo", () => {
  it("aceita o exemplo inteiro", () => {
    for (const [campo, valor] of Object.entries(EXEMPLO)) {
      const r = validarCampo(campo as keyof typeof EXEMPLO, String(valor));
      expect(r, campo).toEqual({ ok: true, valor });
    }
  });

  it("recusa fração de 0 min e acima de 1440", () => {
    expect(validarCampo("faMin", "0").ok).toBe(false);
    expect(validarCampo("fiMin", "1441").ok).toBe(false);
    expect(validarCampo("faMin", "1440")).toEqual({ ok: true, valor: 1440 });
  });

  it("recusa negativo, texto e não inteiro onde o campo é inteiro", () => {
    expect(validarCampo("fiVal", "-1")).toEqual({ ok: false, erro: "O mínimo é 0." });
    expect(validarCampo("vagas", "abc")).toEqual({ ok: false, erro: "Digite um número." });
    expect(validarCampo("vagas", "10,5")).toEqual({ ok: false, erro: "Use um número inteiro." });
    expect(validarCampo("tol", "121").ok).toBe(false);
  });

  it("limita valores em reais a 9.999,99 e custos a 9.999.999,99", () => {
    expect(validarCampo("fiVal", "10000")).toEqual({ ok: false, erro: "O máximo é 9.999,99." });
    expect(validarCampo("custos", "9.999.999,99").ok).toBe(true);
    expect(validarCampo("custos", "10.000.000").ok).toBe(false);
  });

  it("recusa mais de 2 casas em reais e mais de 1 casa no giro e no %", () => {
    expect(validarCampo("fiVal", "12,345").ok).toBe(false);
    expect(validarCampo("giro", "1,85").ok).toBe(false);
    expect(validarCampo("pct", "10,5")).toEqual({ ok: true, valor: 10.5 });
  });
});

describe("errosCruzados", () => {
  it("mensalistas iguais às vagas é válido; uma a mais é erro", () => {
    expect(errosCruzados({ ...EXEMPLO, vagas: 20, mens: 20 })).toEqual({});
    expect(errosCruzados({ ...EXEMPLO, vagas: 20, mens: 21 })).toEqual({
      mens: "Mais mensalistas do que vagas no pátio.",
    });
  });
});

describe("duracao", () => {
  it("escreve minutos como o dono de pátio fala", () => {
    expect(duracao(45)).toBe("45 min");
    expect(duracao(60)).toBe("1 h");
    expect(duracao(120)).toBe("2 h");
    expect(duracao(270)).toBe("4h30");
    expect(duracao(185)).toBe("3h05");
  });
});

describe("formatação", () => {
  it("brl usa o formato brasileiro (com o espaço do Intl)", () => {
    expect(brl(36504)).toBe("R$ 36.504,00");
    expect(brl(23.4)).toBe("R$ 23,40");
  });

  it("formatarCampo reescreve conforme o tipo do campo", () => {
    expect(formatarCampo("fiVal", 6)).toBe("6,00");
    expect(formatarCampo("custos", 18000)).toBe("18.000,00");
    expect(formatarCampo("giro", 1)).toBe("1,0");
    expect(formatarCampo("pct", 10)).toBe("10");
    expect(formatarCampo("pct", 10.5)).toBe("10,5");
    expect(formatarCampo("vagas", 60)).toBe("60");
  });
});
