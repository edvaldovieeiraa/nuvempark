import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * gerarLinkAcesso é o núcleo de segurança da etapa 3: prova pela sessão do
 * gestor (RLS) que operador e pátio são da rede dele ANTES de usar o cliente
 * admin. Aqui os módulos de banco e auditoria são falsos.
 */

const TENANT_LIBERADO = "b30ff0be-a248-4898-98ac-fdd2e98cd90a"; // LINK_ACESSO.tenantsLiberados
const estado = vi.hoisted(() => ({
  tenantId: null as string | null,
  linhas: {} as Record<string, { data: unknown; error: unknown }>,
  adminChamado: 0,
  criar: vi.fn(),
  auditoria: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: estado.tenantId ? { id: "gestor-1", app_metadata: { tenant_id: estado.tenantId } } : null },
      }),
    },
    from: (tabela: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => estado.linhas[tabela] ?? { data: null, error: null },
      };
      return q;
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    estado.adminChamado++;
    return { admin: true };
  },
}));
vi.mock("@/lib/link-acesso-servidor", () => ({ criarLinkAcesso: estado.criar }));
vi.mock("@/lib/auditoria", () => ({ registrarAuditoria: estado.auditoria }));
vi.mock("next/cache", () => ({ revalidatePath: estado.revalidatePath }));

import { gerarLinkAcesso } from "@/app/painel/operadores/actions";

const OK = {
  operadores: { data: { id: "op1", nome: "Maria Silva", ativo: true }, error: null },
  operador_patios: { data: { operador_id: "op1" }, error: null },
  patios: { data: { id: "p1", nome: "Pátio Centro", ativo: true }, error: null },
};

beforeEach(() => {
  estado.tenantId = TENANT_LIBERADO;
  estado.linhas = { ...OK };
  estado.adminChamado = 0;
  estado.criar.mockReset();
  estado.criar.mockResolvedValue({
    ok: true,
    url: "https://nuvempark.com/entrar#t=q3J0Zm9vYmFyYmF6cXV4cXV1eHF1dXhxdXV4cXV1eHE",
    expiraEm: "2026-11-30T12:00:00.000Z",
  });
  estado.auditoria.mockReset();
  estado.revalidatePath.mockReset();
});

describe("gerarLinkAcesso", () => {
  it("caminho feliz: gera com o tenant DA SESSÃO, audita sem o link e não revalida", async () => {
    const r = await gerarLinkAcesso("op1", "p1");
    expect(r).toMatchObject({ ok: true, operadorNome: "Maria Silva", patioNome: "Pátio Centro" });

    expect(estado.criar).toHaveBeenCalledWith(
      { admin: true },
      expect.objectContaining({
        tenantId: TENANT_LIBERADO,
        operadorId: "op1",
        patioId: "p1",
        origem: "operadores",
        criadoPor: "gestor-1",
      }),
    );
    const auditado = JSON.stringify(estado.auditoria.mock.calls);
    expect(auditado).not.toContain("entrar#t=");
    expect(auditado).not.toContain("q3J0Zm9v");
    // Revalidar re-renderiza a página na mesma resposta e fecharia o QR.
    expect(estado.revalidatePath).not.toHaveBeenCalled();
  });

  it("sem sessão: recusa sem tocar no admin", async () => {
    estado.tenantId = null;
    expect(await gerarLinkAcesso("op1", "p1")).toMatchObject({ ok: false });
    expect(estado.adminChamado).toBe(0);
  });

  it("rede fora da liberação (publicado: false): recusa sem tocar no admin", async () => {
    estado.tenantId = "outra-rede";
    expect(await gerarLinkAcesso("op1", "p1")).toMatchObject({ ok: false, msg: expect.stringMatching(/ainda não/) });
    expect(estado.adminChamado).toBe(0);
    expect(estado.criar).not.toHaveBeenCalled();
  });

  it.each(["operadores", "operador_patios", "patios"])(
    "%s não visível pela RLS (outra rede, ou pátio sem vínculo): recusa sem tocar no admin",
    async (tabela) => {
      estado.linhas[tabela] = { data: null, error: null };
      expect(await gerarLinkAcesso("op1", "p1")).toEqual({ ok: false, msg: "Operador ou pátio não encontrado." });
      expect(estado.adminChamado).toBe(0);
    },
  );

  it("operador inativo ou pátio inativo: recusa", async () => {
    estado.linhas.operadores = { data: { id: "op1", nome: "Maria", ativo: false }, error: null };
    expect(await gerarLinkAcesso("op1", "p1")).toMatchObject({ ok: false, msg: expect.stringMatching(/Ative/) });
    estado.linhas = { ...OK, patios: { data: { id: "p1", nome: "P", ativo: false }, error: null } };
    expect(await gerarLinkAcesso("op1", "p1")).toMatchObject({ ok: false, msg: expect.stringMatching(/desativado/) });
    expect(estado.adminChamado).toBe(0);
  });

  it("erro de leitura no banco: recusa genérica, sem admin", async () => {
    estado.linhas.patios = { data: null, error: { message: "caiu" } };
    expect(await gerarLinkAcesso("op1", "p1")).toMatchObject({ ok: false });
    expect(estado.adminChamado).toBe(0);
  });

  it("criação lança (ex.: service role ausente): devolve erro em vez de derrubar a tela", async () => {
    estado.criar.mockRejectedValue(new Error("SUPABASE_SERVICE_ROLE_KEY ausente"));
    expect(await gerarLinkAcesso("op1", "p1")).toMatchObject({ ok: false });
    expect(estado.auditoria).not.toHaveBeenCalled();
  });
});
