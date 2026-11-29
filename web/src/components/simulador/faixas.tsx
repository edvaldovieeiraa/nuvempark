"use client";

import { FAIXAS, type Valores } from "@/lib/simulador/constantes";
import { brl } from "@/lib/simulador/limites";
import { CampoNumero, CampoPasso, ligar, type Ligacao } from "./campo";

type Props = {
  l: Ligacao;
  valores: Valores;
  /** Preço de cada faixa pelo motor, na ordem de FAIXAS. */
  precos: number[];
  /** Soma das faixas − 100 (0 = fecha). */
  diferenca: number;
  ticket: number;
  desatualizado: boolean;
  modoTicket: boolean;
  aoTrocarModo: () => void;
};

function textoSoma(diferenca: number) {
  if (diferenca === 0) return "Soma: 100%";
  if (diferenca < 0) return `Faltam ${-diferenca}% para fechar 100%.`;
  return `Passou ${diferenca}% de 100%. Tire de alguma faixa.`;
}

/** "Quanto tempo seus clientes ficam" → ticket médio (spec req. 4–7). */
export function Faixas(p: Props) {
  const pcts = FAIXAS.map((f) => p.valores[f.id]);
  const soma = pcts.reduce((a, b) => a + b, 0);

  return (
    <div className="painel faixas" id="sim-faixas">
      <div className="cab-faixas">
        <div>
          <h2>Quanto tempo seus clientes ficam</h2>
          <p>De cada 100 carros, quantos ficam em cada faixa. A escada cobra cada faixa pelo tempo indicado, e a média dá o ticket.</p>
        </div>
        <div className="ticket" aria-live="polite">
          <div className="t">Ticket médio</div>
          <div className="v num">{brl(p.ticket)}</div>
          {p.desatualizado ? <span className="desat-n">Último valor válido</span> : null}
        </div>
      </div>

      <div hidden={p.modoTicket}>
        <div className="barra" aria-hidden>
          {FAIXAS.map((f, i) => (
            <span key={f.id} style={{ width: `${Math.min(pcts[i], 100)}%`, background: f.cor }} />
          ))}
          {soma < 100 ? <span className="falta" style={{ width: `${100 - soma}%` }} /> : null}
        </div>
        <p className={`soma${p.diferenca === 0 ? "" : " ruim"}`} aria-live="polite">
          {textoSoma(p.diferenca)}
        </p>
        <div className="lista-faixas">
          {FAIXAS.map((f, i) => (
            <div className="fx" key={f.id}>
              <div className="nome">
                <i style={{ background: f.cor }} aria-hidden />
                {f.nome}
              </div>
              <div className="preco">
                Cobrado como {f.rotulo}: <b>{brl(p.precos[i])}</b>
              </div>
              <CampoPasso
                {...ligar(p.l, f.id)}
                rotulo={`% de clientes: ${f.nome}`}
                rotuloOculto
                sufixo="%"
                inteiro
                passo={5}
                aoPassar={p.l.aoPassar}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="ja-sei">
        <button type="button" className="troca" aria-expanded={p.modoTicket} onClick={p.aoTrocarModo}>
          {p.modoTicket ? "Calcular o ticket pelas faixas" : "Já sei meu ticket médio"}
        </button>
        {p.modoTicket ? (
          <div className="ticket-digitado">
            <CampoNumero {...ligar(p.l, "ticketManual")} rotulo="Meu ticket médio" prefixo="R$" />
            <p className="nota-n">Com o ticket digitado, a tabela acima continua aqui para consulta, mas não entra na conta do mês.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
