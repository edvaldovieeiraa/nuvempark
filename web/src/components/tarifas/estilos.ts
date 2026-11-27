import type { CSSProperties } from "react";

/**
 * Tokens do formulário de tarifa (fiéis ao protótipo Claude Design), num
 * arquivo só para o formulário, os cartões de regra e o diálogo usarem os
 * mesmos. Texto secundário em #56655B (6,2:1): #8695A0 reprova no contraste.
 */
export const cssLabel: CSSProperties = {
  display: "block",
  fontSize: 11,
  fontWeight: 700,
  color: "#6B7280",
  marginBottom: 6,
};
export const cssInput: CSSProperties = {
  width: "100%",
  height: 42,
  borderRadius: 11,
  border: "1px solid #E4E8EC",
  background: "#FAFBFC",
  fontSize: 13,
  color: "#1F2937",
  padding: "0 13px",
  outline: "none",
};
/** Campo com erro (aria-invalid). */
export const cssInputErro: CSSProperties = {
  border: "1.5px solid #EF4444",
  background: "#FEF2F2",
};
export const cssSection: CSSProperties = {
  marginTop: 8,
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: ".06em",
  textTransform: "uppercase",
  color: "#56655B",
  paddingTop: 16,
  borderTop: "1px solid #EEF1F3",
};
export const cssGrid3: CSSProperties = {
  // Colunas pela classe "grid-cols-1 sm:grid-cols-3": no celular os campos
  // empilham (o modal antigo de edição fazia isso).
  display: "grid",
  gap: 16,
};
export const cssBtnOutline: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  height: 42,
  padding: "0 16px",
  borderRadius: 11,
  border: "1px solid #E4E8EC",
  background: "#fff",
  fontSize: 13,
  fontWeight: 700,
  color: "#6B7280",
  cursor: "pointer",
};
export const COR_TEXTO_2 = "#56655B";

/** Listras do preço base (cinza) no mapa, na legenda e no simulador. */
export const LISTRA_BASE = "repeating-linear-gradient(45deg,#E3EAE4 0 3px,#F4F7F5 3px 6px)";
/** Hachura do choque entre duas regras. */
export const LISTRA_CHOQUE = "repeating-linear-gradient(45deg,#DC2626 0 4px,#FCA5A5 4px 8px)";

/** Fundo de uma regra: a cor, listrada quando repete a cor de outra regra. */
export function fundoRegra(cor: string, listrada: boolean): string {
  return listrada
    ? `repeating-linear-gradient(45deg,${cor} 0 5px,rgba(255,255,255,.55) 5px 8px),${cor}`
    : cor;
}
