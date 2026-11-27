"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Plus, Undo2 } from "lucide-react";
import {
  normalizarRegra,
  regraDePartida,
  regrasListradas,
  type ErroRegra,
  type PrecoBase,
  type RegraJson,
} from "@/lib/regras-horario";
import type { TarifaSim } from "@/lib/tarifa-engine";
import { CartaoRegra, type DegrauEdit } from "./cartao-regra";
import { MapaSemana } from "./mapa-semana";
import { COR_TEXTO_2, cssBtnOutline, cssSection } from "./estilos";

/** Dá uma chave local a cada degrau (as do banco não têm). */
export function comChaves(regras: RegraJson[]): RegraJson[] {
  return regras.map((r) => ({
    ...r,
    degraus: (r.degraus as DegrauEdit[]).map((d) => (d.k ? d : { ...d, k: crypto.randomUUID() })),
  }));
}

/**
 * O que vai para o campo oculto e para o simulador: normalizada como a API
 * grava (sem as chaves locais; adicional R$ 0 grava 60 min). Sem isso o motor
 * descartaria uma regra com "a cada" vazio e adicional zero.
 */
export function semChaves(regras: RegraJson[]): RegraJson[] {
  return regras.map(normalizarRegra);
}

type Desfazer = { msg: string; antes: RegraJson[]; abertos: string[] };

/**
 * Seção "Regras de horário" do formulário de tarifa avulsa (spec req. 14;
 * design, telas 1 e 2). A lista mora no formulário (o simulador e o campo
 * oculto `regras_horario` também a usam); aqui ficam os cartões, o mapa, a
 * faixa de erros e o "Desfazer".
 */
