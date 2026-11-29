import { createHash } from 'node:crypto';

/**
 * Link de acesso do operador (spec link-acesso-operador): o gestor gera no
 * painel um link de uso único; o app troca o token por uma sessão em
 * POST /auth/link. Aqui fica só a parte pura — hash e decisão sobre a linha
 * de operador_links_acesso. Quem lê e grava é a rota.
 */

/** Linha de operador_links_acesso com os campos que a troca usa. */
export interface LinkAcessoRow {
  id: string;
  tenant_id: string;
  operador_id: string;
  patio_id: string;
  expira_em: string;
  device_uuid: string | null;
  usado_em: string | null;
  revogado_em: string | null;
}

export type MotivoLinkEncerrado = 'usado' | 'revogado' | 'expirado' | 'outro_aparelho';

export type AvaliacaoLink =
  | { ok: true; /** o link ainda não tem aparelho: amarrar a este */ amarrar: boolean }
  | { ok: false; motivo: MotivoLinkEncerrado };

/**
 * sha256 em hex minúsculo. O banco guarda só isto (check `^[0-9a-f]{64}$`), e
 * o painel calcula o mesmo valor ao gerar o link: os dois lados têm de bater.
 */
export function hashTokenLink(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** O token que o painel gera: 32 bytes em base64url, sem padding (43 caracteres). */
export function tokenLinkValido(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

/**
 * Decide se o link ainda vale para este aparelho. A ordem dos motivos é a do
 * que o operador precisa ouvir: "já foi usado" e "foi substituído" explicam
 * melhor que "venceu", que explica melhor que "abriram em outro celular".
 */
export function avaliarLink(link: LinkAcessoRow, deviceUuid: string, agora: Date): AvaliacaoLink {
  if (link.usado_em) return { ok: false, motivo: 'usado' };
  if (link.revogado_em) return { ok: false, motivo: 'revogado' };
  if (new Date(link.expira_em).getTime() <= agora.getTime()) return { ok: false, motivo: 'expirado' };
  if (link.device_uuid && link.device_uuid !== deviceUuid) return { ok: false, motivo: 'outro_aparelho' };
  return { ok: true, amarrar: link.device_uuid === null };
}
