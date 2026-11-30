import { DURACOES_TABELA } from "@/lib/simulador/constantes";
import { precoPorTempo, type Tabela } from "@/lib/simulador/calculo";
import { duracao, numBR } from "@/lib/simulador/limites";

/**
 * Tabela HTML de preços por tempo (spec req. 3, revisão 2). O SVG da escada não
 * é lido pelo buscador nem pelo teclado; esta tabela é.
 */
export function TabelaPrecos({ tabela }: { tabela: Tabela }) {
  const precos = DURACOES_TABELA.map((m) => ({ m, p: precoPorTempo(tabela, m) }));
  const classe = (motivo: string) => (motivo === "tolerancia" ? "gratis" : motivo === "tetoDiaria" ? "teto" : undefined);
  // Duas formas da mesma tabela: em linha no desktop, em coluna no celular (a
  // versão escondida por CSS sai também da árvore de acessibilidade).
  return (
    <>
      <p className="legenda-tabela" id="sim-legenda-precos">
        Quanto o cliente paga (R$), por tempo de permanência
      </p>
      <div className="tabela-precos">
      <table className="horizontal" aria-labelledby="sim-legenda-precos">
        <thead>
          <tr>
            <th scope="row">Ficou</th>
            {precos.map(({ m }) => (
              <th scope="col" key={m}>
                {duracao(m)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Paga</th>
            {precos.map(({ m, p }) => (
              <td
                key={m}
                className={classe(p.motivo)}
                title={p.motivo === "tetoDiaria" ? "Diária máxima" : undefined}
              >
                {numBR(p.valor, 2)}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <table className="vertical" aria-labelledby="sim-legenda-precos">
        <thead>
          <tr>
            <th scope="col">Ficou</th>
            <th scope="col">Paga</th>
          </tr>
        </thead>
        <tbody>
          {precos.map(({ m, p }) => (
            <tr key={m}>
              <th scope="row">{duracao(m)}</th>
              <td className={classe(p.motivo)}>{numBR(p.valor, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  );
}
