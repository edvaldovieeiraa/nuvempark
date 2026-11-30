/**
 * Cookie `np_simulacao`: leva a tabela montada no simulador (site) para o
 * assistente de primeiro acesso (painel). Spec req. 23, 26, 27.
 *
 * Mora no domínio pai (`.nuvempark.com`) pelo mesmo motivo do `np_origem`:
 * o simulador está em nuvempark.com e o assistente em dashboard.nuvempark.com.
 * Gravado no navegador, só pelo clique em "Testar grátis com esta tabela" —
 * o HTML do site sai do cache da Cloudflare, então nada de Set-Cookie.
 *
 * O visitante pode editar o cookie: quem lê valida campo a campo pelos
 * mesmos LIMITES da página e descarta a tabela inteira ao primeiro erro.
 * Sem dado pessoal: só a tabela de preços e as vagas.
 *
 * TS puro (sem `document`): roda no navegador e no vitest.
 */
import type { Campo, Valores } from "./constantes";
import { validarCampo } from "./limites";

export const COOKIE_SIMULACAO = "np_simulacao";
const DIAS = 7;

export type Simulacao = {
  vagas: number;
  tolerancia: number;
  fiMin: number;
  fiValor: number;
  faMin: number;
  faValor: number;
  teto: number;
};

/** Cada chave do cookie e o campo do simulador cujo limite ela segue. */
const LIMITE_DE: Record<keyof Simulacao, Campo> = {
  vagas: "vagas",
  tolerancia: "tol",
  fiMin: "fiMin",
  fiValor: "fiVal",
  faMin: "faMin",
  faValor: "faVal",
  teto: "teto",
};

/**
 * A tabela que o botão leva, ou null quando não dá para levar: com a primeira
 * fração grátis o onboarding não cria tarifa (revisão 7 da spec).
 */
export function simulacaoDe(v: Valores): Simulacao | null {
  if (!(v.fiVal > 0)) return null;
  return { vagas: v.vagas, tolerancia: v.tol, fiMin: v.fiMin, fiValor: v.fiVal, faMin: v.faMin, faValor: v.faVal, teto: v.teto };
}

/** Valor do cookie: JSON com `v: 1`, codificado (sem `;`, `,` nem espaço). */
export function serializarSimulacao(s: Simulacao): string {
  return encodeURIComponent(JSON.stringify({ v: 1, ...s }));
}

/** Lê e valida. Qualquer campo ausente, fora do limite ou de outro tipo → null. */
export function lerSimulacao(bruto: string | null | undefined): Simulacao | null {
  if (!bruto) return null;
  let dado: unknown;
  try {
    dado = JSON.parse(decodeURIComponent(bruto));
  } catch {
    return null;
  }
  if (!dado || typeof dado !== "object" || Array.isArray(dado)) return null;
  const o = dado as Record<string, unknown>;
  if (o.v !== 1) return null;

  const s = {} as Simulacao;
  for (const chave of Object.keys(LIMITE_DE) as (keyof Simulacao)[]) {
    const valor = o[chave];
    if (typeof valor !== "number" || !validarCampo(LIMITE_DE[chave], valor).ok) return null;
    s[chave] = valor;
  }
  return s.fiValor > 0 ? s : null;
}

/**
 * Texto para `document.cookie`. `valor` null apaga: o navegador só apaga com o
 * mesmo Domain e Path com que gravou (req. 27).
 */
export function textoCookie(valor: string | null, opcoes: { dominio?: string; https: boolean }): string {
  const partes = [
    `${COOKIE_SIMULACAO}=${valor ?? ""}`,
    `Max-Age=${valor === null ? 0 : DIAS * 24 * 60 * 60}`,
    "Path=/",
    "SameSite=Lax",
  ];
  if (opcoes.dominio) partes.push(`Domain=${opcoes.dominio}`);
  if (opcoes.https) partes.push("Secure");
  return partes.join("; ");
}
