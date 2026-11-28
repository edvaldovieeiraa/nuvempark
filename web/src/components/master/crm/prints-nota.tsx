"use client";

import { X } from "lucide-react";
import { LIMITE_PRINTS } from "@/lib/crm/anexos";
import { FOCO } from "@/components/master/crm/cores-estagio";

export type PrintColado = { id: string; blob: Blob; url: string; largura: number; altura: number };

/**
 * Miniaturas dos prints colados, antes de salvar (design, tela 2 e revisão 1,
 * item 16). Ficam dentro da borda do campo, com o "×" no canto de dentro.
 */
export function PrintsNota({
  id,
  prints,
  bloqueado,
  onRemover,
}: {
  id: string;
  prints: PrintColado[];
  bloqueado: boolean;
  onRemover: (id: string) => void;
}) {
  if (prints.length === 0) return null;
  return (
    <div className="flex flex-wrap items-end gap-2 px-2.5 pb-2.5">
      <ul id={id} className="flex flex-wrap gap-2" aria-label="Prints da nota">
        {prints.map((p, i) => (
          <li key={p.id} className="relative w-16 h-[84px] rounded-lg overflow-hidden border border-borda bg-fundo">
            {/* eslint-disable-next-line @next/next/no-img-element -- blob: local, sem otimização */}
            <img src={p.url} alt={`Print ${i + 1}`} className="w-full h-full object-cover object-top" />
            <button
              type="button"
              aria-label={`Tirar o print ${i + 1} da nota`}
              aria-disabled={bloqueado || undefined}
              onClick={() => !bloqueado && onRemover(p.id)}
              className={`absolute top-1 right-1 w-7 h-7 grid place-items-center rounded-full bg-noite/80 text-white hover:bg-noite ${FOCO}`}
            >
              <X className="w-3.5 h-3.5" strokeWidth={3} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <span className="ml-auto text-xs font-semibold text-texto-2 tabular-nums">
        {prints.length}/{LIMITE_PRINTS} prints
      </span>
    </div>
  );
}
