import { inject, pageview } from "@vercel/analytics";
import { criarMedidor } from "./engajamento.js";

// Somente tráfego do domínio público, sem localhost, previews ou painel privado.
const DOMINIOS_PUBLICOS = new Set(["caroleleo.com.br", "www.caroleleo.com.br"]);
const PAGINAS_PUBLICAS = new Set([
  "/", "/nossa-historia", "/dicas", "/rsvp", "/gifts", "/mural", "/fotos",
]);

const GEO_OPTOUT = "wed_geo_optout";
let iniciado = false;
let ultimaPagina = null;
let medidor = null;

function rotaPublica(pathname) {
  const rota = pathname.replace(/\/+$/, "").replace(/\.html$/, "");
  const normalizada = rota === "" || rota === "/index" ? "/" : rota;
  return PAGINAS_PUBLICAS.has(normalizada) ? normalizada : null;
}

function geoDesativado() {
  if (navigator.doNotTrack === "1" || navigator.globalPrivacyControl === true) return true;
  try { return localStorage.getItem(GEO_OPTOUT)==="1"; } catch { return true; }
}

function instalarAvisoGeo() {
  const footer=document.querySelector(".site-footer");
  if(!footer || footer.querySelector("[data-geo-aviso]")) return;
  const aviso=document.createElement("p");
  aviso.dataset.geoAviso="1";
  aviso.className="footer-privacidade-geo";
  const texto=document.createElement("span");
  texto.textContent="Estatísticas de acesso: localização aproximada por IP (sem IP completo), seções vistas, cliques nos presentes e tempo de página visível. ";
  const botao=document.createElement("button");
  botao.type="button";
  botao.className="btn-privacidade-geo";
  const atualizar=()=>{botao.textContent=geoDesativado()?"Coleta complementar desativada":"Desativar coleta complementar";botao.disabled=geoDesativado();};
  botao.addEventListener("click",()=>{try{localStorage.setItem(GEO_OPTOUT,"1");}catch{} medidor?.limpar(); atualizar();});
  atualizar();
  aviso.append(texto,botao);
  footer.append(aviso);
}

function registrarGeo() {
  if(geoDesativado()) return;
  fetch("/api/geo-acesso",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}",keepalive:true,cache:"no-store"}).catch(()=>{});
}

export function iniciarAnalytics() {
  if (iniciado || !DOMINIOS_PUBLICOS.has(window.location.hostname)) return;
  iniciado = true;
  instalarAvisoGeo();
  if (typeof globalThis.crypto?.randomUUID === "function" && typeof document.addEventListener === "function") {
    medidor = criarMedidor({ optout: geoDesativado });
  }

  inject({
    mode: "production",
    // O callback iniciarPagina roda depois da navegação suave (incluindo
    // voltar/avançar). Contabilizamos manualmente, sem duplicar o auto-track.
    disableAutoTrack: true,
    beforeSend(evento) {
      const url = new URL(evento.url, window.location.origin);
      const rota = rotaPublica(url.pathname);
      if (!DOMINIOS_PUBLICOS.has(url.hostname) || !rota) return null;
      // Nunca enviar query strings, fragmentos ou dados de formulários.
      url.pathname = rota;
      url.search = "";
      url.hash = "";
      return { ...evento, url: url.toString() };
    },
  });
}

export function registrarVisualizacao() {
  if (!iniciado) return;
  const rota = rotaPublica(window.location.pathname);
  if (!rota) { medidor?.limpar(); ultimaPagina = null; return; }
  if (ultimaPagina === rota) return;
  ultimaPagina = rota;
  pageview({ route: rota, path: rota });
  registrarGeo();
  medidor?.pagina(rota);
}
