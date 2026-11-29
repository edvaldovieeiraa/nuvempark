/**
 * Link compartilhável (spec req. 20, 21; D6): os campos vão no FRAGMENTO
 * (`#v=1&tol=10&...`), que não chega ao servidor nem à Cloudflare — nenhuma
 * URL duplicada no cache nem no índice.
 *
 * O fragmento é dado do visitante, portanto adulterável: cada campo passa pelos
 * mesmos limites da página (`limites.ts`) e, se não passar, volta ao exemplo.
 */
import { CAMPOS, EXEMPLO, type Campo, type Valores } from "./constantes";
import { errosCruzados, validarCampo } from "./limites";

export const VERSAO_FRAGMENTO = "1";

export type EstadoSimulador = { valores: Valores; modoTicket: boolean };

export function codificar({ valores, modoTicket }: EstadoSimulador): string {
  const partes = [`v=${VERSAO_FRAGMENTO}`, ...CAMPOS.map((c) => `${c}=${String(valores[c])}`)];
  if (modoTicket) partes.push("modo=ticket");
  return partes.join("&");
}

const RE_NUMERO = /^-?\d+(\.\d+)?$/;

export function decodificar(hash: string): EstadoSimulador & { veioDoLink: boolean } {
  const padrao = { valores: { ...EXEMPLO }, modoTicket: false, veioDoLink: false };
  const bruto = hash.replace(/^#/, "");
  if (!bruto) return padrao;

  const params = new URLSearchParams(bruto);
  if (params.get("v") !== VERSAO_FRAGMENTO) return padrao;

  const valores: Valores = { ...EXEMPLO };
  for (const campo of CAMPOS as readonly Campo[]) {
    const texto = params.get(campo);
    if (texto === null || !RE_NUMERO.test(texto)) continue;
    const r = validarCampo(campo, Number(texto));
    if (r.ok) valores[campo] = r.valor;
  }
  for (const campo of Object.keys(errosCruzados(valores)) as Campo[]) {
    valores[campo] = EXEMPLO[campo];
  }
  return { valores, modoTicket: params.get("modo") === "ticket", veioDoLink: true };
}
