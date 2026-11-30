/**
 * Regras de horário da tabela de preço — lógica pura do editor do painel.
 * Sem imports `@/` (o vitest da API importa este arquivo pelo caminho
 * relativo). Spec: .planning/specs/regras-horario-tarifa.md (req. 1, 3, 13).
 *
 * O formato salvo em `tarifas.regras_horario` é o JSON abaixo (snake_case,
 * como o resto da API). O cálculo mora em `tarifa-trechos.ts`.
 */

export type DegrauJson = { ate_minutos: number; valor: number };

export type RegraJson = {
  id: string;
  nome: string;
  /** Dias ISO: 1 = segunda … 7 = domingo. */
  dias: number[];
  /** "HH:MM". Fim < início = vira o dia; fim == início = o dia todo. */
  hora_inicio: string;
  hora_fim: string;
  cobrar_do_inicio: boolean;
  degraus: DegrauJson[];
  adicional_minutos: number;
  adicional_valor: number;
  requer?: number;
};

export type CampoRegra =
  | "nome"
  | "dias"
  | "horario"
  | "degraus"
  | "adicional"
  | "sobreposicao";

export type ErroRegra = {
  regraId: string;
  campo: CampoRegra;
  /** Índice do degrau (só no campo "degraus"). */
  degrau?: number;
  /** A outra regra do choque (só em "sobreposicao"). */
  outraRegraId?: string;
  mensagem: string;
};

/** Paleta das regras (a MESMA do app: `como_chegamos_card.dart`). Sem verde. */
export const PALETA_REGRAS = [
  "#7DD3FC", // céu
  "#6D28D9", // violeta
  "#F59E0B", // âmbar
  "#14B8A6", // teal
  "#DB2777", // rosa
  "#1D4ED8", // azul
] as const;

/** Índice da cor pelo `id` (não pela posição): igual ao `indiceCorRegra` do app. */
export function indiceCorRegra(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) & 0x7fffffff;
  }
  return h % PALETA_REGRAS.length;
}

export function corRegra(id: string): string {
  return PALETA_REGRAS[indiceCorRegra(id)]!;
}

/** Contraste do texto sobre a cor da regra. */
export function textoSobreCor(id: string): string {
  return ["#6D28D9", "#DB2777", "#1D4ED8"].includes(corRegra(id)) ? "#FFFFFF" : "#1F2937";
}

export const DIAS_CURTOS = ["", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"] as const;
export const DIAS_LONGOS = [
  "",
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
  "domingo",
] as const;

const DIA_MIN = 24 * 60;

/** Limites de sanidade (o servidor recusa acima disso). */
export const MAX_REGRAS = 20;
export const MAX_DEGRAUS = 10;
/** Nome e id da regra: o editor nunca passa disso; acima, é envio forjado. */
export const MAX_TEXTO = 60;
const MAX_VALOR = 100_000;
const MAX_ATE_MINUTOS = 30 * DIA_MIN;
const SEMANA_MIN = 7 * DIA_MIN;

// ── horários ────────────────────────────────────────────────────────────────

/** "HH:MM" → minutos (0–1439). Só "24:00" é aceito com hora 24 (= 0). */
export function minutosDe(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 24 || mi > 59 || (h === 24 && mi !== 0)) return null;
  return (h * 60 + mi) % DIA_MIN;
}

/**
 * O horário como é gravado: sem espaço e com dois dígitos ("8:00 " → "08:00").
 * Os três motores leem "HH:MM" estrito; gravar a forma canônica evita que o
 * app aceite o que o QR e o simulador descartam. Inválido volta cru, para a
 * validação recusar.
 */
export function horaCanonica(valor: string): string {
  if (minutosDe(valor) === null) return valor;
  const [h, m] = valor.trim().split(":");
  return `${h!.padStart(2, "0")}:${m}`;
}

