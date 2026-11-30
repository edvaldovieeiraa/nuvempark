"use server";

import bcrypt from "bcryptjs";
import { createClient } from "@/lib/supabase/server";
import { registrarAuditoria } from "@/lib/auditoria";
import { createAdminClient } from "@/lib/supabase/admin";
import { criarLinkAcesso } from "@/lib/link-acesso-servidor";
import { linkAcessoLiberado } from "@/lib/link-acesso";
import { mapearTarifa, type TarifaOnboarding } from "@/lib/simulador/tarifa-onboarding";

export type DadosOnboarding = {
  patio: { nome: string; qtdVagas: number };
  /**
   * Tarifa (opcional — o gestor pode pular e criar depois). Simplificada
   * (60/60, sem teto) ou, com os três campos opcionais, a tabela que veio do
   * simulador do site. Regras em `lib/simulador/tarifa-onboarding.ts`.
   */
  tarifa?: TarifaOnboarding;
  /** Cupom do ticket impresso (opcional — default: nome do pátio no cabeçalho). */
  impressao?: { cabecalho: string[]; rodape: string[] };
  /** Primeiro operador do app (opcional). */
  operador?: { nome: string; usuario: string; senha: string };
};

export type ResultadoOnboarding =
  | {
      ok: true;
      codigo: string;
      patioNome: string;
      operadorUsuario: string | null;
      /**
       * Link de acesso do operador criado no passo 4 (entra logado no app).
       * null sem operador, ou enquanto a rede não estiver liberada
       * (LINK_ACESSO em lib/app-links.ts) — aí a tela final é a de sempre.
       */
      linkAcesso: { url: string; expiraEm: string } | null;
      /** Etapas opcionais que falharam sem impedir o pátio. */
      avisos: string[];
    }
  | { ok: false; msg: string };

/**
 * Conclui o onboarding do gestor recém-cadastrado: cria o primeiro pátio
 * (+ config default com tipos de veículo e formas de pagamento), uma tarifa
 * simplificada e o primeiro operador do app — tudo numa chamada, no fim do
 * wizard. O pátio é obrigatório; tarifa e operador são opcionais e, se
 * falharem, não desfazem o pátio (viram avisos).
 */
