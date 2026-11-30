import { describe, expect, it } from "vitest";
import { EXEMPLO } from "./constantes";
import { calcularMes, movimentoDe } from "./calculo";
import { faqSimulador, formulasDoExemplo } from "./conteudo";
import { numBR } from "./limites";

const FAQ = faqSimulador(15);
const textos = FAQ.map((f) => `${f.pergunta} ${f.resposta}`);

describe("FAQ do simulador (fonte do <details> e do JSON-LD)", () => {
  it("o prazo do teste vem do parâmetro, não de texto fixo", () => {
    expect(faqSimulador(15).at(-1)!.resposta).toContain("15 dias");
    expect(faqSimulador(30).at(-1)!.resposta).toContain("30 dias");
    expect(faqSimulador(30).at(-1)!.resposta).not.toContain("15 dias");
  });

  it("os números da 1ª resposta são os do cálculo (post 'quanto fatura')", () => {
    const base = { ...EXEMPLO, pct: 0 };
    const g1 = calcularMes(movimentoDe({ ...base, giro: 1 }), 15).rotativo;
    const g18 = calcularMes(movimentoDe({ ...base, giro: 1.8 }), 15).rotativo;
    expect(FAQ[0].resposta).toContain(`R$ ${numBR(g1)}`);
    expect(FAQ[0].resposta).toContain(`R$ ${numBR(g18)}`);
    expect(FAQ[0].resposta).toContain("R$ 42.120");
  });

  it("não cita preço por horário (está atrás de chave de liberação)", () => {
    for (const t of textos) expect(t).not.toMatch(/hor[aá]rio|pico|madrugada/i);
  });

  it("Fase 2: o FAQ do cadastro diz que o botão leva a tabela (revisão 3)", () => {
    const resposta = FAQ.find((f) => f.pergunta.startsWith("Preciso me cadastrar"))!.resposta;
    expect(resposta).toContain("Testar grátis com esta tabela");
    expect(resposta).toMatch(/^Não\./);
  });

  it("chama o exemplo de exemplo, nunca de média de mercado", () => {
    const resposta = FAQ.find((f) => f.pergunta.includes("média do mercado"))!.resposta;
    expect(resposta).toMatch(/^Não\./);
    expect(resposta).toContain("exemplo aritmético");
  });
});

describe("formulasDoExemplo", () => {
  it("monta as fórmulas com os números do exemplo D9", () => {
    const f = formulasDoExemplo();
    expect(f.ticket).toContain("23,40");
    expect(f.faturamento).toContain("36.504,00");
    expect(f.empate).toMatch(/0,55 → 0,6$/);
  });
});