export function hhmm(minutos: number): string {
  const m = ((minutos % DIA_MIN) + DIA_MIN) % DIA_MIN;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function diaInteiro(r: RegraJson): boolean {
  // Em minutos, como o motor: "24:00" e "00:00" são o mesmo instante.
  const i = minutosDe(r.hora_inicio);
  return i !== null && i === minutosDe(r.hora_fim);
}

export function viraODia(r: RegraJson): boolean {
  const i = minutosDe(r.hora_inicio);
  const f = minutosDe(r.hora_fim);
  return i !== null && f !== null && f < i;
}

/**
 * Intervalos da regra na semana, em minutos desde segunda 00:00, já cortados
 * no fim da semana (domingo 22:00–06:00 vira domingo 22–24 + segunda 0–6).
 */
export function intervalosNaSemana(r: RegraJson): Array<[number, number]> {
  const ini = minutosDe(r.hora_inicio);
  const fim = minutosDe(r.hora_fim);
  if (ini === null || fim === null) return [];
  const out: Array<[number, number]> = [];
  for (const d of new Set(r.dias)) {
    if (!Number.isInteger(d) || d < 1 || d > 7) continue;
    const base = (d - 1) * DIA_MIN;
    const a = base + ini;
    const b = ini === fim ? a + DIA_MIN : fim > ini ? base + fim : base + DIA_MIN + fim;
    if (b <= SEMANA_MIN) {
      out.push([a, b]);
    } else {
      out.push([a, SEMANA_MIN]);
      out.push([0, b - SEMANA_MIN]);
    }
  }
  return out;
}

/** Primeiro minuto em comum entre duas regras, ou null. */
function choque(a: RegraJson, b: RegraJson): [number, number] | null {
  let melhor: [number, number] | null = null;
  for (const [a0, a1] of intervalosNaSemana(a)) {
    for (const [b0, b1] of intervalosNaSemana(b)) {
      const i = Math.max(a0, b0);
      const f = Math.min(a1, b1);
      if (i < f && (melhor === null || i < melhor[0])) melhor = [i, f];
    }
  }
  return melhor;
}

function descreverTrecho([i, f]: [number, number]): string {
  const di = Math.floor(i / DIA_MIN) + 1;
  const df = Math.floor((f - 1) / DIA_MIN) + 1;
  const ate = f % DIA_MIN === 0 ? "24:00" : hhmm(f);
  // "na segunda", mas "no sábado".
  const em = (d: number) => `${d >= 6 ? "no" : "na"} ${DIAS_LONGOS[d]}`;
  const de = (d: number) => `${d >= 6 ? "do" : "da"} ${DIAS_LONGOS[d]}`;
  if (di === df) return `${em(di)}, das ${hhmm(i)} às ${ate}`;
  return `${de(di)} às ${hhmm(i)} até ${DIAS_LONGOS[df]} às ${ate}`;
}

// ── normalização e validação ────────────────────────────────────────────────

/** Como a regra é gravada: degraus em ordem, adicional 0 grava 60 min, requer 2 (1ª fração uma vez por estadia). */
export function normalizarRegra(r: RegraJson): RegraJson {
  const adicionalValor = Number(r.adicional_valor) || 0;
  return {
    id: r.id,
    nome: r.nome.trim(),
    dias: [...new Set(r.dias)].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort((a, b) => a - b),
    hora_inicio: horaCanonica(r.hora_inicio),
    hora_fim: horaCanonica(r.hora_fim),
    cobrar_do_inicio: r.cobrar_do_inicio === true,
    degraus: r.degraus
      .filter((d) => d !== null && typeof d === "object")
      .map((d) => ({ ate_minutos: Number(d.ate_minutos), valor: Number(d.valor) }))
      .sort((a, b) => a.ate_minutos - b.ate_minutos),
    adicional_minutos: adicionalValor > 0 ? Number(r.adicional_minutos) : 60,
    adicional_valor: adicionalValor,
    requer: 2,
  };
}

const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Erros de UMA regra (req. 1), sem olhar as outras. */
function errosDaRegra(r: RegraJson): ErroRegra[] {
  const erros: ErroRegra[] = [];
  const e = (campo: CampoRegra, mensagem: string, degrau?: number) =>
    erros.push({ regraId: r.id, campo, mensagem, ...(degrau === undefined ? {} : { degrau }) });

  if (!r.nome.trim()) e("nome", "Dê um nome à regra (ex.: Comercial).");
  if (r.nome.trim().length > MAX_TEXTO) e("nome", `Use um nome de até ${MAX_TEXTO} letras.`);
  if (r.dias.length === 0) e("dias", "Marque pelo menos um dia da semana.");
  if (minutosDe(r.hora_inicio) === null || minutosDe(r.hora_fim) === null) {
    e("horario", "Informe o horário de início e de fim (HH:MM).");
  }

  if (r.degraus.length > MAX_DEGRAUS) {
    e("degraus", `Use no máximo ${MAX_DEGRAUS} preços por regra.`);
  }
  if (r.degraus.length === 0) {
    e("degraus", "A regra precisa de pelo menos um preço (\"até N minutos, cobrar R$ V\").");
  }
  // A ordem dos degraus o painel arruma sozinho; aqui valem os números.
  const ordenados = r.degraus
    .map((d, i) => ({ ...d, i }))
    .sort((a, b) => Number(a.ate_minutos) - Number(b.ate_minutos));
  const vistos = new Set<number>();
  let anterior: { valor: number; ate: number } | null = null;
  for (const d of ordenados) {
    const ate = Number(d.ate_minutos);
    const valor = Number(d.valor);
    if (!Number.isInteger(ate) || ate <= 0 || ate > MAX_ATE_MINUTOS) {
      e("degraus", "O tempo do degrau tem de ser maior que zero (até 30 dias).", d.i);
      continue;
    }
    if (!Number.isFinite(valor) || valor < 0 || valor > MAX_VALOR) {
      e("degraus", "Informe um valor de R$ 0,00 para cima.", d.i);
      continue;
    }
    if (vistos.has(ate)) {
      e("degraus", "Dois degraus com o mesmo tempo: mude ou remova um deles.", d.i);
      continue;
    }
    vistos.add(ate);
    if (anterior && valor < anterior.valor) {
      e(
        "degraus",
        `Quem fica mais tempo não pode pagar menos: até ${duracao(ate)} custa ${brl(valor)}, menos que os ${brl(anterior.valor)} de até ${duracao(anterior.ate)}.`,
        d.i,
      );
    }
    anterior = { valor, ate };
  }

  const adValor = Number(r.adicional_valor);
  const adMin = Number(r.adicional_minutos);
  if (!Number.isFinite(adValor) || adValor < 0 || adValor > MAX_VALOR) {
    e("adicional", "Informe um valor adicional de R$ 0,00 para cima.");
  } else if (adValor > 0 && (!Number.isInteger(adMin) || adMin <= 0)) {
    e("adicional", "Diga a cada quantos minutos o adicional é cobrado.");
  }
  return erros;
}

/**
 * Conferência barata do JSON vindo do formulário, ANTES de normalizar: limita
 * o tamanho do que o servidor processa. O editor nunca passa destes limites;
 * acima deles é envio forjado. Devolve a mensagem do problema ou null.
 */
export function problemaNoFormato(lista: unknown[]): string | null {
  if (lista.length > MAX_REGRAS) return `Use no máximo ${MAX_REGRAS} regras por tabela.`;
  const texto = (v: unknown) => v === undefined || v === null || String(v).length <= MAX_TEXTO;
  for (const r of lista) {
    if (r === null || typeof r !== "object" || Array.isArray(r)) {
      return "As regras de horário vieram num formato inválido.";
    }
    const o = r as Record<string, unknown>;
    const dias = o.dias;
    const degraus = o.degraus;
    if (
      !texto(o.id) ||
      !texto(o.nome) ||
      !texto(o.hora_inicio) ||
      !texto(o.hora_fim) ||
      (Array.isArray(dias) && dias.length > 7) ||
      (Array.isArray(degraus) && degraus.length > MAX_DEGRAUS)
    ) {
      return "As regras de horário vieram num formato inválido.";
    }
  }
  return null;
}

/**
 * Valida a lista inteira (req. 1 e 3). Vazia = pode salvar. O choque entre
 * duas regras marca AS DUAS, cada uma apontando para a outra.
 */
export function validarRegras(regras: RegraJson[]): ErroRegra[] {
  // Antes de tudo: acima do limite não compara os pares (O(n²)), que com
  // milhares de regras forjadas esgotava a memória do servidor.
  if (regras.length > MAX_REGRAS) {
    return [
      {
        regraId: regras[MAX_REGRAS]!.id,
        campo: "nome",
        mensagem: `Use no máximo ${MAX_REGRAS} regras por tabela.`,
      },
    ];
  }
  const erros = regras.flatMap(errosDaRegra);
  // Ids repetidos deixariam erros e cores ambíguos (só vem de envio forjado).
  const ids = new Set<string>();
  for (const r of regras) {
    if (ids.has(r.id)) {
      erros.push({ regraId: r.id, campo: "nome", mensagem: "Regra repetida: recarregue a página." });
    }
    ids.add(r.id);
  }
  for (let i = 0; i < regras.length; i++) {
    for (let j = i + 1; j < regras.length; j++) {
      const a = regras[i]!;
      const b = regras[j]!;
      const c = choque(a, b);
      if (!c) continue;
      const quando = descreverTrecho(c);
      const msg = (outra: RegraJson) =>
        `Bate com a regra "${outra.nome.trim() || "sem nome"}" ${quando}. Duas regras não podem valer no mesmo minuto: mude o horário ou os dias de uma delas. Para um intervalo no meio do dia, divida a regra em duas (ex.: 08:00–11:00 e 14:00–18:00).`;
      erros.push({ regraId: a.id, campo: "sobreposicao", outraRegraId: b.id, mensagem: msg(b) });
      erros.push({ regraId: b.id, campo: "sobreposicao", outraRegraId: a.id, mensagem: msg(a) });
    }
  }
  return erros;
}

// ── textos ──────────────────────────────────────────────────────────────────

/** 90 → "1h30", 60 → "1h", 45 → "45 min". */
export function duracao(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

/** "Seg–Sex", "Sáb e Dom", "Todos os dias", "Seg, Qua, Sex". */
export function resumoDias(dias: number[]): string {
  const d = [...new Set(dias)].filter((x) => x >= 1 && x <= 7).sort((a, b) => a - b);
  if (d.length === 7) return "Todos os dias";
  if (d.length === 0) return "Nenhum dia";
  if (d.length === 2 && d[0]! + 1 === d[1]!) return `${DIAS_CURTOS[d[0]!]} e ${DIAS_CURTOS[d[1]!]}`;
  const seguidos = d.every((x, i) => i === 0 || x === d[i - 1]! + 1);
  if (seguidos && d.length > 2) return `${DIAS_CURTOS[d[0]!]}–${DIAS_CURTOS[d[d.length - 1]!]}`;
  return d.map((x) => DIAS_CURTOS[x]).join(", ");
}

/** Resumo do cartão fechado — sempre diz o que acontece depois do último degrau. */
export function resumoRegra(r: RegraJson): string {
  const horario = diaInteiro(r) ? "o dia todo" : `${r.hora_inicio}–${r.hora_fim}`;
  const degraus = [...r.degraus].sort((a, b) => a.ate_minutos - b.ate_minutos);
  const precos = degraus.map((d) => `até ${duracao(d.ate_minutos)} ${brl(d.valor)}`).join(", ");
  const depois =
    Number(r.adicional_valor) > 0
      ? `depois, +${brl(Number(r.adicional_valor))} a cada ${r.adicional_minutos} min`
      : "depois, não cobra mais";
  return [resumoDias(r.dias), horario, precos, depois].filter(Boolean).join(" · ");
}

/** Cobra a estadia inteira sem adicional: quem entra nela paga o último degrau, mesmo ficando dias. */
export function avisoSemAdicional(r: RegraJson): boolean {
  return r.cobrar_do_inicio && !(Number(r.adicional_valor) > 0);
}

// ── mapa da semana ──────────────────────────────────────────────────────────

export type FaixaMapa = { inicio: number; fim: number; regraId: string | null };

/**
 * Faixas de cada dia (1–7) para o mapa da semana, em minutos do dia. Uma regra
 * que vira o dia aparece no dia seguinte também. `null` = preço base.
 */
export function faixasDoMapa(regras: RegraJson[]): Record<number, FaixaMapa[]> {
  const ocupado: Array<{ a: number; b: number; id: string }> = [];
  for (const r of regras) {
    for (const [a, b] of intervalosNaSemana(r)) ocupado.push({ a, b, id: r.id });
  }
  const out: Record<number, FaixaMapa[]> = {};
  for (let d = 1; d <= 7; d++) {
    const ini = (d - 1) * DIA_MIN;
    const fim = d * DIA_MIN;
    const pedacos = ocupado
      .map((o) => ({ a: Math.max(o.a, ini), b: Math.min(o.b, fim), id: o.id }))
      .filter((o) => o.a < o.b)
      .sort((x, y) => x.a - y.a);
    const faixas: FaixaMapa[] = [];
    let cursor = ini;
    for (const p of pedacos) {
      if (p.a > cursor) faixas.push({ inicio: cursor - ini, fim: p.a - ini, regraId: null });
      const a = Math.max(p.a, cursor);
      if (p.b > a) faixas.push({ inicio: a - ini, fim: p.b - ini, regraId: p.id });
      cursor = Math.max(cursor, p.b);
    }
    if (cursor < fim) faixas.push({ inicio: cursor - ini, fim: DIA_MIN, regraId: null });
    out[d] = faixas;
  }
  return out;
}

/** Buracos curtos de preço base (< 15 min) entre regras — quase sempre engano. */
export function buracosCurtos(regras: RegraJson[]): Array<{ dia: number; inicio: number; fim: number }> {
  if (regras.length === 0) return [];
  const mapa = faixasDoMapa(regras);
  const out: Array<{ dia: number; inicio: number; fim: number }> = [];
  for (let d = 1; d <= 7; d++) {
    for (const f of mapa[d]!) {
      if (f.regraId === null && f.fim - f.inicio < 15) out.push({ dia: d, inicio: f.inicio, fim: f.fim });
    }
  }
  return out;
}

/** Texto do mapa para leitor de tela (role="img"). */
export function descricaoDoMapa(regras: RegraJson[]): string {
  const mapa = faixasDoMapa(regras);
  const nome = new Map(regras.map((r) => [r.id, r.nome.trim() || "Regra"]));
  const dias: string[] = [];
  for (let d = 1; d <= 7; d++) {
    const partes = mapa[d]!.map(
      (f) =>
        `${hhmm(f.inicio)}–${f.fim === DIA_MIN ? "24:00" : hhmm(f.fim)} ${f.regraId ? nome.get(f.regraId) : "preço base"}`,
    );
    dias.push(`${DIAS_LONGOS[d]}: ${partes.join(", ")}`);
  }
  return `Mapa da semana. ${dias.join(". ")}.`;
}

// ── nova regra ──────────────────────────────────────────────────────────────

export type PrecoBase = {
  fracao_inicial_minutos: number;
  fracao_inicial_valor: number;
  fracao_adicional_minutos: number;
  fracao_adicional_valor: number;
};

/**
 * Valores de partida de "Adicionar regra" (design, decisão 4): cobram IGUAL ao
 * preço base e não dão erro. Horário: 08:00–18:00 nos dias em que está livre;
 * se não houver dia livre, o primeiro trecho livre do mapa.
 */
export function regraDePartida(regras: RegraJson[], base: PrecoBase, id: string): RegraJson {
  const preco = {
    degraus: [
      {
        ate_minutos: Math.max(1, Math.trunc(base.fracao_inicial_minutos) || 1),
        valor: Number(base.fracao_inicial_valor) || 0,
      },
    ],
    adicional_minutos: Math.max(1, Math.trunc(base.fracao_adicional_minutos) || 60),
    adicional_valor: Number(base.fracao_adicional_valor) || 0,
  };
  const nova = (dias: number[], ini: string, fim: string): RegraJson => ({
    id,
    nome: `Regra ${regras.length + 1}`,
    dias,
    hora_inicio: ini,
    hora_fim: fim,
    cobrar_do_inicio: false,
    ...preco,
  });

  const livres = [1, 2, 3, 4, 5, 6, 7].filter(
    (d) => validarRegras([...regras, nova([d], "08:00", "18:00")]).every((e) => e.campo !== "sobreposicao"),
  );
  if (livres.length > 0) {
    // Sem regras, os dias úteis: é o caso mais comum (horário comercial).
    const dias = regras.length === 0 ? [1, 2, 3, 4, 5] : livres;
    return nova(dias, "08:00", "18:00");
  }
  const mapa = faixasDoMapa(regras);
  for (let d = 1; d <= 7; d++) {
    const f = mapa[d]!.find((x) => x.regraId === null && x.fim - x.inicio >= 15);
    if (f) return nova([d], hhmm(f.inicio), f.fim === DIA_MIN ? "00:00" : hhmm(f.fim));
  }
  return nova([1], "08:00", "18:00"); // semana cheia: o erro de choque explica
}

// ── aparelhos antigos (req. 13) ─────────────────────────────────────────────

export type TarifaResumo = {
  id: string;
  nome: string;
  tipo_veiculo: string;
  modalidade?: string | null;
  ordem?: number | null;
  visivel_operador?: boolean | null;
  vigencia_inicio?: string | null;
  vigencia_fim?: string | null;
  tarifa_atraso_id?: string | null;
  regras_horario?: unknown;
};

export function temRegras(t: { regras_horario?: unknown }): boolean {
  const v = t.regras_horario;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "string") {
    try {
      const x: unknown = JSON.parse(v);
      return Array.isArray(x) && x.length > 0;
    } catch {
      return false;
    }
  }
  return false;
}

function vigente(t: TarifaResumo, agora: Date): boolean {
  if (t.vigencia_inicio && new Date(t.vigencia_inicio).getTime() > agora.getTime()) return false;
  if (t.vigencia_fim && new Date(t.vigencia_fim).getTime() < agora.getTime()) return false;
  return true;
}

/**
 * A tabela que um app ANTIGO usaria na saída de um veículo do `tipo` quando a
 * tabela `alvoId` ganha regras — mesma regra do `saida_screen._opcoes` do app:
 * primeiro as avulsas vigentes visíveis ao operador do tipo (ou "Todos os
 * tipos"); sem nenhuma, as avulsas vigentes do tipo mesmo escondidas. Tabelas
 * com regras não chegam ao app antigo. null = a saída trava.
 */
export function tabelaQueSobra(
  tarifas: TarifaResumo[],
  alvoId: string,
  tipo: string,
  agora = new Date(),
): TarifaResumo | null {
  const candidatas = tarifas
    .filter(
      (t) =>
        t.id !== alvoId &&
        t.modalidade !== "hospede" &&
        !temRegras(t) &&
        (t.tipo_veiculo === tipo || t.tipo_veiculo === "ambos") &&
        vigente(t, agora),
    )
    .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const visiveis = candidatas.filter((t) => t.visivel_operador !== false);
  return (visiveis.length > 0 ? visiveis : candidatas)[0] ?? null;
}

export type EfeitosNoAppAntigo = {
  /** Por tipo de veículo: a tabela que sobra (cobra sem avisar) ou null (trava). */
  porTipo: Array<{ tipo: string; sobra: TarifaResumo | null }>;
  /** Tabelas de hóspede cujo atraso é cobrado por esta tabela. */
  hospedes: TarifaResumo[];
};

/** Tudo o que muda nos aparelhos sem suporte quando `alvo` ganha regras (req. 13). */
export function efeitosNoAppAntigo(
  tarifas: TarifaResumo[],
  alvo: { id: string; tipo_veiculo: string },
  tiposDoPatio: string[],
  agora = new Date(),
): EfeitosNoAppAntigo {
  const tipos = alvo.tipo_veiculo === "ambos" ? tiposDoPatio : [alvo.tipo_veiculo];
  return {
    porTipo: tipos.map((tipo) => ({ tipo, sobra: tabelaQueSobra(tarifas, alvo.id, tipo, agora) })),
    hospedes: tarifas.filter((t) => t.modalidade === "hospede" && t.tarifa_atraso_id === alvo.id),
  };
}

// ── leitura do banco ────────────────────────────────────────────────────────

/**
 * A coluna `regras_horario` como o editor e a lista usam (lista, texto JSON ou
 * nulo). Diferente do `regrasDoJson` do motor, não descarta a regra por um
 * campo estranho: o cartão precisa mostrar o que está salvo. Item que não é
 * objeto, ou sem `id`, some.
 */
export function regrasDoBanco(raw: unknown): RegraJson[] {
  let v: unknown = raw;
  if (typeof v === "string") {
    if (v.trim() === "") return [];
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(v)) return [];
  const out: RegraJson[] = [];
  for (const item of v) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) continue;
    const m = item as Record<string, unknown>;
    const id = typeof m.id === "string" || typeof m.id === "number" ? String(m.id) : "";
    if (!id) continue;
    const degraus = Array.isArray(m.degraus) ? m.degraus : [];
    out.push({
      id,
      nome: typeof m.nome === "string" ? m.nome : "",
      dias: Array.isArray(m.dias) ? m.dias.map(Number).filter((d) => Number.isInteger(d)) : [],
      hora_inicio: typeof m.hora_inicio === "string" ? m.hora_inicio : "",
      hora_fim: typeof m.hora_fim === "string" ? m.hora_fim : "",
      cobrar_do_inicio: m.cobrar_do_inicio === true,
      degraus: degraus
        .filter((d): d is Record<string, unknown> => d !== null && typeof d === "object")
        .map((d) => ({ ate_minutos: Number(d.ate_minutos), valor: Number(d.valor) })),
      adicional_minutos: Number(m.adicional_minutos ?? 60),
      adicional_valor: Number(m.adicional_valor ?? 0),
      ...(typeof m.requer === "number" ? { requer: m.requer } : {}),
    });
  }
  return out;
}

