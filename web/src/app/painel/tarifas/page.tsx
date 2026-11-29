import { createClient } from "@/lib/supabase/server";
import { resolverPatio } from "@/lib/patio-scope";
import { TarifasClient } from "@/components/tarifas/tarifas-client";
import { SemPatio } from "@/components/sem-patio";
import { temRegras } from "@/lib/regras-horario";
import {
  aparelhosSemSuporte,
  regrasHorarioLiberado,
} from "@/lib/regras-horario-servidor";

export const dynamic = "force-dynamic";

export default async function TarifasPage({
  searchParams,
}: {
  searchParams: Promise<{ patio?: string }>;
}) {
  const { patio } = await searchParams;
  const { patioId, patioNome } = await resolverPatio(patio);
  if (!patioId) return <SemPatio />;

  const supabase = await createClient();
  const { data: tarifas } = await supabase
    .from("tarifas")
    .select("*")
    .eq("patio_id", patioId)
    .eq("ativo", true)
    .order("ordem")
    .order("nome");

  // Faixa de aviso (design, tela 4): chave ligada, alguma tabela com regras e
  // aparelho ativo sem suporte. `regras_horario` vem do select("*") só
  // depois da db/52; sem a coluna, temRegras dá falso.
  const lista = tarifas ?? [];
  const algumaComRegras = lista.some((t) => temRegras(t));
  let semSuporte: NonNullable<Awaited<ReturnType<typeof aparelhosSemSuporte>>> = [];
  let tiposDoPatio: string[] = [];
  if (regrasHorarioLiberado() && algumaComRegras) {
    const [aparelhos, { data: config }] = await Promise.all([
      aparelhosSemSuporte(supabase, patioId),
      supabase.from("patio_config").select("tipos_veiculo").eq("patio_id", patioId).maybeSingle(),
    ]);
    semSuporte = aparelhos ?? [];
    tiposDoPatio = Array.isArray(config?.tipos_veiculo)
      ? (config.tipos_veiculo as string[])
      : ["carro", "moto", "caminhonete", "van"];
  }

  return (
    <TarifasClient
      aparelhosSemSuporte={semSuporte}
      tiposDoPatio={tiposDoPatio}
      tarifas={lista}
      patioId={patioId}
      patioNome={patioNome ?? ""}
    />
  );
}
