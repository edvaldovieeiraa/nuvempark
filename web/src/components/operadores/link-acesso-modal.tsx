"use client";

import { useState, useTransition } from "react";
import { Link2, Loader2 } from "lucide-react";
import { gerarLinkAcesso, type ResultadoLinkAcesso } from "@/app/painel/operadores/actions";
import { Folha } from "@/components/ui/folha";
import { PainelLinkAcesso } from "@/components/operadores/link-acesso-painel";

/**
 * "Enviar link de acesso" de um operador: gera o link (revogando o anterior)
 * e abre a folha com QR e WhatsApp. Cada toque gera um link novo — é o que o
 * gestor quer quando o operador perdeu o anterior ou trocou de celular.
 */
export function BotaoLinkAcesso({
  operador,
  patioId,
}: {
  operador: { id: string; nome: string };
  patioId: string;
}) {
  const [pendente, comecar] = useTransition();
  const [resultado, setResultado] = useState<ResultadoLinkAcesso | null>(null);

  function gerar() {
    comecar(async () => {
      try {
        setResultado(await gerarLinkAcesso(operador.id, patioId));
      } catch {
        setResultado({
          ok: false,
          msg: "Não foi possível gerar o link. Verifique a conexão e tente de novo.",
        });
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={gerar}
        disabled={pendente}
        aria-label={`Enviar link de acesso para ${operador.nome}`}
        title="Enviar link de acesso ao app"
        className="h-10 min-w-10 sm:h-[30px] sm:min-w-0 px-2.5 rounded-[9px] justify-center inline-flex items-center gap-1.5 text-xs font-bold text-brand-700 hover:bg-brand-50 disabled:opacity-60 transition-colors"
      >
        {pendente ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
        <span className="hidden sm:inline">Enviar link</span>
      </button>

      <Folha
        aberta={resultado !== null}
        onFechar={() => setResultado(null)}
        titulo={`Link de acesso de ${operador.nome}`}
        largura={420}
      >
        {resultado?.ok ? (
          <div className="py-2">
            <p className="mb-5 text-sm text-texto-2">
              Com este link, {operador.nome.split(" ")[0]} entra no app do{" "}
              <b>{resultado.patioNome}</b> sem digitar código, usuário nem senha.
            </p>
            <PainelLinkAcesso
              url={resultado.url}
              expiraEm={resultado.expiraEm}
              operadorNome={resultado.operadorNome}
              patioNome={resultado.patioNome}
              qrTamanho={200}
            />
          </div>
        ) : resultado ? (
          <p className="py-2 text-sm text-perigo font-semibold">{resultado.msg}</p>
        ) : null}
      </Folha>
    </>
  );
}
