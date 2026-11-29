/**
 * Limites dos campos do simulador — FONTE ÚNICA (spec req. 13a).
 *
 * A página, o leitor do fragmento (`fragmento.ts`), o validador do cookie da
 * Fase 2 e a server action do onboarding validam por esta tabela. Se um dia
 * divergirem, a calculadora aceita um número que a passagem para o cadastro
 * descarta sem avisar.
 *
 * O banco não tem CHECK nas colunas avulsas de `tarifas` (conferido em
 * 28/11/2026): o limite é nosso.
 *
 * TS puro: roda no servidor, no navegador e no vitest.
 */
import type { Campo, Valores } from "./constantes";

type Tipo = "inteiro" | "moeda" | "decimal1";
type Limite = { min: number; max: number; tipo: Tipo };

export const LIMITES: Record<Campo, Limite> = {
  tol: { min: 0, max: 120, tipo: "inteiro" },
  fiMin: { min: 1, max: 1440, tipo: "inteiro" },
  faMin: { min: 1, max: 1440, tipo: "inteiro" },
  fiVal: { min: 0, max: 9999.99, tipo: "moeda" },
  faVal: { min: 0, max: 9999.99, tipo: "moeda" },
  teto: { min: 0, max: 9999.99, tipo: "moeda" },
  vagas: { min: 0, max: 10000, tipo: "inteiro" },
  mens: { min: 0, max: 10000, tipo: "inteiro" },
  mensalidade: { min: 0, max: 99999.99, tipo: "moeda" },
  giro: { min: 0, max: 50, tipo: "decimal1" },
  dias: { min: 0, max: 31, tipo: "inteiro" },
  custos: { min: 0, max: 9999999.99, tipo: "moeda" },
  pct: { min: 0, max: 100, tipo: "decimal1" },
  f0: { min: 0, max: 100, tipo: "inteiro" },
  f1: { min: 0, max: 100, tipo: "inteiro" },
  f2: { min: 0, max: 100, tipo: "inteiro" },
  f3: { min: 0, max: 100, tipo: "inteiro" },
  ticketManual: { min: 0, max: 9999.99, tipo: "moeda" },
};

const CASAS: Record<Tipo, number> = { inteiro: 0, moeda: 2, decimal1: 1 };

/**
 * Número digitado em pt-BR. "12,50" e "12.50" = 12,5. Ponto seguido só de
 * grupos de 3 dígitos é milhar: "18.000" = 18 mil. Com vírgula, todo ponto é
 * milhar: "18.000,50". Aceita "R$" na frente. Vazio ou texto → null.
 */
export function lerNumeroBR(texto: string): number | null {
  let s = texto.replace(/\s/g, "").replace(/^R\$/i, "");
  if (s === "") return null;
  if (s.includes(",")) {
    if (s.split(",").length > 2) return null;
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

const fmt = (min: number, max: number) =>
  new Intl.NumberFormat("pt-BR", { minimumFractionDigits: min, maximumFractionDigits: max });

export type Validacao = { ok: true; valor: number } | { ok: false; erro: string };

/** Mensagens na língua do dono de pátio (PRODUCT.md). */
export function validarCampo(campo: Campo, entrada: string | number): Validacao {
  const l = LIMITES[campo];
  const v = typeof entrada === "number" ? entrada : lerNumeroBR(entrada);
  if (v === null || !Number.isFinite(v)) return { ok: false, erro: "Digite um número." };
  const casas = CASAS[l.tipo];
  if (v < l.min) return { ok: false, erro: `O mínimo é ${fmt(0, casas).format(l.min)}.` };
  if (v > l.max) return { ok: false, erro: `O máximo é ${fmt(casas, casas).format(l.max)}.` };
  if (l.tipo === "inteiro" && !Number.isInteger(v)) return { ok: false, erro: "Use um número inteiro." };
  const fator = 10 ** casas;
  if (Math.abs(Math.round(v * fator) - v * fator) > 1e-6) {
    return { ok: false, erro: casas === 2 ? "Use no máximo 2 casas depois da vírgula." : "Use no máximo 1 casa depois da vírgula." };
  }
  return { ok: true, valor: v };
}

/** Regras entre campos. Vazio = tudo certo. */
export function errosCruzados(v: Valores): Partial<Record<Campo, string>> {
  const erros: Partial<Record<Campo, string>> = {};
  if (v.mens > v.vagas) erros.mens = "Mais mensalistas do que vagas no pátio.";
  return erros;
}

/** Valor reescrito no campo quando a pessoa sai dele (6 → "6,00"). */
export function formatarCampo(campo: Campo, valor: number): string {
  const tipo = LIMITES[campo].tipo;
  if (tipo === "moeda") return fmt(2, 2).format(valor);
  if (campo === "giro") return fmt(1, 1).format(valor);
  if (tipo === "decimal1") return fmt(0, 1).format(valor);
  return String(valor);
}

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** O único formatador de dinheiro da página. O Intl separa "R$" com  . */
export function brl(valor: number): string {
  return BRL.format(valor);
}

/** 45 → "45 min", 120 → "2 h", 270 → "4h30". */
export function duracao(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h}h${String(m).padStart(2, "0")}`;
}

/** Número em pt-BR com N casas fixas (giro, fórmulas). */
export function numBR(valor: number, casas = 0): string {
  return fmt(casas, casas).format(valor);
}
