import { describe, expect, it } from 'vitest';
import {
  buracosCurtos,
  efeitosNoAppAntigo,
  faixasDoMapa,
  indiceCorRegra,
  normalizarRegra,
  regraDePartida,
  resumoDias,
  resumoRegra,
  tabelaQueSobra,
  validarRegras,
  type RegraJson,
  type TarifaResumo,
} from '../../../web/src/lib/regras-horario';
import { regrasDoJson } from './tarifa-trechos.js';

/**
 * Lógica pura do editor de regras do painel (web/src/lib/regras-horario.ts).
 * Roda aqui porque o painel não tem vitest instalado.
 */

function regra(over: Partial<RegraJson> = {}): RegraJson {
  return {
    id: 'r-com',
    nome: 'Comercial',
    dias: [1, 2, 3, 4, 5],
    hora_inicio: '08:00',
    hora_fim: '18:00',
    cobrar_do_inicio: false,
    degraus: [
      { ate_minutos: 60, valor: 10 },
      { ate_minutos: 120, valor: 15 },
    ],
    adicional_minutos: 30,
    adicional_valor: 5,
    ...over,
  };
}

const campos = (erros: ReturnType<typeof validarRegras>) => erros.map((e) => `${e.regraId}:${e.campo}`);

describe('validarRegras — uma regra', () => {
  it('regra válida não tem erro', () => {
    expect(validarRegras([regra()])).toEqual([]);
  });

  it('nome, dias, horário e degraus são obrigatórios', () => {
    const e = validarRegras([regra({ nome: ' ', dias: [], hora_inicio: '25:00', degraus: [] })]);
    expect(campos(e)).toEqual(['r-com:nome', 'r-com:dias', 'r-com:horario', 'r-com:degraus']);
  });

  it('degrau mais longo não pode custar menos (a ordem o painel arruma)', () => {
    const e = validarRegras([
      regra({
        degraus: [
          { ate_minutos: 120, valor: 8 },
          { ate_minutos: 60, valor: 10 },
        ],
      }),
    ]);
    expect(e).toHaveLength(1);
    expect(e[0]!.degrau).toBe(0);
    expect(e[0]!.mensagem).toContain('não pode pagar menos');
  });

  it('dois degraus com o mesmo tempo é erro', () => {
    const e = validarRegras([
      regra({
        degraus: [
          { ate_minutos: 60, valor: 10 },
          { ate_minutos: 60, valor: 12 },
        ],
      }),
    ]);
    expect(campos(e)).toEqual(['r-com:degraus']);
  });

  it('adicional > 0 exige "a cada N min" > 0; adicional 0 dispensa', () => {
    expect(campos(validarRegras([regra({ adicional_minutos: 0 })]))).toEqual(['r-com:adicional']);
    expect(validarRegras([regra({ adicional_valor: 0, adicional_minutos: 0 })])).toEqual([]);
  });
});

describe('validarRegras — sobreposição (req. 3)', () => {
  it('marca as duas regras, cada uma apontando para a outra', () => {
    const almoco = regra({ id: 'r-alm', nome: 'Almoço', dias: [1], hora_inicio: '12:00', hora_fim: '14:00' });
    const e = validarRegras([regra(), almoco]);
    expect(e.map((x) => [x.regraId, x.outraRegraId])).toEqual([
      ['r-com', 'r-alm'],
      ['r-alm', 'r-com'],
    ]);
    expect(e[0]!.mensagem).toContain('na segunda, das 12:00 às 14:00');
  });

  it('sexta 22–06 bate com sábado 01–03 (a noite de sexta entra no sábado)', () => {
    const sexta = regra({ id: 'a', nome: 'Sexta à noite', dias: [5], hora_inicio: '22:00', hora_fim: '06:00' });
    const sabado = regra({ id: 'b', nome: 'Madrugada', dias: [6], hora_inicio: '01:00', hora_fim: '03:00' });
    const e = validarRegras([sexta, sabado]);
    expect(campos(e)).toEqual(['a:sobreposicao', 'b:sobreposicao']);
    expect(e[0]!.mensagem).toContain('no sábado, das 01:00 às 03:00');
  });

  it('domingo 22–06 bate com segunda 00–02 (a semana dá a volta)', () => {
    const dom = regra({ id: 'a', dias: [7], hora_inicio: '22:00', hora_fim: '06:00' });
    const seg = regra({ id: 'b', dias: [1], hora_inicio: '00:00', hora_fim: '02:00' });
    expect(campos(validarRegras([dom, seg]))).toEqual(['a:sobreposicao', 'b:sobreposicao']);
  });

  it('regras encostadas (18:00 termina, 18:00 começa) não se sobrepõem', () => {
    const noturno = regra({ id: 'n', dias: [1, 2, 3, 4, 5, 6, 7], hora_inicio: '18:00', hora_fim: '08:00' });
    expect(validarRegras([regra(), noturno])).toEqual([]);
  });

  it('duas regras de dia inteiro em dias diferentes não se sobrepõem (edge case 12)', () => {
    const sab = regra({ id: 'a', dias: [6], hora_inicio: '00:00', hora_fim: '00:00' });
    const dom = regra({ id: 'b', dias: [7], hora_inicio: '00:00', hora_fim: '00:00' });
    expect(validarRegras([sab, dom])).toEqual([]);
    expect(campos(validarRegras([sab, regra({ id: 'c', dias: [6], hora_inicio: '10:00', hora_fim: '11:00' })]))).toEqual([
      'a:sobreposicao',
      'c:sobreposicao',
    ]);
  });
});

