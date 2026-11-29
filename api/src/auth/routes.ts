import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { admin, tenantClient } from '../supabase.js';
import {
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  type OperadorTokenPayload,
} from './jwt.js';
import { resolveAssinaturaStatus } from '../lib/assinatura.js';
import { avaliarDispositivo } from '../lib/dispositivos.js';
import {
  emitirSessao,
  resolverAparelho,
  type ContextoSessao,
  type DepsSessao,
} from './sessao-operador.js';

/**
 * Auth do operador — portado do E-Park com camada de tenant (decisões #8 e #17).
 * Login = codigo_tenant (4 díg) + usuario + senha + device_uuid.
 * Usa o cliente ADMIN porque o tenant ainda não está resolvido (é o que estamos resolvendo).
 */

const REFRESH_TTL_DAYS = 30;

const loginSchema = z.object({
  codigo_tenant: z.string().trim().min(1),
  usuario: z.string().trim().min(1),
  senha: z.string().min(1),
  device_uuid: z.string().trim().min(1),
  // Novos campos — TODOS opcionais (o app publicado continua funcionando; sem
  // android_id o merge por reinstalação simplesmente não acontece).
  android_id: z.string().trim().min(1).optional(),
  fabricante: z.string().trim().optional(),
  modelo: z.string().trim().optional(),
  so_versao: z.string().trim().optional(),
  app_versao: z.string().trim().optional(),
});

const JANELA_DRENAGEM_MS = 7 * 24 * 60 * 60 * 1000;

const refreshSchema = z.object({
  refresh_token: z.string().min(1),
  device_uuid: z.string().trim().min(1),
});

