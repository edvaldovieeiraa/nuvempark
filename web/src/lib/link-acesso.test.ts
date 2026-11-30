import { describe, expect, it } from "vitest";
import {
  escolherTelaEntrar,
  extrairTokenDoFragmento,
  linkAcessoLiberado,
  mensagemWhatsApp,
  urlEntrar,
  urlPlayComReferrer,
  urlWhatsApp,
} from "@/lib/link-acesso";

const TOKEN = "q3J0Zm9vYmFyYmF6cXV4cXV1eHF1dXhxdXV4cXV1eHE";

describe("urlEntrar / extrairTokenDoFragmento", () => {
  it("o token vai depois do # (o navegador não o manda ao servidor)", () => {
    const url = urlEntrar(TOKEN);
    expect(url).toBe(`https://nuvempark.com/entrar#t=${TOKEN}`);
    expect(new URL(url).search).toBe("");
  });

  it("ida e volta: o que urlEntrar escreve, extrairTokenDoFragmento lê", () => {
    expect(extrairTokenDoFragmento(new URL(urlEntrar(TOKEN)).hash)).toBe(TOKEN);
  });

  it("aceita o fragmento com ou sem # e com outros parâmetros", () => {
    expect(extrairTokenDoFragmento(`t=${TOKEN}`)).toBe(TOKEN);
    expect(extrairTokenDoFragmento(`#x=1&t=${TOKEN}`)).toBe(TOKEN);
  });

  it("devolve null para fragmento vazio, sem t ou com token fora do formato", () => {
    expect(extrairTokenDoFragmento("")).toBeNull();
    expect(extrairTokenDoFragmento("#")).toBeNull();
    expect(extrairTokenDoFragmento("#x=1")).toBeNull();
    expect(extrairTokenDoFragmento("#t=curto")).toBeNull();
    expect(extrairTokenDoFragmento(`#t=${TOKEN.slice(0, 42)}+`)).toBeNull();
  });
});

describe("mensagemWhatsApp", () => {
  const msg = mensagemWhatsApp({ operadorNome: "Maria Silva", patioNome: "Pátio Centro", url: urlEntrar(TOKEN) });

  it("leva o link, o nome do operador e do pátio, e diz que vale 24h e uma vez", () => {
    expect(msg).toContain(urlEntrar(TOKEN));
    expect(msg).toContain("Maria");
    expect(msg).toContain("Pátio Centro");
    expect(msg).toMatch(/24 horas/);
    expect(msg).toMatch(/uma vez/);
  });

  it("NÃO leva código do pátio, usuário nem senha", () => {
    expect(msg).not.toMatch(/c[oó]digo/i);
    expect(msg).not.toMatch(/usu[aá]rio/i);
    expect(msg).not.toMatch(/senha/i);
  });

  it("usa só o primeiro nome no cumprimento", () => {
    expect(msg.startsWith("Olá, Maria!")).toBe(true);
  });
});

describe("urlWhatsApp", () => {
  it("abre o WhatsApp do próprio gestor com o texto pronto (sem número: ele escolhe o contato)", () => {
    const u = new URL(urlWhatsApp("Olá & até já"));
    expect(u.origin + u.pathname).toBe("https://wa.me/");
    expect(u.searchParams.get("text")).toBe("Olá & até já");
  });
});

describe("urlPlayComReferrer", () => {
  it("leva o token no referrer da Play, codificado, para o app ler na 1ª abertura", () => {
    const u = new URL(urlPlayComReferrer(TOKEN));
    expect(u.searchParams.get("id")).toBe("com.nuvempark.nuvempark_app");
    expect(u.searchParams.get("referrer")).toBe(`t=${TOKEN}`);
    expect(urlPlayComReferrer(TOKEN)).toContain(`referrer=${encodeURIComponent(`t=${TOKEN}`)}`);
  });
});

describe("escolherTelaEntrar", () => {
  it.each([
    ["Mozilla/5.0 (Linux; Android 14; SM-A155M) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36", "android"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1", "iphone"],
    ["Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15", "iphone"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15", "computador"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131 Safari/537.36", "computador"],
  ])("%s → %s", (ua, tela) => {
    expect(escolherTelaEntrar(ua, 0)).toBe(tela);
  });

  it("iPad que se apresenta como Mac (iPadOS 13+): toque na tela denuncia o iPad", () => {
    const ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15";
    expect(escolherTelaEntrar(ua, 5)).toBe("iphone");
  });
});

describe("linkAcessoLiberado", () => {
  it("publicado libera todo mundo", () => {
    expect(linkAcessoLiberado("qualquer", { publicado: true, tenantsLiberados: [] })).toBe(true);
  });

  it("antes de publicar, só os tenants da lista", () => {
    const cfg = { publicado: false, tenantsLiberados: ["t-teste"] };
    expect(linkAcessoLiberado("t-teste", cfg)).toBe(true);
    expect(linkAcessoLiberado("t-cliente", cfg)).toBe(false);
    expect(linkAcessoLiberado(null, cfg)).toBe(false);
  });
});
