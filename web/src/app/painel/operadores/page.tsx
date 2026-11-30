import { createClient } from "@/lib/supabase/server";
import { resolverPatio } from "@/lib/patio-scope";
import { OperadoresClient } from "@/components/operadores/operadores-client";
import { SemPatio } from "@/components/sem-patio";
import { linkAcessoLiberado } from "@/lib/link-acesso";

export const dynamic = "force-dynamic";

export default async function OperadoresPage({
  searchParams,
}: {
  searchParams: Promise<{ patio?: string }>;
}) {
  const { patio } = await searchParams;
  const { patioId, patioNome } = await resolverPatio(patio);
  if (!patioId) return <SemPatio />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const tenantId = (user?.app_metadata as { tenant_id?: string })?.tenant_id;

  // Operadores com acesso a ESTE pátio (via junção operador_patios).
  const { data: vinculos } = await supabase
    .from("operador_patios")
    .select("operador_id")
    .eq("patio_id", patioId);

  const ids = (vinculos ?? []).map((v) => v.operador_id);
  const { data: operadores } = ids.length
    ? await supabase
        .from("operadores")
        .select("id, nome, usuario, ativo, criado_em")
        .in("id", ids)
        .order("nome")
    : { data: [] };

  return (
    <OperadoresClient
      operadores={operadores ?? []}
      patioId={patioId}
      patioNome={patioNome ?? ""}
      linkLiberado={linkAcessoLiberado(tenantId)}
    />
  );
}
