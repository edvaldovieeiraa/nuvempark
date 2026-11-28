import { LIMITE_BYTES, dimensoesReduzidas, ehTipoPrint } from "@/lib/crm/anexos";

/**
 * Reduz um print colado (spec, req. 19): lado maior até 2560 px e WebP 0,85
 * (JPEG 0,85 onde o navegador não gera WebP). Só no navegador. O servidor
 * confere de novo tipo e tamanho pelos bytes: isto aqui só evita subir um
 * PNG de tela retina de 8 MB.
 */
export type PrintReduzido = { blob: Blob; largura: number; altura: number };
export type FalhaReducao = { erro: "formato" | "grande" | "ilegivel" };

type Tela = OffscreenCanvas | HTMLCanvasElement;

function criarTela(l: number, a: number): Tela {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(l, a);
  const c = document.createElement("canvas");
  c.width = l;
  c.height = a;
  return c;
}

async function exportar(tela: Tela, tipo: "image/webp" | "image/jpeg"): Promise<Blob | null> {
  if ("convertToBlob" in tela) return tela.convertToBlob({ type: tipo, quality: 0.85 }).catch(() => null);
  return new Promise((r) => tela.toBlob((b) => r(b), tipo, 0.85));
}

export async function reduzirPrint(arquivo: Blob): Promise<PrintReduzido | FalhaReducao> {
  if (!ehTipoPrint(arquivo.type)) return { erro: "formato" };
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(arquivo);
  } catch {
    return { erro: "ilegivel" };
  }
  const { largura, altura } = dimensoesReduzidas(bmp.width, bmp.height);
  const tela = criarTela(largura, altura);
  const ctx = tela.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) {
    bmp.close();
    return { erro: "ilegivel" };
  }
  ctx.drawImage(bmp, 0, 0, largura, altura);
  bmp.close();

  let blob = await exportar(tela, "image/webp");
  if (!blob || blob.type !== "image/webp") {
    // Sem WebP (Safari antigo): JPEG não tem transparência, então fundo branco.
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, largura, altura);
    blob = await exportar(tela, "image/jpeg");
  }
  if (!blob) return { erro: "ilegivel" };
  if (blob.size > LIMITE_BYTES) return { erro: "grande" };
  return { blob, largura, altura };
}

export const MSG_REDUCAO: Record<FalhaReducao["erro"], string> = {
  formato: "O print colado não entrou: formato não aceito (só PNG, JPEG e WebP).",
  grande: "O print colado não entrou: passou de 5 MB mesmo reduzido.",
  ilegivel: "O print colado não entrou: não consegui ler a imagem.",
};
