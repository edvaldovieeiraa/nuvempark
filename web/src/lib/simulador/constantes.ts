/**
 * Simulador de faturamento — dados fixos (spec `.planning/specs/calculadora-estacionamento.md`).
 *
 * `CAMINHO_SIMULADOR` é a fonte única do endereço: página, sitemap, rodapé,
 * `ROTAS_ESCURAS` e o bloco dos posts leem daqui. A página NÃO entra em
 * `SOLUCOES` — não é página de assunto do silo (SEO.md §2).
 */

export const CAMINHO_SIMULADOR = "/simulador-de-faturamento-de-estacionamento";

export type CampoTabela = "tol" | "fiMin" | "fiVal" | "faMin" | "faVal" | "teto";
export type CampoMovimento = "vagas" | "mens" | "mensalidade" | "giro" | "dias" | "custos" | "pct";
export type CampoFaixa = "f0" | "f1" | "f2" | "f3";
export type Campo = CampoTabela | CampoMovimento | CampoFaixa | "ticketManual";
export type Valores = Record<Campo, number>;

export const CAMPOS_TABELA: readonly CampoTabela[] = ["tol", "fiMin", "fiVal", "faMin", "faVal", "teto"];
export const CAMPOS_MOVIMENTO: readonly CampoMovimento[] = ["vagas", "mens", "mensalidade", "giro", "dias", "custos", "pct"];
export const CAMPOS_FAIXA: readonly CampoFaixa[] = ["f0", "f1", "f2", "f3"];
export const CAMPOS: readonly Campo[] = [...CAMPOS_TABELA, ...CAMPOS_MOVIMENTO, ...CAMPOS_FAIXA, "ticketManual"];

/**
 * Exemplo padrão (spec D9, conservador). Fica no HTML indexado, sempre
 * rotulado como exemplo aritmético — nunca como média de mercado (SEO.md §4.4).
 * Tabela = a do post "como calcular a tarifa"; ticket digitado = o R$ 15 do
 * post "quanto fatura".
 */
export const EXEMPLO: Valores = {
  tol: 10,
  fiMin: 60,
  fiVal: 12,
  faMin: 60,
  faVal: 6,
  teto: 70,
  vagas: 60,
  mens: 0,
  mensalidade: 250,
  giro: 1,
  dias: 26,
  custos: 18000,
  pct: 10,
  f0: 35,
  f1: 40,
  f2: 15,
  f3: 10,
  ticketManual: 15,
};

export type Faixa = {
  id: CampoFaixa;
  nome: string;
  /** Duração que o motor cobra para representar a faixa. */
  minutos: number;
  rotulo: string;
  cor: string;
};

/** Faixas de permanência (spec req. 4). Cores fora do verde (Regra do Verde-Dinheiro). */
export const FAIXAS: readonly Faixa[] = [
  { id: "f0", nome: "Até 1 h", minutos: 45, rotulo: "45 min", cor: "#38BDF8" },
  { id: "f1", nome: "De 1 h a 3 h", minutos: 120, rotulo: "2 h", cor: "#2DD4BF" },
  { id: "f2", nome: "De 3 h a 6 h", minutos: 270, rotulo: "4h30", cor: "#A78BFA" },
  { id: "f3", nome: "O dia todo", minutos: 600, rotulo: "10 h", cor: "#60A5FA" },
];

/** Durações da tabela de preços em HTML (spec req. 3). */
export const DURACOES_TABELA: readonly number[] = [15, 30, 60, 90, 120, 180, 300, 480, 720];

/** Fim da escada: 12 h. Nada atravessa a meia-noite a partir das 09:00. */
export const HORIZONTE_MIN = 720;

/** Posts que ganham o bloco "Faça a conta com os seus números" (spec req. 18). */
export const SLUGS_POSTS_SIMULADOR: readonly string[] = [
  "quanto-fatura-um-estacionamento",
  "como-calcular-tarifa-de-estacionamento",
  "como-montar-a-tabela-de-precos-do-estacionamento",
  "planilha-de-controle-de-estacionamento",
  "como-abrir-um-estacionamento",
];
