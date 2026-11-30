import { montarAssetLinks } from "@/lib/verificacao-app";

/**
 * `/.well-known/assetlinks.json` (rewrite no next.config.ts): prova ao Android
 * que nuvempark.com pertence ao app, para o link de acesso abrir o app direto.
 * Conteúdo e explicação em lib/verificacao-app.ts.
 */
export const dynamic = "force-static";

export async function GET() {
  return Response.json(montarAssetLinks(), {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
