import { describe, expect, it } from "vitest";
import { EXEMPLO } from "./constantes";
import { resultadoBloqueado, ticketVigente } from "./estado";

describe("ticketVigente", () => {
  it("pelas faixas: R$ 23,40 no exemplo", () => {
    expect(ticketVigente(EXEMPLO, false, {})).toMatchObject({ ticket: 23.4 });
  });

  it("faixas que não somam 100 não têm ticket", () => {
    expect(ticketVigente({ ...EXEMPLO, f0: 30 }, false, {}).ticket).toBeNull();
  });

  it("ticket digitado vale só no modo ticket e só sem erro no campo", () => {
    expect(ticketVigente(EXEMPLO, true, {}).ticket).toBe(15);
    expect(ticketVigente(EXEMPLO, true, { ticketManual: "Digite um número." }).ticket).toBeNull();
  });
});

describe("resultadoBloqueado", () => {
  it("nenhum erro: resultado vale", () => {
    expect(resultadoBloqueado({}, false)).toBe(false);
  });

  it("erro em campo da tabela, das faixas ou do movimento bloqueia", () => {
    expect(resultadoBloqueado({ fiVal: "Digite um número." }, false)).toBe(true);
    expect(resultadoBloqueado({ f2: "O máximo é 100." }, false)).toBe(true);
    expect(resultadoBloqueado({ mens: "Mais mensalistas do que vagas no pátio." }, false)).toBe(true);
  });

  it("no modo ticket, erro nas faixas não bloqueia, mas no ticket digitado sim", () => {
    expect(resultadoBloqueado({ f2: "O máximo é 100." }, true)).toBe(false);
    expect(resultadoBloqueado({ ticketManual: "Digite um número." }, true)).toBe(true);
    expect(resultadoBloqueado({ ticketManual: "Digite um número." }, false)).toBe(false);
  });
});
