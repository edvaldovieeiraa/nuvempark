import type { SupabaseClient } from '@supabase/supabase-js';
import {
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  type OperadorTokenPayload,
} from './jwt.js';
import type { AssinaturaStatus } from '../lib/assinatura.js';
import {
  avaliarDispositivo,
  hashAndroidId,
  mergePorAndroidId,
  registrarEvento,
  UNIQUE_VIOLATION,
} from '../lib/dispositivos.js';
import { compact } from '../lib/coerce.js';

/**
 * Fim comum de todo login do operador: com operador e tenant já resolvidos
 * (por senha em /auth/login, ou por link de acesso em /auth/link), decide os
 * pátios, a assinatura e o aparelho, e emite a sessão.
 *
 * São DUAS funções de propósito. O link de acesso precisa ser gasto ENTRE as
 * duas: só depois que o aparelho foi aprovado (o registro dele pode cair em
 * pendente) e antes de emitir os tokens (senão uma corrida emite duas sessões).
 *
 * Dependências por parâmetro: assim os testes rodam com clientes falsos, sem
 * banco, e este módulo não carrega o supabase.ts ao ser importado.
 */

/** Validade do refresh token (dias). Usada também pelo /auth/refresh. */
export const REFRESH_TTL_DAYS = 30;
const MSG_DISPOSITIVO_NEGADO = 'Este dispositivo não está autorizado neste pátio.';

export interface DepsSessao {
  admin: SupabaseClient;
  tenantClient: (tenantId: string) => Promise<SupabaseClient>;
  resolveAssinaturaStatus: (tenantId: string) => Promise<AssinaturaStatus>;
  log: { error: (obj: unknown, msg: string) => void };
}

/** Dados do aparelho que o app manda no login (todos opcionais, menos o uuid). */
export interface DadosAparelho {
  device_uuid: string;
  android_id?: string;
  fabricante?: string;
  modelo?: string;
  so_versao?: string;
  app_versao?: string;
}

export interface ContextoSessao {
  tenant: { id: string; nome: string };
  operador: { id: string; nome: string; usuario: string };
  /** Pátio em que a sessão nasce fixada (login por código de pátio ou link). */
  patioFixoId: string | null;
  aparelho: DadosAparelho;
  ip: string;
}

export interface PatioSessao {
  id: string;
  nome: string;
  codigo: string | null;
  qtd_vagas: number;
}

export interface Recusa {
  ok: false;
  status: number;
  body: Record<string, unknown>;
}

export interface AparelhoAprovado {
  ok: true;
  patios: PatioSessao[];
  assinaturaEstado: string;
}

/**
 * Passos 4 a 5.5 do login: pátios do operador, assinatura e aparelho.
 * Devolve a recusa pronta (status + corpo, no contrato que o app já conhece)
 * ou a aprovação com o que `emitirSessao` precisa.
 *
 * Não cria sessão nem emite token. Mas REGISTRA o aparelho (linha em
 * dispositivos e evento login_ok/vinculado) antes de quem chama gastar o link
 * de acesso: se o gasto perder uma corrida do mesmo aparelho, o aparelho fica
 * registrado sem sessão nova — inofensivo, é o mesmo aparelho.
 */
