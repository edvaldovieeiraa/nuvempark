"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { registrarAuditoria, diffCampos, brl } from "@/lib/auditoria";
import {
  normalizarRegra,
  problemaNoFormato,
  temRegras,
  validarRegras,
  type RegraJson,
} from "@/lib/regras-horario";
import {
  aparelhosSemSuporte,
  regrasHorarioLiberado,
} from "@/lib/regras-horario-servidor";

export type Resultado = {
  ok: boolean;
  msg: string;
  /**
   * A tabela passa a ter regras e o pátio tem aparelhos sem suporte: o
   * formulário abre a confirmação (spec req. 13) e reenvia com
   * `confirmou_aparelhos=1`.
   */
  confirmar?: boolean;
} | null;

const ROTULOS: Record<string, string> = {
  nome: "nome",
  tipo_veiculo: "tipo",
  fracao_inicial_minutos: "fração inicial (min)",
  fracao_inicial_valor: "valor inicial",
  fracao_adicional_minutos: "fração adicional (min)",
  fracao_adicional_valor: "valor adicional",
  teto_diaria: "teto diária",
  tolerancia_minutos: "tolerância (min)",
  pernoite_valor: "pernoite",
  pernoite_hora_inicio: "pernoite início (h)",
  pernoite_hora_fim: "pernoite fim (h)",
  modalidade: "modalidade",
  diaria_valor: "valor da diária",
  diaria_horas: "duração da diária (h)",
  tarifa_atraso_id: "tabela do atraso",
};
const FMT: Record<string, (v: unknown) => string> = {
  fracao_inicial_valor: brl,
  fracao_adicional_valor: brl,
  teto_diaria: brl,
  pernoite_valor: brl,
  diaria_valor: brl,
};

/**
 * Campos da tarifa conforme a modalidade.
 *
 * Hóspede (db/42): valor e duração da diária + tabela avulsa do atraso. As
 * frações NÃO vão — o formulário as esconde nesse modo e o banco mantém os
 * padrões dele (as colunas são NOT NULL). Tipo "Todos os tipos" não vale para
 * hóspede: a tabela do atraso é escolhida entre as avulsas de UM tipo.
 */
/**
 * Regras de horário do formulário (campo oculto `regras_horario`, JSON).
 * Chave desligada: a coluna não é tocada, e regras enviadas são recusadas.
 * Ligada: normaliza e valida de novo (o formulário já validou) — req. 1 e 3.
 */
function lerRegras(
  formData: FormData,
): { ok: true; regras: RegraJson[] | undefined } | { ok: false; msg: string } {
  const bruto = formData.get("regras_horario");
  if (bruto === null || String(bruto).trim() === "") return { ok: true, regras: undefined };
  let lista: unknown;
  try {
    lista = JSON.parse(String(bruto));
  } catch {
    return { ok: false, msg: "As regras de horário vieram num formato inválido." };
  }
  if (!Array.isArray(lista)) {
    return { ok: false, msg: "As regras de horário vieram num formato inválido." };
  }
  if (!regrasHorarioLiberado()) {
    return lista.length === 0
      ? { ok: true, regras: undefined }
      : { ok: false, msg: "As regras de horário ainda não estão liberadas para o seu painel." };
  }
  const problema = problemaNoFormato(lista);
  if (problema) return { ok: false, msg: problema };
  const regras = (lista as RegraJson[]).map((r) =>
    normalizarRegra({
      id: String(r?.id ?? ""),
      nome: String(r?.nome ?? ""),
      dias: Array.isArray(r?.dias) ? r.dias.map(Number) : [],
      hora_inicio: String(r?.hora_inicio ?? ""),
      hora_fim: String(r?.hora_fim ?? ""),
      cobrar_do_inicio: r?.cobrar_do_inicio === true,
      degraus: Array.isArray(r?.degraus) ? r.degraus : [],
      adicional_minutos: Number(r?.adicional_minutos),
      adicional_valor: Number(r?.adicional_valor),
    }),
  );
  if (regras.some((r) => !r.id)) {
    return { ok: false, msg: "As regras de horário vieram num formato inválido." };
  }
  const erros = validarRegras(regras);
  if (erros.length > 0) {
    const r = regras.find((x) => x.id === erros[0]!.regraId);
    return { ok: false, msg: `Regra "${r?.nome || "sem nome"}": ${erros[0]!.mensagem}` };
  }
  return { ok: true, regras };
}

/**
 * Confirmação do req. 13: a tabela passa de zero para uma ou mais regras e o
 * pátio tem aparelhos ativos sem suporte. Conferida AQUI também, para não
 * depender só do formulário.
 */
async function precisaConfirmar(
  sb: Awaited<ReturnType<typeof createClient>>,
  formData: FormData,
  patioId: string | null,
  regrasAntes: unknown,
  regrasDepois: RegraJson[] | undefined,
): Promise<boolean> {
  if (!regrasDepois || regrasDepois.length === 0) return false;
  if (temRegras({ regras_horario: regrasAntes })) return false;
  if (formData.get("confirmou_aparelhos") === "1") return false;
  if (!patioId) return false;
  // Sem conseguir consultar os aparelhos, pede a confirmação: melhor um aviso
  // a mais do que salvar sem avisar quem ainda está no app antigo.
  const aparelhos = await aparelhosSemSuporte(sb, patioId);
  return aparelhos === null || aparelhos.length > 0;
}