// ── mapa: choques e cores repetidas ────────────────────────────────────────

/** Trechos de cada dia (1–7) em que duas regras valem ao mesmo tempo (hachurados no mapa). */
export function choquesDoMapa(regras: RegraJson[]): Record<number, Array<{ inicio: number; fim: number }>> {
  const trechos: Array<[number, number]> = [];
  for (let i = 0; i < regras.length; i++) {
    for (let j = i + 1; j < regras.length; j++) {
      for (const [a0, a1] of intervalosNaSemana(regras[i]!)) {
        for (const [b0, b1] of intervalosNaSemana(regras[j]!)) {
          const x = Math.max(a0, b0);
          const y = Math.min(a1, b1);
          if (x < y) trechos.push([x, y]);
        }
      }
    }
  }
  const out: Record<number, Array<{ inicio: number; fim: number }>> = {};
  for (let d = 1; d <= 7; d++) {
    const ini = (d - 1) * DIA_MIN;
    const fim = d * DIA_MIN;
    const doDia = trechos
      .map(([a, b]) => [Math.max(a, ini) - ini, Math.min(b, fim) - ini] as const)
      .filter(([a, b]) => a < b)
      .sort((x, y) => x[0] - y[0]);
    const juntos: Array<{ inicio: number; fim: number }> = [];
    for (const [a, b] of doDia) {
      const ultimo = juntos[juntos.length - 1];
      if (ultimo && a <= ultimo.fim) ultimo.fim = Math.max(ultimo.fim, b);
      else juntos.push({ inicio: a, fim: b });
    }
    out[d] = juntos;
  }
  return out;
}

