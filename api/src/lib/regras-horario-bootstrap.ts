/**
 * Quais tabelas vão para o app no bootstrap (spec regras-horario-tarifa,
 * req. 11–12 e Revisão 12).
 *
 * O app declara em `?modalidades=` a versão das regras que entende
 * (`regras_horario_v<N>`). Abaixo de VERSAO_MINIMA_COM_REGRAS (2), o app não
 * recebe NENHUMA tabela com regras: sem token ele ignoraria os horários, e o v1
 * (1.0.2 a 1.0.4) cobraria do jeito antigo — antes da emenda de 2026-11-29 a
 * 1ª fração recomeçava em cada trecho — e daria valor diferente do QR. A
 * partir do v2, a tabela vai se todas as regras têm `requer` <= N.
 *
 * Tabela sem regras (ou banco sem a coluna) vai para todo mundo, como hoje.
 */
import { regrasDoJson } from './tarifa-trechos.js';

const TOKEN = /^regras_horario_v(\d+)$/;

/** Menor versão de app que recebe tabela com regras (cálculo v2). */
export const VERSAO_MINIMA_COM_REGRAS = 2;

/** Maior versão de regras declarada em `modalidades` (0 = nenhuma). */
export function versaoRegrasDeclarada(modalidades: string): number {
  let versao = 0;
  for (const parte of modalidades.split(',')) {
    const m = TOKEN.exec(parte.trim());
    if (m) versao = Math.max(versao, Number(m[1]));
  }
  return versao;
}

/** A tabela pode ir para um app que entende regras até `versao`. */
export function tarifaVaiParaApp(
  tarifa: { regras_horario?: unknown },
  versao: number,
): boolean {
  const bruto = tarifa.regras_horario;
  if (versao < VERSAO_MINIMA_COM_REGRAS) {
    // App sem regras ou com o cálculo v1: qualquer item na lista tira a
    // tabela, mesmo malformado — na dúvida, não cobrar algo que tem horário
    // de um jeito diferente do QR e do painel.
    return !temItens(bruto);
  }
  return regrasDoJson(bruto).every((r) => r.requer <= versao);
}

function temItens(bruto: unknown): boolean {
  if (Array.isArray(bruto)) return bruto.length > 0;
  if (typeof bruto === 'string') {
    try {
      const v: unknown = JSON.parse(bruto);
      return Array.isArray(v) && v.length > 0;
    } catch {
      return false;
    }
  }
  return false;
}