export async function resolverAparelho(
  deps: DepsSessao,
  ctx: ContextoSessao,
): Promise<AparelhoAprovado | Recusa> {
  const { admin, tenantClient, log } = deps;
  const { tenant, operador, patioFixoId, ip } = ctx;
  const { device_uuid, android_id, fabricante, modelo, so_versao, app_versao } = ctx.aparelho;

  // 4) Carrega os pátios do operador (só ativos do tenant), via junção.
  const { data: vinculos } = await admin
    .from('operador_patios')
    .select('patio_id, patios!inner(id, nome, codigo, qtd_vagas, ativo, tenant_id)')
    .eq('operador_id', operador.id)
    .eq('tenant_id', tenant.id);

  let patios: PatioSessao[] = (vinculos ?? [])
    .map((v) => (v as { patios: unknown }).patios as {
      id: string;
      nome: string;
      codigo: string | null;
      qtd_vagas: number;
      ativo: boolean;
    })
    .filter((p) => p && p.ativo)
    .map((p) => ({ id: p.id, nome: p.nome, codigo: p.codigo, qtd_vagas: p.qtd_vagas }));

  // Login por código de PÁTIO: o operador precisa estar vinculado a ELE,
  // e a sessão nasce fixada nesse pátio (o app entra direto, sem seleção).
  if (patioFixoId) {
    patios = patios.filter((p) => p.id === patioFixoId);
    if (patios.length === 0) {
      return {
        ok: false,
        status: 403,
        body: { error: 'Você não tem acesso a este pátio. Contate o supervisor.' },
      };
    }
  }

  // 5) Estado da assinatura. Decisão #11 REVISTA (2026-07-23): o login NÃO
  //    recusa mais tenant suspenso/cancelado/atrasado — o app ENTRA e aplica
  //    o bloqueio (tela dedicada) ou o banner (atrasada). Único corte no login:
  //    o TRIAL EXPIRADO (comportamento do trial preservado). Sem isto o app
  //    não conseguiria mostrar a tela de bloqueio com mensagem clara.
  const { data: assinatura } = await admin
    .from('assinaturas')
    .select('estado, trial_expira_em')
    .eq('tenant_id', tenant.id)
    .maybeSingle();
  const assinaturaEstado: string = assinatura?.estado ?? 'ativa';

  const trialVigente =
    assinaturaEstado === 'trial' &&
    !!assinatura?.trial_expira_em &&
    new Date(assinatura.trial_expira_em).getTime() > Date.now();

  if (assinaturaEstado === 'trial' && !trialVigente) {
    return {
      ok: false,
      status: 403,
      body: {
        error: 'Seu teste grátis expirou. Ative a assinatura no painel para continuar.',
        assinatura_estado: assinaturaEstado,
      },
    };
  }

  // 5.5) BINDING DE DISPOSITIVO (gate de licença por pátio).
  //  O login é o ÚNICO ponto que cria linha em public.dispositivos.
  //  Só acontece quando há UM pátio resolvido (login por código de pátio, ou
  //  fallback de tenant que resultou em 1 pátio). No fluxo legado multi-pátio
  //  (operador escolhe o pátio depois) não há como fixar o par (pátio,device),
  //  então o binding é pulado — preserva o app publicado. A REGRA DE OURO mora
  //  em fn_dispositivo_pode_logar; aqui só obedecemos a `acao`.
  const bindPatioId = patioFixoId ?? (patios.length === 1 ? patios[0]?.id ?? null : null);
  if (bindPatioId) {
    const agora = new Date().toISOString();
    // Cliente TENANT-SCOPED (regra de ouro): o tenant já está resolvido.
    const db = await tenantClient(tenant.id);
    const hash = android_id ? hashAndroidId(android_id) : undefined;

    // 1) Reidentificação por android_id (reinstalação) no MESMO pátio.
    let deviceUuidEfetivo = device_uuid;
    if (android_id) {
      const merged = await mergePorAndroidId(db, {
        patioId: bindPatioId,
        tenantId: tenant.id,
        androidIdHash: hashAndroidId(android_id),
        novoDeviceUuid: device_uuid,
        operadorId: operador.id,
        fabricante,
        modelo,
        appVersao: app_versao,
        ip,
      });
      if (merged) deviceUuidEfetivo = merged.device_uuid;
    }

    // 2) A regra de ouro decide.
    let avaliacao;
    try {
      avaliacao = await avaliarDispositivo(db, bindPatioId, deviceUuidEfetivo);
    } catch (e) {
      log.error({ err: e }, 'fn_dispositivo_pode_logar falhou no login');
      return { ok: false, status: 500, body: { error: 'Falha ao avaliar dispositivo' } };
    }

    // Helper: corpo do 403 (contrato consumido pelo app do Bloco 5).
    const negar = (motivo: string, codigo: string | null): Recusa => ({
      ok: false,
      status: 403,
      body: {
        erro: 'dispositivo_nao_autorizado',
        motivo,
        codigo_pareamento: codigo,
        mensagem: MSG_DISPOSITIVO_NEGADO,
      },
    });

    // Insere como pendente e devolve o codigo_pareamento (coluna gerada).
    // Robusto a corrida: se o device já existir agora, lê o código atual.
    const inserirPendente = async (): Promise<string | null> => {
      const ins = await db
        .from('dispositivos')
        .insert(
          compact({
            tenant_id: tenant.id,
            patio_id: bindPatioId,
            device_uuid,
            status: 'pendente',
            licenca: 'nenhuma',
            android_id_hash: hash,
            fabricante,
            modelo,
            so_versao,
            app_versao,
          }),
        )
        .select('codigo_pareamento')
        .maybeSingle();
      if (!ins.error && ins.data) {
        return (ins.data as { codigo_pareamento: string }).codigo_pareamento;
      }
      const cur = await db
        .from('dispositivos')
        .select('codigo_pareamento')
        .eq('patio_id', bindPatioId)
        .eq('device_uuid', device_uuid)
        .maybeSingle();
      return (cur.data as { codigo_pareamento?: string } | null)?.codigo_pareamento ?? null;
    };

    if (avaliacao.acao === 'permitir') {
      // Dispositivo já existe e está ativo: atualiza metadados + ultimo_acesso.
      await db
        .from('dispositivos')
        .update(
          compact({
            ultimo_acesso: agora,
            android_id_hash: hash,
            fabricante,
            modelo,
            so_versao,
            app_versao,
          }),
        )
        .eq('patio_id', bindPatioId)
        .eq('device_uuid', deviceUuidEfetivo);
      registrarEvento(db, {
        patioId: bindPatioId,
        tenantId: tenant.id,
        deviceUuid: deviceUuidEfetivo,
        operadorId: operador.id,
        evento: 'login_ok',
        fabricante,
        modelo,
        appVersao: app_versao,
        ip,
      });
      // segue para emitir tokens
    } else if (avaliacao.acao === 'criar_incluso') {
      // 1º aparelho do pátio: entra sem fricção como ativo/incluso.
      const { error: insErr } = await db.from('dispositivos').insert(
        compact({
          tenant_id: tenant.id,
          patio_id: bindPatioId,
          device_uuid,
          status: 'ativo',
          licenca: 'incluso',
          vinculado_em: agora,
          ultimo_acesso: agora,
          android_id_hash: hash,
          fabricante,
          modelo,
          so_versao,
          app_versao,
        }),
      );
      // Corrida do PRÓPRIO aparelho (toque duplo no link ou no "Entrar"): a
      // outra chamada já o gravou ativo neste pátio e o insert bateu no
      // device_uuid único. Não é limite atingido — segue como permitir.
      let mesmoAparelhoJaAtivo = false;
      if (insErr?.code === UNIQUE_VIOLATION) {
        const { data: atual } = await db
          .from('dispositivos')
          .select('status')
          .eq('patio_id', bindPatioId)
          .eq('device_uuid', device_uuid)
          .maybeSingle();
        mesmoAparelhoJaAtivo = (atual as { status?: string } | null)?.status === 'ativo';
      }
      if (mesmoAparelhoJaAtivo) {
        registrarEvento(db, {
          patioId: bindPatioId,
          tenantId: tenant.id,
          deviceUuid: device_uuid,
          operadorId: operador.id,
          evento: 'login_ok',
          fabricante,
          modelo,
          appVersao: app_versao,
          ip,
        });
        return { ok: true, patios, assinaturaEstado };
      }
      if (insErr) {
        // Corrida: dois aparelhos num pátio vazio. O índice único parcial
        // uq_dispositivo_incluso_por_patio barra o 2º → cai em pendente.
        if (insErr.code === UNIQUE_VIOLATION) {
          const codigo = await inserirPendente();
          registrarEvento(db, {
            patioId: bindPatioId,
            tenantId: tenant.id,
            deviceUuid: device_uuid,
            operadorId: operador.id,
            evento: 'login_negado',
            motivo: 'limite_atingido',
            fabricante,
            modelo,
            appVersao: app_versao,
            ip,
          });
          return negar('limite_atingido', codigo);
        }
        log.error({ err: insErr }, 'falha ao inserir dispositivo incluso');
        return { ok: false, status: 500, body: { error: 'Falha ao registrar dispositivo' } };
      }
      registrarEvento(db, {
        patioId: bindPatioId,
        tenantId: tenant.id,
        deviceUuid: device_uuid,
        operadorId: operador.id,
        evento: 'vinculado',
        motivo: 'slot_incluso_livre',
        fabricante,
        modelo,
        appVersao: app_versao,
        ip,
      });
      registrarEvento(db, {
        patioId: bindPatioId,
        tenantId: tenant.id,
        deviceUuid: device_uuid,
        operadorId: operador.id,
        evento: 'login_ok',
        fabricante,
        modelo,
        appVersao: app_versao,
        ip,
      });
      // segue para emitir tokens
    } else if (avaliacao.acao === 'criar_cortesia') {
      // Conta de revisão da loja (db/44): qualquer aparelho novo entra
      // ativo como cortesia — sem slot incluso, sem fila de aprovação.
      const { error: insErr } = await db.from('dispositivos').insert(
        compact({
          tenant_id: tenant.id,
          patio_id: bindPatioId,
          device_uuid,
          status: 'ativo',
          licenca: 'cortesia',
          vinculado_em: agora,
          ultimo_acesso: agora,
          android_id_hash: hash,
          fabricante,
          modelo,
          so_versao,
          app_versao,
        }),
      );
      if (insErr) {
        log.error({ err: insErr }, 'falha ao inserir dispositivo cortesia (conta de revisão)');
        return { ok: false, status: 500, body: { error: 'Falha ao registrar dispositivo' } };
      }
      registrarEvento(db, {
        patioId: bindPatioId,
        tenantId: tenant.id,
        deviceUuid: device_uuid,
        operadorId: operador.id,
        evento: 'vinculado',
        motivo: 'conta_revisao',
        fabricante,
        modelo,
        appVersao: app_versao,
        ip,
      });
      registrarEvento(db, {
        patioId: bindPatioId,
        tenantId: tenant.id,
        deviceUuid: device_uuid,
        operadorId: operador.id,
        evento: 'login_ok',
        fabricante,
        modelo,
        appVersao: app_versao,
        ip,
      });
      // segue para emitir tokens
    } else if (avaliacao.acao === 'criar_pendente') {
      const codigo = await inserirPendente();
      registrarEvento(db, {
        patioId: bindPatioId,
        tenantId: tenant.id,
        deviceUuid: device_uuid,
        operadorId: operador.id,
        evento: 'login_negado',
        motivo: avaliacao.motivo,
        fabricante,
        modelo,
        appVersao: app_versao,
        ip,
      });
      return negar(avaliacao.motivo, codigo);
    } else {
      // acao === 'negar'
      let codigo: string | null = null;
      if (avaliacao.motivo !== 'limite_pendentes') {
        const cur = await db
          .from('dispositivos')
          .select('codigo_pareamento')
          .eq('patio_id', bindPatioId)
          .eq('device_uuid', deviceUuidEfetivo)
          .maybeSingle();
        codigo = (cur.data as { codigo_pareamento?: string } | null)?.codigo_pareamento ?? null;
      }
      registrarEvento(db, {
        patioId: bindPatioId,
        tenantId: tenant.id,
        deviceUuid: deviceUuidEfetivo,
        operadorId: operador.id,
        evento: 'login_negado',
        motivo: avaliacao.motivo,
        fabricante,
        modelo,
        appVersao: app_versao,
        ip,
      });
      return negar(avaliacao.motivo, codigo);
    }
  }

  return { ok: true, patios, assinaturaEstado };
}

