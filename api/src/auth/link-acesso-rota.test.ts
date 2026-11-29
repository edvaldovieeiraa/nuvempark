import { beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

// env precisa existir ANTES de link-acesso-rota.ts → sessao-operador.ts → jwt.ts → env.ts.
process.env.SUPABASE_URL ||= 'https://exemplo.supabase.co';
process.env.SUPABASE_ANON_KEY ||= 'anon';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'service';
process.env.SUPABASE_JWT_SECRET ||= 'segredo-de-teste-com-16+';
process.env.NUVEMPARK_JWT_SECRET ||= 'segredo-de-teste-com-16+';

import type { DepsLink } from './link-acesso-rota.js';
import type { AparelhoAprovado, ContextoSessao, Recusa } from './sessao-operador.js';
import { hashTokenLink } from '../lib/link-acesso.js';

let trocarLinkPorSessao: typeof import('./link-acesso-rota.js').trocarLinkPorSessao;

beforeAll(async () => {
  ({ trocarLinkPorSessao } = await import('./link-acesso-rota.js'));
});

/* -------------------------------------------------------------------------
 * Cliente admin falso: grava cada chamada (com a ordem global) e responde
 * pelo `responder`. Cobre a cadeia que a rota usa: select/update, eq/is/gt,
 * select depois do update e maybeSingle.
 * ---------------------------------------------------------------------- */

interface Chamada {
  tabela: string;
  op: 'select' | 'update';
  payload?: Record<string, unknown>;
  filtros: Record<string, unknown>;
}
type Resposta = { data?: unknown; error?: { message: string } | null };

const TOKEN = 'q3J0Zm9vYmFyYmF6cXV4cXV1eHF1dXhxdXV4cXV1eHE';
const AGORA = new Date('2026-11-29T12:00:00Z');

const LINK = {
  id: 'l1',
  tenant_id: 't1',
  operador_id: 'op1',
  patio_id: 'p1',
  expira_em: '2026-11-30T12:00:00Z',
  device_uuid: null as string | null,
  usado_em: null as string | null,
  revogado_em: null as string | null,
};

interface Cenario {
  link?: Partial<typeof LINK> | null;
  /** Releitura do link depois de perder a amarração. */
  linkRelido?: Partial<typeof LINK>;
  amarraPega?: boolean;
  gastoPega?: boolean;
  tenant?: { id: string; nome: string; ativo: boolean } | null;
  patio?: { id: string; tenant_id: string; ativo: boolean; codigo_acesso: string | null } | null;
  operador?: { id: string; tenant_id: string; nome: string; usuario: string; ativo: boolean } | null;
  erroBusca?: boolean;
  /** Tabela cuja leitura falha (erro de banco). */
  erroEm?: 'tenants' | 'patios' | 'operadores' | 'releitura';
  recusaAparelho?: Recusa;
  emissaoFalha?: boolean;
}

function montar(cen: Cenario = {}) {
  const ordem: string[] = [];
  const chamadas: Chamada[] = [];
  let leiturasLink = 0;

  const responder = (c: Chamada): Resposta => {
    if (c.op === 'select' && c.tabela === cen.erroEm) return { error: { message: 'caiu' } };
    if (c.tabela === 'operador_links_acesso' && c.op === 'select') {
      leiturasLink++;
      if (cen.erroBusca) return { error: { message: 'caiu' } };
      if (leiturasLink > 1 && cen.erroEm === 'releitura') return { error: { message: 'caiu' } };
      if (cen.link === null) return { data: null };
      if (leiturasLink > 1 && cen.linkRelido) return { data: { ...LINK, ...cen.link, ...cen.linkRelido } };
      return { data: { ...LINK, ...cen.link } };
    }
    if (c.tabela === 'operador_links_acesso' && c.op === 'update') {
      if ('device_uuid' in (c.payload ?? {})) return { data: cen.amarraPega === false ? null : { id: 'l1' } };
      if ('usado_em' in (c.payload ?? {})) return { data: cen.gastoPega === false ? null : { id: 'l1' } };
    }
    if (c.tabela === 'tenants') {
      return { data: cen.tenant === undefined ? { id: 't1', nome: 'Rede 1', ativo: true } : cen.tenant };
    }
    if (c.tabela === 'patios') {
      return {
        data: cen.patio === undefined ? { id: 'p1', tenant_id: 't1', ativo: true, codigo_acesso: '1234' } : cen.patio,
      };
    }
    if (c.tabela === 'operadores') {
      return {
        data:
          cen.operador === undefined
            ? { id: 'op1', tenant_id: 't1', nome: 'Maria', usuario: 'MARIA', ativo: true }
            : cen.operador,
      };
    }
    return { data: null };
  };

  class Consulta {
    c: Chamada;
    constructor(tabela: string) {
      this.c = { tabela, op: 'select', filtros: {} };
    }
    select() {
      return this;
    }
    update(p: Record<string, unknown>) {
      this.c.op = 'update';
      this.c.payload = p;
      return this;
    }
    eq(k: string, v: unknown) {
      this.c.filtros[k] = v;
      return this;
    }
    is(k: string, v: unknown) {
      this.c.filtros[`${k} is`] = v;
      return this;
    }
    gt(k: string, v: unknown) {
      this.c.filtros[`${k} >`] = v;
      return this;
    }
    maybeSingle() {
      chamadas.push(this.c);
      const p = this.c.payload ?? {};
      ordem.push(
        this.c.op === 'update'
          ? 'usado_em' in p
            ? 'gastar'
            : 'amarrar'
          : `ler:${this.c.tabela}`,
      );
      const r = responder(this.c);
      return Promise.resolve({ data: r.data ?? null, error: r.error ?? null });
    }
  }

  const admin = { from: (t: string) => new Consulta(t) } as unknown as SupabaseClient;
  const ctxRecebidos: ContextoSessao[] = [];
  const erros: unknown[] = [];

  const deps: DepsLink = {
    sessao: {
      admin,
      tenantClient: async () => admin,
      resolveAssinaturaStatus: async () => ({}) as never,
      log: { error: (o) => erros.push(o) },
    },
    resolverAparelho: async (_d, ctx) => {
      ordem.push('resolverAparelho');
      ctxRecebidos.push(ctx);
      return (
        cen.recusaAparelho ??
        ({ ok: true, patios: [{ id: 'p1', nome: 'Pátio 1', codigo: null, qtd_vagas: 10 }], assinaturaEstado: 'ativa' } as AparelhoAprovado)
      );
    },
    emitirSessao: async (_d, _ctx, _a, codigo) => {
      ordem.push('emitirSessao');
      if (cen.emissaoFalha) throw new Error('jwt caiu');
      return { access_token: 'a', refresh_token: 'r', tenant: { codigo } };
    },
    agora: () => AGORA,
  };

  return { deps, ordem, chamadas, ctxRecebidos, erros };
}

const entrada = (over: Partial<{ token: string; device_uuid: string }> = {}) => ({
  token: over.token ?? TOKEN,
  aparelho: { device_uuid: over.device_uuid ?? 'dev-1', fabricante: 'samsung', app_versao: '1.0.5' },
  ip: '200.1.2.3',
});

describe('trocarLinkPorSessao', () => {
  it('caminho feliz: amarra, revalida, aprova o aparelho, gasta e SÓ ENTÃO emite', async () => {
    const m = montar();
    const r = await trocarLinkPorSessao(m.deps, entrada());

    expect(r).toEqual({ status: 200, body: { access_token: 'a', refresh_token: 'r', tenant: { codigo: '1234' } } });
    expect(m.ordem).toEqual([
      'ler:operador_links_acesso',
      'amarrar',
      'ler:tenants',
      'ler:patios',
      'ler:operadores',
      'resolverAparelho',
      'gastar',
      'emitirSessao',
    ]);

    // Busca pelo hash, nunca pelo token cru.
    expect(m.chamadas[0]?.filtros).toEqual({ token_hash: hashTokenLink(TOKEN) });
    // Amarração e gasto atômicos.
    const amarra = m.chamadas.find((c) => c.op === 'update' && 'device_uuid' in (c.payload ?? {}));
    expect(amarra).toMatchObject({ payload: { device_uuid: 'dev-1' }, filtros: { id: 'l1', 'device_uuid is': null } });
    const gasto = m.chamadas.find((c) => c.op === 'update' && 'usado_em' in (c.payload ?? {}));
    expect(gasto).toMatchObject({
      payload: { usado_em: AGORA.toISOString() },
      filtros: { id: 'l1', 'usado_em is': null, 'revogado_em is': null, 'expira_em >': AGORA.toISOString() },
    });

    // A sessão nasce fixada no pátio do link, com o aparelho que chamou.
    expect(m.ctxRecebidos[0]).toMatchObject({
      tenant: { id: 't1', nome: 'Rede 1' },
      operador: { id: 'op1', nome: 'Maria', usuario: 'MARIA' },
      patioFixoId: 'p1',
      aparelho: { device_uuid: 'dev-1', fabricante: 'samsung' },
      ip: '200.1.2.3',
    });
  });

  it('token malformado: 401 sem consultar o banco', async () => {
    const m = montar();
    const r = await trocarLinkPorSessao(m.deps, entrada({ token: 'curto' }));
    expect(r).toEqual({ status: 401, body: { error: 'link_invalido' } });
    expect(m.chamadas).toEqual([]);
  });

  it('token desconhecido: 401', async () => {
    const m = montar({ link: null });
    expect(await trocarLinkPorSessao(m.deps, entrada())).toEqual({ status: 401, body: { error: 'link_invalido' } });
  });

  it('falha ao buscar o link: 500 e loga', async () => {
    const m = montar({ erroBusca: true });
    const r = await trocarLinkPorSessao(m.deps, entrada());
    expect(r.status).toBe(500);
    expect(m.erros).toHaveLength(1);
  });

  it.each([
    [{ usado_em: '2026-11-29T10:00:00Z' }, 'usado'],
    [{ revogado_em: '2026-11-29T10:00:00Z' }, 'revogado'],
    [{ expira_em: '2026-11-29T11:00:00Z' }, 'expirado'],
    [{ device_uuid: 'dev-2' }, 'outro_aparelho'],
  ])('link encerrado %o: 410 %s, sem tocar em nada', async (link, motivo) => {
    const m = montar({ link });
    const r = await trocarLinkPorSessao(m.deps, entrada());
    expect(r).toEqual({ status: 410, body: { error: 'link_encerrado', motivo } });
    expect(m.ordem).toEqual(['ler:operador_links_acesso']);
  });

  it('aparelho que esperou liberação (link já amarrado a ele): não amarra de novo e segue', async () => {
    const m = montar({ link: { device_uuid: 'dev-1' } });
    const r = await trocarLinkPorSessao(m.deps, entrada());
    expect(r.status).toBe(200);
    expect(m.ordem).not.toContain('amarrar');
  });

  it('outro aparelho ganhou a amarração no meio do caminho: 410 outro_aparelho', async () => {
    const m = montar({ amarraPega: false, linkRelido: { device_uuid: 'dev-2' } });
    const r = await trocarLinkPorSessao(m.deps, entrada());
    expect(r).toEqual({ status: 410, body: { error: 'link_encerrado', motivo: 'outro_aparelho' } });
    expect(m.ordem).not.toContain('resolverAparelho');
  });

  it('toque duplo do mesmo aparelho (a outra chamada amarrou primeiro): segue normalmente', async () => {
    const m = montar({ amarraPega: false, linkRelido: { device_uuid: 'dev-1' } });
    const r = await trocarLinkPorSessao(m.deps, entrada());
    expect(r.status).toBe(200);
  });

  it('aparelho recusado (pendente): devolve o 403 do login e NÃO gasta o link', async () => {
    const recusa: Recusa = {
      ok: false,
      status: 403,
      body: { erro: 'dispositivo_nao_autorizado', motivo: 'limite_atingido', codigo_pareamento: '483920' },
    };
    const m = montar({ recusaAparelho: recusa });
    const r = await trocarLinkPorSessao(m.deps, entrada());
    expect(r).toEqual({ status: 403, body: recusa.body });
    expect(m.ordem).not.toContain('gastar');
    expect(m.ordem).not.toContain('emitirSessao');
  });

  it('gasto perdeu a corrida (outra chamada gastou antes): 410 usado e nenhuma sessão', async () => {
    const m = montar({ gastoPega: false });
    const r = await trocarLinkPorSessao(m.deps, entrada());
    expect(r).toEqual({ status: 410, body: { error: 'link_encerrado', motivo: 'usado' } });
    expect(m.ordem).not.toContain('emitirSessao');
  });

  it('operador desativado depois de gerar o link: 403 do login', async () => {
    const m = montar({ operador: { id: 'op1', tenant_id: 't1', nome: 'Maria', usuario: 'MARIA', ativo: false } });
    expect(await trocarLinkPorSessao(m.deps, entrada())).toEqual({
      status: 403,
      body: { error: 'Operador inativo. Contate o supervisor.' },
    });
  });

  it('pátio ou rede desativados: 403 e nada de aparelho', async () => {
    for (const cen of [
      { patio: { id: 'p1', tenant_id: 't1', ativo: false, codigo_acesso: '1234' } },
      { tenant: { id: 't1', nome: 'Rede 1', ativo: false } },
    ]) {
      const m = montar(cen);
      const r = await trocarLinkPorSessao(m.deps, entrada());
      expect(r.status).toBe(403);
      expect(m.ordem).not.toContain('resolverAparelho');
    }
  });

  it('operador, pátio ou rede sumiram ou são de outra rede: 401 link_invalido', async () => {
    for (const cen of [
      { operador: null },
      { patio: null },
      { tenant: null },
      { operador: { id: 'op1', tenant_id: 'OUTRA', nome: 'Maria', usuario: 'MARIA', ativo: true } },
      { patio: { id: 'p1', tenant_id: 'OUTRA', ativo: true, codigo_acesso: '1234' } },
    ]) {
      const m = montar(cen);
      expect(await trocarLinkPorSessao(m.deps, entrada())).toEqual({ status: 401, body: { error: 'link_invalido' } });
    }
  });

  it('falha ao emitir a sessão depois do gasto: 500 e loga', async () => {
    const m = montar({ emissaoFalha: true });
    const r = await trocarLinkPorSessao(m.deps, entrada());
    expect(r.status).toBe(500);
    expect(m.erros).toHaveLength(1);
  });

  it.each(['tenants', 'patios', 'operadores'] as const)(
    'erro de banco ao revalidar (%s): 500, nunca 401 (o app descartaria um link válido)',
    async (tabela) => {
      const m = montar({ erroEm: tabela });
      const r = await trocarLinkPorSessao(m.deps, entrada());
      expect(r.status).toBe(500);
      expect(m.ordem).not.toContain('resolverAparelho');
      expect(m.erros).toHaveLength(1);
    },
  );

  it('erro de banco ao reler depois de perder a amarração: 500', async () => {
    const m = montar({ amarraPega: false, erroEm: 'releitura' });
    expect((await trocarLinkPorSessao(m.deps, entrada())).status).toBe(500);
  });

  it('gasto não pegou porque o link foi substituído no meio do caminho: 410 revogado, não "usado"', async () => {
    const m = montar({ gastoPega: false, linkRelido: { device_uuid: 'dev-1', revogado_em: '2026-11-29T11:59:00Z' } });
    expect(await trocarLinkPorSessao(m.deps, entrada())).toEqual({
      status: 410,
      body: { error: 'link_encerrado', motivo: 'revogado' },
    });
  });

  it('gasto não pegou porque o link venceu no meio do caminho: 410 expirado', async () => {
    const m = montar({ gastoPega: false, linkRelido: { device_uuid: 'dev-1', expira_em: '2026-11-29T11:59:59Z' } });
    expect((await trocarLinkPorSessao(m.deps, entrada())).body).toMatchObject({ motivo: 'expirado' });
  });
});

describe('POST /auth/link — limite por IP real', () => {
  it('a 11ª chamada do mesmo IP em 1 minuto leva 429; outro IP segue livre; o cabeçalho manda, não o socket', async () => {
    const { default: Fastify } = await import('fastify');
    const { default: rateLimit } = await import('@fastify/rate-limit');
    const { linkAcessoRoutes } = await import('./link-acesso-rota.js');

    const app = Fastify();
    await app.register(async (scope) => {
      await scope.register(rateLimit, { global: false });
      await linkAcessoRoutes(scope);
      // Rota vizinha no mesmo escopo, sem config: não pode herdar o limite.
      scope.get('/vizinha', async () => ({ ok: true }));
    });

    // Corpo inválido: responde 400 sem tocar no banco, mas conta no limite.
    const chamar = (ip: string) =>
      app.inject({ method: 'POST', url: '/auth/link', headers: { 'x-real-ip': ip }, payload: {} });

    for (let i = 0; i < 10; i++) {
      expect((await chamar('200.1.1.1')).statusCode).toBe(400);
    }
    expect((await chamar('200.1.1.1')).statusCode).toBe(429);
    expect((await chamar('200.2.2.2')).statusCode).toBe(400);

    for (let i = 0; i < 15; i++) {
      expect((await app.inject({ method: 'GET', url: '/vizinha' })).statusCode).toBe(200);
    }
    await app.close();
  });

  it('X-Real-IP de conexão que não vem da própria máquina é ignorado (não dá para escolher o balde)', async () => {
    const { default: Fastify } = await import('fastify');
    const { ipReal } = await import('./link-acesso-rota.js');
    const app = Fastify();
    app.get('/ip', async (req) => ({ ip: ipReal(req) }));

    const ip = async (remoteAddress: string, xRealIp?: string) =>
      (
        await app.inject({
          method: 'GET',
          url: '/ip',
          remoteAddress,
          headers: xRealIp ? { 'x-real-ip': xRealIp } : {},
        })
      ).json().ip;

    expect(await ip('127.0.0.1', '200.1.1.1')).toBe('200.1.1.1'); // nginx local: vale
    expect(await ip('::1', '2804:14c::1')).toBe('2804:14c::1');
    expect(await ip('10.8.0.5', '200.1.1.1')).toBe('10.8.0.5'); // de fora: ignora
    expect(await ip('127.0.0.1', 'nao-e-ip')).toBe('127.0.0.1'); // lixo: ignora
    expect(await ip('127.0.0.1')).toBe('127.0.0.1');
    await app.close();
  });
});
