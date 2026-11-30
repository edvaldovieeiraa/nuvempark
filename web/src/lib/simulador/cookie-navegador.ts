/**
 * `np_simulacao` no navegador: gravar (simulador), ler e apagar (assistente).
 * Só chamar no cliente, depois da hidratação (usa `document` e `window`).
 * Nunca lança: levar a tabela é acessório e não pode quebrar o cadastro.
 */
import { dominioDoCookie } from "@/lib/crm/origem";
import { COOKIE_SIMULACAO, lerSimulacao, serializarSimulacao, textoCookie, type Simulacao } from "./cookie";

// Expressões literais: o Next só embute `NEXT_PUBLIC_*` assim.
const APP_HOST = process.env.NEXT_PUBLIC_APP_HOST;
const SITE_HOST = process.env.NEXT_PUBLIC_SITE_HOST;

function opcoes() {
  return {
    dominio: dominioDoCookie(APP_HOST, SITE_HOST, window.location.hostname),
    https: window.location.protocol === "https:",
  };
}

export function gravarSimulacao(s: Simulacao): void {
  try {
    document.cookie = textoCookie(serializarSimulacao(s), opcoes());
  } catch {}
}

export function lerSimulacaoDoNavegador(): Simulacao | null {
  try {
    const prefixo = COOKIE_SIMULACAO + "=";
    for (const parte of document.cookie.split(";")) {
      const p = parte.trim();
      if (p.startsWith(prefixo)) return lerSimulacao(p.slice(prefixo.length));
    }
  } catch {}
  return null;
}

export function apagarSimulacao(): void {
  try {
    document.cookie = textoCookie(null, opcoes());
  } catch {}
}
