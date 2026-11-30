import { describe, expect, it } from "vitest";
import { APPLE_APP_ID, CAMINHO_ENTRAR, montarAasa, montarAssetLinks } from "@/lib/verificacao-app";
import { urlEntrar } from "@/lib/link-acesso";

describe("montarAssetLinks", () => {
  it("sem impressão do certificado: lista vazia (JSON válido, nenhuma associação)", () => {
    expect(montarAssetLinks([])).toEqual([]);
  });

  it("com impressão: associa o pacote do app a todas as URLs do domínio", () => {
    const fp = "AB:CD:EF";
    expect(montarAssetLinks([fp])).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.nuvempark.nuvempark_app",
          sha256_cert_fingerprints: [fp],
        },
      },
    ]);
  });
});

describe("montarAasa", () => {
  it("associa o app iOS (Team ID + bundle id) ao caminho /entrar", () => {
    const d = montarAasa().applinks.details[0]!;
    expect(APPLE_APP_ID).toBe("ZKYA67VRXB.com.nuvempark.nuvemparkApp");
    expect(d.appIDs).toEqual([APPLE_APP_ID]);
    expect(d.components).toEqual([expect.objectContaining({ "/": "/entrar" })]);
    expect(d.paths).toEqual(["/entrar"]);
  });

  it("o caminho verificado é o mesmo que o link usa", () => {
    expect(new URL(urlEntrar("x".repeat(43))).pathname).toBe(CAMINHO_ENTRAR);
  });

  it("não restringe o fragmento: o token no #t= precisa passar", () => {
    const comp = montarAasa().applinks.details[0]!.components[0]!;
    expect("#" in comp).toBe(false);
  });
});
