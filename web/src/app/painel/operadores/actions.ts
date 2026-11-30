"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { createClient } from "@/lib/supabase/server";
import { registrarAuditoria } from "@/lib/auditoria";
import { createAdminClient } from "@/lib/supabase/admin";
import { criarLinkAcesso } from "@/lib/link-acesso-servidor";
import { linkAcessoLiberado } from "@/lib/link-acesso";

export type Resultado = { ok: boolean; msg: string } | null;

export async function criarOperador(
  _prev: Resultado,
  formData: FormData,
): Promise<Resultado> {
  const sb = await createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const tenantId = (user?.app_metadata as { tenant_id?: string })?.tenant_id;
  if (!tenantId) return { ok: false, msg: "Sessão sem rede vinculada." };

  const nome = String(formData.get("nome") || "").trim();
  const usuario = String(formData.get("usuario") || "").trim().toUpperCase();
  const senha = String(formData.get("senha") || "");
  const patioId = String(formData.get("patio_id") || "");

  if (!nome || !usuario)
    return { ok: false, msg: "Preencha nome e usuário." };
  if (senha.length < 6)
    return { ok: false, msg: "A senha precisa de pelo menos 6 caracteres." };
  if (!patioId)
    return { ok: false, msg: "Pátio não identificado." };

  const senhaHash = bcrypt.hashSync(senha, 10);

  const { data: op, error } = await sb
    .from("operadores")
    .insert({ tenant_id: tenantId, nome, usuario, senha_hash: senhaHash })
    .select("id")
    .single();
  if (error || !op)
    return {
      ok: false,
      msg: error?.code === "23505"
        ? `Já existe um operador com o usuário ${usuario}.`
        : "Não foi possível criar o operador.",
    };

  const { error: erroVinculo } = await sb.from("operador_patios").insert({
    operador_id: op.id,
    patio_id: patioId,
    tenant_id: tenantId,
  });
  if (erroVinculo)
    return { ok: false, msg: "Operador criado, mas falhou o vínculo com o pátio." };

  // Auditoria — NUNCA loga a senha/hash, só o fato.
  await registrarAuditoria({
    modulo: "operadores",
    acao: "criou",
    patioId: null, // operador é da rede (tenant), vinculado a pátios
    descricao: `Criou o operador "${nome}" (login ${usuario}) com acesso a 1 pátio`,
    dados: { usuario, nome, patio_id: patioId },
  });

  revalidatePath("/painel/operadores");
  return { ok: true, msg: `Operador ${nome} criado. Login: ${usuario}.` };
}

export async function alternarAtivo(
  id: string,
  ativoAtual: boolean,
): Promise<Resultado> {
  const sb = await createClient();
  const { data: antes } = await sb
    .from("operadores")
    .select("nome, usuario")
    .eq("id", id)
    .maybeSingle();

  const { error } = await sb
    .from("operadores")
    .update({ ativo: !ativoAtual })
    .eq("id", id);
  if (error) return { ok: false, msg: "Não foi possível alterar o status." };

  await registrarAuditoria({
    modulo: "operadores",
    acao: "alterou",
    patioId: null,
    descricao: `${ativoAtual ? "Desativou" : "Reativou"} o operador "${antes?.nome ?? "?"}" (login ${antes?.usuario ?? "?"})`,
    dados: { id, ativo: !ativoAtual },
  });

  revalidatePath("/painel/operadores");
  return {
    ok: true,
    msg: ativoAtual ? "Operador desativado." : "Operador reativado.",
  };
}

export type ResultadoLinkAcesso =
  | { ok: true; url: string; expiraEm: string; operadorNome: string; patioNome: string }
  | { ok: false; msg: string };

/**
 * Gera o link de acesso de um operador num pátio (spec link-acesso-operador,
 * req. 6). Confere com a sessão do gestor (RLS) que operador e pátio são da
 * rede dele e estão ligados; só então grava com o cliente admin, porque a
 * tabela é fechada para anon/authenticated.
 *
 * SEM revalidatePath, de propósito: qualquer revalidação re-renderiza a página
 * atual na mesma resposta, e o quadro com o QR fecharia sozinho (o mesmo bug
 * da tela final do assistente).
 */
export async function gerarLinkAcesso(
  operadorId: string,
  patioId: string,
): Promise<ResultadoLinkAcesso> {
  const sb = await createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const tenantId = (user?.app_metadata as { tenant_id?: string })?.tenant_id;
  if (!user || !tenantId) return { ok: false, msg: "Sessão sem rede vinculada." };
  if (!linkAcessoLiberado(tenantId)) {
    return { ok: false, msg: "O link de acesso ainda não está disponível para a sua rede." };
  }

  const [lidoOperador, lidoVinculo, lidoPatio] = await Promise.all([
    sb.from("operadores").select("id, nome, ativo").eq("id", operadorId).maybeSingle(),
    sb
      .from("operador_patios")
      .select("operador_id")
      .eq("operador_id", operadorId)
      .eq("patio_id", patioId)
      .maybeSingle(),
    sb.from("patios").select("id, nome, ativo").eq("id", patioId).maybeSingle(),
  ]);

  const erroLeitura = lidoOperador.error ?? lidoVinculo.error ?? lidoPatio.error;
  if (erroLeitura) {
    console.error("[link de acesso] leitura falhou:", erroLeitura.message);
    return { ok: false, msg: "Não foi possível gerar o link. Tente de novo." };
  }
  const operador = lidoOperador.data;
  const vinculo = lidoVinculo.data;
  const patio = lidoPatio.data;
  if (!operador || !patio || !vinculo) return { ok: false, msg: "Operador ou pátio não encontrado." };
  if (!operador.ativo) return { ok: false, msg: "Ative o operador antes de mandar o link." };
  if (!patio.ativo) return { ok: false, msg: "Este pátio está desativado." };

  let r: Awaited<ReturnType<typeof criarLinkAcesso>>;
  try {
    r = await criarLinkAcesso(createAdminClient(), {
      tenantId,
      operadorId,
      patioId,
      origem: "operadores",
      criadoPor: user.id,
    });
  } catch (e) {
    console.error("[link de acesso] criação falhou:", (e as Error)?.message);
    r = { ok: false };
  }
  if (!r.ok) return { ok: false, msg: "Não foi possível gerar o link. Tente de novo." };

  await registrarAuditoria({
    modulo: "operadores",
    acao: "gerou_link_acesso",
    patioId,
    descricao: `Gerou link de acesso ao app para "${operador.nome}" no pátio "${patio.nome}"`,
    // Nunca o link nem o token: o link é uma credencial de login.
    dados: { operador_id: operadorId, expira_em: r.expiraEm },
  });

  return { ok: true, url: r.url, expiraEm: r.expiraEm, operadorNome: operador.nome, patioNome: patio.nome };
}
