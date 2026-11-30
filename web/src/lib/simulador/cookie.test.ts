import { describe, expect, it } from "vitest";
import { EXEMPLO } from "./constantes";
import {
  COOKIE_SIMULACAO,
  lerSimulacao,
  serializarSimulacao,
  simulacaoDe,
  textoCookie,
  type Simulacao,
} from "./cookie";

const DO_EXEMPLO: Simulacao = { vagas: 60, tolerancia: 10, fiMin: 60, fiValor: 12, faMin: 60, faValor: 6, teto: 70 };

/** Cookie com um campo trocado, como um visitante faria no DevTools. */
const adulterado = (troca: Record<string, unknown>) =>
  encodeURIComponent(JSON.stringify({ v: 1, ...DO_EXEMPLO, ...troca }));

describe("simulacaoDe", () => {
  it("leva só a tabela e as vagas do exemplo", () => {
    expect(simulacaoDe(EXEMPLO)).toEqual(DO_EXEMPLO);
  });

  it("primeira fração grátis não pode ser levada (revisão 7)", () => {
    expect(simulacaoDe({ ...EXEMPLO, fiVal: 0 })).toBeNull();
  });
});

describe("serializar e ler", () => {
  it("ida e volta devolve a mesma tabela", () => {
    expect(lerSimulacao(serializarSimulacao(DO_EXEMPLO))).toEqual(DO_EXEMPLO);
  });

  it("o valor do cookie não tem ; , nem espaço", () => {
    expect(serializarSimulacao(DO_EXEMPLO)).not.toMatch(/[;,\s]/);
  });

  it("sem cookie, vazio ou JSON quebrado → nada", () => {
    expect(lerSimulacao(undefined)).toBeNull();
    expect(lerSimulacao("")).toBeNull();
    expect(lerSimulacao("%7Bquebrado")).toBeNull();
    expect(lerSimulacao("%E0%A4%A")).toBeNull();
    expect(lerSimulacao(encodeURIComponent("[1,2]"))).toBeNull();
  });

  it("versão diferente de 1 → nada", () => {
    expect(lerSimulacao(adulterado({ v: 2 }))).toBeNull();
  });

  it("adulterado fora dos limites descarta a tabela inteira (edge 9)", () => {
    expect(lerSimulacao(adulterado({ fiMin: 0 }))).toBeNull();
    expect(lerSimulacao(adulterado({ faMin: 1441 }))).toBeNull();
    expect(lerSimulacao(adulterado({ faValor: -1 }))).toBeNull();
    expect(lerSimulacao(adulterado({ tolerancia: 121 }))).toBeNull();
    expect(lerSimulacao(adulterado({ teto: 10000 }))).toBeNull();
    expect(lerSimulacao(adulterado({ vagas: 1.5 }))).toBeNull();
    expect(lerSimulacao(adulterado({ fiValor: 12.345 }))).toBeNull();
  });

  it("número em texto ou campo faltando → nada", () => {
    expect(lerSimulacao(adulterado({ fiValor: "12" }))).toBeNull();
    const semTeto: Partial<Simulacao> = { ...DO_EXEMPLO };
    delete semTeto.teto;
    expect(lerSimulacao(encodeURIComponent(JSON.stringify({ v: 1, ...semTeto })))).toBeNull();
  });

  it("primeira fração grátis no cookie → nada (revisão 7)", () => {
    expect(lerSimulacao(adulterado({ fiValor: 0 }))).toBeNull();
  });

  it("chave a mais é ignorada, não copiada", () => {
    expect(lerSimulacao(adulterado({ email: "x@y.z" }))).toEqual(DO_EXEMPLO);
  });
});

describe("textoCookie", () => {
  it("grava por 7 dias no domínio pai, com Lax e Secure (req. 23)", () => {
    expect(textoCookie("abc", { dominio: ".nuvempark.com", https: true })).toBe(
      `${COOKIE_SIMULACAO}=abc; Max-Age=604800; Path=/; SameSite=Lax; Domain=.nuvempark.com; Secure`,
    );
  });

  it("em dev (http, sem domínio) fica só no host", () => {
    expect(textoCookie("abc", { https: false })).toBe(`${COOKIE_SIMULACAO}=abc; Max-Age=604800; Path=/; SameSite=Lax`);
  });

  it("apagar = mesmo domínio com Max-Age 0 (req. 27)", () => {
    expect(textoCookie(null, { dominio: ".nuvempark.com", https: true })).toBe(
      `${COOKIE_SIMULACAO}=; Max-Age=0; Path=/; SameSite=Lax; Domain=.nuvempark.com; Secure`,
    );
  });
});
