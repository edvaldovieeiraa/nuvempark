import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { JsonLd } from "@/components/jsonld";
import { ConteudoEstatico } from "@/components/simulador/conteudo-estatico";
import { Simulador } from "@/components/simulador/simulador";
import { SimuladorStyle } from "@/components/simulador/simulador-style";
import { schemaFaq, schemaMigalhas } from "@/lib/blog-seo";
import { TRIAL_DIAS } from "@/lib/criar-conta";
import { PRECO_MENSAL, schemaSimulador } from "@/lib/site-seo";
import { CAMINHO_SIMULADOR } from "@/lib/simulador/constantes";
import { DESCRICAO_SEO, TITULO_SEO, TITULO_SIMULADOR, faqSimulador } from "@/lib/simulador/conteudo";
import { urlApp, urlSite } from "@/lib/urls";

/**
 * Simulador de faturamento de estacionamento (spec .planning/specs/calculadora-estacionamento.md,
 * design .planning/designs/calculadora-estacionamento.md).
 *
 * Estática: o exemplo sai calculado no HTML (escada, tabela de preços, mês e
 * FAQ), e o navegador assume a conta depois da hidratação. O link compartilhado
 * fica no fragmento (#), que nunca chega ao servidor nem à Cloudflare.
 */
const url = urlSite(CAMINHO_SIMULADOR);

export const metadata: Metadata = {
  title: TITULO_SEO,
  description: DESCRICAO_SEO,
  alternates: { canonical: url },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "NuvemPark",
    url,
    title: TITULO_SEO,
    description: DESCRICAO_SEO,
  },
};

const MIGALHAS = [
  { nome: "Início", caminho: "/" },
  { nome: TITULO_SIMULADOR, caminho: CAMINHO_SIMULADOR },
];

export default function SimuladorFaturamentoPage() {
  // Mesma lista no <details> e no JSON-LD (SEO.md §4.8).
  const itensFaq = faqSimulador(TRIAL_DIAS);
  const faq = schemaFaq(itensFaq);
  const preco = PRECO_MENSAL.replace(".", ",");
  return (
    <>
      <SimuladorStyle />
      <Simulador
        urlCadastro={urlApp("/cadastro")}
        notaConvite={`${TRIAL_DIAS} dias grátis, sem cartão de crédito. Depois, R$ ${preco} por pátio.`}
        cabecalho={
          <>
            <nav aria-label="Você está aqui">
              <ol className="migalhas">
                <li>
                  <Link href="/">Início</Link>
                </li>
                <li aria-hidden>
                  <ChevronRight size={14} />
                </li>
                <li aria-current="page">Simulador de faturamento</li>
              </ol>
            </nav>
            <h1 id="sim-titulo">{TITULO_SIMULADOR}</h1>
            <p className="sub">
              Calcule a tarifa, o ticket médio e o lucro do mês com os números do seu pátio. A cobrança segue a mesma regra que o
              app NuvemPark usa na saída do carro.
            </p>
          </>
        }
      >
        <ConteudoEstatico faq={itensFaq} />
      </Simulador>
      <JsonLd dados={schemaSimulador(CAMINHO_SIMULADOR, TITULO_SIMULADOR, DESCRICAO_SEO)} />
      <JsonLd dados={schemaMigalhas(MIGALHAS)} />
      {faq ? <JsonLd dados={faq} /> : null}
    </>
  );
}
