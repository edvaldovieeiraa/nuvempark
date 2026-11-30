import { CSS_BASE } from "@/components/site/landing-style";

/**
 * CSS do simulador de faturamento. Mesma estratégia das páginas de solução:
 * `<style>` inline, sem requisição extra (PERFORMANCE.md). Tudo sob `.sim`
 * para não vazar para o cabeçalho e o rodapé do site.
 *
 * Valores vêm do protótipo aprovado (.planning/designs/calculadora-estacionamento.md).
 * O botão verde começa em #15803D (não #16A34A): branco sobre #16A34A dá 3,3:1,
 * abaixo do AA para texto de 15–16 px.
 */
const CSS = `
${CSS_BASE}
.sim{--n-linha:rgba(255,255,255,.10);--n-campo:rgba(255,255,255,.04);--n-txt:#F3F7F5;--n-txt2:rgba(236,244,240,.76);--n-txt3:rgba(236,244,240,.6);
--fundo:#F4F7F5;--sup:#fff;--borda:#E3EAE4;--txt:#101B14;--txt2:#56655B;--txt3:#5F6F65;--verde-esc:#166534;--verde-claro:#4ADE80;--verde-bg:#ECFDF5;
--ambar-txt:#92400E;--ambar-bg:#FFFBEB;--perigo:#DC2626;--perigo-bg:#FEF2F2;--perigo-n:#FCA5A5;
--mono:'Geist Mono',ui-monospace,SFMono-Regular,Menlo,monospace;font-family:"Poppins",-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--txt);background:var(--fundo)}
.sim *{box-sizing:border-box}
.sim [hidden]{display:none!important}
.sim ::selection{background:#BBF7D0;color:#052e16}
.sim :focus-visible{outline:2px solid var(--verde-claro);outline-offset:2px;border-radius:6px}
.sim .num{font-family:var(--mono);font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.sim .wrap{max-width:1160px;margin:0 auto;padding-left:max(20px,env(safe-area-inset-left,0px));padding-right:max(20px,env(safe-area-inset-right,0px))}
.sim .wrap-texto{max-width:760px}
.sim .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:52px;padding:0 24px;border-radius:14px;font-weight:700;font-size:16px;text-decoration:none;border:0;cursor:pointer;white-space:nowrap;transition:filter .15s,transform .15s;font-family:inherit}
.sim .btn:active{transform:scale(.97)}
.sim .btn-verde{background:linear-gradient(90deg,#15803D,#166534);color:#fff;box-shadow:0 8px 24px -6px rgba(21,128,61,.5)}
.sim .btn-verde:hover{filter:brightness(1.1)}
.sim .btn-claro{background:var(--sup);color:var(--txt);border:1px solid var(--borda)}
.sim .btn-claro:hover{border-color:#86EFAC;background:var(--verde-bg);color:var(--verde-esc)}

.sim-palco{position:relative;overflow:hidden;background:linear-gradient(180deg,#0B1220,#10201A 55%,#0B1220);color:var(--n-txt);padding:112px 0 64px}
.sim-palco .np-grid{position:absolute;inset:0;opacity:.05;pointer-events:none}
.sim-palco .brilho{position:absolute;top:-128px;left:20%;width:34rem;height:34rem;border-radius:9999px;background:rgba(22,163,74,.12);filter:blur(64px);pointer-events:none}
.sim-palco .wrap{position:relative}
.sim .migalhas{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 18px;padding:0;list-style:none;font-size:13px;color:var(--n-txt3)}
.sim .migalhas a{color:var(--n-txt2);text-decoration:none}
.sim .migalhas a:hover{text-decoration:underline;text-underline-offset:3px}
.sim .migalhas [aria-current]{color:var(--n-txt)}
.sim h1{margin:0;font-size:clamp(1.875rem,4.6vw,3.5rem);line-height:1.06;font-weight:800;letter-spacing:-.025em;text-wrap:balance;max-width:16ch}
@media (min-width:1024px){.sim h1{max-width:24ch;font-size:clamp(2.5rem,3.9vw,3.25rem)}}
.sim .sub{margin:14px 0 0;font-size:clamp(1rem,1.6vw,1.1875rem);color:var(--n-txt2);max-width:80ch;text-wrap:pretty}
.sim .selo{display:inline-flex;align-items:flex-start;gap:8px;margin:0 0 18px;padding:7px 14px 7px 10px;border-radius:14px;line-height:1.45;background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.32);color:#FCD34D;font-size:13px;font-weight:600}
.sim .selo svg{flex:none;margin-top:2px}
.sim .selo button{background:none;border:0;color:#FDE68A;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:0;font:inherit}

.sim .instrumento{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:28px;margin-top:28px;align-items:start}
@media (max-width:900px){.sim .instrumento{grid-template-columns:minmax(0,1fr)}}
.sim .painel{background:rgba(255,255,255,.03);border:1px solid var(--n-linha);border-radius:16px;padding:24px;min-width:0}
.sim .painel h2{margin:0;font-size:18px;font-weight:700;letter-spacing:-.01em;color:var(--n-txt)}
.sim .painel .ajuda-bloco{margin:4px 0 20px;font-size:14px;color:var(--n-txt3)}
.sim .campos-2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}
.sim .campo{display:flex;flex-direction:column;gap:6px;min-width:0}
.sim .campo label{font-size:13px;font-weight:600}
.sim .caixa{position:relative;display:flex;align-items:center}
.sim .caixa .pre,.sim .caixa .pos{position:absolute;font-size:14px;pointer-events:none}
.sim .caixa .pre{left:14px}.sim .caixa .pos{right:14px}
.sim .caixa input{width:100%;height:48px;border-radius:12px;padding:0 14px;font-family:var(--mono);font-variant-numeric:tabular-nums;font-size:17px;font-weight:700;outline:none;transition:border-color .15s,box-shadow .15s}
.sim .caixa.com-pre input{padding-left:40px}.sim .caixa.com-pos input{padding-right:46px}
.sim .dica,.sim .erro{font-size:12.5px;line-height:1.4}
.sim .erro{font-weight:600}
.sim .escuro .campo label{color:var(--n-txt)}
.sim .escuro .caixa .pre,.sim .escuro .caixa .pos,.sim .escuro .dica{color:var(--n-txt3)}
.sim .escuro .caixa input{background:var(--n-campo);border:1px solid rgba(255,255,255,.16);color:#fff;caret-color:var(--verde-claro)}
.sim .escuro .caixa input:focus{border-color:var(--verde-claro);box-shadow:0 0 0 3px rgba(74,222,128,.18)}
.sim .escuro .erro{color:var(--perigo-n)}
.sim .escuro .invalido input{border-color:var(--perigo-n)}
.sim .claro .campo label{color:var(--txt)}
.sim .claro .caixa .pre,.sim .claro .caixa .pos{color:var(--txt3)}
.sim .claro .dica{color:var(--txt2)}
.sim .claro .caixa input{background:var(--sup);border:1px solid var(--borda);color:var(--txt);caret-color:#16A34A}
.sim .claro .caixa input:focus{border-color:#4ADE80;box-shadow:0 0 0 3px rgba(22,163,74,.15)}
.sim .claro .erro{color:var(--perigo)}
.sim .claro .invalido input{border-color:var(--perigo);background:var(--perigo-bg)}
.sim .passo{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;gap:6px;align-items:center}
.sim .passo button{height:44px;border-radius:10px;display:grid;place-items:center;cursor:pointer}
.sim .escuro .passo button{border:1px solid rgba(255,255,255,.16);background:var(--n-campo);color:#fff}
.sim .escuro .passo button:hover{border-color:var(--verde-claro)}
.sim .claro .passo button{border:1px solid var(--borda);background:var(--sup);color:var(--txt)}
.sim .claro .passo button:hover{border-color:#4ADE80;background:var(--verde-bg);color:var(--verde-esc)}
.sim .passo .caixa input{text-align:center;height:44px;padding:0 8px}
.sim .passo .caixa.com-pos input{padding-right:24px}
.sim .passo .caixa .pos{right:10px}
.sim details.fracoes{margin-top:18px;border-top:1px solid var(--n-linha);padding-top:14px}
.sim details.fracoes summary{cursor:pointer;font-size:14px;font-weight:600;color:var(--n-txt2);list-style:none;display:flex;align-items:center;gap:8px;min-height:32px}
.sim details.fracoes summary::-webkit-details-marker{display:none}
.sim details.fracoes summary svg{transition:transform .2s}
.sim details.fracoes[open] summary svg{transform:rotate(90deg)}
.sim details.fracoes .campos-2{margin-top:12px}
.sim .aviso-n{margin-top:16px;padding:10px 12px;border-radius:10px;background:rgba(245,158,11,.10);border:1px solid rgba(245,158,11,.30);color:#FDE68A;font-size:13.5px;line-height:1.45}

.sim .escada{display:flex;flex-direction:column;padding:24px 20px 16px}
.sim .cab-escada{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px 16px;padding:0 4px}
.sim .cab-escada p{margin:4px 0 0;font-size:14px;color:var(--n-txt3)}
.sim .leitura{text-align:right;min-width:8.5rem}
@media (max-width:480px){.sim .leitura{text-align:left}}
.sim .leitura .t,.sim .leitura .m{font-size:12.5px;color:var(--n-txt3);min-height:1.2em}
.sim .leitura .v{font-size:26px;font-weight:700;color:var(--verde-claro);line-height:1.1}
.sim .grafico{margin-top:8px;touch-action:pan-y}
.sim .grafico svg{display:block;width:100%;height:auto;overflow:visible;cursor:crosshair}
.sim .grafico svg:focus-visible{outline:2px solid var(--verde-claro);outline-offset:4px}
.sim .grafico text{font-family:var(--mono);font-variant-numeric:tabular-nums}
.sim .grafico .degraus{transition:d .2s cubic-bezier(.2,.8,.2,1)}
.sim .legenda{display:flex;flex-wrap:wrap;gap:6px 18px;padding:12px 4px 0;font-size:12.5px;color:var(--n-txt3)}
.sim .legenda span{display:inline-flex;align-items:center;gap:8px}
.sim .legenda-tabela{margin:14px 0 0;border-top:1px solid var(--n-linha);padding:12px 4px 6px;font-size:12.5px;color:var(--n-txt3)}
.sim .tabela-precos{overflow-x:auto}
.sim .tabela-precos .vertical{display:none}
@media (max-width:640px){.sim .tabela-precos .horizontal{display:none}.sim .tabela-precos .vertical{display:table;min-width:0}.sim .tabela-precos .vertical td,.sim .tabela-precos .vertical th:last-child{text-align:right}.sim .tabela-precos .vertical th:first-child{text-align:left}.sim .tabela-precos .vertical tr+tr{border-top:1px solid var(--n-linha)}}
.sim .tabela-precos table{border-collapse:collapse;width:100%;min-width:480px;font-size:13px}
.sim .tabela-precos th,.sim .tabela-precos td{padding:6px 4px;text-align:center;white-space:nowrap}
.sim .tabela-precos th{font-weight:600;color:var(--n-txt3)}
.sim .tabela-precos th[scope=row]{text-align:left}
.sim .tabela-precos td{color:var(--n-txt);font-family:var(--mono);font-variant-numeric:tabular-nums;font-weight:700}
.sim .tabela-precos td.gratis{color:#86EFAC}.sim .tabela-precos td.teto{color:#FCD34D}

.sim .faixas{margin-top:28px}
.sim .cab-faixas{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;flex-wrap:wrap}
.sim .cab-faixas p{margin:4px 0 0;font-size:14px;color:var(--n-txt3);max-width:52ch}
.sim .ticket{text-align:right}
.sim .ticket .t{font-size:13px;color:var(--n-txt2);font-weight:600}
.sim .ticket .v{font-size:clamp(30px,4vw,40px);font-weight:700;color:var(--verde-claro);line-height:1.05}
.sim .desat-n{display:inline-block;margin-top:4px;font-size:12px;font-weight:700;color:#FDE68A}
.sim .barra{display:flex;height:14px;border-radius:999px;overflow:hidden;margin:20px 0 6px;background:rgba(255,255,255,.06)}
.sim .barra > span{height:100%;transition:width .25s cubic-bezier(.2,.8,.2,1)}
.sim .barra .falta{background:repeating-linear-gradient(135deg,rgba(252,165,165,.55) 0 6px,transparent 6px 12px)}
.sim .soma{font-size:13px;color:var(--n-txt3);min-height:1.4em;margin:0}
.sim .soma.ruim{color:var(--perigo-n);font-weight:600}
.sim .lista-faixas{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:14px}
@media (max-width:900px){.sim .lista-faixas{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:430px){.sim .lista-faixas{grid-template-columns:minmax(0,1fr)}}
.sim .fx{border:1px solid var(--n-linha);border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:10px;min-width:0}
.sim .fx .nome{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;color:var(--n-txt)}
.sim .fx .nome i{width:10px;height:10px;border-radius:3px;flex:none}
.sim .fx .preco{font-size:13px;color:var(--n-txt3)}
.sim .fx .preco b{color:var(--n-txt);font-family:var(--mono);font-variant-numeric:tabular-nums}
.sim .ja-sei{margin-top:18px;display:flex;flex-wrap:wrap;gap:12px 20px;align-items:flex-end;border-top:1px solid var(--n-linha);padding-top:16px}
.sim .troca{background:none;border:0;padding:0;color:var(--verde-claro);font:inherit;font-weight:600;font-size:14px;text-decoration:underline;text-underline-offset:3px;cursor:pointer;min-height:32px}
.sim .ticket-digitado{display:flex;gap:12px 16px;align-items:flex-end;flex-wrap:wrap}
.sim .ticket-digitado .campo{width:200px}
.sim .nota-n{font-size:13px;color:var(--n-txt3);max-width:46ch;margin:0}
.sim .aviso-link{margin-top:14px;font-size:13.5px;color:var(--n-txt2)}
.sim .aviso-link button{background:none;border:0;color:var(--verde-claro);font:inherit;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:0}

.sim .secao{padding-block:72px}
.sim .secao h2{margin:0;font-size:clamp(1.5rem,3vw,2.125rem);font-weight:800;letter-spacing:-.02em;line-height:1.15;text-wrap:balance}
.sim .secao .lead{margin:10px 0 0;color:var(--txt2);max-width:62ch;font-size:16px;line-height:1.6}
.sim .grade-mov{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px 20px;margin-top:32px}
@media (max-width:860px){.sim .grade-mov{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:480px){.sim .grade-mov{grid-template-columns:minmax(0,1fr)}}
.sim .grupo{grid-column:1/-1;display:flex;align-items:center;gap:12px;font-size:13px;font-weight:700;color:var(--txt2);margin:8px 0 0}
.sim .grupo::after{content:"";flex:1;height:1px;background:var(--borda)}
.sim .grupo:first-child{margin-top:0}

.sim .mes{background:var(--sup);border-top:1px solid var(--borda);border-bottom:1px solid var(--borda)}
.sim .fita{margin:32px 0 0;padding:0;display:grid;grid-template-columns:repeat(9,auto);align-items:end;gap:0 14px;justify-content:start}
.sim .termo{display:flex;flex-direction:column;gap:2px;min-width:0;margin:0}
.sim .termo .r{font-size:13px;color:var(--txt2);white-space:nowrap}
.sim .termo .v{margin:0;font-size:20px;font-weight:700;white-space:nowrap}
.sim .termo.fat .v{color:var(--verde-esc)}
.sim .op{font-family:var(--mono);font-size:20px;color:var(--txt3);padding-bottom:2px}
.sim .op.vazio{display:none}
@media (max-width:1060px){
  .sim .fita{grid-template-columns:auto minmax(0,1fr);gap:6px 14px;max-width:440px}
  .sim .op{grid-column:1;text-align:center;padding:0}
  .sim .op.vazio{display:block}
  .sim .termo{grid-column:2;flex-direction:row;justify-content:space-between;align-items:baseline;gap:12px}
  .sim .termo .r{white-space:normal}
  .sim .termo.fat{border-top:1px solid var(--borda);padding-top:6px}
}
.sim .resultado-linha{margin-top:28px;display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:24px;padding-top:28px;border-top:1px solid var(--borda)}
.sim .resultado .r{font-size:15px;font-weight:600;color:var(--txt2)}
.sim .resultado .v{font-size:clamp(40px,7vw,64px);font-weight:700;line-height:1;letter-spacing:-.03em;color:var(--verde-esc)}
.sim .resultado.neg .v{color:var(--perigo)}
.sim .desat{display:inline-block;margin-left:10px;font-size:12px;font-weight:700;color:var(--ambar-txt);background:var(--ambar-bg);border:1px solid #FDE68A;border-radius:999px;padding:2px 10px;vertical-align:middle}
.sim .empate{margin:12px 0 0;font-size:17px;max-width:46ch}
.sim .empate b{font-family:var(--mono);font-variant-numeric:tabular-nums}
.sim .acoes-mes{display:flex;flex-wrap:wrap;gap:12px}
@media (max-width:640px){.sim .acoes-mes .btn{width:100%}}
.sim .resultado .igual{font-family:var(--mono);color:var(--txt3);font-weight:400;margin-right:.3em}
.sim .nota-acao{margin:14px 0 0;font-size:13.5px;color:var(--txt2);min-height:1.4em;max-width:52ch;overflow-wrap:anywhere}
.sim .nota-acao.ok{color:var(--verde-esc);font-weight:600}

.sim .explica{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px 48px;margin-top:28px}
@media (max-width:760px){.sim .explica{grid-template-columns:minmax(0,1fr)}}
.sim .explica > div{min-width:0}
.sim .explica h3{margin:0 0 6px;font-size:17px;font-weight:700}
.sim .explica p{margin:0;color:var(--txt2);font-size:15.5px;line-height:1.6}
.sim .formula{display:block;margin:8px 0;padding:10px 12px;border-radius:10px;background:var(--fundo);border:1px solid var(--borda);font-family:var(--mono);font-size:14px;overflow-x:auto;white-space:nowrap}
.sim .explica a,.sim .faq a{color:var(--verde-esc);font-weight:600;text-underline-offset:3px}
.sim .faq{background:var(--sup);border-top:1px solid var(--borda)}
.sim .faq details{border-bottom:1px solid var(--borda)}
.sim .faq summary{cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:16px;padding:20px 0;font-weight:600;font-size:16.5px}
.sim .faq summary::-webkit-details-marker{display:none}
.sim .faq summary svg{flex:none;color:var(--txt3);transition:transform .2s}
.sim .faq details[open] summary svg{transform:rotate(45deg)}
.sim .faq details p{margin:0 0 20px;color:var(--txt2);max-width:68ch;line-height:1.6}
.sim .leituras{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:24px}
@media (max-width:760px){.sim .leituras{grid-template-columns:minmax(0,1fr)}}
.sim .leituras a{display:flex;flex-direction:column;gap:6px;padding:18px 20px;border-radius:16px;background:var(--sup);border:1px solid var(--borda);text-decoration:none;color:var(--txt);box-shadow:0 1px 2px rgb(16 27 20/.04),0 4px 16px -4px rgb(16 27 20/.06);transition:border-color .15s,transform .15s}
.sim .leituras a:hover{border-color:#86EFAC;transform:translateY(-1px)}
.sim .leituras b{font-size:15.5px;line-height:1.35}
.sim .leituras span{font-size:13.5px;color:var(--txt2)}

.sim .barra-mob{position:fixed;left:0;right:0;bottom:0;z-index:40;display:none;padding:10px max(16px,env(safe-area-inset-right,0px)) calc(10px + env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px));background:#0B1220;border-top:1px solid rgba(255,255,255,.12);box-shadow:0 -8px 24px -8px rgb(0 0 0/.35);color:#fff;transform:translateY(110%);transition:transform .25s cubic-bezier(.2,.8,.2,1)}
.sim .barra-mob.on{transform:none}
.sim .barra-mob a{display:flex;align-items:center;justify-content:space-between;gap:12px;text-decoration:none;color:#fff;min-height:44px}
.sim .barra-mob .r{font-size:12.5px;color:var(--n-txt3)}
.sim .barra-mob .v{font-size:20px;font-weight:700;color:var(--verde-claro)}
.sim .barra-mob .v.neg{color:var(--perigo-n)}
@media (max-width:900px){.sim .barra-mob{display:block}}
@media (max-width:640px){.sim-palco{padding-top:104px}.sim .ticket{text-align:left}.sim .formula{white-space:normal;overflow-wrap:anywhere;overflow-x:visible}}
@media (prefers-reduced-motion:reduce){.sim .barra-mob,.sim .barra > span,.sim .grafico .degraus,.sim .btn{transition:none}}
`;

export function SimuladorStyle() {
  return <style dangerouslySetInnerHTML={{ __html: CSS }} />;
}