const logoutSchema = z.object({
  refresh_token: z.string().min(1),
  device_uuid: z.string().trim().min(1),
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // ------------------------------------------------------------------ LOGIN
  app.post('/auth/login', async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados de login inválidos' });
    }
    const {
      codigo_tenant,
      usuario,
      senha,
      device_uuid,
      android_id,
      fabricante,
      modelo,
      so_versao,
      app_versao,
    } = parsed.data;
    const ip = req.ip;

    // 1) Resolve o código (4 díg). Decisão 2026-07-10: o código é do PÁTIO —
    //    o operador entra direto na unidade onde trabalha. Fallback: código
    //    do tenant (transição; códigos são únicos entre as duas tabelas).
    let patioFixoId: string | null = null;
    let tenant: { id: string; nome: string; ativo: boolean } | null = null;

    const { data: patioLogin } = await admin
      .from('patios')
      .select('id, nome, ativo, tenant_id, tenants!inner(id, nome, ativo)')
      .eq('codigo_acesso', codigo_tenant)
      .maybeSingle();

    if (patioLogin) {
      const t = patioLogin.tenants as unknown as { id: string; nome: string; ativo: boolean };
      if (!patioLogin.ativo || !t.ativo) {
        return reply.code(401).send({ error: 'Código do pátio ou credenciais inválidos' });
      }
      patioFixoId = patioLogin.id;
      tenant = t;
    } else {
      const { data: t } = await admin
        .from('tenants')
        .select('id, nome, ativo')
        .eq('codigo', codigo_tenant)
        .maybeSingle();
      tenant = t;
    }

    if (!tenant || !tenant.ativo) {
      return reply.code(401).send({ error: 'Código do pátio ou credenciais inválidos' });
    }

    // 2) Busca operador por (tenant_id, usuario) — usuário único DENTRO do tenant.
    const { data: operador } = await admin
      .from('operadores')
      .select('id, nome, usuario, senha_hash, ativo')
      .eq('tenant_id', tenant.id)
      .eq('usuario', usuario.toUpperCase())
      .maybeSingle();

    if (!operador) {
      return reply.code(401).send({ error: 'Código do pátio ou credenciais inválidos' });
    }
    if (!operador.ativo) {
      return reply.code(403).send({ error: 'Operador inativo. Contate o supervisor.' });
    }

    // 3) Confere a senha.
    const ok = await bcrypt.compare(senha, operador.senha_hash);
    if (!ok) {
      return reply.code(401).send({ error: 'Código do pátio ou credenciais inválidos' });
    }

    // 4-6) Pátios, assinatura, aparelho e sessão: o fim comum com o login
    //      por link de acesso (sessao-operador.ts).
    const deps: DepsSessao = { admin, tenantClient, resolveAssinaturaStatus, log: req.log };
    const ctx: ContextoSessao = {
      tenant,
      operador,
      patioFixoId,
      aparelho: { device_uuid, android_id, fabricante, modelo, so_versao, app_versao },
      ip,
    };
    const aparelho = await resolverAparelho(deps, ctx);
    if (!aparelho.ok) {
      return reply.code(aparelho.status).send(aparelho.body);
    }
    return reply.send(await emitirSessao(deps, ctx, aparelho, codigo_tenant));
  });

  // ---------------------------------------------------------------- REFRESH
  app.post('/auth/refresh', async (req, reply) => {
    const parsed = refreshSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados de refresh inválidos' });
    }
    const { refresh_token, device_uuid } = parsed.data;

    const tokenHash = hashRefreshToken(refresh_token);
    const { data: sessao } = await admin
      .from('operador_sessoes')
      .select('id, operador_id, tenant_id, expires_at, device_uuid')
      .eq('refresh_token_hash', tokenHash)
      .maybeSingle();

    if (!sessao) {
      return reply.code(401).send({ error: 'Sessão inválida' });
    }
    if (sessao.device_uuid !== device_uuid) {
      return reply.code(401).send({ error: 'Dispositivo não reconhecido' });
    }
    if (new Date(sessao.expires_at) < new Date()) {
      await admin.from('operador_sessoes').delete().eq('id', sessao.id);
      return reply.code(401).send({ error: 'Sessão expirada' });
    }

    // Recarrega operador (pode ter sido inativado).
    const { data: operador } = await admin
      .from('operadores')
      .select('id, nome, usuario, ativo')
      .eq('id', sessao.operador_id)
      .maybeSingle();

    if (!operador || !operador.ativo) {
      return reply.code(403).send({ error: 'Operador inativo' });
    }

    // Recarrega patios (podem ter mudado).
    const { data: vinculos } = await admin
      .from('operador_patios')
      .select('patio_id')
      .eq('operador_id', operador.id)
      .eq('tenant_id', sessao.tenant_id);
    const patioIds = (vinculos ?? []).map((v) => v.patio_id);

    // Reavaliação de dispositivo a cada refresh (gate em tempo real). Só quando
    // o device foi bindado a um pátio (fluxo novo); device legado/não-bindado
    // segue o refresh normal (não quebra o app publicado).
    let modoDrenagem = false;
    {
      const dbT = await tenantClient(sessao.tenant_id);
      const { data: disp } = await dbT
        .from('dispositivos')
        .select('patio_id, status, bloqueado_em')
        .eq('device_uuid', device_uuid)
        .order('ultimo_acesso', { ascending: false, nullsFirst: false })
        .limit(1);
      const dispositivo = (disp ?? [])[0] as
        | { patio_id: string; status: string; bloqueado_em: string | null }
        | undefined;

      if (dispositivo) {
        let avaliacao;
        try {
          avaliacao = await avaliarDispositivo(dbT, dispositivo.patio_id, device_uuid);
        } catch (e) {
          // Fail-open: erro transitório na RPC não deve derrubar a sessão.
          req.log.error({ err: e }, 'reavaliação de dispositivo falhou no refresh');
          avaliacao = { pode: true, motivo: 'ok', acao: 'permitir' as const };
        }
        if (!avaliacao.pode) {
          const encerrar = async (msg: string) => {
            await admin.from('operador_sessoes').delete().eq('id', sessao.id);
            return reply.code(401).send({ error: msg });
          };
          if (avaliacao.motivo === 'assinatura_bloqueada') {
            return encerrar('Assinatura bloqueada');
          }
          if (dispositivo.status === 'revogado') {
            return encerrar('Dispositivo revogado');
          }
          if (dispositivo.status === 'bloqueado') {
            const dentroJanela =
              !!dispositivo.bloqueado_em &&
              Date.now() < new Date(dispositivo.bloqueado_em).getTime() + JANELA_DRENAGEM_MS;
            if (dentroJanela) {
              modoDrenagem = true; // token restrito de drenagem (só /sync)
            } else {
              return encerrar('Dispositivo bloqueado');
            }
          } else {
            // pendente/negado → sessão não deveria existir; encerra.
            return encerrar('Dispositivo não autorizado');
          }
        }
      }
    }

    // Rotação in-place (one-time-use): substitui o hash na MESMA linha. Em
    // DRENAGEM a rotação continua (segurança), mas NÃO estende a validade da
    // sessão — o corte de 7 dias é reavaliado aqui a cada refresh.
    const newRefresh = generateRefreshToken();
    const newHash = hashRefreshToken(newRefresh);
    const rotacao: { refresh_token_hash: string; expires_at?: string } = {
      refresh_token_hash: newHash,
    };
    if (!modoDrenagem) {
      rotacao.expires_at = new Date(
        Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString();
    }
    await admin.from('operador_sessoes').update(rotacao).eq('id', sessao.id);

    const accessPayload: OperadorTokenPayload = {
      sub: operador.id,
      usuario: operador.usuario,
      nome: operador.nome,
      tenant_id: sessao.tenant_id,
      patio_ids: patioIds,
    };
    if (modoDrenagem) accessPayload.modo = 'drenagem';
    const accessToken = await signAccessToken(accessPayload);

    // Publica o estado atual da assinatura no refresh (o app renova de tempos
    // em tempos, então isto também é um canal de atualização do gate).
    const assinaturaStatus = await resolveAssinaturaStatus(sessao.tenant_id);

    return reply.send({
      access_token: accessToken,
      refresh_token: newRefresh,
      assinatura: assinaturaStatus,
    });
  });

  // ----------------------------------------------------------------- LOGOUT
  app.post('/auth/logout', async (req, reply) => {
    const parsed = logoutSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos' });
    }
    const { refresh_token, device_uuid } = parsed.data;
    await admin
      .from('operador_sessoes')
      .delete()
      .eq('refresh_token_hash', hashRefreshToken(refresh_token))
      .eq('device_uuid', device_uuid);
    return reply.send({ ok: true });
  });
}