export async function concluirOnboarding(
  dados: DadosOnboarding,
): Promise<ResultadoOnboarding> {
  const sb = await createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const tenantId = (user?.app_metadata as { tenant_id?: string })?.tenant_id;
  if (!tenantId) return { ok: false, msg: "Sessão sem rede vinculada." };

  const nome = dados.patio.nome.trim();
  if (nome.length < 2)
    return { ok: false, msg: "Informe o nome do seu estacionamento." };
  const qtdVagas = Math.max(0, Math.floor(dados.patio.qtdVagas || 0));

  // 1) Pátio (o código de acesso de 4 dígitos nasce por trigger no banco)
  const { data: patio, error: erroPatio } = await sb
    .from("patios")
    .insert({ tenant_id: tenantId, nome, qtd_vagas: qtdVagas })
    .select("id, codigo_acesso")
    .single();
  if (erroPatio || !patio)
    return { ok: false, msg: "Não foi possível criar o pátio. Tente de novo." };

  // Config default do pátio (tipos de veículo e formas de pagamento de fábrica)
  // + cupom do ticket: usa o que o gestor escreveu no wizard, ou o nome do pátio.
  const linhas = (arr: string[] | undefined, fallback: string[]) => {
    const limpas = (arr ?? [])
      .map((l) => l.trim().slice(0, 48))
      .filter(Boolean)
      .slice(0, 4);
    return limpas.length ? limpas : fallback;
  };
  await sb.from("patio_config").insert({
    patio_id: patio.id,
    tenant_id: tenantId,
    patio_ativo: true,
    ticket_cabecalho: linhas(dados.impressao?.cabecalho, [nome]),
    ticket_rodape: linhas(dados.impressao?.rodape, []),
  });

  const avisos: string[] = [];

  // 2) Tarifa (vale para todos os tipos; refina depois). Pernoite desligado;
  //    teto desligado na simplificada, o da calculadora quando veio de lá.
  const AVISO_TARIFA = "A tarifa não pôde ser criada — crie em Cadastros → Tarifas.";
  const mapa = mapearTarifa(dados.tarifa);
  let tarifaCriada: "padrao" | "calculadora" | null = null;
  if (mapa.tipo === "invalida") {
    avisos.push(AVISO_TARIFA);
  } else if (mapa.tipo === "ok") {
    const { error } = await sb.from("tarifas").insert({
      tenant_id: tenantId,
      patio_id: patio.id,
      nome: "Tabela padrão",
      tipo_veiculo: "ambos",
      ...mapa.linha,
      pernoite_valor: 0,
      pernoite_hora_inicio: 22,
      pernoite_hora_fim: 8,
    });
    if (error) avisos.push(AVISO_TARIFA);
    else tarifaCriada = mapa.daCalculadora ? "calculadora" : "padrao";
  }

  // 3) Primeiro operador do app
  let operadorUsuario: string | null = null;
  let operadorId: string | null = null;
  if (dados.operador) {
    const op = dados.operador;
    const usuario = op.usuario.trim().toUpperCase();
    if (op.nome.trim() && usuario && op.senha.length >= 6) {
      const { data: novoOp, error } = await sb
        .from("operadores")
        .insert({
          tenant_id: tenantId,
          nome: op.nome.trim(),
          usuario,
          senha_hash: bcrypt.hashSync(op.senha, 10),
        })
        .select("id")
        .single();
      if (error || !novoOp) {
        avisos.push(
          error?.code === "23505"
            ? `Já existe um operador "${usuario}" — crie outro em Cadastros → Operadores.`
            : "O operador não pôde ser criado — crie em Cadastros → Operadores.",
        );
      } else {
        const { error: erroVinculo } = await sb.from("operador_patios").insert({
          operador_id: novoOp.id,
          patio_id: patio.id,
          tenant_id: tenantId,
        });
        if (erroVinculo)
          avisos.push("Operador criado, mas o vínculo com o pátio falhou — confira em Operadores.");
        else {
          operadorUsuario = usuario;
          operadorId = novoOp.id;
        }
      }
    }
  }

  // 4) Link de acesso do operador (spec link-acesso-operador, req. 5). Falhar
  //    aqui não desfaz nada: a tela final cai no jeito antigo (QR da loja +
  //    código, usuário e senha).
  let linkAcesso: { url: string; expiraEm: string } | null = null;
  if (operadorId && linkAcessoLiberado(tenantId)) {
    // try/catch: o pátio e o operador já estão gravados. Se a action lançasse
    // aqui, o gestor veria erro, tentaria de novo e criaria pátio duplicado.
    try {
      const r = await criarLinkAcesso(createAdminClient(), {
        tenantId,
        operadorId,
        patioId: patio.id,
        origem: "onboarding",
        criadoPor: user?.id ?? null,
      });
      if (r.ok) linkAcesso = { url: r.url, expiraEm: r.expiraEm };
    } catch (e) {
      console.error("[onboarding] link de acesso não gerado (segue sem link):", (e as Error)?.message);
    }
  }

  await registrarAuditoria({
    modulo: "patios",
    acao: "criou",
    patioId: null,
    descricao: `Onboarding: criou o pátio "${nome}"${
      tarifaCriada === "calculadora" ? " + tarifa da calculadora do site" : tarifaCriada ? " + tarifa padrão" : ""
    }${operadorUsuario ? ` + operador ${operadorUsuario}` : ""}`,
    dados: {
      nome,
      qtd_vagas: qtdVagas,
      via: "onboarding",
      ...(tarifaCriada ? { tarifa_origem: tarifaCriada } : {}),
    },
  });

  // SEM revalidatePath aqui, de propósito. Qualquer revalidação numa Server
  // Action re-renderiza a rota atual na mesma resposta (server-actions.md,
  // "single-roundtrip"). Como /painel só mostra o assistente quando não há
  // pátio, o re-render trocava o assistente pelo dashboard e a tela final
  // (QR code + código/usuário/senha do operador) sumia antes de ser lida.
  // As telas afetadas são force-dynamic e não usam cache; o botão "Abrir meu
  // painel" (concluir → router.refresh) é quem atualiza o /painel.

  return {
    ok: true,
    codigo: String(patio.codigo_acesso ?? ""),
    patioNome: nome,
    operadorUsuario,
    linkAcesso,
    avisos,
  };
}
