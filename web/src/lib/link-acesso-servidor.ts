import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { urlEntrar } from "@/lib/link-acesso";

/**
 * Criação do link de acesso do operador — só no servidor: usa node:crypto,
 * que nem compila num componente do navegador (spec
 * link-acesso-operador). O token cru só existe na URL devolvida ao gestor; o
 * banco guarda o sha256, que a API (POST /auth/link) recalcula para achar a
 * linha. Os dois lados precisam do MESMO hash: há um vetor fixo nos testes da
 * web e da API.
 */

const VALIDADE_MS = 24 * 60 * 60 * 1000;

/** 32 bytes aleatórios em base64url sem padding: 43 caracteres. */
export function gerarTokenLink(): string {
  return randomBytes(32).toString("base64url");
}

/** sha256 em hex minúsculo (o check da tabela exige `^[0-9a-f]{64}$`). */
export function hashTokenLink(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export type ResultadoLink = { ok: true; url: string; expiraEm: string } | { ok: false };

/**
 * Revoga os links ainda vivos deste operador neste pátio e grava um novo.
 * Recebe o cliente ADMIN: a tabela é fechada para anon/authenticated. Quem
 * chama já conferiu, com a sessão do gestor, que operador e pátio são da rede
 * dele.
 */
export async function criarLinkAcesso(
  admin: SupabaseClient,
  p: {
    tenantId: string;
    operadorId: string;
    patioId: string;
    origem: "onboarding" | "operadores";
    criadoPor: string | null;
    agora?: Date;
  },
): Promise<ResultadoLink> {
  const agora = p.agora ?? new Date();

  // Revoga antes de gravar. Se a revogação falhar, não grava: o req. 3 é "um
  // link vivo por operador e pátio", e o antigo continuaria valendo.
  const { error: erroRevoga } = await admin
    .from("operador_links_acesso")
    .update({ revogado_em: agora.toISOString() })
    .eq("operador_id", p.operadorId)
    .eq("patio_id", p.patioId)
    .is("usado_em", null)
    .is("revogado_em", null);
  if (erroRevoga) return { ok: false };

  const token = gerarTokenLink();
  const expiraEm = new Date(agora.getTime() + VALIDADE_MS).toISOString();
  const { error } = await admin.from("operador_links_acesso").insert({
    tenant_id: p.tenantId,
    operador_id: p.operadorId,
    patio_id: p.patioId,
    token_hash: hashTokenLink(token),
    origem: p.origem,
    expira_em: expiraEm,
    criado_por: p.criadoPor,
  });
  if (error) return { ok: false };

  return { ok: true, url: urlEntrar(token), expiraEm };
}
