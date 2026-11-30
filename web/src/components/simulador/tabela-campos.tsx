"use client";

import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { Valores } from "@/lib/simulador/constantes";
import { duracao } from "@/lib/simulador/limites";
import { CampoNumero, ligar, type Ligacao } from "./campo";

/** "Sua tabela de preços": o que está escrito na placa do pátio (spec req. 1). */
export function TabelaCampos({ l, valores, aviso }: { l: Ligacao; valores: Valores; aviso?: ReactNode }) {
  const hora = valores.fiMin === 60;
  const adicionalHora = valores.faMin === 60;
  const tetoAbaixo = valores.teto > 0 && valores.teto < valores.fiVal;

  return (
    <div className="painel">
      <h2>Sua tabela de preços</h2>
      <p className="ajuda-bloco">O que está escrito na placa do seu pátio.</p>
      {aviso}
      <div className="campos-2">
        <CampoNumero {...ligar(l, "tol")} rotulo="Tolerância" sufixo="min" inteiro dica="Grátis para quem desiste." />
        <CampoNumero
          {...ligar(l, "fiVal")}
          rotulo={hora ? "Primeira hora" : `Primeiros ${duracao(valores.fiMin)}`}
          prefixo="R$"
          dica="Cobrada ao passar da tolerância."
        />
        <CampoNumero
          {...ligar(l, "faVal")}
          rotulo={adicionalHora ? "Cada hora a mais" : `Cada ${duracao(valores.faMin)} a mais`}
          prefixo="R$"
          dica={adicionalHora ? "Somada a cada hora começada." : "Somada a cada fração começada."}
        />
        <CampoNumero {...ligar(l, "teto")} rotulo="Diária máxima" prefixo="R$" dica="Teto do dia. 0 = sem teto." />
      </div>

      <details className="fracoes" open={!hora || !adicionalHora || undefined}>
        <summary>
          <ChevronRight size={16} aria-hidden />
          Cobra por fração menor que uma hora?
        </summary>
        <div className="campos-2">
          <CampoNumero {...ligar(l, "fiMin")} rotulo="Primeira fração" sufixo="min" inteiro />
          <CampoNumero {...ligar(l, "faMin")} rotulo="Fração adicional" sufixo="min" inteiro />
        </div>
      </details>

      {tetoAbaixo ? (
        <p className="aviso-n" role="status">
          A diária máxima está abaixo do preço da primeira fração, então todo cliente paga a diária. Confira se é isso mesmo.
        </p>
      ) : null}
    </div>
  );
}
