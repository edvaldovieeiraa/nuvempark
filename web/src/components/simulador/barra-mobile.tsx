"use client";

import { ChevronUp } from "lucide-react";
import { useEffect, useState } from "react";
import { brl } from "@/lib/simulador/limites";

/**
 * Barra fixa do celular (design §6): aparece depois que o bloco das faixas sai
 * da tela por cima e some quando "O seu mês" chega à tela — e continua
 * escondida dali para baixo, para nunca cobrir o fim da página (FAQ, rodapé).
 * Só existe até 900 px (CSS).
 */
export function BarraMobile({ resultado }: { resultado: number }) {
  const [passouFaixas, setPassouFaixas] = useState(false);
  const [chegouNoMes, setChegouNoMes] = useState(false);

  // Rolagem, não IntersectionObserver: num salto (âncora, "voltar ao topo"),
  // as faixas passam de "abaixo da tela" a "acima da tela" sem nunca cruzar a
  // borda visível, e o observer não avisa nada — a barra ficava escondida.
  useEffect(() => {
    const faixas = document.getElementById("sim-faixas");
    const mes = document.getElementById("sim-mes");
    if (!faixas || !mes) return;
    let quadro = 0;
    const medir = () => {
      quadro = 0;
      const altura = window.innerHeight;
      setPassouFaixas(faixas.getBoundingClientRect().bottom < 0);
      setChegouNoMes(mes.getBoundingClientRect().top < altura * 0.85);
    };
    const agendar = () => {
      if (!quadro) quadro = requestAnimationFrame(medir);
    };
    agendar();
    window.addEventListener("scroll", agendar, { passive: true });
    window.addEventListener("resize", agendar);
    return () => {
      if (quadro) cancelAnimationFrame(quadro);
      window.removeEventListener("scroll", agendar);
      window.removeEventListener("resize", agendar);
    };
  }, []);

  const negativo = resultado < 0;
  const visivel = passouFaixas && !chegouNoMes;

  return (
    <div className={`barra-mob${visivel ? " on" : ""}`} aria-hidden={!visivel}>
      <a href="#sim-mes" tabIndex={visivel ? 0 : -1}>
        <div>
          <div className="r">{negativo ? "Falta no mês" : "Sobra no mês"}</div>
          <div className={`v num${negativo ? " neg" : ""}`}>{brl(Math.abs(resultado))}</div>
        </div>
        <ChevronUp size={22} aria-hidden />
        <span className="sr-only">Ir para o resultado do mês</span>
      </a>
    </div>
  );
}
