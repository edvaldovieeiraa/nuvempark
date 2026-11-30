import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth/middleware.js';
import { tenantClient } from '../supabase.js';
import { getAssinaturaStatus } from '../lib/assinatura.js';
import { flagsModoRapido } from '../lib/modo-rapido.js';
import { modosRecibo } from '../lib/modos-recibo.js';
import {
  VERSAO_MINIMA_COM_REGRAS,
  tarifaVaiParaApp,
  versaoRegrasDeclarada,
} from '../lib/regras-horario-bootstrap.js';

/**
 * GET /bootstrap?patio_id=... — hidrata a config offline do app.
 * Escopado ao patio_id; autorização = patio_ids do token + tenant_id via RLS.
 * Portado do bootstrap do E-Park (config lazy-provision, tarifas, clientes livre-passagem).
 */
export async function bootstrapRoutes(app: FastifyInstance): Promise<void> {
  app.get('/bootstrap', { preHandler: requireAuth }, async (req, reply) => {
    const operador = req.operador!;
    const patioId = (req.query as Record<string, string | undefined>).patio_id;

    if (!patioId) {
      return reply.code(400).send({ error: 'patio_id obrigatório' });
    }
    // Autorização: o operador só acessa pátios do seu token.
    if (!operador.patio_ids.includes(patioId)) {
      return reply.code(403).send({ error: 'Sem acesso a este pátio' });
    }

    // Cliente tenant-scoped: RLS garante que só o dado do tenant é visível.
    const db = await tenantClient(operador.tenant_id);

    // Pátio
    const { data: patio, error: patioErr } = await db
      .from('patios')
      // modo_rapido_*: colunas da db/43; recibo_*_modo: db/53 — aplicar as
      // migrações ANTES desta API (coluna ausente derruba o bootstrap de todos).
      .select(
        'id, nome, codigo, qtd_vagas, ativo, foto_recibo_modo, modo_quiosque, modo_rapido_entrada, modo_rapido_imprime, recibo_saida_modo, recibo_estadia_modo, recibo_caixa_modo',
      )
      .eq('id', patioId)
      .maybeSingle();
    if (patioErr || !patio) {
      return reply.code(404).send({ error: 'Pátio não encontrado' });
    }
    if (!patio.ativo) {
      return reply.code(403).send({ error: 'Pátio inativo' });
    }

    // Config — lazy-provision (insere default se não existir), igual E-Park.
    let { data: config } = await db
      .from('patio_config')
      .select('tipos_veiculo, formas_pagamento, motivos_isencao, motivos_cancelamento, ticket_cabecalho, ticket_rodape, patio_ativo')
      .eq('patio_id', patioId)
      .maybeSingle();

    if (!config) {
      await db.from('patio_config').insert({ patio_id: patioId, tenant_id: operador.tenant_id });
      const reread = await db
        .from('patio_config')
        .select('tipos_veiculo, formas_pagamento, motivos_isencao, motivos_cancelamento, ticket_cabecalho, ticket_rodape, patio_ativo')
        .eq('patio_id', patioId)
        .maybeSingle();
      config = reread.data;
    }

    // Tarifas ativas, ordenadas.
    //
    // Tarifa de hóspede só vai para o app que diz entendê-la
    // (`?modalidades=hospede`). Um app anterior a ela a mostraria como mais
    // um chip de tabela avulsa e calcularia a saída pelas frações padrão.
    const modalidades = String(
      (req.query as Record<string, string | undefined>).modalidades ?? '',
    );
    const aceitaHospede = modalidades.split(',').includes('hospede');
    // Regras de horário: o app declara `regras_horario_v<N>`; tabela com
    // regras só vai para N >= 2 (1.0.5+), ver regras-horario-bootstrap.ts.
    const versaoRegras = versaoRegrasDeclarada(modalidades);
    const consultaTarifas = () =>
      db
        .from('tarifas')
        .select('*')
        .eq('patio_id', patioId)
        .eq('ativo', true)
        .order('ordem', { ascending: true })
        .order('nome', { ascending: true });
    let { data: tarifas, error: erroTarifas } = aceitaHospede
      ? await consultaTarifas()
      : await consultaTarifas().eq('modalidade', 'avulso');
    // Banco ainda sem db/42 (API publicada antes do SQL): a coluna não existe e
    // o filtro falha. Sem este retorno, TODO aparelho ficaria sem tarifa.
    if (erroTarifas && !aceitaHospede) {
      ({ data: tarifas, error: erroTarifas } = await consultaTarifas());
    }
    // Tabela com regras de horário só vai para quem as entende (ver
    // regras-horario-bootstrap.ts). Sem a coluna no banco, nada muda.
    const tarifasOut = (tarifas ?? []).filter((t) =>
      tarifaVaiParaApp(t as { regras_horario?: unknown }, versaoRegras),
    );

    // Clientes livre-passagem (p/ reconhecimento offline de placa).
    const { data: clientes } = await db
      .from('clientes')
      .select('id, nome, plano_id, vagas, vencimento, dia_vencimento, bloqueado')
      .eq('patio_id', patioId)
      .eq('ativo', true);

    const clienteIds = (clientes ?? []).map((c) => c.id);
    const [{ data: veiculos }, { data: planos }] = await Promise.all([
      clienteIds.length
        ? db.from('cliente_veiculos').select('cliente_id, placa, descricao, codigo_cartao').in('cliente_id', clienteIds)
        : Promise.resolve({ data: [] as Array<{ cliente_id: string; placa: string; descricao: string | null; codigo_cartao: string | null }> }),
      db.from('planos').select('id, nome, tipo, valor').eq('patio_id', patioId).eq('ativo', true),
    ]);

    const veiculosPorCliente = new Map<string, Array<{ placa: string; descricao: string | null; codigo_cartao: string | null }>>();
    for (const v of veiculos ?? []) {
      const arr = veiculosPorCliente.get(v.cliente_id) ?? [];
      arr.push({ placa: v.placa, descricao: v.descricao, codigo_cartao: v.codigo_cartao });
      veiculosPorCliente.set(v.cliente_id, arr);
    }
    const planosById = new Map((planos ?? []).map((p) => [p.id, p]));

    const clientesOut = (clientes ?? []).map((c) => ({
      id: c.id,
      nome: c.nome,
      vagas: c.vagas,
      vencimento: c.vencimento,
      dia_vencimento: c.dia_vencimento,
      bloqueado: c.bloqueado,
      plano: c.plano_id ? planosById.get(c.plano_id) ?? null : null,
      veiculos: veiculosPorCliente.get(c.id) ?? [],
    }));

    // Estado da assinatura (gate). Reusa o mesmo db tenant-scoped — o objeto
    // completo alimenta o gate em tempo real do app; `assinatura_estado` fica
    // por compat com o cliente antigo.
    const assinaturaStatus = await getAssinaturaStatus(db, operador.tenant_id);

    // Estado do DISPOSITIVO (só informa — bootstrap NUNCA bloqueia por licença).
    // Lê pelo X-Device-Id; ausente → null (app antigo sem o header).
    const deviceUuid = (req.headers['x-device-id'] as string | undefined)?.trim();
    let dispositivoOut:
      | { status: string; licenca: string; apelido: string | null; codigo_pareamento: string | null }
      | null = null;
    if (deviceUuid) {
      const consultaDispositivo = (colunas: string) =>
        db
          .from('dispositivos')
          .select(colunas)
          .eq('patio_id', patioId)
          .eq('device_uuid', deviceUuid)
          .maybeSingle();
      let { data: d, error: erroDispositivo } = await consultaDispositivo(
        'id, status, licenca, apelido, codigo_pareamento, suporta_regras_horario',
      );
      // Banco ainda sem db/52: sem este retorno, o aparelho perderia o status.
      if (erroDispositivo) {
        ({ data: d } = await consultaDispositivo(
          'id, status, licenca, apelido, codigo_pareamento',
        ));
      }
      if (d) {
        const row = d as unknown as {
          id: string;
          status: string;
          licenca: string;
          apelido: string | null;
          codigo_pareamento: string | null;
          suporta_regras_horario?: boolean;
        };
        // Grava o suporte a regras SÓ quando muda: o bootstrap roda a cada
        // 30 s por aparelho e `dispositivos` alimenta o realtime do painel.
        // Falha aqui não pode derrubar o bootstrap.
        // "Suporta" = recebe tabela com regras: desde as regras v2 (1ª fração
        // uma vez por estadia), só app v2+. Um 1.0.4 (v1) volta a false aqui e
        // o painel passa a listá-lo como aparelho a atualizar.
        const suporta = versaoRegras >= VERSAO_MINIMA_COM_REGRAS;
        if (
          row.suporta_regras_horario !== undefined &&
          row.suporta_regras_horario !== suporta
        ) {
          const { error: erroSuporte } = await db
            .from('dispositivos')
            .update({ suporta_regras_horario: suporta })
            .eq('id', row.id);
          // Sem este log, uma falha deixaria o aparelho "sem suporte" para
          // sempre na confirmação do painel, sem ninguém saber por quê.
          if (erroSuporte) {
            req.log.warn(
              { err: erroSuporte, dispositivo: row.id },
              'bootstrap: falha ao gravar suporta_regras_horario',
            );
          }
        }
        dispositivoOut = {
          status: row.status,
          licenca: row.licenca,
          apelido: row.apelido,
          codigo_pareamento: row.codigo_pareamento,
        };
      }
    }

    // Tickets removidos no painel (Limpeza de Pátio) nos últimos 30 dias — o app
    // converge o estado local por aqui na abertura. Usa o índice parcial
    // idx_tickets_removidos (patio_id, removido_em desc) where status='removido'.
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data: removidos } = await db
      .from('tickets')
      .select('id')
      .eq('patio_id', patioId)
      .eq('status', 'removido')
      .gte('removido_em', cutoff)
      .order('removido_em', { ascending: false });

    // Liberações de voucher ativas dos carros que ainda estão no pátio.
    //
    // Existe para o caso OFFLINE. A saída consulta
    // `GET /tickets/:id/liberacao`, que é a fonte fresca e pega a liberação
    // feita há dez segundos; mas sem rede aquela consulta não responde, e a
    // regra do produto é cobrar cheio quando não dá para confirmar. Com esta
    // cópia local, o desconto que já existia no último sync continua valendo —
    // o operador desconectado deixa de cobrar de quem tinha voucher.
    //
    // O volume é limitado pelo próprio pátio: no máximo uma liberação por carro
    // estacionado, e só as não canceladas. O `!inner` em tickets é o que
    // garante isso — sem ele viria o histórico inteiro.
    const { data: liberacoes } = await db
      .from('liberacoes')
      .select(
        'ticket_id, liberado_em, parceiros(nome), voucher_regras(id, nome, abater_minutos, desconto_percentual, desconto_valor), tickets!inner(status)',
      )
      .eq('patio_id', patioId)
      .is('cancelada_em', null)
      .eq('tickets.status', 'aberto');

    const um = <T>(v: T | T[] | null): T | null =>
      Array.isArray(v) ? (v[0] ?? null) : v;

    const liberacoesOut = (liberacoes ?? [])
      .map((l) => {
        const regra = um(
          l.voucher_regras as unknown as {
            id: string;
            nome: string;
            abater_minutos: number;
            desconto_percentual: number;
            desconto_valor: number;
          } | null,
        );
        if (!regra) return null;
        const parceiro = um(l.parceiros as unknown as { nome: string } | null);
        return {
          ticket_id: l.ticket_id as string,
          liberado_em: l.liberado_em as string,
          parceiro_nome: parceiro?.nome ?? 'Parceiro',
          regra,
        };
      })
      .filter((l): l is NonNullable<typeof l> => l !== null);

    return reply.send({
      patio: { id: patio.id, nome: patio.nome, codigo: patio.codigo, qtd_vagas: patio.qtd_vagas },
      config: {
        tipos_veiculo: config?.tipos_veiculo ?? ['carro', 'moto'],
        formas_pagamento: config?.formas_pagamento ?? ['dinheiro', 'pix'],
        motivos_isencao: config?.motivos_isencao ?? [],
        motivos_cancelamento: config?.motivos_cancelamento ?? [],
        ticket_cabecalho: config?.ticket_cabecalho ?? [],
        ticket_rodape: config?.ticket_rodape ?? [],
        patio_ativo: config?.patio_ativo ?? false,
        // Parametrização: impressão da foto do veículo no recibo (por pátio).
        foto_recibo_modo:
          (patio as { foto_recibo_modo?: string }).foto_recibo_modo ??
          'desativada',
        modo_quiosque:
          (patio as { modo_quiosque?: boolean }).modo_quiosque ?? false,
        // Impressão automática dos recibos (db/53): automatica | perguntar |
        // desativada. App anterior à 1.0.4 ignora e continua imprimindo.
        ...modosRecibo(
          patio as {
            recibo_saida_modo?: string | null;
            recibo_estadia_modo?: string | null;
            recibo_caixa_modo?: string | null;
          },
        ),
        // Modo rápido de entrada: o pátio libera e diz se imprime o cupom.
        ...flagsModoRapido(
          patio as {
            modo_rapido_entrada?: boolean | null;
            modo_rapido_imprime?: boolean | null;
          },
        ),
      },
      tarifas: tarifasOut,
      clientes: clientesOut,
      assinatura_estado: assinaturaStatus.estado,
      assinatura: assinaturaStatus,
      dispositivo: dispositivoOut,
      tickets_removidos: (removidos ?? []).map((r) => r.id),
      liberacoes: liberacoesOut,
    });
  });
}
