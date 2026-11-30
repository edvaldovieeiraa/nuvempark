"use client";

import { ArrowRight, Link2 } from "lucide-react";
import { useRef, useState } from "react";
import type { Equilibrio, Mes as DadosMes } from "@/lib/simulador/calculo";
import { brl, numBR } from "@/lib/simulador/limites";

type Props = {
  mes: DadosMes;
  equilibrio: Equilibrio;
  custos: number;
  pct: number;
  desatualizado: boolean;
  urlCadastro: string;
  /** "15 dias grátis, sem cartão de crédito. Depois, R$ 79,90 por pátio." — montado no servidor. */
  notaConvite: string;
  /** Grava o fragmento na barra de endereço e devolve a URL completa. */
  linkDaSimulacao: () => string;
};

function FraseEmpate({ e }: { e: Equilibrio }) {
  if (e.tipo === "mensalistasCobrem") return <>Os mensalistas já cobrem os custos fixos. Todo o rotativo é sobra.</>;
  if (e.tipo === "naoFecha") {
    return <>Com estes números o rotativo não fecha a conta: confira vagas rotativas, ticket, dias e o percentual de perdas.</>;
  }
  return (
    <>
      Empata a partir de giro <b>{numBR(e.giroExibido, 1)}</b>, ou <b>{numBR(e.atendimentos)}</b> carros por dia no rotativo.
    </>
  );
}

/** "O seu mês": fita da conta, resultado, empate e as duas ações (spec req. 10–13, 20, 22). */
export function Mes(p: Props) {
  const [copiado, setCopiado] = useState(false);
  const [nota, setNota] = useState<{ texto: string; ok: boolean } | null>(null);
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  const negativo = p.mes.resultado < 0;

  async function copiar() {
    const url = p.linkDaSimulacao();
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setNota({ texto: "Quem abrir o link vê esta mesma simulação.", ok: true });
      if (relogio.current) clearTimeout(relogio.current);
      relogio.current = setTimeout(() => setCopiado(false), 2000);
    } catch {
      // Navegador sem permissão de área de transferência: mostra o link para copiar à mão.
      setNota({ texto: url, ok: false });
    }
  }

  return (
    <section className="secao mes" id="sim-mes" aria-labelledby="sim-t-mes">
      <div className="wrap">
        <h2 id="sim-t-mes">O seu mês</h2>
        <div className="fita" aria-live="polite">
          <span className="op vazio" aria-hidden />
          <div className="termo">
            <span className="r">Rotativo</span>
            <span className="v num">{brl(p.mes.rotativo)}</span>
          </div>
          <span className="op" aria-hidden>+</span>
          <div className="termo">
            <span className="r">Mensalistas</span>
            <span className="v num">{brl(p.mes.mensalistas)}</span>
          </div>
          <span className="op" aria-hidden>=</span>
          <div className="termo fat">
            <span className="r">Faturamento</span>
            <span className="v num">{brl(p.mes.faturamento)}</span>
          </div>
          <span className="op" aria-hidden>−</span>
          <div className="termo">
            <span className="r">Impostos, taxas e perdas ({numBR(p.pct, p.pct % 1 ? 1 : 0)}%)</span>
            <span className="v num">{brl(p.mes.descontos)}</span>
          </div>
          <span className="op" aria-hidden>−</span>
          <div className="termo">
            <span className="r">Custos fixos</span>
            <span className="v num">{brl(p.custos)}</span>
          </div>
        </div>

        <div className="resultado-linha">
          <div>
            <div className={`resultado${negativo ? " neg" : ""}`}>
              <div className="r">
                {negativo ? "Falta no mês" : "Sobra no mês"}
                {p.desatualizado ? <span className="desat">Último valor válido</span> : null}
              </div>
              <div className="v num">
                <span className="igual" aria-hidden>
                  =
                </span>
                {brl(Math.abs(p.mes.resultado))}
              </div>
            </div>
            <p className="empate">
              <FraseEmpate e={p.equilibrio} />
            </p>
          </div>
          <div>
            <div className="acoes-mes">
              <a className="btn btn-verde" href={p.urlCadastro}>
                Testar grátis <ArrowRight size={18} aria-hidden />
              </a>
              <button type="button" className="btn btn-claro" onClick={copiar}>
                <Link2 size={18} aria-hidden />
                {copiado ? "Link copiado" : "Copiar link desta simulação"}
              </button>
            </div>
            <p className={`nota-acao${nota?.ok ? " ok" : ""}`} role="status">
              {nota ? nota.texto : p.notaConvite}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
