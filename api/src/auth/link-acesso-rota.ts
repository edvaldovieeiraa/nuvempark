import type { FastifyInstance, FastifyRequest } from 'fastify';
import { isIP } from 'node:net';
import { z } from 'zod';
import { admin, tenantClient } from '../supabase.js';
import { resolveAssinaturaStatus } from '../lib/assinatura.js';
import { avaliarLink, hashTokenLink, tokenLinkValido, type LinkAcessoRow } from '../lib/link-acesso.js';
import {
  emitirSessao,
  resolverAparelho,
  type ContextoSessao,
  type DadosAparelho,
  type DepsSessao,
} from './sessao-operador.js';

/**
 * POST /auth/link — troca o link de acesso (gerado pelo gestor no painel) por
 * uma sessão do operador. Spec: .planning/specs/link-acesso-operador.md.
 *
 * Ordem (cada passo só roda se o anterior passou):
 *   1. busca pelo sha256 do token — o token cru nunca é gravado nem consultado;
 *   2. avalia (usado, revogado, vencido, amarrado a outro aparelho);
 *   3. amarra ao 1º aparelho que apresentar o link (UPDATE atômico);
 *   4. revalida operador, pátio e rede (algo pode ter mudado desde a geração);
 *   5. resolverAparelho — a mesma regra de aparelho do login por senha. Se o
 *      aparelho ficar pendente, o link NÃO é gasto: depois da liberação o
 *      operador toca em "Tentar novamente" com o mesmo link;
 *   6. gasta o link (UPDATE atômico) ANTES de emitir: se duas chamadas
 *      chegarem juntas, só uma emite sessão;
 *   7. emitirSessao — a mesma do login por senha.
 * Se a emissão falhar depois do gasto, o link se perde e o gestor gera outro.
 */

export interface DepsLink {
  sessao: DepsSessao;
  resolverAparelho: typeof resolverAparelho;
  emitirSessao: typeof emitirSessao;
  agora: () => Date;
}

export interface EntradaLink {
  token: string;
  aparelho: DadosAparelho;
  ip: string;
}

export interface RespostaLink {
  status: number;
  body: Record<string, unknown>;
}

const COLUNAS_LINK = 'id, tenant_id, operador_id, patio_id, expira_em, device_uuid, usado_em, revogado_em';

const LINK_INVALIDO: RespostaLink = { status: 401, body: { error: 'link_invalido' } };
const encerrado = (motivo: string): RespostaLink => ({
  status: 410,
  body: { error: 'link_encerrado', motivo },
});
const FALHA: RespostaLink = { status: 500, body: { error: 'Falha ao entrar pelo link. Tente de novo.' } };

