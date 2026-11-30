import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { TarifaResumo } from "./regras-horario";

/**
 * Chave do servidor que libera o editor de regras de horário (spec req. 13a).
 * Só liga depois que o app com suporte (1.0.2+) estiver aprovado na App Store
 * E na Google Play: antes disso, uma tabela com regras sumiria dos aparelhos.
 */
export function regrasHorarioLiberado(): boolean {
  return process.env.REGRAS_HORARIO_LIBERADO === "1";
}

export type AparelhoSemSuporte = {
  id: string;
  nome: string;
  sistema: string | null;
  appVersao: string | null;
  ultimoAcesso: string | null;
};

/** Ativo = não revogado e sincronizou nos últimos 7 dias (plano, tarefa 6.5). */
const JANELA_ATIVO_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Aparelhos ativos do pátio que não declararam `regras_horario_v2` (ou mais) no último
 * bootstrap (spec req. 12). Banco sem a db/52 → lista vazia (e a chave não
 * deve estar ligada nesse caso).
 */
export async function aparelhosSemSuporte(
  sb: SupabaseClient,
  patioId: string,
): Promise<AparelhoSemSuporte[] | null> {
  const desde = new Date(Date.now() - JANELA_ATIVO_MS).toISOString();
  const { data, error } = await sb
    .from("dispositivos")
    .select("id, apelido, nome, fabricante, modelo, so_versao, app_versao, ultimo_acesso")
    .eq("patio_id", patioId)
    .eq("status", "ativo")
    .eq("suporta_regras_horario", false)
    .gte("ultimo_acesso", desde)
    .order("ultimo_acesso", { ascending: false });
  // null = não deu para saber (quem salva trata como "pedir confirmação").
  if (error || !data) return null;
  return data.map((d) => {
    const modelo = [d.fabricante, d.modelo].filter(Boolean).join(" ");
    const sistema = [modelo, d.so_versao].filter(Boolean).join(" · ");
    return {
      id: d.id as string,
      nome: (d.apelido as string | null) || (d.nome as string | null) || modelo || "Aparelho sem nome",
      sistema: sistema || null,
      appVersao: (d.app_versao as string | null) ?? null,
      ultimoAcesso: (d.ultimo_acesso as string | null) ?? null,
    };
  });
}

/**
 * Tarifas ativas do pátio no formato da confirmação do req. 13. Só com a
 * chave ligada: seleciona `regras_horario` (db/52). Erro → lista vazia.
 */
export async function tarifasResumoDoPatio(
  sb: SupabaseClient,
  patioId: string,
): Promise<TarifaResumo[]> {
  const { data, error } = await sb
    .from("tarifas")
    .select(
      "id, nome, tipo_veiculo, modalidade, ordem, visivel_operador, vigencia_inicio, vigencia_fim, tarifa_atraso_id, regras_horario",
    )
    .eq("patio_id", patioId)
    .eq("ativo", true)
    .order("ordem");
  if (error) console.error("[regras-horario] tarifasResumoDoPatio:", error);
  if (error || !data) return [];
  return data as TarifaResumo[];
}
