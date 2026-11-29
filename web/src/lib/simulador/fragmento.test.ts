import { describe, expect, it } from "vitest";
import { EXEMPLO } from "./constantes";
import { codificar, decodificar } from "./fragmento";

describe("fragmento do link compartilhável", () => {
  it("ida e volta devolve os mesmos valores e o modo", () => {
    const valores = { ...EXEMPLO, giro: 1.8, fiVal: 12.5, custos: 18000.5, pct: 7.5 };
    const hash = codificar({ valores, modoTicket: true });
    expect(hash.startsWith("v=1&")).toBe(true);
    expect(decodificar("#" + hash)).toEqual({ valores, modoTicket: true, veioDoLink: true });
    expect(decodificar(hash).valores).toEqual(valores);
  });

  it("sem fragmento: exemplo e não veio do link", () => {
    expect(decodificar("")).toEqual({ valores: EXEMPLO, modoTicket: false, veioDoLink: false });
    expect(decodificar("#")).toEqual({ valores: EXEMPLO, modoTicket: false, veioDoLink: false });
  });

  it("campo inválido volta ao padrão, os outros ficam", () => {
    const r = decodificar("#v=1&vagas=-3&giro=abc&faMin=0&custos=25000&tol=10.5");
    expect(r.veioDoLink).toBe(true);
    expect(r.valores.vagas).toBe(EXEMPLO.vagas);
    expect(r.valores.giro).toBe(EXEMPLO.giro);
    expect(r.valores.faMin).toBe(EXEMPLO.faMin);
    expect(r.valores.tol).toBe(EXEMPLO.tol);
    expect(r.valores.custos).toBe(25000);
  });

  it("mensalistas acima das vagas no link volta ao padrão", () => {
    const r = decodificar("#v=1&vagas=10&mens=30");
    expect(r.valores.vagas).toBe(10);
    expect(r.valores.mens).toBe(EXEMPLO.mens);
  });

  it("versão desconhecida ou fragmento estranho: tudo padrão", () => {
    expect(decodificar("#v=9&vagas=10")).toEqual({ valores: EXEMPLO, modoTicket: false, veioDoLink: false });
    expect(decodificar("#faixas")).toEqual({ valores: EXEMPLO, modoTicket: false, veioDoLink: false });
  });

  it("ignora chaves desconhecidas", () => {
    const r = decodificar("#v=1&__proto__=1&constructor=2&vagas=80");
    expect(r.valores.vagas).toBe(80);
    expect(Object.keys(r.valores).sort()).toEqual(Object.keys(EXEMPLO).sort());
  });
});