/**
 * Passo 6 do login: tokens, sessão (uma por operador e aparelho) e o corpo da
 * resposta. `codigoExibido` é o código que volta em `tenant.codigo` — o que o
 * operador digitou no login, ou o código do pátio no link de acesso.
 */
export async function emitirSessao(
  deps: DepsSessao,
  ctx: ContextoSessao,
  aprovado: AparelhoAprovado,
  codigoExibido: string,
): Promise<Record<string, unknown>> {
  const { admin, resolveAssinaturaStatus } = deps;
  const { tenant, operador } = ctx;
  const { device_uuid } = ctx.aparelho;
  const { patios, assinaturaEstado } = aprovado;

  // 6) Tokens. Access carrega tenant_id (o RLS lê isso).
  const payload: OperadorTokenPayload = {
    sub: operador.id,
    usuario: operador.usuario,
    nome: operador.nome,
    tenant_id: tenant.id,
    patio_ids: patios.map((p) => p.id),
  };
  const accessToken = await signAccessToken(payload);
  const refreshToken = generateRefreshToken();
  const refreshHash = hashRefreshToken(refreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

  // Uma sessão ativa por device: delete-then-insert.
  await admin
    .from('operador_sessoes')
    .delete()
    .eq('operador_id', operador.id)
    .eq('device_uuid', device_uuid);

  await admin.from('operador_sessoes').insert({
    operador_id: operador.id,
    tenant_id: tenant.id,
    refresh_token_hash: refreshHash,
    device_uuid,
    expires_at: expiresAt.toISOString(),
  });

  // Status completo (tenant-scoped, semeia o cache). O app usa `assinatura`
  // para decidir bloqueio/banner já na entrada; `assinatura_estado` fica por
  // compat com o cliente antigo.
  const assinaturaStatus = await resolveAssinaturaStatus(tenant.id);

  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    user: { id: operador.id, nome: operador.nome, usuario: operador.usuario, tenant_id: tenant.id },
    tenant: { id: tenant.id, nome: tenant.nome, codigo: codigoExibido },
    patios,
    assinatura_estado: assinaturaEstado,
    assinatura: assinaturaStatus,
  };
}
