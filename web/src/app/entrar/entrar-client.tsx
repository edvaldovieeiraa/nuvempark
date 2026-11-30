"use client";

import { useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import QRCode from "qrcode";
import { APP_STORE } from "@/lib/app-links";
import {
  escolherTelaEntrar,
  extrairTokenDoFragmento,
  urlEntrar,
  urlPlayComReferrer,
  type TelaEntrar,
} from "@/lib/link-acesso";
import { POPPINS } from "@/components/site/tokens";
import { Marca } from "@/components/marca";

type Estado =
  | { fase: "carregando" }
  | { fase: "invalido" }
  | { fase: "pronto"; tela: TelaEntrar; token: string };

/**
 * Tudo aqui roda só no navegador: o token está no fragmento (`#t=…`), que o
 * servidor nunca recebe. Nenhuma chamada de rede leva o token — o único
 * destino dele é a área de transferência (iPhone) ou o referrer da Play
 * (Android), ambos por ação do próprio operador.
 */
/**
 * O que a página precisa saber do navegador, numa string (snapshot estável
 * para o useSyncExternalStore): "invalido" ou "<tela> <token>". No servidor e
 * na hidratação é "carregando", porque o fragmento só existe no navegador.
 */
function lerSnapshot(): string {
  const token = extrairTokenDoFragmento(window.location.hash);
  if (!token) return "invalido";
  return `${escolherTelaEntrar(navigator.userAgent, navigator.maxTouchPoints || 0)} ${token}`;
}

function assinarHash(aoMudar: () => void) {
  window.addEventListener("hashchange", aoMudar);
  return () => window.removeEventListener("hashchange", aoMudar);
}

function paraEstado(snapshot: string): Estado {
  if (snapshot === "carregando") return { fase: "carregando" };
  if (snapshot === "invalido") return { fase: "invalido" };
  const [tela, token] = snapshot.split(" ") as [TelaEntrar, string];
  return { fase: "pronto", tela, token };
}

export function EntrarClient() {
  const estado = paraEstado(useSyncExternalStore(assinarHash, lerSnapshot, () => "carregando"));

  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: "32px 20px",
        background: "linear-gradient(180deg,#F0FDF4 0%,#FFFFFF 55%)",
        fontFamily: POPPINS,
        color: "#1F2937",
      }}
    >
      <div style={{ width: "100%", maxWidth: 420, textAlign: "center" }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 10, marginBottom: 28 }}>
          <span
            style={{
              width: 44,
              height: 44,
              borderRadius: 13,
              background: "linear-gradient(135deg,#16A34A,#14B8A6)",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Marca className="w-6 h-6" />
          </span>
          <span style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.02em" }}>
            Nuvem<span style={{ color: "#16A34A" }}>Park</span>
          </span>
        </div>

        {estado.fase === "carregando" && <p style={texto}>Abrindo…</p>}
        {estado.fase === "invalido" && <LinkIncompleto />}
        {estado.fase === "pronto" && estado.tela === "android" && <Android token={estado.token} />}
        {estado.fase === "pronto" && estado.tela === "iphone" && <IPhone token={estado.token} />}
        {estado.fase === "pronto" && estado.tela === "computador" && <Computador token={estado.token} />}
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ telas */

function Android({ token }: { token: string }) {
  return (
    <>
      <Titulo>Entrar no app NuvemPark</Titulo>
      <p style={texto}>
        Toque no botão para instalar o app. Quando ele abrir pela primeira vez, você já entra
        sozinho, sem digitar nada.
      </p>
      <a href={urlPlayComReferrer(token)} style={botao}>
        Instalar o app
      </a>
      <JaTemOApp loja="na Google Play" />
    </>
  );
}

function IPhone({ token }: { token: string }) {
  const [copiado, setCopiado] = useState(false);

  async function instalar() {
    // O iPhone não tem como passar o acesso pela instalação. A página copia o
    // link agora (precisa ser no toque) e o app o lê na primeira abertura.
    const url = urlEntrar(token);
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      ok = copiarNaMao(url);
    }
    setCopiado(ok);
    window.location.href = APP_STORE.url;
  }

  return (
    <>
      <Titulo>Entrar no app NuvemPark</Titulo>
      <p style={texto}>
        Toque no botão para instalar o app. Depois de instalar, abra o app e toque em{" "}
        <b>Entrar com o link que recebi</b>.
      </p>
      <p style={{ ...texto, marginTop: 10 }}>
        O iPhone vai perguntar se o app pode colar: toque em <b>Permitir colar</b>.
      </p>
      <button type="button" onClick={instalar} style={{ ...botao, border: "none", cursor: "pointer" }}>
        Instalar o app
      </button>
      {copiado && (
        <p style={{ ...texto, marginTop: 12, fontSize: 13, color: "#15803D", fontWeight: 600 }}>
          Link guardado. Se a loja não abrir, procure por “NuvemPark” na App Store.
        </p>
      )}
      <JaTemOApp loja="na App Store" />
    </>
  );
}

function Computador({ token }: { token: string }) {
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    QRCode.toDataURL(urlEntrar(token), { width: 480, margin: 1 })
      .then(setQr)
      .catch(() => setQr(null));
  }, [token]);

  return (
    <>
      <Titulo>Abra este link no celular</Titulo>
      <p style={texto}>
        Este link é para o celular de quem vai operar no pátio. Aponte a câmera do celular para o
        código abaixo, ou abra o link pelo WhatsApp no próprio celular.
      </p>
      {qr && (
        /* eslint-disable-next-line @next/next/no-img-element -- data: URI gerado no cliente */
        <img
          src={qr}
          alt="QR code do link de acesso ao app NuvemPark"
          style={{
            width: 220,
            height: 220,
            margin: "24px auto 0",
            display: "block",
            borderRadius: 16,
            border: "1px solid #E4E8EC",
            background: "#fff",
          }}
        />
      )}
    </>
  );
}

function LinkIncompleto() {
  return (
    <>
      <Titulo>Este link não está completo</Titulo>
      <p style={texto}>
        Parte do link se perdeu no caminho. Peça um novo ao gestor do estacionamento e toque nele
        direto no WhatsApp.
      </p>
    </>
  );
}

/* ----------------------------------------------------------------- peças */

function JaTemOApp({ loja }: { loja: string }) {
  return (
    <p style={{ ...texto, marginTop: 28, fontSize: 13, color: "#6B7280" }}>
      Já tem o app? Atualize {loja} e toque no link do WhatsApp de novo.
    </p>
  );
}

function Titulo({ children }: { children: ReactNode }) {
  return (
    <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, letterSpacing: "-.02em", lineHeight: 1.2 }}>
      {children}
    </h1>
  );
}

/** Para navegadores sem a API de área de transferência. */
function copiarNaMao(texto: string): boolean {
  const el = document.createElement("textarea");
  el.value = texto;
  el.setAttribute("readonly", "");
  el.style.position = "fixed";
  el.style.opacity = "0";
  document.body.appendChild(el);
  el.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(el);
  }
}

const texto: CSSProperties = {
  margin: "14px 0 0",
  fontSize: 16,
  lineHeight: 1.6,
  color: "#4B5563",
};

const botao: CSSProperties = {
  marginTop: 28,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: "100%",
  height: 56,
  borderRadius: 16,
  background: "linear-gradient(90deg,#16A34A,#22C55E)",
  color: "#fff",
  fontSize: 17,
  fontWeight: 700,
  fontFamily: POPPINS,
  textDecoration: "none",
  boxShadow: "0 12px 28px -10px rgba(22,163,74,.6)",
};
