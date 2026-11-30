/**
 * Regras de estado do simulador que a raiz (`simulador.tsx`) usa no recálculo
 * E na hora de desenhar — numa função só, para as duas nunca divergirem.
 */
import { CAMPOS_FAIXA, CAMPOS_MOVIMENTO, CAMPOS_TABELA, FAIXAS, type Campo, type Valores } from "./constantes";
import { tabelaDe, ticketPorFaixas, type Ticket } from "./calculo";

export type Erros = Partial<Record<Campo, string>>;

/** O ticket que entra na conta do mês agora, ou null se nenhum vale (spec req. 6, 7). */
export function ticketVigente(
  valores: Valores,
  modoTicket: boolean,
  erros: Erros,
): { faixas: Ticket; ticket: number | null } {
  const faixas = ticketPorFaixas(tabelaDe(valores), FAIXAS.map((f) => valores[f.id]));
  if (modoTicket) return { faixas, ticket: erros.ticketManual ? null : valores.ticketManual };
  return { faixas, ticket: faixas.ok ? faixas.ticket : null };
}

/**
 * Campos que formam o ticket: a tabela e as faixas, ou só o ticket digitado
 * (no modo ticket a tabela fica para consulta e não entra na conta).
 */
function camposDoTicket(modoTicket: boolean): readonly Campo[] {
  return modoTicket ? ["ticketManual"] : [...CAMPOS_TABELA, ...CAMPOS_FAIXA];
}

const algumErro = (erros: Erros, campos: readonly Campo[]) => campos.some((c) => Boolean(erros[c]));

/**
 * Algum campo com erro impede mostrar o resultado como atual? Erro em campo
 * que entra na conta bloqueia: o que forma o ticket e o movimento. A tela
 * mostra então o último resultado válido, com a etiqueta (spec, invariante
 * "último valor válido").
 */
export function resultadoBloqueado(erros: Erros, modoTicket: boolean): boolean {
  return algumErro(erros, [...camposDoTicket(modoTicket), ...CAMPOS_MOVIMENTO]);
}

/** O ticket mostrado é o último válido (etiqueta no cartão das faixas)? */
export function ticketDesatualizado(erros: Erros, modoTicket: boolean, ticket: number | null): boolean {
  return ticket === null || algumErro(erros, camposDoTicket(modoTicket));
}