export async function trocarLinkPorSessao(deps: DepsLink, entrada: EntradaLink): Promise<RespostaLink> {
  const { admin: db, log } = deps.sessao;
  const { token, aparelho, ip } = entrada;
  const deviceUuid = aparelho.device_uuid;

  if (!tokenLinkValido(token)) return LINK_INVALIDO;

  // Erro de banco NUNCA vira 401/410: o app descarta o link nesses códigos, e
  // uma falha passageira não pode custar um link válido ao operador.
  const lerLink = async (): Promise<LinkAcessoRow | null | 'erro'> => {
    const r = await db
      .from('operador_links_acesso')
      .select(COLUNAS_LINK)
      .eq('token_hash', hashTokenLink(token))
      .maybeSingle();
    if (r.error) {
      log.error({ err: r.error }, 'falha ao ler operador_links_acesso');
      return 'erro';
    }
    return r.data as LinkAcessoRow | null;
  };

  // 1) Busca pelo hash.
  const lido = await lerLink();
  if (lido === 'erro') return FALHA;
  if (!lido) return LINK_INVALIDO;
  const link = lido;

  // 2) Avalia.
  const avaliacao = avaliarLink(link, deviceUuid, deps.agora());
  if (!avaliacao.ok) return encerrado(avaliacao.motivo);

  // 3) Amarra ao aparelho. Se outra chamada amarrou antes, relê: pode ter sido
  //    o mesmo aparelho (toque duplo), que segue, ou outro, que para aqui.
  if (avaliacao.amarrar) {
    const amarra = await db
      .from('operador_links_acesso')
      .update({ device_uuid: deviceUuid })
      .eq('id', link.id)
      .is('device_uuid', null)
      .select('id')
      .maybeSingle();
    if (amarra.error) {
      log.error({ err: amarra.error }, 'falha ao amarrar o link ao aparelho');
      return FALHA;
    }
    if (!amarra.data) {
      const relido = await lerLink();
      if (relido === 'erro') return FALHA;
      if (!relido) return LINK_INVALIDO;
      const reavaliacao = avaliarLink(relido, deviceUuid, deps.agora());
      if (!reavaliacao.ok) return encerrado(reavaliacao.motivo);
      if (reavaliacao.amarrar) return encerrado('outro_aparelho');
    }
  }

  // 4) Revalida rede, pátio e operador (algo pode ter mudado desde a geração).
  const [lidaRede, lidoPatio, lidoOperador] = await Promise.all([
    db.from('tenants').select('id, nome, ativo').eq('id', link.tenant_id).maybeSingle(),
    db.from('patios').select('id, tenant_id, ativo, codigo_acesso').eq('id', link.patio_id).maybeSingle(),
    db.from('operadores').select('id, tenant_id, nome, usuario, ativo').eq('id', link.operador_id).maybeSingle(),
  ]);
  const erroRevalidacao = lidaRede.error ?? lidoPatio.error ?? lidoOperador.error;
  if (erroRevalidacao) {
    log.error({ err: erroRevalidacao }, 'falha ao revalidar rede/pátio/operador do link');
    return FALHA;
  }

  const rede = lidaRede.data as { id: string; nome: string; ativo: boolean } | null;
  const patio = lidoPatio.data as { id: string; tenant_id: string; ativo: boolean; codigo_acesso: string | null } | null;
  const operador = lidoOperador.data as {
    id: string;
    tenant_id: string;
    nome: string;
    usuario: string;
    ativo: boolean;
  } | null;

  if (!rede || !patio || !operador || patio.tenant_id !== link.tenant_id || operador.tenant_id !== link.tenant_id) {
    return LINK_INVALIDO;
  }
  // Diferente do login por senha (401 "Código do pátio ou credenciais
  // inválidos"): aqui ninguém digitou código, então a mensagem diz o que houve.
  if (!rede.ativo || !patio.ativo) {
    return { status: 403, body: { error: 'Este pátio não está ativo. Fale com o gestor.' } };
  }
  if (!operador.ativo) {
    return { status: 403, body: { error: 'Operador inativo. Contate o supervisor.' } };
  }

  // 5) Mesma regra de aparelho do login por senha, fixada no pátio do link.
  const ctx: ContextoSessao = {
    tenant: { id: rede.id, nome: rede.nome },
    operador: { id: operador.id, nome: operador.nome, usuario: operador.usuario },
    patioFixoId: patio.id,
    aparelho,
    ip,
  };
  const aprovado = await deps.resolverAparelho(deps.sessao, ctx);
  if (!aprovado.ok) return { status: aprovado.status, body: aprovado.body };

  // 6) Gasta antes de emitir. Se não pegar a linha, relê para dizer o motivo
  //    certo: outra chamada gastou (usado), ou o link foi substituído ou venceu
  //    no meio do caminho. Nesse caso raro o aparelho já ficou registrado em
  //    resolverAparelho, sem sessão nova — o operador pede outro link.
  const agoraIso = deps.agora().toISOString();
  const gasto = await db
    .from('operador_links_acesso')
    .update({ usado_em: agoraIso })
    .eq('id', link.id)
    .is('usado_em', null)
    .is('revogado_em', null)
    .gt('expira_em', agoraIso)
    .select('id')
    .maybeSingle();
  if (gasto.error) {
    log.error({ err: gasto.error }, 'falha ao gastar o link de acesso');
    return FALHA;
  }
  if (!gasto.data) {
    const relido = await lerLink();
    if (relido === 'erro') return FALHA;
    if (!relido) return LINK_INVALIDO;
    const reavaliacao = avaliarLink(relido, deviceUuid, deps.agora());
    return encerrado(reavaliacao.ok ? 'usado' : reavaliacao.motivo);
  }

  // 7) Emite.
  try {
    const body = await deps.emitirSessao(deps.sessao, ctx, aprovado, patio.codigo_acesso ?? '');
    return { status: 200, body };
  } catch (e) {
    log.error({ err: e }, 'falha ao emitir sessão depois de gastar o link');
    return FALHA;
  }
}

const linkSchema = z.object({
  token: z.string().trim().min(1).max(200),
  device_uuid: z.string().trim().min(1),
  android_id: z.string().trim().min(1).optional(),
  fabricante: z.string().trim().optional(),
  modelo: z.string().trim().optional(),
  so_versao: z.string().trim().optional(),
  app_versao: z.string().trim().optional(),
});

/**
 * IP real do cliente. A API fica atrás da Cloudflare e do nginx: o nginx só
 * aceita conexão da Cloudflare, restaura o IP do `CF-Connecting-IP` e grava
 * em `X-Real-IP` por cima do que o cliente mandar. Sem `trustProxy`, o
 * `req.ip` é o do nginx (127.0.0.1) e o limite valeria para todo mundo junto.
 *
 * O cabeçalho só vale quando a conexão vem da própria máquina (o nginx) e
 * contém um IP de verdade. Quem alcançasse a porta 8091 por outro caminho
 * (hoje o ufw barra) poderia, de outro modo, escolher o próprio IP: zerar o
 * limite ou encher o balde de outra pessoa.
 */
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function ipReal(req: FastifyRequest): string {
  if (!LOOPBACK.has(req.socket.remoteAddress ?? '')) return req.ip;
  const h = req.headers['x-real-ip'];
  const v = (Array.isArray(h) ? h[0] : h)?.trim();
  return v && isIP(v) !== 0 ? v : req.ip;
}

/** Registra a rota. Precisa do @fastify/rate-limit registrado no escopo (global: false). */
export async function linkAcessoRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/auth/link',
    {
      config: {
        rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: ipReal },
      },
    },
    async (req, reply) => {
      const parsed = linkSchema.safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos' });
      const { token, ...aparelho } = parsed.data;

      const r = await trocarLinkPorSessao(
        {
          sessao: { admin, tenantClient, resolveAssinaturaStatus, log: req.log },
          resolverAparelho,
          emitirSessao,
          agora: () => new Date(),
        },
        { token, aparelho, ip: ipReal(req) },
      );
      return reply.code(r.status).send(r.body);
    },
  );
}
