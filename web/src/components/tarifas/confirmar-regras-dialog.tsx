"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Smartphone } from "lucide-react";
import type { AparelhoSemSuporte } from "@/lib/regras-horario-servidor";
import type { EfeitosNoAppAntigo } from "@/lib/regras-horario";
import { nomeAmigavel } from "@/lib/nome-amigavel";
import { COR_TEXTO_2 } from "./estilos";

const diaBrasilia = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const horaBrasilia = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

/** "hoje às 14:02", "ontem às 22:10", "em 20/11/2026 às 09:15" (Brasília). */
export function quandoSincronizou(iso: string | null, agora = new Date()): string {
  if (!iso) return "sem sincronização registrada";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "sem sincronização registrada";
  const dia = diaBrasilia.format(d);
  const hora = horaBrasilia.format(d);
  if (dia === diaBrasilia.format(agora)) return `sincronizou hoje às ${hora}`;
  if (dia === diaBrasilia.format(new Date(agora.getTime() - 86_400_000))) return `sincronizou ontem às ${hora}`;
  return `sincronizou em ${dia} às ${hora}`;
}

/** Frases do efeito nos aparelhos sem suporte (spec req. 13), todas juntas. */
export function frasesDosEfeitos(nomeTabela: string, efeitos: EfeitosNoAppAntigo): string[] {
  const frases = efeitos.porTipo.map(({ tipo, sobra }) => {
    const t = nomeAmigavel(tipo).toLowerCase();
    return sobra
      ? `A tabela ${nomeTabela} some desses aparelhos, e eles cobram ${t} pela tabela ${sobra.nome} sem avisar.`
      : `A tabela ${nomeTabela} some desses aparelhos. Como não sobra outra tabela para ${t}, a saída de ${t} fica travada nesses aparelhos ("Nenhuma tarifa vigente para este veículo") até o app ser atualizado.`;
  });
  for (const h of efeitos.hospedes) {
    frases.push(
      `A ${h.nome} cobra o atraso pela tabela ${nomeTabela}. Sem ela, o atraso de ${h.nome} passa a ser cobrado em diárias inteiras (ou por outra tabela avulsa) nesses aparelhos.`,
    );
  }
  return frases;
}

/**
 * Confirmação ao salvar uma tabela que passa a ter regras com aparelhos sem
 * suporte no pátio (spec req. 13; design, tela 3). O botão principal é
 * "Voltar sem salvar".
 */