describe('normalizarRegra', () => {
  it('ordena degraus e dias, grava 60 min com adicional 0, requer 1', () => {
    const n = normalizarRegra(
      regra({
        nome: '  Comercial ',
        dias: [5, 1, 1],
        degraus: [
          { ate_minutos: 120, valor: 15 },
          { ate_minutos: 60, valor: 10 },
        ],
        adicional_valor: 0,
        adicional_minutos: 0,
      }),
    );
    expect(n.nome).toBe('Comercial');
    expect(n.dias).toEqual([1, 5]);
    expect(n.degraus.map((d) => d.ate_minutos)).toEqual([60, 120]);
    expect(n.adicional_minutos).toBe(60);
    expect(n.requer).toBe(1);
  });

  it('o que o painel grava o motor lê', () => {
    const lidas = regrasDoJson([normalizarRegra(regra())]);
    expect(lidas).toHaveLength(1);
    expect(lidas[0]!.inicioMinutos).toBe(8 * 60);
  });
});

describe('textos', () => {
  it('resumo dos dias', () => {
    expect(resumoDias([1, 2, 3, 4, 5])).toBe('Seg–Sex');
    expect(resumoDias([6, 7])).toBe('Sáb e Dom');
    expect(resumoDias([1, 2, 3, 4, 5, 6, 7])).toBe('Todos os dias');
    expect(resumoDias([1, 3, 5])).toBe('Seg, Qua, Sex');
  });

  it('o resumo sempre diz o que acontece depois do último degrau', () => {
    expect(resumoRegra(regra())).toMatch(/depois, \+R\$\s5,00 a cada 30 min$/);
    expect(resumoRegra(regra({ adicional_valor: 0 }))).toMatch(/depois, não cobra mais$/);
  });
});

describe('mapa da semana', () => {
  it('regra que vira o dia aparece nos dois dias; o resto é preço base', () => {
    const sexta = regra({ id: 'a', dias: [5], hora_inicio: '22:00', hora_fim: '06:00' });
    const mapa = faixasDoMapa([sexta]);
    expect(mapa[5]).toEqual([
      { inicio: 0, fim: 22 * 60, regraId: null },
      { inicio: 22 * 60, fim: 1440, regraId: 'a' },
    ]);
    expect(mapa[6]![0]).toEqual({ inicio: 0, fim: 6 * 60, regraId: 'a' });
    expect(mapa[1]).toEqual([{ inicio: 0, fim: 1440, regraId: null }]);
  });

  it('acha o buraco de 1 minuto entre 18:00–23:59 e 00:00–06:00', () => {
    const noite = regra({ id: 'n', dias: [1, 2, 3, 4, 5, 6, 7], hora_inicio: '18:00', hora_fim: '23:59' });
    const madrugada = regra({ id: 'm', dias: [1, 2, 3, 4, 5, 6, 7], hora_inicio: '00:00', hora_fim: '06:00' });
    const b = buracosCurtos([noite, madrugada]);
    expect(b).toHaveLength(7);
    expect(b[0]).toEqual({ dia: 1, inicio: 23 * 60 + 59, fim: 1440 });
  });
});

