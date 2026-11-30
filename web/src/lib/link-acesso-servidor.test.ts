import { describe, expect, it } from "vitest";
import { criarLinkAcesso, gerarTokenLink, hashTokenLink } from "@/lib/link-acesso-servidor";
import { extrairTokenDoFragmento } from "@/lib/link-acesso";

describe("gerarTokenLink / hashTokenLink", () => {
  it("token de 43 caracteres base64url, diferente a cada chamada", () => {
    const a = gerarTokenLink();
    const b = gerarTokenLink();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });

  it("hash = sha256 hex minúsculo, MESMO vetor da API (api/src/lib/link-acesso.test.ts)", () => {
    expect(hashTokenLink("a")).toBe("ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb");
  });
});

/* Cliente admin falso: grava as chamadas na ordem e responde por tabela/op. */
type Chamada = { op: "update" | "insert"; payload: Record<string, unknown>; filtros: Record<string, unknown> };

function fakeAdmin(opts: { erroInsert?: boolean; erroRevoga?: boolean } = {}) {
  const chamadas: Chamada[] = [];
  const from = (tabela: string) => {
    if (tabela !== "operador_links_acesso") throw new Error(`tabela inesperada: ${tabela}`);
    const c: Chamada = { op: "update", payload: {}, filtros: {} };
    const q = {
      update(p: Record<string, unknown>) {
        c.op = "update";
        c.payload = p;
        return q;
      },
      insert(p: Record<string, unknown>) {
        c.op = "insert";
        c.payload = p;
        chamadas.push(c);
        return Promise.resolve({ error: opts.erroInsert ? { message: "caiu" } : null });
      },
      eq(k: string, v: unknown) {
        c.filtros[k] = v;
        return q;
      },
      is(k: string, v: unknown) {
        c.filtros[`${k} is`] = v;
        return q;
      },
      then<T>(ok: (r: { error: unknown }) => T) {
        chamadas.push(c);
        return Promise.resolve({ error: opts.erroRevoga ? { message: "caiu" } : null }).then(ok);
      },
    };
    return q;
  };
  return { admin: { from } as never, chamadas };
}

const AGORA = new Date("2026-11-29T12:00:00Z");
const PARAMS = {
  tenantId: "t1",
  operadorId: "op1",
  patioId: "p1",
  origem: "operadores" as const,
  criadoPor: "gestor-1",
  agora: AGORA,
};

describe("criarLinkAcesso", () => {
  it("revoga os links vivos do MESMO operador no MESMO pátio e só então grava o novo", async () => {
    const f = fakeAdmin();
    const r = await criarLinkAcesso(f.admin, PARAMS);
    expect(r.ok).toBe(true);

    expect(f.chamadas.map((c) => c.op)).toEqual(["update", "insert"]);
    expect(f.chamadas[0]).toEqual({
      op: "update",
      payload: { revogado_em: AGORA.toISOString() },
      filtros: { operador_id: "op1", patio_id: "p1", "usado_em is": null, "revogado_em is": null },
    });
  });

  it("grava só o hash, nunca o token; validade de 24h; origem e autor", async () => {
    const f = fakeAdmin();
    const r = await criarLinkAcesso(f.admin, PARAMS);
    if (!r.ok) throw new Error("devia ter criado");

    const token = extrairTokenDoFragmento(new URL(r.url).hash);
    expect(token).not.toBeNull();
    const gravado = f.chamadas[1]!.payload;
    expect(gravado).toEqual({
      tenant_id: "t1",
      operador_id: "op1",
      patio_id: "p1",
      token_hash: hashTokenLink(token!),
      origem: "operadores",
      expira_em: "2026-11-30T12:00:00.000Z",
      criado_por: "gestor-1",
    });
    expect(JSON.stringify(gravado)).not.toContain(token!);
    expect(r.expiraEm).toBe("2026-11-30T12:00:00.000Z");
  });

  it("falha ao revogar: não grava o novo (senão ficariam dois links vivos)", async () => {
    const f = fakeAdmin({ erroRevoga: true });
    const r = await criarLinkAcesso(f.admin, PARAMS);
    expect(r.ok).toBe(false);
    expect(f.chamadas.map((c) => c.op)).toEqual(["update"]);
  });

  it("falha ao gravar: devolve erro, sem URL", async () => {
    const f = fakeAdmin({ erroInsert: true });
    const r = await criarLinkAcesso(f.admin, PARAMS);
    expect(r).toEqual({ ok: false });
  });
});
