"use client";

import { Minus, Plus } from "lucide-react";
import type { Campo as NomeCampo } from "@/lib/simulador/constantes";

/**
 * Campo numérico do simulador: rótulo sempre visível, prefixo/sufixo dentro da
 * caixa, linha de ajuda e erro. O texto é do visitante; quem valida e reescreve
 * no formato brasileiro ao sair do campo é o `simulador.tsx` (via `limites.ts`).
 */
export type PropsCampo = {
  campo: NomeCampo;
  rotulo: string;
  texto: string;
  erro?: string;
  dica?: string;
  prefixo?: string;
  sufixo?: string;
  inteiro?: boolean;
  /** Rótulo só para leitor de tela (cartões das faixas, que já têm título). */
  rotuloOculto?: boolean;
  aoMudar: (campo: NomeCampo, texto: string) => void;
  aoSair: (campo: NomeCampo) => void;
};

/** O que cada bloco do simulador recebe da raiz para desenhar e editar campos. */
export type Ligacao = {
  textos: Record<NomeCampo, string>;
  erros: Partial<Record<NomeCampo, string>>;
  aoMudar: (campo: NomeCampo, texto: string) => void;
  aoSair: (campo: NomeCampo) => void;
  aoPassar: (campo: NomeCampo, delta: number) => void;
};

/** Atalho: props comuns de um campo a partir da ligação. */
export function ligar(l: Ligacao, campo: NomeCampo) {
  return { campo, texto: l.textos[campo], erro: l.erros[campo], aoMudar: l.aoMudar, aoSair: l.aoSair };
}

const idDo = (campo: NomeCampo) => `sim-${campo}`;

function Caixa(p: PropsCampo) {
  const id = idDo(p.campo);
  const descr = [p.dica ? `${id}-dica` : "", p.erro ? `${id}-erro` : ""].filter(Boolean).join(" ");
  return (
    <div className={`caixa${p.prefixo ? " com-pre" : ""}${p.sufixo ? " com-pos" : ""}`}>
      {p.prefixo ? <span className="pre" aria-hidden>{p.prefixo}</span> : null}
      <input
        id={id}
        inputMode={p.inteiro ? "numeric" : "decimal"}
        autoComplete="off"
        value={p.texto}
        aria-invalid={p.erro ? true : undefined}
        aria-describedby={descr || undefined}
        aria-label={p.rotuloOculto ? p.rotulo : undefined}
        onChange={(e) => p.aoMudar(p.campo, e.target.value)}
        onBlur={() => p.aoSair(p.campo)}
      />
      {p.sufixo ? <span className="pos" aria-hidden>{p.sufixo}</span> : null}
    </div>
  );
}

function Rodape({ campo, dica, erro }: Pick<PropsCampo, "campo" | "dica" | "erro">) {
  const id = idDo(campo);
  return (
    <>
      {dica ? <span className="dica" id={`${id}-dica`}>{dica}</span> : null}
      {erro ? <span className="erro" id={`${id}-erro`} role="alert">{erro}</span> : null}
    </>
  );
}

export function CampoNumero(p: PropsCampo) {
  return (
    <div className={`campo${p.erro ? " invalido" : ""}`}>
      {p.rotuloOculto ? null : <label htmlFor={idDo(p.campo)}>{p.rotulo}</label>}
      <Caixa {...p} />
      <Rodape campo={p.campo} dica={p.dica} erro={p.erro} />
    </div>
  );
}

/** Campo com − / + (alvos de 44 px). `passo` soma ao valor atual, dentro dos limites. */
export function CampoPasso(p: PropsCampo & { passo: number; aoPassar: (campo: NomeCampo, delta: number) => void }) {
  return (
    <div className={`campo${p.erro ? " invalido" : ""}`}>
      {p.rotuloOculto ? null : <label htmlFor={idDo(p.campo)}>{p.rotulo}</label>}
      <div className="passo">
        <button type="button" aria-label={`Diminuir ${p.rotulo}`} onClick={() => p.aoPassar(p.campo, -p.passo)}>
          <Minus size={18} aria-hidden />
        </button>
        <Caixa {...p} />
        <button type="button" aria-label={`Aumentar ${p.rotulo}`} onClick={() => p.aoPassar(p.campo, p.passo)}>
          <Plus size={18} aria-hidden />
        </button>
      </div>
      <Rodape campo={p.campo} dica={p.dica} erro={p.erro} />
    </div>
  );
}