/**
 * Regras que repetem a cor de uma regra anterior da lista (mais de 6 regras,
 * ou dois ids que caem na mesma cor): o mapa e a legenda as mostram listradas.
 */
export function regrasListradas(regras: RegraJson[]): Set<string> {
  const vistas = new Set<string>();
  const out = new Set<string>();
  for (const r of regras) {
    const c = corRegra(r.id);
    if (vistas.has(c)) out.add(r.id);
    vistas.add(c);
  }
  return out;
}

// ── exemplos e cenários (relógio de Brasília, UTC−3 fixo) ──────────────────

/** Segunda-feira 2024-01-01 00:00 em Brasília: a semana de referência dos exemplos. */
const SEGUNDA_REFERENCIA = new Date("2024-01-01T03:00:00Z");

/** Minutos desde a segunda 00:00 (Brasília) da semana de `segunda` → instante. */
export function momentoNaSemana(minutos: number, segunda: Date = SEGUNDA_REFERENCIA): Date {
  return new Date(segunda.getTime() + minutos * 60_000);
}

/**
 * Estadia do exemplo do cartão: passa do fim da regra (entra até 1h antes do
 * fim e sai 2h depois), no primeiro dia em que o fim é de verdade o fim (uma
 * regra "o dia todo" em dias seguidos só acaba no último). Em minutos desde
 * segunda 00:00. null = a regra não tem fim (o dia todo, todos os dias).
 */
