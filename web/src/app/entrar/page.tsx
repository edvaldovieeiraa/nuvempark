import type { Metadata } from "next";
import { EntrarClient } from "./entrar-client";

/**
 * Página do link de acesso do operador: `nuvempark.com/entrar#t=<token>`.
 * Spec .planning/specs/link-acesso-operador.md (reqs. 9 e 10).
 *
 * Com o app (versão nova) instalado, o link nem chega aqui: o Android e o
 * iPhone abrem o app direto (App Links / Universal Links). Esta página é para
 * quem ainda não tem o app, tem a versão antiga ou abriu no computador.
 *
 * Regras que não podem quebrar:
 *   - ela NUNCA chama a API nem valida o token: a prévia do WhatsApp, um
 *     antivírus ou um robô que abra o link não podem gastá-lo;
 *   - o token só existe no fragmento, que o servidor não recebe; o HTML é o
 *     mesmo para todos (seguro no cache da Cloudflare) e cada navegador decide;
 *   - fora do grupo (site): sem Google Analytics, sem Referer (next.config.ts).
 */
export const metadata: Metadata = {
  title: "Entrar no app NuvemPark",
  description: "Link de acesso ao app NuvemPark do operador.",
  robots: { index: false, follow: false },
  openGraph: {
    title: "Acesso ao app NuvemPark",
    description: "Toque para entrar no app NuvemPark do estacionamento.",
  },
};

export default function EntrarPage() {
  return <EntrarClient />;
}
