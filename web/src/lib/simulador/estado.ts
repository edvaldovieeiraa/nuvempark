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
 * Algum campo com erro impede mostrar o resultado como atual? Erro em campo
 * que entra na conta bloqueia: tabela, movimento e, conforme o modo, as faixas
 * ou o ticket digitado. A tela mostra então o último resultado válido, com a
 * etiqueta (spec, invariante "último valor válido").
 */
export function resultadoBloqueado(erros: Erros, modoTicket: boolean): boolean {
  const campos: readonly Campo[] = [
    ...CAMPOS_TABELA,
    ...CAMPOS_MOVIMENTO,
    ...(modoTicket ? (["ticketManual"] as const) : CAMPOS_FAIXA),
  ];
  return campos.some((c) => Boolean(erros[c]));
}
