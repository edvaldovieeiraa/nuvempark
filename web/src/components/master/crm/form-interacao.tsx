"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ClipboardEvent,
  type FormEvent,
  type RefObject,
} from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { descartarAnexosCrm, enviarAnexoCrm, registrarInteracao } from "@/app/master/(console)/crm/actions";
import { cabeNaNota, LIMITE_PRINTS } from "@/lib/crm/anexos";
import { MSG_REDUCAO, reduzirPrint } from "@/lib/crm/reduzir-print";
import { ROTULO_TIPO } from "@/lib/crm/rotulos";
import { TIPOS_INTERACAO_MANUAL, type LeadCrm, type TipoInteracaoManual } from "@/lib/crm/tipos";
import { LIMITE_TEXTO, validarInteracao } from "@/lib/crm/validacao";
import { useToast } from "@/components/ui/toast";
import { chamarAction } from "@/components/master/crm/chamar-action";
import { AREA_TEXTO, BTN_PRIMARIO, ERRO, PILULA_RADIO, ROTULO } from "@/components/master/crm/estilos";
import { PrintsNota, type PrintColado } from "@/components/master/crm/prints-nota";

const TOQUE = "(pointer: coarse)";
function inscreverToque(aviso: () => void) {
  const mq = window.matchMedia(TOQUE);
  mq.addEventListener("change", aviso);
  return () => mq.removeEventListener("change", aviso);
}

/**
 * Registrar interação (design doc, tela 3). Tipos em radios nativos. O
 * "também concluir a próxima ação" só aparece quando há ação, e desmarcado
 * (Revisão 9).
 *
 * Prints (spec crm-temperatura, req. 17–22): Ctrl+V/⌘V com imagem no campo
 * acrescenta o print, reduzido no navegador. Nada sobe antes de salvar: ao
 * registrar, cada print vai num envio próprio (o limite das server actions é
 * 6 MB) e só então a nota é gravada com os caminhos. Se algo falhar, os
 * enviados são descartados e o formulário fica como estava.
 */
