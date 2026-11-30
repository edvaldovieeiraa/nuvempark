import { urlSite } from "@/lib/urls";
import { LINK_ACESSO, PLAY_STORE } from "@/lib/app-links";

/**
 * Link de acesso do operador (spec .planning/specs/link-acesso-operador.md):
 * o gestor manda um link pelo WhatsApp e o app do operador entra já logado.
 *
 * Esta lib é PURA e roda no navegador: monta URL e mensagem e lê o token do
 * fragmento. Gerar o token e o hash é coisa do servidor
 * (link-acesso-servidor.ts).
 *
 * O FORMATO DO LINK MORA SÓ AQUI (urlEntrar + extrairTokenDoFragmento). O
 * token vai depois do `#`, que o navegador não manda ao servidor: fica fora
 * dos logs do nginx e da Cloudflare e da prévia que o WhatsApp busca. Se um
 * teste em aparelho mostrar que o `#` se perde no caminho, a troca para
 * `/entrar/<token>` é aqui, na página /entrar e no app.
 */

/** 32 bytes em base64url, sem padding: o que o servidor gera. */
const FORMATO_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function urlEntrar(token: string): string {
  return `${urlSite("/entrar")}#t=${token}`;
}

/** Lê o token de `location.hash` (com ou sem `#`). null se faltar ou não tiver o formato. */
export function extrairTokenDoFragmento(hash: string): string | null {
  const t = new URLSearchParams(hash.replace(/^#/, "")).get("t");
  return t && FORMATO_TOKEN.test(t) ? t : null;
}

/** Texto que o gestor manda: só o link. Sem código, usuário ou senha (req. 7). */
export function mensagemWhatsApp(p: { operadorNome: string; patioNome: string; url: string }): string {
  const primeiroNome = p.operadorNome.trim().split(/\s+/)[0] || p.operadorNome;
  return [
    `Olá, ${primeiroNome}! Toque no link para entrar no app NuvemPark do ${p.patioNome}:`,
    p.url,
    "",
    "Se ainda não tiver o app, o link mostra onde instalar. Ele vale por 24 horas e funciona uma vez.",
  ].join("\n");
}

/** Abre o WhatsApp do próprio gestor com o texto pronto; ele escolhe o contato. */
export function urlWhatsApp(texto: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}

/**
 * Página da Play com o token no `referrer`: a Play entrega o referrer ao app
 * na primeira abertura depois da instalação, e o app entra sem o operador
 * tocar no link de novo. O app lê o parâmetro `t`.
 */
export function urlPlayComReferrer(token: string): string {
  return `https://play.google.com/store/apps/details?id=${PLAY_STORE.packageName}&referrer=${encodeURIComponent(`t=${token}`)}`;
}

export type TelaEntrar = "android" | "iphone" | "computador";

/**
 * Qual tela da /entrar mostrar. O iPad no iPadOS 13+ diz ser um Mac no user
 * agent; o que o entrega é a tela de toque (`maxTouchPoints`).
 */
export function escolherTelaEntrar(userAgent: string, maxTouchPoints: number): TelaEntrar {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "iphone";
  if (/macintosh/i.test(userAgent) && maxTouchPoints > 1) return "iphone";
  return "computador";
}

/**
 * Antes de as duas lojas aprovarem a versão do app que entende o link, só os
 * tenants de teste veem os botões (req. 21). Depois, `publicado: true`.
 */
export function linkAcessoLiberado(
  tenantId: string | null | undefined,
  cfg: { publicado: boolean; tenantsLiberados: readonly string[] } = LINK_ACESSO,
): boolean {
  if (cfg.publicado) return true;
  return !!tenantId && cfg.tenantsLiberados.includes(tenantId);
}
