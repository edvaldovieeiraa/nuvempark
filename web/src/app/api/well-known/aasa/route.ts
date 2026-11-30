import { montarAasa } from "@/lib/verificacao-app";

/**
 * `/.well-known/apple-app-site-association` (rewrite no next.config.ts): prova
 * ao iOS que nuvempark.com pertence ao app (Universal Links). A Apple busca o
 * arquivo pela CDN dela: precisa de 200, `application/json` e nenhum redirect.
 * Conteúdo e explicação em lib/verificacao-app.ts.
 */
export const dynamic = "force-static";

export async function GET() {
  return Response.json(montarAasa(), {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