export function FormInteracao({
  lead,
  onRegistrado,
  refTexto,
  onEstado,
}: {
  lead: LeadCrm;
  onRegistrado?: () => void;
  /** Para a Folha do celular focar o texto ao abrir. */
  refTexto?: RefObject<HTMLTextAreaElement | null>;
  /** O painel usa para não fechar no meio do envio nem perder prints sem perguntar. */
  onEstado?: (e: { enviando: boolean; prints: number }) => void;
}) {
  const toast = useToast();
  const id = useId();
  const idErro = `${id}-erro`;
  const idDica = `${id}-dica`;
  const idPrints = `${id}-prints`;
  const [tipo, setTipo] = useState<TipoInteracaoManual>("nota");
  const [texto, setTexto] = useState("");
  const [concluir, setConcluir] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [prints, setPrints] = useState<PrintColado[]>([]);
  const [avisoPrint, setAvisoPrint] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  // Prints ainda sendo reduzidos (colar é assíncrono): conta como ocupado.
  const [reduzindo, setReduzindo] = useState(0);
  const pendentesRef = useRef(0);
  const montadoRef = useRef(true);
  const [progresso, setProgresso] = useState("");
  const ocupado = enviando || reduzindo > 0;
  const textoProgresso = progresso || (reduzindo > 0 ? "Preparando o print…" : "");
  const temAcao = !!(lead.proximaAcao || lead.proximaAcaoEm);
  const toque = useSyncExternalStore(inscreverToque, () => window.matchMedia(TOQUE).matches, () => false);

  const onEstadoRef = useRef(onEstado);
  useEffect(() => {
    onEstadoRef.current = onEstado;
  });
  useEffect(() => {
    onEstadoRef.current?.({ enviando: ocupado, prints: prints.length });
  }, [ocupado, prints.length]);

  // Os blob: das miniaturas são soltos quando saem da lista e ao desmontar.
  const urlsRef = useRef<string[]>([]);
  useEffect(() => {
    urlsRef.current = prints.map((p) => p.url);
  }, [prints]);
  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  async function aoColar(e: ClipboardEvent<HTMLTextAreaElement>) {
    if (enviando) return;
    const arquivos = Array.from(e.clipboardData.items)
      .filter((i) => i.kind === "file" && i.type.startsWith("image/"))
      .map((i) => i.getAsFile())
      .filter((f): f is File => !!f);
    if (arquivos.length === 0) return;
    // Só imagem: não deixa o navegador colar o nome do arquivo no texto.
    if (!e.clipboardData.types.includes("text/plain")) e.preventDefault();

    // Conta também os que ainda estão sendo reduzidos por uma colagem anterior.
    const { aceitos, recusados } = cabeNaNota(prints.length + pendentesRef.current, arquivos.length);
    let falha: string | null = recusados > 0 ? `Até ${LIMITE_PRINTS} prints por nota.` : null;
    if (aceitos === 0) {
      setErro(falha);
      return;
    }
    pendentesRef.current += aceitos;
    setReduzindo((n) => n + aceitos);
    const novos: PrintColado[] = [];
    try {
      for (const f of arquivos.slice(0, aceitos)) {
        // Um decodificador travado não pode prender o painel ("Espere o envio…").
        const r = await Promise.race([
          reduzirPrint(f),
          new Promise<{ erro: "ilegivel" }>((ok) => setTimeout(() => ok({ erro: "ilegivel" }), 15000)),
        ]);
        if ("erro" in r) {
          falha = MSG_REDUCAO[r.erro];
          continue;
        }
        novos.push({ id: crypto.randomUUID(), blob: r.blob, url: URL.createObjectURL(r.blob), largura: r.largura, altura: r.altura });
      }
    } finally {
      pendentesRef.current -= aceitos;
      if (montadoRef.current) setReduzindo((n) => n - aceitos);
    }
    // Fechou o painel no meio da redução: nada mais a mostrar.
    if (!montadoRef.current) {
      novos.forEach((p) => URL.revokeObjectURL(p.url));
      return;
    }
    setErro(falha);
    if (novos.length) {
      setPrints((atual) => {
        // O limite é decidido aqui, com a lista de agora (outra colagem pode ter entrado).
        const cabem = Math.max(0, LIMITE_PRINTS - atual.length);
        novos.slice(cabem).forEach((p) => URL.revokeObjectURL(p.url));
        const lista = [...atual, ...novos.slice(0, cabem)];
        if (novos.length > cabem) setErro(`Até ${LIMITE_PRINTS} prints por nota.`);
        setAvisoPrint(`Print adicionado, ${lista.length} de ${LIMITE_PRINTS}.`);
        return lista;
      });
    }
  }

  function tirarPrint(idPrint: string) {
    const pos = prints.findIndex((x) => x.id === idPrint);
    setPrints((atual) => {
      const p = atual.find((x) => x.id === idPrint);
      if (p) URL.revokeObjectURL(p.url);
      const lista = atual.filter((x) => x.id !== idPrint);
      setAvisoPrint(`Print tirado, ${lista.length} de ${LIMITE_PRINTS}.`);
      return lista;
    });
    // O botão some: o foco vai para o "×" que ficou no lugar, ou para o campo.
    requestAnimationFrame(() => {
      const botoes = document.querySelectorAll<HTMLButtonElement>(`#${CSS.escape(idPrints)} button`);
      const alvo = botoes[Math.min(pos, botoes.length - 1)] ?? document.getElementById(`${id}-texto`);
      alvo?.focus({ preventScroll: true });
    });
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    // pendentesRef é síncrono: pega também uma colagem de agora há pouco que o
    // estado do React ainda não mostrou.
    if (ocupado || pendentesRef.current > 0) return;
    const v = validarInteracao({ tipo, texto, temPrint: prints.length > 0 });
    if (!v.ok) {
      setErro(v.msg);
      return;
    }
    setErro(null);
    setEnviando(true);
    try {
      const caminhos: string[] = [];
      for (const [i, p] of prints.entries()) {
        setProgresso(`Enviando print ${i + 1} de ${prints.length}…`);
        const fd = new FormData();
        fd.append("leadId", lead.id);
        fd.append("arquivo", p.blob, `print-${i + 1}.${p.blob.type === "image/webp" ? "webp" : "jpg"}`);
        const r = await chamarAction(() => enviarAnexoCrm(fd));
        if (!r.ok) {
          if (caminhos.length) await chamarAction(() => descartarAnexosCrm({ leadId: lead.id, caminhos }));
          setErro(`O print ${i + 1} não foi enviado: ${r.msg}`);
          return;
        }
        caminhos.push(r.caminho);
      }
      setProgresso(prints.length ? "Salvando a nota…" : "");
      const r = await chamarAction(() =>
        registrarInteracao({
          leadId: lead.id,
          tipo: v.tipo,
          texto: v.texto,
          concluirProximaAcao: temAcao && concluir,
          anexos: caminhos,
        }),
      );
      if (!r.ok) {
        // A nota não foi gravada (ou a resposta se perdeu): apaga os enviados.
        // O servidor só apaga o que não está em nenhuma nota, então é seguro.
        if (caminhos.length) await chamarAction(() => descartarAnexosCrm({ leadId: lead.id, caminhos }));
        setErro(r.msg);
        return;
      }
      toast.sucesso(r.msg);
      prints.forEach((p) => URL.revokeObjectURL(p.url));
      setPrints([]);
      setTexto("");
      setConcluir(false);
      onRegistrado?.();
    } finally {
      setEnviando(false);
      setProgresso("");
    }
  }

  return (
    <form onSubmit={enviar} noValidate aria-busy={enviando || undefined} className="flex flex-col gap-3">
      <fieldset disabled={enviando}>
        <legend className={ROTULO}>Tipo</legend>
        <div className="flex flex-wrap gap-2">
          {TIPOS_INTERACAO_MANUAL.map((t) => (
            <label key={t} className={PILULA_RADIO}>
              <input
                type="radio"
                name={`${id}-tipo`}
                value={t}
                checked={tipo === t}
                onChange={() => setTipo(t)}
                className="sr-only"
              />
              {ROTULO_TIPO[t]}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor={`${id}-texto`} className={ROTULO}>
          O que aconteceu
        </label>
        <div className="rounded-xl border border-borda-campo bg-superficie focus-within:border-brand-700 focus-within:ring-4 focus-within:ring-brand-500/15">
          <textarea
            id={`${id}-texto`}
            ref={refTexto}
            value={texto}
            maxLength={LIMITE_TEXTO}
            readOnly={enviando}
            aria-invalid={!!erro && !texto.trim() && prints.length === 0}
            aria-describedby={[idDica, erro ? idErro : null].filter(Boolean).join(" ")}
            onChange={(e) => setTexto(e.target.value)}
            onPaste={aoColar}
            placeholder="Ex.: liguei, pediu proposta para 2 pátios"
            className={`${AREA_TEXTO} border-0 focus:ring-0 bg-transparent`}
          />
          <PrintsNota id={idPrints} prints={prints} bloqueado={enviando} onRemover={tirarPrint} />
        </div>
        <p id={idDica} className="mt-1.5 flex items-center gap-1.5 text-xs text-texto-2">
          <ImagePlus className="w-3.5 h-3.5 shrink-0" aria-hidden />
          {toque
            ? "Para anexar um print: toque e segure no campo → Colar."
            : `Cole prints com Ctrl+V (⌘V no Mac). Até ${LIMITE_PRINTS} por nota; com print, o texto é opcional.`}
        </p>
      </div>

      {temAcao && (
        <label className="toque-44 flex items-start gap-2.5 text-sm text-texto cursor-pointer">
          <input
            type="checkbox"
            checked={concluir}
            disabled={enviando}
            onChange={(e) => setConcluir(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
          />
          <span>
            Também concluir a próxima ação
            {lead.proximaAcao && <span className="text-texto-2"> ({lead.proximaAcao})</span>}
          </span>
        </label>
      )}

      {erro && (
        <p id={idErro} role="alert" className={ERRO}>
          {erro}
        </p>
      )}

      {/* Progresso e "print adicionado" para leitor de tela. */}
      <p role="status" className="sr-only">
        {textoProgresso || avisoPrint}
      </p>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          aria-disabled={ocupado || undefined}
          className={`${BTN_PRIMARIO} ${ocupado ? "opacity-70 cursor-progress" : ""}`}
        >
          {enviando && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
          Registrar
        </button>
        {textoProgresso && (
          <span aria-hidden className="text-xs text-texto-2">
            {textoProgresso}
          </span>
        )}
      </div>
    </form>
  );
}
