import { describe, expect, it } from 'vitest';
import {
  buracosCurtos,
  choquesDoMapa,
  cenariosDoSimulador,
  deInputBrasilia,
  exemploDaRegra,
  explicarTrecho,
  momentoNaSemana,
  paraInputBrasilia,
  regrasDoBanco,
  regrasListradas,
  efeitosNoAppAntigo,
  faixasDoMapa,
  indiceCorRegra,
  normalizarRegra,
  problemaNoFormato,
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
  it('ordena degraus e dias, grava 60 min com adicional 0, requer 2', () => {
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
    expect(n.requer).toBe(2);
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

describe('regrasDoBanco (lista, cartões e simulador)', () => {
  it('aceita lista, texto JSON ou nada; números em texto viram número', () => {
    expect(regrasDoBanco(null)).toEqual([]);
    expect(regrasDoBanco('')).toEqual([]);
    expect(regrasDoBanco('não é json')).toEqual([]);
    expect(regrasDoBanco({ id: 'x' })).toEqual([]);
    const [r] = regrasDoBanco(JSON.stringify([regra({ adicional_valor: '5' as unknown as number })]));
    expect(r!.adicional_valor).toBe(5);
    expect(r!.degraus).toEqual([
      { ate_minutos: 60, valor: 10 },
      { ate_minutos: 120, valor: 15 },
    ]);
  });

  it('item que não é objeto ou sem id some; o resto fica', () => {
    const lidas = regrasDoBanco([null, 3, { nome: 'Sem id' }, regra({ id: 'ok' })]);
    expect(lidas.map((r) => r.id)).toEqual(['ok']);
  });

  it('campo ausente ganha um valor neutro (sem quebrar o cartão)', () => {
    const [r] = regrasDoBanco([{ id: 'a' }]);
    expect(r).toMatchObject({ id: 'a', nome: '', dias: [], degraus: [], cobrar_do_inicio: false });
  });
});

describe('mapa: choques e cores repetidas', () => {
  it('o choque aparece nos dias e horários em que as duas regras valem', () => {
    const almoco = regra({ id: 'alm', nome: 'Almoço', hora_inicio: '11:00', hora_fim: '14:00' });
    const ch = choquesDoMapa([regra(), almoco]);
    expect(ch[1]).toEqual([{ inicio: 11 * 60, fim: 14 * 60 }]);
    expect(ch[6]).toEqual([]);
  });

  it('choque que vira o dia é cortado em cada dia', () => {
    const a = regra({ id: 'a', dias: [5], hora_inicio: '22:00', hora_fim: '06:00' });
    const b = regra({ id: 'b', dias: [5, 6], hora_inicio: '23:00', hora_fim: '02:00' });
    const ch = choquesDoMapa([a, b]);
    expect(ch[5]).toEqual([{ inicio: 23 * 60, fim: 1440 }]);
    expect(ch[6]).toEqual([{ inicio: 0, fim: 2 * 60 }]);
    expect(ch[7]).toEqual([]);
  });

  it('sem choque: todos os dias vazios', () => {
    const ch = choquesDoMapa([regra()]);
    expect(Object.values(ch).every((l) => l.length === 0)).toBe(true);
  });

  it('a segunda regra com a mesma cor de uma anterior é listrada', () => {
    // 6 cores: 7 regras repetem pelo menos uma.
    const sete = Array.from({ length: 7 }, (_, i) => regra({ id: `id-${i}` }));
    const listradas = regrasListradas(sete);
    expect(listradas.size).toBeGreaterThanOrEqual(1);
    expect(listradas.has('id-0')).toBe(false);
    expect(regrasListradas([regra({ id: 'a' })]).size).toBe(0);
  });
});

describe('exemplo do cartão (estadia que passa do fim da regra)', () => {
  it('Comercial 08–18: entra 17:00 e sai 20:00 no primeiro dia', () => {
    const ex = exemploDaRegra(regra());
    expect(ex).toEqual({ dia: 1, entrada: 17 * 60, saida: 20 * 60 });
  });

  it('regra curta: entra no início dela', () => {
    const ex = exemploDaRegra(regra({ hora_inicio: '12:00', hora_fim: '12:30' }));
    expect(ex).toEqual({ dia: 1, entrada: 12 * 60, saida: 14 * 60 + 30 });
  });

  it('vira o dia: o fim é no dia seguinte', () => {
    const ex = exemploDaRegra(regra({ dias: [5], hora_inicio: '22:00', hora_fim: '06:00' }));
    expect(ex).toEqual({ dia: 5, entrada: 5 * 1440 + 5 * 60, saida: 5 * 1440 + 8 * 60 });
  });

  it('o dia todo: passa da meia-noite do último dia seguido', () => {
    const ex = exemploDaRegra(regra({ dias: [6, 7], hora_inicio: '00:00', hora_fim: '00:00' }));
    expect(ex).toEqual({ dia: 7, entrada: 7 * 1440 - 60, saida: 7 * 1440 + 120 });
  });

  it('o dia todo, todos os dias: não há fim para atravessar', () => {
    expect(exemploDaRegra(regra({ dias: [1, 2, 3, 4, 5, 6, 7], hora_inicio: '00:00', hora_fim: '00:00' }))).toBeNull();
    expect(exemploDaRegra(regra({ dias: [] }))).toBeNull();
  });

  it('momentoNaSemana é relógio de Brasília (UTC−3)', () => {
    expect(momentoNaSemana(17 * 60).toISOString()).toBe('2024-01-01T20:00:00.000Z');
    // Segunda 2024-01-01 é dia ISO 1.
    expect(momentoNaSemana(6 * 1440, new Date('2024-01-08T03:00:00Z')).toISOString()).toBe('2024-01-14T03:00:00.000Z');
  });
});

describe('simulador', () => {
  it('datetime-local é lido e escrito no horário de Brasília', () => {
    const d = deInputBrasilia('2026-11-27T17:30');
    expect(d?.toISOString()).toBe('2026-11-27T20:30:00.000Z');
    expect(paraInputBrasilia(new Date('2026-11-27T20:30:00Z'))).toBe('2026-11-27T17:30');
    expect(deInputBrasilia('')).toBeNull();
  });

  it('explica o preço de um trecho', () => {
    const degraus = [
      { ate_minutos: 60, valor: 10 },
      { ate_minutos: 120, valor: 15 },
    ];
    expect(explicarTrecho(70, degraus, 30, 5)).toBe('1h10: degrau "até 2h"');
    expect(explicarTrecho(150, degraus, 30, 5)).toMatch(/^2h30: 2h por R\$\s15,00 \+ 1 × R\$\s5,00$/);
    expect(explicarTrecho(300, degraus, 30, 0)).toMatch(/^5h: último degrau \(até 2h\), depois não cobra mais$/);
    // Trecho seguinte cobrado só pelo adicional (regras v2).
    expect(explicarTrecho(70, degraus, 30, 5, true)).toMatch(
      /^1h10: só o adicional, 3 × R\$\s5,00 \(a 1ª fração já foi cobrada\)$/,
    );
    // preço base: um degrau só
    expect(explicarTrecho(30, [{ ate_minutos: 15, valor: 5 }], 15, 3)).toMatch(/^30 min: 15 min por R\$\s5,00 \+ 1 × R\$\s3,00$/);
  });

  it('cenários só com regras, na semana de hoje (segunda como base)', () => {
    expect(cenariosDoSimulador([], new Date('2026-11-27T15:00:00Z'))).toEqual([]);
    const c = cenariosDoSimulador([regra()], new Date('2026-11-27T15:00:00Z'));
    expect(c.map((x) => x.rotulo)).toEqual(['Virada das 18h', 'Madrugada', 'Sábado', 'Dia inteiro']);
    // 27/11/2026 é sexta: a segunda da semana é 23/11.
    expect(c[0]!.entrada.toISOString()).toBe('2026-11-23T20:00:00.000Z');
    expect(c[0]!.saida.toISOString()).toBe('2026-11-23T23:00:00.000Z');
    expect(c[2]!.entrada.toISOString()).toBe('2026-11-28T13:00:00.000Z');
  });
});

describe('validação do servidor (revisão)', () => {
  it('dia fracionado é descartado na normalização', () => {
    expect(normalizarRegra({ ...regra(), dias: [1.5, 2] }).dias).toEqual([2]);
  });
  it('ids repetidos e excesso de regras/degraus são recusados', () => {
    expect(validarRegras([regra(), regra({ dias: [6] })]).some((e) => e.mensagem.includes('repetida'))).toBe(true);
    const muitos = Array.from({ length: 11 }, (_, i) => ({ ate_minutos: (i + 1) * 10, valor: i + 1 }));
    expect(validarRegras([regra({ degraus: muitos })]).some((e) => e.campo === 'degraus')).toBe(true);
    expect(validarRegras([regra({ degraus: [{ ate_minutos: 60, valor: 1e9 }] })])).toHaveLength(1);
  });
  it('"dia todo" compara minutos: 00:00–24:00 é o dia inteiro', () => {
    expect(resumoRegra(regra({ hora_inicio: '00:00', hora_fim: '24:00' }))).toContain('o dia todo');
  });
});

describe('revisão de segurança (find-bugs 28/11)', () => {
  const base = (over: Partial<RegraJson> = {}): RegraJson => ({
    id: 'r1',
    nome: 'Comercial',
    dias: [1, 2, 3, 4, 5],
    hora_inicio: '08:00',
    hora_fim: '18:00',
    cobrar_do_inicio: false,
    degraus: [{ ate_minutos: 60, valor: 8 }],
    adicional_minutos: 60,
    adicional_valor: 4,
    ...over,
  });

  it('grava o horário canônico: sem espaço e com dois dígitos', () => {
    const r = normalizarRegra(base({ hora_inicio: ' 08:00', hora_fim: '9:30 ' }));
    expect(r.hora_inicio).toBe('08:00');
    expect(r.hora_fim).toBe('09:30');
    expect(normalizarRegra(base({ hora_fim: '24:00' })).hora_fim).toBe('24:00');
    // Inválido continua cru, para a validação recusar.
    expect(normalizarRegra(base({ hora_inicio: '0x08:00' })).hora_inicio).toBe('0x08:00');
    expect(validarRegras([normalizarRegra(base({ hora_inicio: '0x08:00' }))])).not.toHaveLength(0);
  });

  it('degrau que não é objeto não derruba a normalização', () => {
    const r = normalizarRegra(base({ degraus: [null, 3, { ate_minutos: 60, valor: 8 }] as never }));
    expect(r.degraus).toEqual([{ ate_minutos: 60, valor: 8 }]);
  });

  it('recusa nome longo demais', () => {
    expect(validarRegras([normalizarRegra(base({ nome: 'x'.repeat(61) }))])).not.toHaveLength(0);
    expect(validarRegras([normalizarRegra(base({ nome: 'x'.repeat(60) }))])).toHaveLength(0);
  });

  it('lista acima do limite volta um erro só, sem comparar os pares', () => {
    const muitas = Array.from({ length: 5000 }, (_, i) =>
      base({ id: `r${i}`, dias: [1, 2, 3, 4, 5, 6, 7], hora_inicio: '00:00', hora_fim: '00:00' }),
    );
    const t0 = Date.now();
    const erros = validarRegras(muitas);
    expect(Date.now() - t0).toBeLessThan(200);
    expect(erros).toHaveLength(1);
  });

  it('problemaNoFormato barra o envio forjado antes de normalizar', () => {
    expect(problemaNoFormato([base()])).toBeNull();
    expect(problemaNoFormato(Array.from({ length: 21 }, () => base()))).toMatch(/no máximo 20/);
    expect(problemaNoFormato([{ ...base(), degraus: Array(11).fill({ ate_minutos: 1, valor: 1 }) }])).not.toBeNull();
    expect(problemaNoFormato([{ ...base(), dias: Array(8).fill(1) }])).not.toBeNull();
    expect(problemaNoFormato([{ ...base(), id: 'x'.repeat(61) }])).not.toBeNull();
    expect(problemaNoFormato([{ ...base(), nome: 'x'.repeat(200) }])).not.toBeNull();
    expect(problemaNoFormato([null])).not.toBeNull();
    expect(problemaNoFormato(['texto'])).not.toBeNull();
  });
});