export function RegrasHorarioSecao({
  regras,
  erros,
  aoMudar,
  base,
  precoBase,
  tentouSalvar,
}: {
  regras: RegraJson[];
  erros: ErroRegra[];
  aoMudar: (regras: RegraJson[]) => void;
  /** Preço base atual do formulário (para o exemplo dos cartões). */
  base: TarifaSim;
  /** Lê o preço base do formulário na hora de "Adicionar regra". */
  precoBase: () => PrecoBase;
  tentouSalvar: boolean;
}) {
  // Uma regra só: já abre. Várias: fechadas, o resumo basta.
  const [abertos, setAbertos] = useState<string[]>(() => (regras.length === 1 ? [regras[0]!.id] : []));
  const [desfazer, setDesfazer] = useState<Desfazer | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const listradas = regrasListradas(regras);
  const porRegra = (id: string) => erros.filter((e) => e.regraId === id);
  const comErro = regras.filter((r) => porRegra(r.id).length > 0);

  function avisarRemocao(msg: string) {
    setDesfazer({ msg, antes: regras, abertos });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setDesfazer(null), 6000);
  }

  function adicionar() {
    setDesfazer(null);
    const nova = comChaves([regraDePartida(regras, precoBase(), crypto.randomUUID())])[0]!;
    aoMudar([...regras, nova]);
    setAbertos((a) => [...a, nova.id]);
    // Foco no nome da regra nova, depois de ela aparecer.
    requestAnimationFrame(() => document.getElementById(`${nova.id}-nome`)?.focus());
  }

  function irPara(id: string) {
    setAbertos((a) => (a.includes(id) ? a : [...a, id]));
    requestAnimationFrame(() => {
      const el = document.getElementById(`regra-${id}`);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.getElementById(`${id}-nome`)?.focus({ preventScroll: true });
    });
  }

  return (
    <div
      // Enter num campo do cartão não pode salvar a tarifa no meio da edição.
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
      }}
    >
      <div style={cssSection}>Regras de horário</div>
      <p style={{ margin: "6px 0 0", fontSize: 12, color: COR_TEXTO_2, lineHeight: 1.5 }}>
        Preço diferente por horário e dia da semana. Fora destes horários vale o preço base. O app
        escolhe a regra pelo horário; o operador continua escolhendo só a tabela.
      </p>

      {comErro.length > 0 && (
        <div
          role={tentouSalvar ? "alert" : undefined}
          style={{
            marginTop: 12,
            display: "flex",
            gap: 12,
            alignItems: "flex-start",
            padding: "12px 14px",
            borderRadius: 12,
            background: "#FEF2F2",
            border: "1px solid #FECACA",
            color: "#991B1B",
          }}
        >
          <AlertCircle aria-hidden="true" style={{ width: 18, height: 18, flexShrink: 0, marginTop: 1 }} />
          <div style={{ fontSize: 13, lineHeight: 1.5 }}>
            <strong>
              {tentouSalvar ? "Não deu para salvar: " : "Falta corrigir: "}
              {erros.length} {erros.length === 1 ? "problema" : "problemas"} em {comErro.length}{" "}
              {comErro.length === 1 ? "regra" : "regras"}.
            </strong>{" "}
            {comErro.map((r, i) => (
              <span key={r.id}>
                {i > 0 && " · "}
                {/* Botão e não link: link dispara o aviso de "sair sem salvar". */}
                <button
                  type="button"
                  onClick={() => irPara(r.id)}
                  style={{
                    border: "none",
                    background: "none",
                    padding: "6px 0",
                    color: "#991B1B",
                    fontWeight: 700,
                    textDecoration: "underline",
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  {r.nome.trim() || "Regra sem nome"} ({porRegra(r.id).length})
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      <MapaSemana regras={regras} />

      {regras.length > 0 && (
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
          {regras.map((r, i) => (
            <CartaoRegra
              key={r.id}
              regra={r}
              regras={regras}
              erros={porRegra(r.id)}
              listrada={listradas.has(r.id)}
              aberto={abertos.includes(r.id)}
              aoAlternar={() =>
                setAbertos((a) => (a.includes(r.id) ? a.filter((x) => x !== r.id) : [...a, r.id]))
              }
              aoMudar={(nova) => {
                // Editou depois de remover: o "Desfazer" voltaria a lista antiga
                // e apagaria esta edição. Some o aviso.
                setDesfazer(null);
                aoMudar(regras.map((x, j) => (j === i ? nova : x)));
              }}
              aoRemover={() => {
                avisarRemocao(`Regra ${r.nome.trim() || "sem nome"} removida`);
                aoMudar(regras.filter((_, j) => j !== i));
              }}
              aoRemoverDegrau={(d) => {
                avisarRemocao(`Degrau ${d + 1} da ${r.nome.trim() || "regra"} removido`);
                aoMudar(
                  regras.map((x, j) => (j === i ? { ...x, degraus: x.degraus.filter((_, k) => k !== d) } : x)),
                );
              }}
              base={base}
            />
          ))}
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        <button type="button" onClick={adicionar} style={{ ...cssBtnOutline, height: 44 }}>
          <Plus style={{ width: 15, height: 15 }} />
          Adicionar regra
        </button>
      </div>

      {/* Aviso de remoção com "Desfazer" (design, decisão 7). */}
      <div aria-live="polite" style={{ position: "fixed", left: 16, right: 16, bottom: 16, zIndex: 80, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
        {desfazer && (
          <div
            style={{
              pointerEvents: "auto",
              display: "flex",
              alignItems: "center",
              gap: 12,
              maxWidth: 480,
              padding: "6px 6px 6px 16px",
              borderRadius: 12,
              background: "#1F2937",
              color: "#fff",
              fontSize: 13,
              boxShadow: "0 12px 32px -12px rgba(16,27,20,.45)",
            }}
          >
            <span style={{ flexGrow: 1 }}>{desfazer.msg}</span>
            <button
              type="button"
              onClick={() => {
                aoMudar(desfazer.antes);
                setAbertos(desfazer.abertos);
                setDesfazer(null);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                height: 44,
                padding: "0 14px",
                borderRadius: 9,
                border: "none",
                background: "rgba(255,255,255,.12)",
                color: "#fff",
                fontWeight: 700,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              <Undo2 aria-hidden="true" style={{ width: 15, height: 15 }} />
              Desfazer
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
