import { describe, expect, it } from 'vitest';
import { avaliarLink, hashTokenLink, tokenLinkValido, type LinkAcessoRow } from './link-acesso.js';

const AGORA = new Date('2026-11-29T12:00:00Z');

const link = (over: Partial<LinkAcessoRow> = {}): LinkAcessoRow => ({
  id: 'l1',
  tenant_id: 't1',
  operador_id: 'op1',
  patio_id: 'p1',
  expira_em: '2026-11-30T12:00:00Z',
  device_uuid: null,
  usado_em: null,
  revogado_em: null,
  ...over,
});

describe('hashTokenLink', () => {
  it('é o sha256 em hex minúsculo (o check da tabela exige ^[0-9a-f]{64}$)', () => {
    // Vetor fixo (sha256 de "a"): o mesmo valor vai no teste da web, que gera o
    // hash gravado no banco. Se os dois lados divergirem, nenhum link funciona.
    expect(hashTokenLink('a')).toBe('ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb');
    expect(hashTokenLink('q3J0Zm9vYmFyYmF6cXV4cXV1eHF1dXhxdXV4cXV1eHE')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('tokenLinkValido', () => {
  it('aceita base64url de 43 caracteres (32 bytes)', () => {
    expect(tokenLinkValido('q3J0Zm9vYmFyYmF6cXV4cXV1eHF1dXhxdXV4cXV1eHE')).toBe(true);
  });

  it('recusa curto, longo, com caractere fora do base64url ou com espaço', () => {
    expect(tokenLinkValido('curto')).toBe(false);
    expect(tokenLinkValido('a'.repeat(200))).toBe(false);
    expect(tokenLinkValido('q3J0Zm9vYmFyYmF6cXV4cXV1eHF1dXhxdXV4cXV1eH+')).toBe(false);
    expect(tokenLinkValido('q3J0Zm9vYmFyYmF6cXV4cXV1eHF1dXhxdXV4cXV1e E')).toBe(false);
  });
});

describe('avaliarLink', () => {
  it('link novo, sem aparelho: ok e pede amarração', () => {
    expect(avaliarLink(link(), 'dev-1', AGORA)).toEqual({ ok: true, amarrar: true });
  });

  it('link já amarrado ao mesmo aparelho: ok sem amarrar (aparelho que esperou liberação)', () => {
    expect(avaliarLink(link({ device_uuid: 'dev-1' }), 'dev-1', AGORA)).toEqual({ ok: true, amarrar: false });
  });

  it('link amarrado a outro aparelho: outro_aparelho', () => {
    expect(avaliarLink(link({ device_uuid: 'dev-2' }), 'dev-1', AGORA)).toEqual({
      ok: false,
      motivo: 'outro_aparelho',
    });
  });

  it('vencido: expirado (no instante exato da expiração já vale como vencido)', () => {
    expect(avaliarLink(link({ expira_em: '2026-11-29T11:59:59Z' }), 'dev-1', AGORA)).toEqual({
      ok: false,
      motivo: 'expirado',
    });
    expect(avaliarLink(link({ expira_em: AGORA.toISOString() }), 'dev-1', AGORA)).toMatchObject({
      motivo: 'expirado',
    });
  });

  it('usado vence qualquer outro motivo (é o que o operador precisa ouvir)', () => {
    expect(
      avaliarLink(
        link({ usado_em: '2026-11-29T10:00:00Z', expira_em: '2026-11-29T11:00:00Z', device_uuid: 'dev-2' }),
        'dev-1',
        AGORA,
      ),
    ).toEqual({ ok: false, motivo: 'usado' });
  });

  it('revogado (substituído por um link mais novo)', () => {
    expect(avaliarLink(link({ revogado_em: '2026-11-29T11:00:00Z' }), 'dev-1', AGORA)).toEqual({
      ok: false,
      motivo: 'revogado',
    });
  });

  it('revogado vem antes de expirado e de outro aparelho', () => {
    expect(
      avaliarLink(
        link({ revogado_em: '2026-11-29T11:00:00Z', expira_em: '2026-11-29T11:30:00Z', device_uuid: 'dev-2' }),
        'dev-1',
        AGORA,
      ),
    ).toMatchObject({ motivo: 'revogado' });
  });

  it('expirado vem antes de outro aparelho', () => {
    expect(
      avaliarLink(link({ expira_em: '2026-11-29T11:00:00Z', device_uuid: 'dev-2' }), 'dev-1', AGORA),
    ).toMatchObject({ motivo: 'expirado' });
  });
});
