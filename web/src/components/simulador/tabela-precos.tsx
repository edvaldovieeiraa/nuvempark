import { DURACOES_TABELA } from "@/lib/simulador/constantes";
import { precoPorTempo, type Tabela } from "@/lib/simulador/calculo";
import { duracao, numBR } from "@/lib/simulador/limites";

/**
 * Tabela HTML de preços por tempo (spec req. 3, revisão 2). O SVG da escada não
 * é lido pelo buscador nem pelo teclado; esta tabela é.
 */
export function TabelaPrecos({ tabela }: { tabela: Tabela }) {
  const precos = DURACOES_TABELA.map((m) => ({ m, p: precoPorTempo(tabela, m) }));
  return (
    <div className="tabela-precos">
      <table>
        <caption>Quanto o cliente paga (R$), por tempo de permanência</caption>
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
                className={p.motivo === "tolerancia" ? "gratis" : p.motivo === "tetoDiaria" ? "teto" : undefined}
                title={p.motivo === "tetoDiaria" ? "Diária máxima" : undefined}
              >
                {numBR(p.valor, 2)}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
