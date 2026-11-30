import { Plus } from "lucide-react";
import Link from "next/link";
import type { BlogFaqItem } from "@/lib/blog";
import { LEITURAS, formulasDoExemplo } from "@/lib/simulador/conteudo";

/**
 * Conteúdo estático do simulador (componente de servidor): como a conta é
 * feita, FAQ em `<details>` nativo (a resposta está no HTML — AGENTS.md) e as
 * leituras do blog. Vai como `children` do simulador, depois do mês.
 */
export function ConteudoEstatico({ faq }: { faq: BlogFaqItem[] }) {
  const f = formulasDoExemplo();
  return (
    <>
      <section className="secao" aria-labelledby="sim-t-conta">
        <div className="wrap">
          <h2 id="sim-t-conta">Como a conta é feita</h2>
          <p className="lead">
            As mesmas contas dos guias do blog. Os valores que vêm preenchidos são um exemplo aritmético, não uma média de mercado.
          </p>
          <div className="explica">
            <div>
              <h3>Preço de cada permanência</h3>
              <p>
                Até a tolerância, o cliente não paga. Passou dela, paga a primeira fração; a cada fração adicional começada, soma
                o valor adicional. Se a soma passar da diária máxima, cobra a diária.
              </p>
            </div>
            <div>
              <h3>Ticket médio</h3>
              <p>Cada faixa é cobrada pelo tempo indicado nela, e o ticket é a média ponderada pelos percentuais.</p>
              <code className="formula">{f.ticket}</code>
            </div>
            <div>
              <h3>Faturamento do mês</h3>
              <p>
                O rotativo é vagas × giro × ticket × dias. Os mensalistas entram à parte: quantidade × mensalidade.{" "}
                <Link href="/blog/quanto-fatura-um-estacionamento">Veja o guia de quanto fatura um estacionamento</Link>.
              </p>
              <code className="formula">{f.faturamento}</code>
            </div>
            <div>
              <h3>Ponto de equilíbrio</h3>
              <p>
                O giro mínimo para o rotativo, somado aos mensalistas, pagar os custos fixos depois dos impostos, taxas e perdas.
                Arredondado para cima.{" "}
                <Link href="/blog/como-calcular-tarifa-de-estacionamento">Como calcular a tarifa</Link>.
              </p>
              <code className="formula">{f.empate}</code>
            </div>
          </div>
        </div>
      </section>

      <section className="secao faq" aria-labelledby="sim-t-faq">
        <div className="wrap wrap-texto">
          <h2 id="sim-t-faq">Perguntas frequentes</h2>
          <div style={{ marginTop: 16 }}>
            {faq.map((item) => (
              <details key={item.pergunta}>
                <summary>
                  {item.pergunta}
                  <Plus size={20} aria-hidden />
                </summary>
                <p>{item.resposta}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="secao" aria-labelledby="sim-t-ler">
        <div className="wrap">
          <h2 id="sim-t-ler" style={{ fontSize: "clamp(1.375rem,2.4vw,1.75rem)" }}>
            Para ir mais fundo
          </h2>
          <div className="leituras">
            {LEITURAS.map((l) => (
              <Link key={l.slug} href={`/blog/${l.slug}`}>
                <b>{l.titulo}</b>
                <span>{l.resumo}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
