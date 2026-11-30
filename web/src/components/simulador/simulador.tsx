"use client";

import { Info } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { CAMPOS, CAMPOS_TABELA, EXEMPLO, type Campo, type Valores } from "@/lib/simulador/constantes";
import {
  calcularMes,
  equilibrio,
  movimentoDe,
  tabelaDe,
  type Equilibrio,
  type Mes as DadosMes,
} from "@/lib/simulador/calculo";
import { resultadoBloqueado, ticketDesatualizado, ticketVigente } from "@/lib/simulador/estado";
import { simulacaoDe } from "@/lib/simulador/cookie";
import { codificar, decodificar } from "@/lib/simulador/fragmento";
import { LIMITES, errosCruzados, formatarCampo, lerNumeroBR, validarCampo } from "@/lib/simulador/limites";
import { BarraMobile } from "./barra-mobile";
import type { Ligacao } from "./campo";
import { Escada } from "./escada";
import { Faixas } from "./faixas";
import { Mes } from "./mes";
import { Movimento } from "./movimento";
import { TabelaCampos } from "./tabela-campos";
import { TabelaPrecos } from "./tabela-precos";

type Resultado = { ticket: number; mes: DadosMes; equilibrio: Equilibrio; custos: number; pct: number };

type Estado = {
  /** O que está escrito em cada campo (pode estar inválido). */
  textos: Record<Campo, string>;
  /** Último valor VÁLIDO de cada campo. */
  valores: Valores;
  /** Erros de campo (os entre campos são derivados a cada render). */
  erros: Partial<Record<Campo, string>>;
  modoTicket: boolean;
  /** Último resultado calculado com tudo válido — mostrado com a etiqueta quando algo quebra. */
  ultimo: Resultado;
  editou: boolean;
  veioDoLink: boolean;
};

const textosDe = (v: Valores) =>
  Object.fromEntries(CAMPOS.map((c) => [c, formatarCampo(c, v[c])])) as Record<Campo, string>;

/** Recalcula erros cruzados e, se tudo fecha, o resultado (spec req. 6, 9, 11). */
function resolver(e: Omit<Estado, "ultimo"> & { ultimo?: Resultado }): Estado {
  const erros = { ...e.erros, ...errosCruzados(e.valores) };
  const { ticket } = ticketVigente(e.valores, e.modoTicket, erros);

  let ultimo = e.ultimo;
  if (ticket !== null && !resultadoBloqueado(erros, e.modoTicket)) {
    const m = movimentoDe(e.valores);
    ultimo = { ticket, mes: calcularMes(m, ticket), equilibrio: equilibrio(m, ticket), custos: m.custos, pct: m.pct };
  }
  // Só acontece no primeiro cálculo, que é sempre de valores válidos (exemplo ou link já validado).
  if (!ultimo) throw new Error("simulador: primeiro cálculo sem resultado válido");
  return { ...e, ultimo };
}

/** Aplica o texto digitado num campo: valida, guarda o último válido, recalcula. */
function aplicarTexto(e: Estado, campo: Campo, texto: string): Estado {
  const r = validarCampo(campo, texto);
  const erros = { ...e.erros };
  if (r.ok) delete erros[campo];
  else erros[campo] = r.erro;
  const valores = r.ok ? { ...e.valores, [campo]: r.valor } : e.valores;
  return resolver({ ...e, textos: { ...e.textos, [campo]: texto }, valores, erros, editou: true });
}

function novoEstado(valores: Valores, modoTicket: boolean, veioDoLink: boolean): Estado {
  return resolver({ textos: textosDe(valores), valores, erros: {}, modoTicket, editou: false, veioDoLink });
}