const MSG_CONFIRMAR =
  "Há aparelhos que ainda não entendem regras de horário. Confira o que acontece com eles antes de salvar.";

function lerValores(
  formData: FormData,
): { ok: true; valores: Record<string, unknown>; nome: string; tipoVeiculo: string } | { ok: false; msg: string } {
  const num = (k: string) => Number(String(formData.get(k)).replace(",", "."));
  const nome = String(formData.get("nome") || "Padrão");
  const tipoVeiculo = String(formData.get("tipo_veiculo") || "carro");
  const modalidade = String(formData.get("modalidade") || "avulso");

  if (modalidade === "hospede") {
    const diariaValor = num("diaria_valor");
    const diariaHoras = num("diaria_horas");
    if (!Number.isFinite(diariaValor) || diariaValor <= 0) {
      return { ok: false, msg: "Informe o valor da diária." };
    }
    if (!Number.isInteger(diariaHoras) || diariaHoras < 1 || diariaHoras > 168) {
      return { ok: false, msg: "A duração da diária vai de 1 a 168 horas." };
    }
    if (tipoVeiculo === "ambos") {
      return { ok: false, msg: "Tabela de hóspede é por tipo de veículo: escolha um tipo." };
    }
    const atraso = String(formData.get("tarifa_atraso_id") || "");
    return {
      ok: true,
      nome,
      tipoVeiculo,
      valores: {
        nome,
        tipo_veiculo: tipoVeiculo,
        modalidade: "hospede",
        diaria_valor: diariaValor,
        diaria_horas: diariaHoras,
        tarifa_atraso_id: atraso || null,
        // Hóspede não tem regras de horário (req. 2). Só com a chave ligada:
        // ela pressupõe a db/52 aplicada.
        ...(regrasHorarioLiberado() ? { regras_horario: [] } : {}),
      },
    };
  }

  const regras = lerRegras(formData);
  if (!regras.ok) return regras;

  return {
    ok: true,
    nome,
    tipoVeiculo,
    valores: {
      nome,
      tipo_veiculo: tipoVeiculo,
      modalidade: "avulso",
      diaria_valor: null,
      diaria_horas: null,
      tarifa_atraso_id: null,
      fracao_inicial_minutos: num("fracao_inicial_minutos"),
      fracao_inicial_valor: num("fracao_inicial_valor"),
      fracao_adicional_minutos: num("fracao_adicional_minutos"),
      fracao_adicional_valor: num("fracao_adicional_valor"),
      teto_diaria: num("teto_diaria"),
      tolerancia_minutos: num("tolerancia_minutos"),
      pernoite_valor: num("pernoite_valor"),
      pernoite_hora_inicio: num("pernoite_hora_inicio"),
      pernoite_hora_fim: num("pernoite_hora_fim"),
      ...(regras.regras !== undefined ? { regras_horario: regras.regras } : {}),
    },
  };
}

/** "regras de horário 0 → 2" para a auditoria (o diff genérico não compara listas). */
function resumoRegras(antes: unknown, depois: unknown): string | null {
  if (depois === undefined) return null;
  const a = Array.isArray(antes) ? antes : [];
  const d = Array.isArray(depois) ? depois : [];
  if (JSON.stringify(a) === JSON.stringify(d)) return null;
  return `regras de horário ${a.length} → ${d.length}`;
}

export async function criarTarifa(
  _prev: Resultado,
  formData: FormData,
): Promise<Resultado> {
  const sb = await createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const tenantId = (user?.app_metadata as { tenant_id?: string })?.tenant_id;
  if (!tenantId) return { ok: false, msg: "Sessão sem rede vinculada." };

  const patioId = String(formData.get("patio_id"));
  const lidos = lerValores(formData);
  if (!lidos.ok) return { ok: false, msg: lidos.msg };
  const { valores, nome, tipoVeiculo } = lidos;

  if (
    await precisaConfirmar(
      sb,
      formData,
      patioId,
      [],
      valores.regras_horario as RegraJson[] | undefined,
    )
  ) {
    return { ok: false, msg: MSG_CONFIRMAR, confirmar: true };
  }

  const { error } = await sb
    .from("tarifas")
    .insert({ tenant_id: tenantId, patio_id: patioId, ...valores });

  if (error) {
    console.error("[painel/tarifas] criarTarifa:", error);
    return { ok: false, msg: "Não foi possível criar a tarifa." };
  }

  await registrarAuditoria({
    modulo: "tarifas",
    acao: "criou",
    patioId,
    descricao: `Criou a tarifa "${nome}" (${tipoVeiculo})`,
    dados: valores,
  });

  revalidatePath("/painel/tarifas");
  return { ok: true, msg: `Tarifa "${nome}" criada com sucesso.` };
}