describe('regraDePartida (design, decisão 4)', () => {
  const base = {
    fracao_inicial_minutos: 15,
    fracao_inicial_valor: 5,
    fracao_adicional_minutos: 15,
    fracao_adicional_valor: 3,
  };

  it('sem regras: Seg–Sex 08:00–18:00, cobrando igual ao preço base', () => {
    const r = regraDePartida([], base, 'novo');
    expect(r.dias).toEqual([1, 2, 3, 4, 5]);
    expect([r.hora_inicio, r.hora_fim]).toEqual(['08:00', '18:00']);
    expect(r.degraus).toEqual([{ ate_minutos: 15, valor: 5 }]);
    expect([r.adicional_minutos, r.adicional_valor]).toEqual([15, 3]);
    expect(validarRegras([r])).toEqual([]);
  });

  it('com a Comercial de segunda a sexta: o fim de semana, sem choque', () => {
    const r = regraDePartida([regra()], base, 'novo');
    expect(r.dias).toEqual([6, 7]);
    expect(validarRegras([regra(), r])).toEqual([]);
  });

  it('com 08–18 tomado todos os dias: o primeiro trecho livre', () => {
    const todo = regra({ dias: [1, 2, 3, 4, 5, 6, 7] });
    const r = regraDePartida([todo], base, 'novo');
    expect(r.dias).toEqual([1]);
    expect([r.hora_inicio, r.hora_fim]).toEqual(['00:00', '08:00']);
    expect(validarRegras([todo, r])).toEqual([]);
  });
});

describe('aparelhos antigos (req. 13) — igual ao _opcoes do app', () => {
  const t = (over: Partial<TarifaResumo>): TarifaResumo => ({
    id: 'x',
    nome: 'X',
    tipo_veiculo: 'carro',
    modalidade: 'avulso',
    ordem: 0,
    visivel_operador: true,
    regras_horario: [],
    ...over,
  });

  it('sem outra tabela do tipo: a saída trava (null)', () => {
    expect(tabelaQueSobra([t({ id: 'alvo' })], 'alvo', 'carro')).toBeNull();
  });

  it('sobra a primeira visível do tipo ou de "Todos os tipos", pela ordem', () => {
    const tarifas = [
      t({ id: 'alvo', ordem: 0 }),
      t({ id: 'moto', tipo_veiculo: 'moto', ordem: 1 }),
      t({ id: 'todos', nome: 'Todos', tipo_veiculo: 'ambos', ordem: 3 }),
      t({ id: 'carro2', nome: 'Carro 2', ordem: 2 }),
    ];
    expect(tabelaQueSobra(tarifas, 'alvo', 'carro')?.id).toBe('carro2');
  });

  it('escondida só conta quando não há visível; com regras ou hóspede não conta', () => {
    const tarifas = [
      t({ id: 'alvo' }),
      t({ id: 'escondida', visivel_operador: false, ordem: 5 }),
      t({ id: 'regrada', regras_horario: [{ id: 'r' }], ordem: 1 }),
      t({ id: 'hosp', modalidade: 'hospede', ordem: 2 }),
    ];
    expect(tabelaQueSobra(tarifas, 'alvo', 'carro')?.id).toBe('escondida');
  });

  it('fora da vigência não conta', () => {
    const tarifas = [t({ id: 'alvo' }), t({ id: 'vencida', vigencia_fim: '2020-01-01T00:00:00Z' })];
    expect(tabelaQueSobra(tarifas, 'alvo', 'carro', new Date('2026-11-27T12:00:00Z'))).toBeNull();
  });

  it('"Todos os tipos" afeta cada tipo do pátio; hóspede com atraso por ela aparece', () => {
    const tarifas = [
      t({ id: 'alvo', tipo_veiculo: 'ambos' }),
      t({ id: 'moto', tipo_veiculo: 'moto' }),
      t({ id: 'h', nome: 'Hóspede', modalidade: 'hospede', tarifa_atraso_id: 'alvo' }),
    ];
    const ef = efeitosNoAppAntigo(tarifas, { id: 'alvo', tipo_veiculo: 'ambos' }, ['carro', 'moto']);
    expect(ef.porTipo.map((p) => [p.tipo, p.sobra?.id ?? null])).toEqual([
      ['carro', null],
      ['moto', 'moto'],
    ]);
    expect(ef.hospedes.map((h) => h.id)).toEqual(['h']);
  });
});

describe('cor da regra', () => {
  it('sai do id, igual ao app (hash ×31)', () => {
    expect(indiceCorRegra('a')).toBe(97 % 6);
    expect(indiceCorRegra('r-com')).toBe(indiceCorRegra('r-com'));
  });
});
