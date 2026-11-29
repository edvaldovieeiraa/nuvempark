"use client";

import { CampoNumero, CampoPasso, ligar, type Ligacao } from "./campo";

/** "Seu movimento e seus custos" (spec req. 8). Rótulos na língua do dono de pátio. */
export function Movimento({ l }: { l: Ligacao }) {
  return (
    <section className="secao claro" aria-labelledby="sim-t-mov">
      <div className="wrap">
        <h2 id="sim-t-mov">Seu movimento e seus custos</h2>
        <p className="lead">
          Use a média de um mês comum. Se ainda vai abrir o pátio, comece pelo exemplo e ajuste um número de cada vez.
        </p>
        <div className="grade-mov">
          <p className="grupo">Vagas</p>
          <CampoNumero {...ligar(l, "vagas")} rotulo="Vagas no pátio" inteiro dica="Quantos carros cabem ao mesmo tempo." />
          <CampoNumero {...ligar(l, "mens")} rotulo="Vagas de mensalistas" inteiro dica="Saem do rotativo." />
          <CampoNumero {...ligar(l, "mensalidade")} rotulo="Mensalidade" prefixo="R$" dica="Valor por mensalista." />

          <p className="grupo">Movimento do rotativo</p>
          <CampoPasso
            {...ligar(l, "giro")}
            rotulo="Giro"
            passo={0.1}
            aoPassar={l.aoPassar}
            dica="Carros por vaga por dia. 1,0 = cada vaga atende um carro por dia."
          />
          <CampoNumero {...ligar(l, "dias")} rotulo="Dias abertos no mês" inteiro dica="Ex.: 26 se fecha aos domingos." />

          <p className="grupo">Custos</p>
          <CampoNumero
            {...ligar(l, "custos")}
            rotulo="Custos fixos do mês"
            prefixo="R$"
            dica="Aluguel, folha com encargos, energia, seguro, sistema."
          />
          <CampoNumero
            {...ligar(l, "pct")}
            rotulo="Impostos, taxas e perdas"
            sufixo="%"
            dica="Sobre o faturamento: imposto, taxa de cartão, diferença de caixa."
          />
        </div>
      </div>
    </section>
  );
}