export async function atualizarTarifa(
  _prev: Resultado,
  formData: FormData,
): Promise<Resultado> {
  const sb = await createClient();
  // Sessão antes de qualquer trabalho com o formulário.
  const {
    data: { user },
  } = await sb.auth.getUser();
  const tenantId = (user?.app_metadata as { tenant_id?: string })?.tenant_id;
  if (!tenantId) return { ok: false, msg: "Sessão sem rede vinculada." };

  const id = String(formData.get("id"));
  const lidos = lerValores(formData);
  if (!lidos.ok) return { ok: false, msg: lidos.msg };
  const { valores, nome, tipoVeiculo } = lidos;

  // Estado anterior para o diff antes→depois. `regras_horario` (db/52) só com
  // a chave ligada: ela pressupõe a migração aplicada.
  const { data: antes } = await sb
    .from("tarifas")
    .select(
      `patio_id, nome, tipo_veiculo, modalidade, diaria_valor, diaria_horas, tarifa_atraso_id, fracao_inicial_minutos, fracao_inicial_valor, fracao_adicional_minutos, fracao_adicional_valor, teto_diaria, tolerancia_minutos, pernoite_valor, pernoite_hora_inicio, pernoite_hora_fim${regrasHorarioLiberado() ? ", regras_horario" : ""}`,
    )
    .eq("id", id)
    .maybeSingle();
  const anterior = antes as Record<string, unknown> | null;

  if (
    await precisaConfirmar(
      sb,
      formData,
      (anterior?.patio_id as string | undefined) ?? null,
      anterior?.regras_horario,
      valores.regras_horario as RegraJson[] | undefined,
    )
  ) {
    return { ok: false, msg: MSG_CONFIRMAR, confirmar: true };
  }

  const { error } = await sb.from("tarifas").update(valores).eq("id", id);
  if (error) {
    console.error("[painel/tarifas] atualizarTarifa:", error);
    return { ok: false, msg: "Não foi possível salvar a tarifa." };
  }

  const dif = anterior
    ? diffCampos(anterior, valores, ROTULOS, FMT)
    : { mudou: false, resumo: "", antes: {}, depois: {} };
  const mudouRegras = resumoRegras(anterior?.regras_horario, valores.regras_horario);
  if (mudouRegras) {
    dif.mudou = true;
    dif.resumo = [dif.resumo, mudouRegras].filter(Boolean).join("; ");
    dif.antes = { ...dif.antes, regras_horario: anterior?.regras_horario ?? [] };
    dif.depois = { ...dif.depois, regras_horario: valores.regras_horario };
  }
  await registrarAuditoria({
    modulo: "tarifas",
    acao: "alterou",
    patioId: (anterior?.patio_id as string | undefined) ?? null,
    descricao: dif.mudou
      ? `Alterou a tarifa "${nome}" (${tipoVeiculo}): ${dif.resumo}`
      : `Salvou a tarifa "${nome}" (${tipoVeiculo}) sem mudança de valores`,
    dados: { antes: dif.antes, depois: dif.depois },
  });

  revalidatePath("/painel/tarifas");
  return {
    ok: true,
    msg: `Tarifa "${nome}" atualizada — vale já na próxima cobrança do app.`,
  };
}

/**
 * Salva a nova ordem das tarifas (a ordem que o app mostra os chips e o app
 * pré-seleciona a primeira). Recebe os ids na ordem desejada.
 */
export async function reordenarTarifas(ids: string[]): Promise<Resultado> {
  const sb = await createClient();
  const updates = await Promise.all(
    ids.map((id, i) => sb.from("tarifas").update({ ordem: i }).eq("id", id)),
  );
  if (updates.some((u) => u.error))
    return { ok: false, msg: "Não foi possível salvar a ordem." };

  const { data: patio } = await sb
    .from("tarifas")
    .select("patio_id")
    .eq("id", ids[0] ?? "")
    .maybeSingle();
  await registrarAuditoria({
    modulo: "tarifas",
    acao: "reordenou",
    patioId: (patio?.patio_id as string | undefined) ?? null,
    descricao: `Reordenou as tarifas (${ids.length} no total)`,
    dados: { ordem: ids },
  });

  revalidatePath("/painel/tarifas");
  return { ok: true, msg: "Ordem das tarifas atualizada." };
}

export async function desativarTarifa(id: string): Promise<Resultado> {
  const sb = await createClient();
  const { data: antes } = await sb
    .from("tarifas")
    .select("nome, tipo_veiculo, patio_id")
    .eq("id", id)
    .maybeSingle();

  const { error } = await sb.from("tarifas").update({ ativo: false }).eq("id", id);
  if (error) return { ok: false, msg: "Não foi possível desativar." };

  await registrarAuditoria({
    modulo: "tarifas",
    acao: "removeu",
    patioId: (antes?.patio_id as string | undefined) ?? null,
    descricao: `Desativou a tarifa "${antes?.nome ?? "?"}" (${antes?.tipo_veiculo ?? "?"})`,
    dados: { id },
  });

  revalidatePath("/painel/tarifas");
  return { ok: true, msg: "Tarifa desativada." };
}
