import { beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

// env precisa existir ANTES de sessao-operador.ts → jwt.ts → env.ts carregar.
process.env.SUPABASE_URL ||= 'https://exemplo.supabase.co';
process.env.SUPABASE_ANON_KEY ||= 'anon';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'service';
process.env.SUPABASE_JWT_SECRET ||= 'segredo-de-teste-com-16+';
process.env.NUVEMPARK_JWT_SECRET ||= 'segredo-de-teste-com-16+';

import type { ContextoSessao, DepsSessao } from './sessao-operador.js';

// Import dinâmico: o estático sobe para antes das linhas acima e o env.ts
// derrubaria o processo (mesmo padrão de lib/assinatura.test.ts).
let resolverAparelho: typeof import('./sessao-operador.js').resolverAparelho;
let emitirSessao: typeof import('./sessao-operador.js').emitirSessao;

beforeAll(async () => {
  ({ resolverAparelho, emitirSessao } = await import('./sessao-operador.js'));
});
import type { AssinaturaStatus } from '../lib/assinatura.js';

/* -------------------------------------------------------------------------
 * Cliente Supabase falso: grava cada chamada e responde pelo `responder`.
 * Cobre só a cadeia que o login usa (select/insert/update/delete, eq/neq,
 * order/limit, maybeSingle, rpc e await direto).
 * ---------------------------------------------------------------------- */

interface Chamada {
  tabela: string;
  op: 'select' | 'insert' | 'update' | 'delete';
  payload?: Record<string, unknown>;
  filtros: Record<string, unknown>;
  /** select encadeado depois de insert/update (`.insert().select()`). */
  retorna?: string;
}

type Resposta = { data?: unknown; error?: { code?: string; message?: string } | null };
type Responder = (c: Chamada) => Resposta;

function fakeDb(responder: Responder, rpc?: () => Resposta) {
  const chamadas: Chamada[] = [];
  const rpcs: unknown[] = [];

  class Consulta {
    c: Chamada;
    constructor(tabela: string) {
      this.c = { tabela, op: 'select', filtros: {} };
    }
    select(cols?: string) {
      if (this.c.op === 'select') return this;
      this.c.retorna = cols ?? '*';
      return this;
    }
    insert(p: Record<string, unknown>) {
      this.c.op = 'insert';
      this.c.payload = p;
      return this;
    }
    update(p: Record<string, unknown>) {
      this.c.op = 'update';
      this.c.payload = p;
      return this;
    }
    delete() {
      this.c.op = 'delete';
      return this;
    }
    eq(k: string, v: unknown) {
      this.c.filtros[k] = v;
      return this;
    }
    neq(k: string, v: unknown) {
      this.c.filtros[`${k}!`] = v;
      return this;
    }
    order() {
      return this;
    }
    limit() {
      return this;
    }
    private executar(): Promise<Resposta> {
      chamadas.push(this.c);
      const r = responder(this.c);
      return Promise.resolve({ data: r.data ?? null, error: r.error ?? null });
    }
    maybeSingle() {
      return this.executar();
    }
    then<T>(ok: (r: Resposta) => T, falha?: (e: unknown) => T) {
      return this.executar().then(ok, falha);
    }
  }

  const db = {
    from: (t: string) => new Consulta(t),
    rpc: async (_fn: string, args: unknown) => {
      rpcs.push(args);
      return rpc?.() ?? { data: null, error: null };
    },
  } as unknown as SupabaseClient;

  return { db, chamadas, rpcs };
}

const STATUS: AssinaturaStatus = { estado: 'ativa' } as unknown as AssinaturaStatus;

const PATIO_A = { id: 'patio-a', nome: 'Pátio A', codigo: null, qtd_vagas: 40, ativo: true, tenant_id: 't1' };
const PATIO_B = { id: 'patio-b', nome: 'Pátio B', codigo: 'B', qtd_vagas: 10, ativo: true, tenant_id: 't1' };

interface Cenario {
  patios?: (typeof PATIO_A)[];
  assinatura?: { estado: string; trial_expira_em: string | null } | null;
  /** Resposta da insert em dispositivos (incluso/cortesia/pendente). */
  insertDispositivo?: (payload: Record<string, unknown>) => Resposta;
  codigoAtual?: string | null;
  /** Status do aparelho já gravado neste pátio (leitura depois do 23505). */
  statusNoPatio?: string;
  /** Aparelho já conhecido com o mesmo android_id (reinstalação). */
  candidatoAndroid?: { id: string; device_uuid: string } | null;
  /** Resposta do update que costura o device_uuid novo no merge. */
  updateMerge?: Resposta;
}

function montar(
  acao: string | null,
  motivo = 'qualquer',
  cen: Cenario = {},
  rpcErro = false,
) {
  const responder: Responder = (c) => {
    if (c.tabela === 'operador_patios') {
      return { data: (cen.patios ?? [PATIO_A]).map((p) => ({ patio_id: p.id, patios: p })) };
    }
    if (c.tabela === 'assinaturas') {
      return { data: cen.assinatura === undefined ? { estado: 'ativa', trial_expira_em: null } : cen.assinatura };
    }
    if (c.tabela === 'dispositivos' && c.op === 'insert') {
      return cen.insertDispositivo?.(c.payload ?? {}) ?? { data: { codigo_pareamento: '111111' } };
    }
    if (c.tabela === 'dispositivos' && c.op === 'select') {
      if (c.filtros['android_id_hash']) {
        const cand = cen.candidatoAndroid;
        return {
          data: cand
            ? [{ ...cand, status: 'ativo', licenca: 'incluso', patio_id: 'patio-a', tenant_id: 't1' }]
            : [],
        };
      }
      return {
        data: {
          codigo_pareamento: cen.codigoAtual === undefined ? '222222' : cen.codigoAtual,
          status: cen.statusNoPatio ?? 'pendente',
        },
      };
    }
    if (c.tabela === 'dispositivos' && c.op === 'update' && 'id' in c.filtros) {
      return cen.updateMerge ?? { data: { device_uuid: c.payload?.device_uuid } };
    }
    return { data: null };
  };

  const tenantDb = fakeDb(responder, () =>
    rpcErro ? { data: null, error: { message: 'rpc caiu' } } : { data: { pode: acao !== 'negar', motivo, acao } },
  );
  const adminDb = fakeDb(responder);
  const erros: unknown[] = [];
  let tenantClientChamado = 0;

  const deps: DepsSessao = {
    admin: adminDb.db,
    tenantClient: async () => {
      tenantClientChamado++;
      return tenantDb.db;
    },
    resolveAssinaturaStatus: async () => STATUS,
    log: { error: (obj) => erros.push(obj) },
  };

  const ctx: ContextoSessao = {
    tenant: { id: 't1', nome: 'Rede 1' },
    operador: { id: 'op1', nome: 'Maria', usuario: 'MARIA' },
    patioFixoId: 'patio-a',
    aparelho: { device_uuid: 'dev-1', fabricante: 'samsung', modelo: 'A15', app_versao: '1.0.5' },
    ip: '10.0.0.1',
  };

  return {
    deps,
    ctx,
    tenant: tenantDb.chamadas,
    admin: adminDb.chamadas,
    rpcs: tenantDb.rpcs,
    erros,
    tenantClientChamado: () => tenantClientChamado,
  };
}

/** Espera o insert fire-and-forget de registrarEvento entrar na lista. */
const flush = () => new Promise((r) => setTimeout(r, 0));

function eventos(chamadas: Chamada[]) {
  return chamadas
    .filter((c) => c.tabela === 'dispositivo_acessos')
    .map((c) => `${c.payload?.evento}:${c.payload?.motivo ?? ''}`);
}

function eventosComAparelho(chamadas: Chamada[]) {
  return chamadas
    .filter((c) => c.tabela === 'dispositivo_acessos')
    .map((c) => `${c.payload?.evento}@${c.payload?.device_uuid}`);
}

const tabelas = (chamadas: Chamada[]) => [...new Set(chamadas.map((c) => c.tabela))].sort();

function insertsDispositivo(chamadas: Chamada[]) {
  return chamadas.filter((c) => c.tabela === 'dispositivos' && c.op === 'insert').map((c) => c.payload);
}

describe('resolverAparelho', () => {
  it('permitir: atualiza o aparelho, registra login_ok e aprova', async () => {
    const m = montar('permitir', 'ativo');
    const r = await resolverAparelho(m.deps, m.ctx);
    await flush();
    expect(r).toEqual({
      ok: true,
      patios: [{ id: 'patio-a', nome: 'Pátio A', codigo: null, qtd_vagas: 40 }],
      assinaturaEstado: 'ativa',
    });
    const upd = m.tenant.find((c) => c.tabela === 'dispositivos' && c.op === 'update');
    expect(upd?.filtros).toEqual({ patio_id: 'patio-a', device_uuid: 'dev-1' });
    expect(upd?.payload).toMatchObject({ fabricante: 'samsung', modelo: 'A15', app_versao: '1.0.5' });
    expect(eventos(m.tenant)).toEqual(['login_ok:']);
    // Pátios e assinatura pelo admin; aparelho e eventos pelo cliente do tenant.
    expect(tabelas(m.admin)).toEqual(['assinaturas', 'operador_patios']);
    expect(tabelas(m.tenant)).toEqual(['dispositivo_acessos', 'dispositivos']);
    // Propriedade da qual o link de acesso depende: nada de sessão aqui.
    expect([...m.admin, ...m.tenant].some((c) => c.tabela === 'operador_sessoes')).toBe(false);
  });

  it('criar_incluso: grava ativo/incluso, registra vinculado e login_ok e aprova', async () => {
    const m = montar('criar_incluso', 'slot_incluso_livre', { insertDispositivo: () => ({}) });
    const r = await resolverAparelho(m.deps, m.ctx);
    await flush();
    expect(r.ok).toBe(true);
    expect(insertsDispositivo(m.tenant)).toEqual([
      expect.objectContaining({ status: 'ativo', licenca: 'incluso', device_uuid: 'dev-1', patio_id: 'patio-a' }),
    ]);
    expect(eventos(m.tenant)).toEqual(['vinculado:slot_incluso_livre', 'login_ok:']);
  });

  it('criar_incluso com corrida (23505): cai em pendente e recusa com limite_atingido', async () => {
    const m = montar('criar_incluso', 'slot_incluso_livre', {
      insertDispositivo: (p) =>
        p.status === 'ativo'
          ? { error: { code: '23505', message: 'duplicate' } }
          : { data: { codigo_pareamento: '483920' } },
    });
    const r = await resolverAparelho(m.deps, m.ctx);
    await flush();
    expect(r).toEqual({
      ok: false,
      status: 403,
      body: {
        erro: 'dispositivo_nao_autorizado',
        motivo: 'limite_atingido',
        codigo_pareamento: '483920',
        mensagem: 'Este dispositivo não está autorizado neste pátio.',
      },
    });
    expect(insertsDispositivo(m.tenant).map((p) => p?.status)).toEqual(['ativo', 'pendente']);
    expect(eventos(m.tenant)).toEqual(['login_negado:limite_atingido']);
  });

  it('criar_incluso com 23505 do PRÓPRIO aparelho (toque duplo, a outra chamada já o gravou ativo): entra', async () => {
    const m = montar('criar_incluso', 'slot_incluso_livre', {
      insertDispositivo: () => ({ error: { code: '23505', message: 'duplicate' } }),
      statusNoPatio: 'ativo',
    });
    const r = await resolverAparelho(m.deps, m.ctx);
    await flush();
    expect(r).toMatchObject({ ok: true });
    // Não vira pendente nem grava login_negado: é o mesmo aparelho, já liberado.
    expect(insertsDispositivo(m.tenant).map((p) => p?.status)).toEqual(['ativo']);
    expect(eventos(m.tenant)).toEqual(['login_ok:']);
    const leitura = m.tenant.find((c) => c.tabela === 'dispositivos' && c.op === 'select');
    expect(leitura?.filtros).toEqual({ patio_id: 'patio-a', device_uuid: 'dev-1' });
  });

  it.each(['revogado', 'bloqueado', 'pendente'])(
    'criar_incluso com 23505 e o aparelho %s no pátio: NÃO entra (só o próprio aparelho ativo passa)',
    async (status) => {
      const m = montar('criar_incluso', 'slot_incluso_livre', {
        insertDispositivo: (p) =>
          p.status === 'ativo' ? { error: { code: '23505', message: 'duplicate' } } : { data: { codigo_pareamento: '5' } },
        statusNoPatio: status,
      });
      const r = await resolverAparelho(m.deps, m.ctx);
      expect(r).toMatchObject({ ok: false, status: 403, body: { motivo: 'limite_atingido' } });
    },
  );

  it('criar_incluso com outro erro de banco: 500 e loga', async () => {
    const m = montar('criar_incluso', 'slot_incluso_livre', {
      insertDispositivo: () => ({ error: { code: '42501', message: 'rls' } }),
    });
    const r = await resolverAparelho(m.deps, m.ctx);
    expect(r).toEqual({ ok: false, status: 500, body: { error: 'Falha ao registrar dispositivo' } });
    expect(m.erros).toHaveLength(1);
  });

  it('criar_cortesia: grava ativo/cortesia (conta de revisão) e aprova', async () => {
    const m = montar('criar_cortesia', 'conta_revisao', { insertDispositivo: () => ({}) });
    const r = await resolverAparelho(m.deps, m.ctx);
    await flush();
    expect(r.ok).toBe(true);
    expect(insertsDispositivo(m.tenant)).toEqual([
      expect.objectContaining({ status: 'ativo', licenca: 'cortesia' }),
    ]);
    expect(eventos(m.tenant)).toEqual(['vinculado:conta_revisao', 'login_ok:']);
  });

  it('criar_pendente: grava pendente e recusa com o código de pareamento', async () => {
    const m = montar('criar_pendente', 'aguardando_aprovacao', {
      insertDispositivo: () => ({ data: { codigo_pareamento: '771204' } }),
    });
    const r = await resolverAparelho(m.deps, m.ctx);
    await flush();
    expect(r).toMatchObject({
      ok: false,
      status: 403,
      body: { erro: 'dispositivo_nao_autorizado', motivo: 'aguardando_aprovacao', codigo_pareamento: '771204' },
    });
    expect(insertsDispositivo(m.tenant)).toEqual([
      expect.objectContaining({ status: 'pendente', licenca: 'nenhuma' }),
    ]);
    expect(eventos(m.tenant)).toEqual(['login_negado:aguardando_aprovacao']);
  });

  it('negar (bloqueado): lê o código atual do aparelho e recusa', async () => {
    const m = montar('negar', 'bloqueado', { codigoAtual: '909090' });
    const r = await resolverAparelho(m.deps, m.ctx);
    await flush();
    expect(r).toMatchObject({ ok: false, status: 403, body: { motivo: 'bloqueado', codigo_pareamento: '909090' } });
    expect(insertsDispositivo(m.tenant)).toEqual([]);
    expect(eventos(m.tenant)).toEqual(['login_negado:bloqueado']);
  });

  it('negar (limite_pendentes): recusa sem código e sem ler o aparelho', async () => {
    const m = montar('negar', 'limite_pendentes');
    const r = await resolverAparelho(m.deps, m.ctx);
    expect(r).toMatchObject({ ok: false, status: 403, body: { motivo: 'limite_pendentes', codigo_pareamento: null } });
    expect(m.tenant.filter((c) => c.tabela === 'dispositivos' && c.op === 'select')).toEqual([]);
  });

  it('falha na regra de ouro (rpc): 500 e loga', async () => {
    const m = montar('permitir', 'ativo', {}, true);
    const r = await resolverAparelho(m.deps, m.ctx);
    expect(r).toEqual({ ok: false, status: 500, body: { error: 'Falha ao avaliar dispositivo' } });
    expect(m.erros).toHaveLength(1);
  });

  it('operador sem vínculo com o pátio fixo: 403 antes de tocar no aparelho', async () => {
    const m = montar('permitir', 'ativo', { patios: [PATIO_B] });
    const r = await resolverAparelho(m.deps, m.ctx);
    expect(r).toEqual({
      ok: false,
      status: 403,
      body: { error: 'Você não tem acesso a este pátio. Contate o supervisor.' },
    });
    expect(m.tenantClientChamado()).toBe(0);
  });

  it('pátio inativo no vínculo conta como sem vínculo', async () => {
    const m = montar('permitir', 'ativo', { patios: [{ ...PATIO_A, ativo: false }] });
    const r = await resolverAparelho(m.deps, m.ctx);
    expect(r).toMatchObject({ ok: false, status: 403 });
  });

  it('trial expirado: 403 com assinatura_estado, antes de tocar no aparelho', async () => {
    const m = montar('permitir', 'ativo', {
      assinatura: { estado: 'trial', trial_expira_em: new Date(Date.now() - 60_000).toISOString() },
    });
    const r = await resolverAparelho(m.deps, m.ctx);
    expect(r).toEqual({
      ok: false,
      status: 403,
      body: {
        error: 'Seu teste grátis expirou. Ative a assinatura no painel para continuar.',
        assinatura_estado: 'trial',
      },
    });
    expect(m.tenantClientChamado()).toBe(0);
  });

  it('trial vigente passa e devolve o estado trial', async () => {
    const m = montar('permitir', 'ativo', {
      assinatura: { estado: 'trial', trial_expira_em: new Date(Date.now() + 86_400_000).toISOString() },
    });
    const r = await resolverAparelho(m.deps, m.ctx);
    expect(r).toMatchObject({ ok: true, assinaturaEstado: 'trial' });
  });

  it('login por código da rede com vários pátios: não amarra aparelho e devolve todos', async () => {
    const m = montar('negar', 'bloqueado', { patios: [PATIO_A, PATIO_B] });
    const r = await resolverAparelho(m.deps, { ...m.ctx, patioFixoId: null });
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.patios.map((p) => p.id)).toEqual(['patio-a', 'patio-b']);
    expect(m.tenantClientChamado()).toBe(0);
  });

  it('login por código da rede com um pátio só: amarra nesse pátio', async () => {
    const m = montar('permitir', 'ativo', { patios: [PATIO_B] });
    const r = await resolverAparelho(m.deps, { ...m.ctx, patioFixoId: null });
    expect(r.ok).toBe(true);
    const upd = m.tenant.find((c) => c.tabela === 'dispositivos' && c.op === 'update');
    expect(upd?.filtros).toMatchObject({ patio_id: 'patio-b' });
  });

  it('reinstalação (android_id) costura o uuid novo, registra reidentificado e segue com ele', async () => {
    const m = montar('permitir', 'ativo', { candidatoAndroid: { id: 'd9', device_uuid: 'dev-velho' } });
    const r = await resolverAparelho(m.deps, { ...m.ctx, aparelho: { ...m.ctx.aparelho, android_id: 'aid-1' } });
    await flush();
    expect(r.ok).toBe(true);
    const merge = m.tenant.find((c) => c.tabela === 'dispositivos' && c.op === 'update' && 'id' in c.filtros);
    expect(merge).toMatchObject({ filtros: { id: 'd9' }, payload: { device_uuid: 'dev-1' } });
    expect(m.rpcs).toEqual([{ p_patio_id: 'patio-a', p_device_uuid: 'dev-1' }]);
    expect(eventosComAparelho(m.tenant)).toEqual(['reidentificado@dev-1', 'login_ok@dev-1']);
    // O android_id nunca vai cru: só o sha256.
    const upd = m.tenant.find((c) => c.tabela === 'dispositivos' && c.op === 'update' && 'patio_id' in c.filtros);
    expect(upd?.payload?.android_id_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('reinstalação com a costura falhando: segue com o uuid já conhecido (deviceUuidEfetivo)', async () => {
    const m = montar('permitir', 'ativo', {
      candidatoAndroid: { id: 'd9', device_uuid: 'dev-velho' },
      updateMerge: { error: { message: 'corrida' } },
    });
    const r = await resolverAparelho(m.deps, { ...m.ctx, aparelho: { ...m.ctx.aparelho, android_id: 'aid-1' } });
    await flush();
    expect(r.ok).toBe(true);
    expect(m.rpcs).toEqual([{ p_patio_id: 'patio-a', p_device_uuid: 'dev-velho' }]);
    const upd = m.tenant.find((c) => c.tabela === 'dispositivos' && c.op === 'update' && 'patio_id' in c.filtros);
    expect(upd?.filtros).toEqual({ patio_id: 'patio-a', device_uuid: 'dev-velho' });
    expect(eventosComAparelho(m.tenant)).toEqual(['login_ok@dev-velho']);
  });

  it('23505 com o pendente também falhando: recusa com código nulo', async () => {
    const m = montar('criar_incluso', 'slot_incluso_livre', {
      insertDispositivo: () => ({ error: { code: '23505', message: 'duplicate' } }),
      codigoAtual: null,
    });
    const r = await resolverAparelho(m.deps, m.ctx);
    expect(r).toMatchObject({ ok: false, status: 403, body: { motivo: 'limite_atingido', codigo_pareamento: null } });
  });

  it('sem linha de assinatura: trata como ativa', async () => {
    const m = montar('permitir', 'ativo', { assinatura: null });
    const r = await resolverAparelho(m.deps, m.ctx);
    expect(r).toMatchObject({ ok: true, assinaturaEstado: 'ativa' });
  });

  it('trial sem data de expiração: conta como expirado', async () => {
    const m = montar('permitir', 'ativo', { assinatura: { estado: 'trial', trial_expira_em: null } });
    const r = await resolverAparelho(m.deps, m.ctx);
    expect(r).toMatchObject({ ok: false, status: 403, body: { assinatura_estado: 'trial' } });
  });
});

describe('emitirSessao', () => {
  it('troca a sessão do aparelho e devolve o corpo do login com o código exibido', async () => {
    const m = montar('permitir', 'ativo');
    const corpo = await emitirSessao(
      m.deps,
      m.ctx,
      { ok: true, patios: [{ id: 'patio-a', nome: 'Pátio A', codigo: null, qtd_vagas: 40 }], assinaturaEstado: 'ativa' },
      '1234',
    );

    const sessoes = m.admin.filter((c) => c.tabela === 'operador_sessoes');
    expect(sessoes.map((c) => c.op)).toEqual(['delete', 'insert']);
    expect(sessoes[0]?.filtros).toEqual({ operador_id: 'op1', device_uuid: 'dev-1' });
    expect(sessoes[1]?.payload).toMatchObject({ operador_id: 'op1', tenant_id: 't1', device_uuid: 'dev-1' });
    // Só o hash do refresh vai ao banco, nunca o token.
    expect(sessoes[1]?.payload?.refresh_token_hash).not.toBe(corpo.refresh_token);

    expect(corpo).toMatchObject({
      user: { id: 'op1', nome: 'Maria', usuario: 'MARIA', tenant_id: 't1' },
      tenant: { id: 't1', nome: 'Rede 1', codigo: '1234' },
      patios: [{ id: 'patio-a', nome: 'Pátio A', codigo: null, qtd_vagas: 40 }],
      assinatura_estado: 'ativa',
      assinatura: STATUS,
    });
    expect(typeof corpo.refresh_token).toBe('string');
    const { verifyAccessToken } = await import('./jwt.js');
    const jwt = await verifyAccessToken(corpo.access_token as string);
    expect(jwt).toMatchObject({ sub: 'op1', usuario: 'MARIA', tenant_id: 't1', patio_ids: ['patio-a'] });
  });
});
