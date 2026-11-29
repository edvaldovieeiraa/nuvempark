/**
 * Geometria da "escada de preço" (design: .planning/designs/calculadora-estacionamento.md).
 *
 * Função pura de (tabela, largura) → coordenadas, para o servidor desenhar o
 * SVG numa largura fixa (o HTML já sai com a escada) e o navegador redesenhar
 * na largura real. Cada degrau tem o preço do MOTOR (`precoPorTempo`).
 */
import type { MotivoSim } from "@/lib/tarifa-engine";
import { FAIXAS, HORIZONTE_MIN, type CampoFaixa } from "./constantes";
import { precoPorTempo, type Tabela } from "./calculo";

export type Degrau = { de: number; ate: number; valor: number; motivo: MotivoSim };

/**
 * Intervalos [de, ate) com preço constante, de 0 ao horizonte. Os pontos de
 * quebra são a tolerância, a 1ª fração e cada fração adicional; degraus
 * vizinhos com o mesmo preço e motivo viram um só (o platô do teto).
 */
export function degraus(t: Tabela, horizonte = HORIZONTE_MIN): Degrau[] {
  const quebras = new Set<number>([0, horizonte]);
  if (t.tol > 0 && t.tol < horizonte) quebras.add(t.tol);
  if (t.fiMin < horizonte) quebras.add(t.fiMin);
  for (let m = t.fiMin + t.faMin; m < horizonte; m += t.faMin) quebras.add(m);
  const pontos = [...quebras].sort((a, b) => a - b);

  const lista: Degrau[] = [];
  for (let i = 0; i < pontos.length - 1; i++) {
    const de = pontos[i];
    const ate = pontos[i + 1];
    // Um minuto depois do início representa o intervalo inteiro: o preço só
    // muda nos pontos de quebra.
    const p = ate <= t.tol ? { valor: 0, motivo: "tolerancia" as const } : precoPorTempo(t, de + 1);
    const anterior = lista.at(-1);
    if (anterior && anterior.valor === p.valor && anterior.motivo === p.motivo) {
      anterior.ate = ate;
    } else {
      lista.push({ de, ate, valor: p.valor, motivo: p.motivo });
    }
  }
  return lista;
}

function passoBonito(v: number): number {
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

export type Escala = { topo: number; passo: number; ticks: number[] };

/** Eixo de reais com ~4 divisões "redondas" e folga acima do maior preço. */
export function escalaY(maximo: number): Escala {
  const base = Math.max(maximo, 4);
  const passo = passoBonito(base / 4);
  let topo = Math.ceil(base / passo) * passo;
  if (topo <= maximo) topo += passo;
  const ticks: number[] = [];
  for (let i = 0; i * passo <= topo + 1e-9; i++) ticks.push(Math.round(i * passo * 100) / 100);
  return { topo, passo, ticks };
}

export type Geometria = {
  largura: number;
  altura: number;
  margem: { l: number; r: number; t: number; b: number };
  horizonte: number;
  escala: Escala;
  x: (minutos: number) => number;
  y: (reais: number) => number;
  linha: string;
  area: string;
  ticksX: { x: number; horas: number }[];
  ticksY: { y: number; valor: number }[];
  tolerancia: { x0: number; x1: number } | null;
  teto: { y: number; valor: number } | null;
  marcadores: { id: CampoFaixa; cor: string; x: number; y: number; valor: number }[];
};

const r1 = (v: number) => Math.round(v * 10) / 10;

export function geometria(t: Tabela, larguraBruta: number, horizonte = HORIZONTE_MIN): Geometria {
  const largura = Math.max(280, Math.round(larguraBruta));
  const altura = Math.min(340, Math.max(240, Math.round(largura * 0.52)));
  const margem = { l: 52, r: 14, t: 28, b: 34 };
  const lista = degraus(t, horizonte);
  const maximo = Math.max(t.teto, ...lista.map((d) => d.valor));
  const escala = escalaY(maximo);

  const x = (m: number) => r1(margem.l + (m / horizonte) * (largura - margem.l - margem.r));
  const y = (v: number) => r1(altura - margem.b - (v / escala.topo) * (altura - margem.t - margem.b));

  let linha = `M${x(lista[0].de)} ${y(lista[0].valor)} H${x(lista[0].ate)}`;
  let area = `M${x(0)} ${y(0)} V${y(lista[0].valor)} H${x(lista[0].ate)}`;
  for (const d of lista.slice(1)) {
    linha += ` V${y(d.valor)} H${x(d.ate)}`;
    area += ` V${y(d.valor)} H${x(d.ate)}`;
  }
  area += ` V${y(0)} Z`;

  const passoX = largura >= 520 ? 60 : 120;
  const ticksX: Geometria["ticksX"] = [];
  for (let m = 0; m <= horizonte; m += passoX) ticksX.push({ x: x(m), horas: m / 60 });

  return {
    largura,
    altura,
    margem,
    horizonte,
    escala,
    x,
    y,
    linha,
    area,
    ticksX,
    ticksY: escala.ticks.map((v) => ({ y: y(v), valor: v })),
    tolerancia: t.tol > 0 ? { x0: x(0), x1: x(Math.min(t.tol, horizonte)) } : null,
    teto: t.teto > 0 ? { y: y(t.teto), valor: t.teto } : null,
    marcadores: FAIXAS.map((f) => {
      const valor = precoPorTempo(t, f.minutos).valor;
      return { id: f.id, cor: f.cor, x: x(f.minutos), y: y(valor), valor };
    }),
  };
}

/** Minuto (1 a horizonte) sob a coordenada x do SVG — o cursor de leitura. */
export function minutoNoPonto(g: Geometria, px: number): number {
  const util = g.largura - g.margem.l - g.margem.r;
  const m = Math.round(((px - g.margem.l) / util) * g.horizonte);
  return Math.min(g.horizonte, Math.max(1, m));
}
