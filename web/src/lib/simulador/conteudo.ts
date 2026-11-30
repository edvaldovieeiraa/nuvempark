/**
 * Texto indexável do simulador. FONTE ÚNICA do FAQ visível (`<details>`) e do
 * JSON-LD `FAQPage` — os dois têm de ser idênticos (SEO.md §4.8).
 *
 * Regras (SEO.md §4.1 e §4.4; spec, revisões 3 e 4):
 * - só afirma o que o sistema faz hoje;
 * - o exemplo é "exemplo aritmético", nunca média de mercado;
 * - preço por horário NÃO é citado (está atrás de REGRAS_HORARIO_LIBERADO);
 * - na Fase 1 o FAQ não promete levar a tabela para o teste grátis.
 */
import type { BlogFaqItem } from "@/lib/blog";
import { EXEMPLO, FAIXAS } from "./constantes";
import {
  calcularMes,
  equilibrio,
  movimentoDe,
  tabelaDe,
  ticketPorFaixas,
} from "./calculo";
import { brl, numBR } from "./limites";

export const TITULO_SIMULADOR = "Simulador de faturamento de estacionamento";
export const TITULO_SEO =
  "Simulador de faturamento de estacionamento: calculadora de tarifa e lucro";
export const DESCRICAO_SEO =
  "Calcule grátis a tarifa, o ticket médio, o faturamento e o lucro do seu estacionamento. Monte sua tabela de preços e veja quanto o pátio fatura por mês e quando empata.";

/** Os dois cenários da 1ª resposta, calculados (os mesmos do post "quanto fatura"). */
function cenariosDoPost() {
  const base = { ...EXEMPLO, pct: 0 };
  const g1 = calcularMes(movimentoDe({ ...base, giro: 1 }), EXEMPLO.ticketManual).rotativo;
  const g18 = calcularMes(movimentoDe({ ...base, giro: 1.8 }), EXEMPLO.ticketManual).rotativo;
  return { ticket: `R$ ${numBR(EXEMPLO.ticketManual)}`, g1: `R$ ${numBR(g1)}`, g18: `R$ ${numBR(g18)}` };
}

/**
 * FAQ do simulador. O prazo do teste entra por parâmetro (`TRIAL_DIAS`, de
 * `lib/criar-conta.ts`, passado pela página): este módulo não importa
 * `criar-conta` porque ele é só de servidor e quebraria o vitest.
 */
export function faqSimulador(diasDeTeste: number): BlogFaqItem[] {
  const c = cenariosDoPost();
  return [
    {
      pergunta: "Quanto fatura um estacionamento?",
      resposta: `Depende de três números: vagas, giro e ticket médio. O rotativo fatura vagas × giro × ticket × dias abertos, e os mensalistas somam quantidade × mensalidade. Um pátio de 60 vagas com ticket de ${c.ticket} e 26 dias abertos fatura ${c.g1} com giro 1,0 e ${c.g18} com giro 1,8. Por isso não existe um valor único: o simulador faz a conta com os seus números.`,
    },
    {
      pergunta: "Como calcular o ticket médio do estacionamento?",
      resposta:
        "Quem já opera divide o faturamento do rotativo pelo número de atendimentos do período. Quem ainda não tem esse número pode estimar como o simulador faz: vê quanto cada faixa de permanência paga pela tabela e quantos clientes ficam em cada faixa.",
    },
    {
      pergunta: "O que é giro?",
      resposta:
        "É quantos clientes diferentes cada vaga atende por dia. Uma vaga que recebe um carro de manhã e outro à tarde girou 2 vezes. Perto de hospital, fórum ou comércio o giro costuma ser alto; em zona residencial, baixo.",
    },
    {
      pergunta: "Os números do exemplo são a média do mercado?",
      resposta:
        "Não. São um exemplo aritmético para mostrar como a conta funciona. Troque cada campo pelos números do seu pátio.",
    },
    {
      pergunta:
        "O preço de cada permanência é o mesmo que o NuvemPark cobraria?",
      resposta:
        "Sim, para uma tabela com tolerância, primeira fração, fração adicional e diária máxima: o simulador usa a mesma regra de cálculo que o app aplica na saída do carro. O pernoite também existe no sistema, mas fica fora do simulador.",
    },
    {
      pergunta: "Preciso me cadastrar para usar o simulador?",
      resposta: `Não. O resultado aparece na hora, sem e-mail. Se quiser testar o sistema, o teste grátis de ${diasDeTeste} dias não pede cartão de crédito, e o botão "Testar grátis com esta tabela" leva a tabela de preços que você montou aqui para o primeiro acesso.`,
    },
  ];
}

/** Fórmulas com os números do exemplo, calculadas (não digitadas). */
export function formulasDoExemplo() {
  const tabela = tabelaDe(EXEMPLO);
  const pcts = FAIXAS.map((f) => EXEMPLO[f.id]);
  const t = ticketPorFaixas(tabela, pcts);
  if (!t.ok)
    throw new Error("simulador: exemplo com faixas que não somam 100%");
  const m = movimentoDe(EXEMPLO);
  const mes = calcularMes(m, t.ticket);
  const eq = equilibrio(m, t.ticket);
  if (eq.tipo !== "giro")
    throw new Error("simulador: exemplo sem ponto de equilíbrio");
  const liquido = 1 - m.pct / 100;
  return {
    ticket: `${t.precos.map((p, i) => `${numBR(pcts[i] / 100, 2)} × ${numBR(p)}`).join(" + ")} = ${brl(t.ticket)}`,
    faturamento: `${m.vagas} × ${numBR(m.giro, 1)} × ${numBR(t.ticket, 2)} × ${m.dias} = ${brl(mes.rotativo)}`,
    empate: `${numBR(m.custos)} ÷ (${m.vagas} × ${numBR(t.ticket, 2)} × ${m.dias} × ${numBR(liquido, 2)}) = ${numBR(eq.giro, 2)} → ${numBR(eq.giroExibido, 1)}`,
  };
}

export const LEITURAS = [
  {
    slug: "quanto-fatura-um-estacionamento",
    titulo: "Quanto fatura um estacionamento? Aprenda a calcular",
    resumo: "Vagas, giro e ticket médio, com simulações passo a passo.",
  },
  {
    slug: "como-calcular-tarifa-de-estacionamento",
    titulo: "Como calcular a tarifa de estacionamento passo a passo",
    resumo: "Piso de custo, teto da rua e a estrutura da tabela.",
  },
  {
    slug: "como-montar-a-tabela-de-precos-do-estacionamento",
    titulo: "Como montar a tabela de preços sem copiar a do vizinho",
    resumo: "Primeira hora, fração, diária e pernoite.",
  },
] as const;
