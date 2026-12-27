import { inject, pageview } from "@vercel/analytics";

// Somente tráfego do domínio público, sem localhost, previews ou painel privado.
const DOMINIOS_PUBLICOS = new Set(["caroleleo.com.br", "www.caroleleo.com.br"]);
const PAGINAS_PUBLICAS = new Set([
  "/", "/nossa-historia", "/dicas", "/rsvp", "/gifts", "/mural", "/fotos",
]);

let iniciado = false;
let ultimaPagina = null;

function rotaPublica(pathname) {
  const rota = pathname.replace(/\/+$/, "").replace(/\.html$/, "");
  const normalizada = rota === "" || rota === "/index" ? "/" : rota;
  return PAGINAS_PUBLICAS.has(normalizada) ? normalizada : null;
}

export function iniciarAnalytics() {
  if (iniciado || !DOMINIOS_PUBLICOS.has(window.location.hostname)) return;
  iniciado = true;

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
  if (!rota || ultimaPagina === rota) return;
  ultimaPagina = rota;
  pageview({ route: rota, path: rota });
}