export function Simulador({
  cabecalho,
  urlCadastro,
  notaConvite,
  children,
}: {
  /** Migalhas, H1 e subtítulo — renderizados no servidor. */
  cabecalho: ReactNode;
  urlCadastro: string;
  notaConvite: string;
  /** Conteúdo estático depois do mês (fórmulas, FAQ, leituras). */
  children?: ReactNode;
}) {
  const [estado, setEstado] = useState<Estado>(() => novoEstado(EXEMPLO, false, false));

  // Link compartilhado: o fragmento só existe no navegador (nunca chega ao
  // servidor), então a leitura é depois da hidratação — e de novo quando o
  // fragmento muda (voltar/avançar, link colado na mesma aba). O
  // `history.replaceState` do "Copiar link" não dispara `hashchange`.
  useEffect(() => {
    const ler = () => {
      const lido = decodificar(window.location.hash);
      if (lido.veioDoLink) setEstado(novoEstado(lido.valores, lido.modoTicket, true));
    };
    ler();
    window.addEventListener("hashchange", ler);
    return () => window.removeEventListener("hashchange", ler);
  }, []);

  function mudar(campo: Campo, texto: string) {
    setEstado((e) => aplicarTexto(e, campo, texto));
  }

  function sair(campo: Campo) {
    setEstado((e) => {
      if (!validarCampo(campo, e.textos[campo]).ok) return e;
      return { ...e, textos: { ...e.textos, [campo]: formatarCampo(campo, e.valores[campo]) } };
    });
  }

  function passar(campo: Campo, delta: number) {
    // Dentro do atualizador: dois toques no mesmo quadro somam os dois passos.
    setEstado((e) => {
      const l = LIMITES[campo];
      const atual = lerNumeroBR(e.textos[campo]) ?? e.valores[campo];
      const novo = Math.min(l.max, Math.max(l.min, Math.round((atual + delta) * 10) / 10));
      return aplicarTexto(e, campo, formatarCampo(campo, novo));
    });
  }

  function voltarAoExemplo() {
    history.replaceState(null, "", window.location.pathname + window.location.search);
    setEstado(novoEstado(EXEMPLO, false, false));
  }

  function linkDaSimulacao() {
    const hash = codificar({ valores: estado.valores, modoTicket: estado.modoTicket });
    history.replaceState(null, "", `#${hash}`);
    return `${window.location.origin}${window.location.pathname}#${hash}`;
  }

  const erros = { ...estado.erros, ...errosCruzados(estado.valores) };
  const l: Ligacao = { textos: estado.textos, erros, aoMudar: mudar, aoSair: sair, aoPassar: passar };
  const tabela = tabelaDe(estado.valores);
  const { faixas, ticket: ticketAtual } = ticketVigente(estado.valores, estado.modoTicket, erros);
  // Mesma regra do recálculo: qualquer campo da conta com erro → último valor válido, com etiqueta.
  const desatualizado = ticketAtual === null || resultadoBloqueado(erros, estado.modoTicket);
  const tabelaComErro = CAMPOS_TABELA.some((c) => erros[c]);
  // Fase 2: só leva a tabela se ela e as vagas estão válidas agora — nunca o
  // "último valor válido" de um campo que mostra erro na tela.
  const tabelaParaLevar = tabelaComErro || erros.vagas ? null : simulacaoDe(estado.valores);
  const { ultimo } = estado;

  const selo = estado.editou
    ? "Simulação com os seus números."
    : estado.veioDoLink
      ? "Simulação aberta a partir de um link."
      : "Exemplo preenchido. Troque pelos números do seu pátio.";

  return (
    <div className="sim">
      <section className="sim-palco escuro" aria-labelledby="sim-titulo">
        <div className="np-grid np-grid-mask" aria-hidden />
        <div className="brilho" aria-hidden />
        <div className="wrap">
          {cabecalho}

          <div className="instrumento">
            <TabelaCampos
              l={l}
              valores={estado.valores}
              aviso={
                <p className="selo" role="status">
                  <Info size={16} aria-hidden />
                  <span>
                    {selo}
                    {estado.editou || estado.veioDoLink ? (
                      <>
                        {" "}
                        <button type="button" onClick={voltarAoExemplo}>
                          Voltar ao exemplo
                        </button>
                      </>
                    ) : null}
                  </span>
                </p>
              }
            />
            <Escada tabela={tabela}>
              <TabelaPrecos tabela={tabela} />
              {tabelaComErro ? <p className="nota-n">A escada mostra os últimos valores válidos da tabela.</p> : null}
            </Escada>
          </div>

          <Faixas
            l={l}
            valores={estado.valores}
            precos={faixas.precos}
            diferenca={faixas.ok ? 0 : faixas.diferenca}
            ticket={ultimo.ticket}
            desatualizado={ticketDesatualizado(erros, estado.modoTicket, ticketAtual)}
            modoTicket={estado.modoTicket}
            aoTrocarModo={() => setEstado((e) => resolver({ ...e, modoTicket: !e.modoTicket }))}
          />
        </div>
      </section>

      <Movimento l={l} />

      <Mes
        mes={ultimo.mes}
        equilibrio={ultimo.equilibrio}
        custos={ultimo.custos}
        pct={ultimo.pct}
        desatualizado={desatualizado}
        urlCadastro={urlCadastro}
        tabela={tabelaParaLevar}
        primeiraGratis={!tabelaComErro && estado.valores.fiVal === 0}
        notaConvite={notaConvite}
        linkDaSimulacao={linkDaSimulacao}
      />

      {children}

      <BarraMobile resultado={ultimo.mes.resultado} />
    </div>
  );
}
