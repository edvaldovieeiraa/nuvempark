"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, MessageCircle, Smartphone } from "lucide-react";
import { mensagemWhatsApp, urlWhatsApp } from "@/lib/link-acesso";

/**
 * O link de acesso pronto para ir ao celular do operador: QR, WhatsApp e
 * copiar. Usado no fim do assistente e em Cadastros → Operadores.
 *
 * A mensagem leva SÓ o link (spec link-acesso-operador, req. 7): o objetivo é
 * a senha deixar de passar pelo WhatsApp. O QR é gerado no navegador.
 */
export function PainelLinkAcesso({
  url,
  expiraEm,
  operadorNome,
  patioNome,
  qrTamanho = 168,
}: {
  url: string;
  expiraEm: string;
  operadorNome: string;
  patioNome: string;
  qrTamanho?: number;
}) {
  const [qr, setQr] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    QRCode.toDataURL(url, { width: 480, margin: 1 })
      .then(setQr)
      .catch(() => setQr(null));
  }, [url]);

  const mensagem = mensagemWhatsApp({ operadorNome, patioNome, url });

  async function copiar() {
    try {
      await navigator.clipboard.writeText(mensagem);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <div className="flex flex-col items-center text-center">
      {qr ? (
        /* eslint-disable-next-line @next/next/no-img-element -- data: URI gerado no cliente */
        <img
          src={qr}
          alt={`QR code do link de acesso de ${operadorNome}`}
          style={{ width: qrTamanho, height: qrTamanho }}
          className="rounded-xl border border-borda bg-white"
        />
      ) : (
        <div style={{ width: qrTamanho, height: qrTamanho }} className="rounded-xl border border-borda bg-fundo" />
      )}

      <p className="mt-3 flex items-start gap-1.5 text-xs leading-snug text-texto-2 max-w-[300px]">
        <Smartphone className="w-3.5 h-3.5 mt-px shrink-0 text-brand-600" />
        <span>
          Leia com o celular <b>de quem vai operar</b>, não com o seu: o primeiro celular que entra
          ocupa o aparelho incluso do pátio.
        </span>
      </p>

      <div className="mt-4 w-full grid gap-2">
        <a
          href={urlWhatsApp(mensagem)}
          target="_blank"
          rel="noopener noreferrer"
          className="h-11 w-full rounded-xl bg-gradient-to-r from-brand-600 to-brand-500 text-sm font-bold text-white inline-flex items-center justify-center gap-2 shadow-[var(--shadow-brand)] hover:brightness-110 transition-all"
        >
          <MessageCircle className="w-4 h-4" />
          Enviar pelo WhatsApp
        </a>
        <button
          type="button"
          onClick={copiar}
          className="h-10 w-full rounded-xl border border-borda text-xs font-bold text-texto-2 inline-flex items-center justify-center gap-1.5 hover:border-brand-300 hover:text-brand-700 transition-all"
        >
          {copiado ? <Check className="w-3.5 h-3.5 text-brand-600" /> : <Copy className="w-3.5 h-3.5" />}
          {copiado ? "Mensagem copiada" : "Copiar mensagem com o link"}
        </button>
      </div>

      <p className="mt-3 text-[11px] text-texto-3">
        Vale até <b>{formatarValidade(expiraEm)}</b> e funciona uma vez. Precisa de outro? Gere de
        novo: o anterior deixa de valer.
      </p>
    </div>
  );
}

/** "sáb., 30/11, 14:30" no fuso do navegador do gestor. */
function formatarValidade(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}
