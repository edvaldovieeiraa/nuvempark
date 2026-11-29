import Link from "next/link";
import { ArrowRight, Calculator } from "lucide-react";
import { CAMINHO_SIMULADOR, SLUGS_POSTS_SIMULADOR } from "@/lib/simulador/constantes";

/**
 * "Faça a conta com os seus números" — leva o leitor dos posts de tarifa e
 * faturamento para o simulador (spec do simulador, req. 18).
 *
 * Fica LOGO DEPOIS do corpo do artigo: link no corpo passa mais autoridade que
 * link de rodapé, e quem acabou de ler a conta é quem mais quer refazê-la com
 * os próprios números. Só nos posts da lista — nos outros, não aparece.
 */
export function SimuladorNoPost({ slug }: { slug: string }) {
  if (!SLUGS_POSTS_SIMULADOR.includes(slug)) return null;
  return (
    <aside
      aria-label="Simulador de faturamento"
      className="mt-10 flex flex-col gap-4 rounded-2xl border border-borda bg-white p-6 sm:flex-row sm:items-center"
    >
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700" aria-hidden>
        <Calculator className="h-6 w-6" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-bold text-texto">Faça a conta com os seus números</p>
        <p className="mt-1 text-sm text-texto-2">
          Monte sua tabela de preços e veja o ticket médio, o faturamento e o lucro do mês no simulador gratuito.
        </p>
      </div>
      <Link
        href={CAMINHO_SIMULADOR}
        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-borda px-4 text-sm font-bold text-texto transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
      >
        Abrir o simulador
        <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </aside>
  );
}