export function ConfirmarRegrasDialog({
  aparelhos,
  nomeTabela,
  efeitos,
  aoVoltar,
  aoConfirmar,
}: {
  aparelhos: AparelhoSemSuporte[];
  nomeTabela: string;
  efeitos: EfeitosNoAppAntigo;
  aoVoltar: () => void;
  aoConfirmar: () => void;
}) {
  const voltarRef = useRef<HTMLButtonElement>(null);
  const caixaRef = useRef<HTMLDivElement>(null);
  // `aoVoltar` muda a cada render do formulário: guardado num ref, o efeito
  // roda só ao abrir e não puxa o foco de volta para "Voltar sem salvar".
  const aoVoltarRef = useRef(aoVoltar);
  useEffect(() => {
    aoVoltarRef.current = aoVoltar;
  });
  useEffect(() => {
    const quemAbriu = document.activeElement as HTMLElement | null;
    voltarRef.current?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        aoVoltarRef.current();
        return;
      }
      // Foco preso no diálogo (Tab e Shift+Tab dão a volta).
      if (e.key !== "Tab" || !caixaRef.current) return;
      const focaveis = caixaRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focaveis.length === 0) return;
      const primeiro = focaveis[0]!;
      const ultimo = focaveis[focaveis.length - 1]!;
      if (e.shiftKey && document.activeElement === primeiro) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primeiro.focus();
      }
    };
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("keydown", tecla);
      quemAbriu?.focus?.();
    };
  }, []);

  const n = aparelhos.length;
  const frases = frasesDosEfeitos(nomeTabela, efeitos);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[90] grid place-items-center p-4"
      style={{ background: "rgba(16,27,20,.5)", backdropFilter: "blur(4px)" }}
      onClick={aoVoltar}
    >
      <motion.div
        ref={caixaRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmar-regras-titulo"
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 16 }}
        transition={{ type: "spring", stiffness: 380, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90dvh] overflow-y-auto"
        style={{
          background: "#fff",
          borderRadius: 18,
          boxShadow: "0 24px 64px -16px rgba(16,27,20,.25)",
          padding: 22,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
          <span
            aria-hidden="true"
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: "#FEF3C7",
              color: "#92400E",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Smartphone style={{ width: 20, height: 20 }} />
          </span>
          <div>
            <h2 id="confirmar-regras-titulo" style={{ margin: 0, fontSize: 17, fontWeight: 800, lineHeight: 1.3, color: "#1F2937" }}>
              {n === 1
                ? "1 aparelho deste pátio ainda não entende regras de horário"
                : `${n} aparelhos deste pátio ainda não entendem regras de horário`}
            </h2>
            <div style={{ fontSize: 13, color: COR_TEXTO_2, marginTop: 4 }}>
              {n === 1 ? "Ele está" : "Eles estão"} com uma versão antiga do app NuvemPark.
            </div>
          </div>
        </div>

        <ul style={{ listStyle: "none", margin: 0, padding: 0, border: "1px solid #E4E8EC", borderRadius: 12 }}>
          {aparelhos.map((a, i) => (
            <li
              key={a.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "12px 14px",
                borderTop: i > 0 ? "1px solid #EEF1F3" : undefined,
              }}
            >
              <div style={{ flexGrow: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: "#1F2937" }}>{a.nome}</div>
                <div style={{ fontSize: 12, color: COR_TEXTO_2 }}>
                  {[a.sistema, a.appVersao ? `app ${a.appVersao}` : null, quandoSincronizou(a.ultimoAcesso)]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, color: "#92400E", background: "#FEF3C7", borderRadius: 999, padding: "4px 10px" }}>
                App antigo
              </span>
            </li>
          ))}
        </ul>

        <div
          style={{
            background: "#FFFBEB",
            border: "1px solid #FDE68A",
            borderRadius: 12,
            padding: "14px 16px",
            fontSize: 13,
            lineHeight: 1.55,
            color: "#78350F",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <strong>
            O que acontece {n === 1 ? "nele" : "neles"} menos de 1 minuto depois de salvar, com o app aberto:
          </strong>
          <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
            {frases.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>

        <div style={{ fontSize: 13, color: COR_TEXTO_2, lineHeight: 1.5 }}>
          Para resolver: atualize o NuvemPark pela Google Play ou App Store{" "}
          {n === 1 ? "nesse aparelho. Ele sai" : "nesses aparelhos. Eles saem"} desta lista na próxima
          sincronização.{" "}
          {/* Nova aba: sair desta página perderia a tabela não salva. */}
          <Link href="/painel/dispositivos" target="_blank" rel="noopener" style={{ fontWeight: 700, color: "#15803D", textDecoration: "underline" }}>
            Ver aparelhos
          </Link>
        </div>

        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={aoConfirmar}
            style={{
              height: 44,
              padding: "0 16px",
              borderRadius: 11,
              border: "1.5px solid #F59E0B",
              background: "#fff",
              fontSize: 13,
              fontWeight: 700,
              color: "#92400E",
              cursor: "pointer",
            }}
          >
            Entendi, salvar mesmo assim
          </button>
          <button
            ref={voltarRef}
            type="button"
            onClick={aoVoltar}
            style={{
              height: 44,
              padding: "0 18px",
              borderRadius: 11,
              border: "none",
              background: "linear-gradient(90deg,#16A34A,#22C55E)",
              fontSize: 13,
              fontWeight: 700,
              color: "#fff",
              cursor: "pointer",
              boxShadow: "0 8px 22px -8px rgba(22,163,74,.5)",
            }}
          >
            Voltar sem salvar
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