export function exemploDaRegra(r: RegraJson): { dia: number; entrada: number; saida: number } | null {
  const dias = [...new Set(r.dias)].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
  const ini = minutosDe(r.hora_inicio);
  const fim = minutosDe(r.hora_fim);
  if (dias.length === 0 || ini === null || fim === null) return null;
  if (ini === fim) {
    const dia = dias.find((d) => !dias.includes((d % 7) + 1));
    if (dia === undefined) return null;
    const ate = dia * DIA_MIN + ini;
    return { dia, entrada: ate - 60, saida: ate + 120 };
  }
  const dia = dias[0]!;
  const dur = (fim - ini + DIA_MIN) % DIA_MIN;
  const ate = (dia - 1) * DIA_MIN + ini + dur;
  return { dia, entrada: ate - Math.min(60, dur), saida: ate + 120 };
}

/** "2026-11-27T17:30" (campo datetime-local, lido como Brasília) → instante. */
export function deInputBrasilia(valor: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valor)) return null;
  const d = new Date(`${valor}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Instante → valor do campo datetime-local no horário de Brasília. */
export function paraInputBrasilia(d: Date): string {
  return new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 16);
}

/** Segunda 00:00 (Brasília) da semana de `agora`. */
function segundaDaSemana(agora: Date): Date {
  const brasilia = agora.getTime() - 3 * 3_600_000;
  const meiaNoite = Math.floor(brasilia / 86_400_000) * 86_400_000;
  const diaIso = ((new Date(meiaNoite).getUTCDay() + 6) % 7) + 1;
  return new Date(meiaNoite - (diaIso - 1) * 86_400_000 + 3 * 3_600_000);
}

export type CenarioSimulador = { rotulo: string; entrada: Date; saida: Date };

/** Botões de cenário do simulador (só com regras), na semana de `agora`. */
export function cenariosDoSimulador(regras: RegraJson[], agora: Date): CenarioSimulador[] {
  if (regras.length === 0) return [];
  const seg = segundaDaSemana(agora);
  const em = (minutos: number) => momentoNaSemana(minutos, seg);
  const out: CenarioSimulador[] = [];
  for (const r of regras) {
    const ex = exemploDaRegra(r);
    if (!ex) continue;
    const fim = minutosDe(r.hora_fim) ?? 0;
    const rotulo = diaInteiro(r)
      ? "Virada da meia-noite"
      : fim % 60 === 0
        ? `Virada das ${fim / 60}h`
        : `Virada das ${hhmm(fim)}`;
    out.push({ rotulo, entrada: em(ex.entrada), saida: em(ex.saida) });
    break;
  }
  // Madrugada: segunda 23:00 → terça 06:00. Sábado: 10:00 → 15:00.
  // Dia inteiro: quarta 08:00 → quinta 08:00.
  out.push({ rotulo: "Madrugada", entrada: em(23 * 60), saida: em(DIA_MIN + 6 * 60) });
  out.push({ rotulo: "Sábado", entrada: em(5 * DIA_MIN + 10 * 60), saida: em(5 * DIA_MIN + 15 * 60) });
  out.push({ rotulo: "Dia inteiro", entrada: em(2 * DIA_MIN + 8 * 60), saida: em(3 * DIA_MIN + 8 * 60) });
  return out;
}

/** Como o preço de um trecho saiu: '1h10: degrau "até 2h"', '2h30: 2h por R$ 15,00 + 1 × R$ 5,00'. */
export function explicarTrecho(
  minutos: number,
  degraus: DegrauJson[],
  adicionalMinutos: number,
  adicionalValor: number,
  pelaAdicional = false,
): string {
  const ordenados = [...degraus].sort((a, b) => a.ate_minutos - b.ate_minutos);
  const tempo = duracao(minutos);
  if (pelaAdicional && adicionalMinutos > 0) {
    const k = Math.ceil(minutos / adicionalMinutos);
    return `${tempo}: só o adicional, ${k} × ${brl(adicionalValor)} (a 1ª fração já foi cobrada)`;
  }
  const ultimo = ordenados[ordenados.length - 1];
  if (!ultimo) return tempo;
  const d = ordenados.find((x) => minutos <= x.ate_minutos);
  if (d) {
    return ordenados.length === 1
      ? `${tempo}: até ${duracao(d.ate_minutos)} por ${brl(d.valor)}`
      : `${tempo}: degrau "até ${duracao(d.ate_minutos)}"`;
  }
  if (adicionalValor > 0 && adicionalMinutos > 0) {
    const k = Math.ceil((minutos - ultimo.ate_minutos) / adicionalMinutos);
    return `${tempo}: ${duracao(ultimo.ate_minutos)} por ${brl(ultimo.valor)} + ${k} × ${brl(adicionalValor)}`;
  }
  return `${tempo}: último degrau (até ${duracao(ultimo.ate_minutos)}), depois não cobra mais`;
}
