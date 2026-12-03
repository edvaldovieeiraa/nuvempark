import { PLAY_STORE } from "@/lib/app-links";

/**
 * Arquivos que provam ao Android e ao iPhone que nuvempark.com pertence ao app
 * NuvemPark. Com eles, tocar em `https://nuvempark.com/entrar#t=…` abre o app
 * direto (App Links / Universal Links) em vez do navegador.
 *
 * Servidos em `/.well-known/assetlinks.json` e
 * `/.well-known/apple-app-site-association` (rewrites no next.config.ts) com
 * 200, `application/json` e SEM redirect — senão a verificação falha calada.
 */

/**
 * Impressões SHA-256 dos certificados que assinam o app Android, em
 * maiúsculas separadas por ":" (como a Play Console mostra). São PÚBLICAS.
 *
 *   - Play Console → Integridade do app → Assinatura de apps → "Certificado
 *     da chave de assinatura do app" (quem instala pela Play recebe este);
 *   - se ainda houver APKs avulsos instalados nos pátios, a chave deles também.
 *
 * Vazio = o domínio não fica associado: o link abre a página /entrar no
 * navegador, que funciona, mas não abre o app direto.
 */
export const ANDROID_CERT_SHA256: readonly string[] = [
  // Chave de assinatura do app na Play (gerada pela Google), lida na Play
  // Console em 2026-12-01. A ParkFlow (5B:08:0B:F6:…) é só a chave de UPLOAD e
  // não entra: nenhum APK avulso com link de acesso foi distribuído.
  "B4:5E:9A:1C:ED:69:24:9E:45:BD:B3:EC:C3:69:A9:6C:B9:FA:67:CA:4A:AC:C6:F5:E4:7B:18:12:7F:AA:D9:79",
];

/** Team ID + bundle id do app iOS (project.pbxproj: DEVELOPMENT_TEAM / PRODUCT_BUNDLE_IDENTIFIER). */
export const APPLE_APP_ID = "ZKYA67VRXB.com.nuvempark.nuvemparkApp";

/** Caminho que abre o app. O token vai no fragmento (#t=…), que o iOS repassa ao app. */
export const CAMINHO_ENTRAR = "/entrar";

export function montarAssetLinks(fingerprints: readonly string[] = ANDROID_CERT_SHA256) {
  if (fingerprints.length === 0) return [];
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: PLAY_STORE.packageName,
        sha256_cert_fingerprints: [...fingerprints],
      },
    },
  ];
}

export function montarAasa() {
  return {
    applinks: {
      details: [
        {
          // iOS 13+: `components`. O fragmento fica livre (sem chave "#"),
          // e o iOS entrega a URL inteira, com o #t=…, ao app.
          appIDs: [APPLE_APP_ID],
          components: [{ "/": CAMINHO_ENTRAR, comment: "Link de acesso do operador" }],
          // iOS 12 e anteriores leem estes dois; os novos os ignoram.
          appID: APPLE_APP_ID,
          paths: [CAMINHO_ENTRAR],
        },
      ],
    },
  };
}
