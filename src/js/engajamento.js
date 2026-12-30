import { SECOES, MAX_SEGUNDOS, diaBrasilia } from "./engajamento-schema.js";

const seletores = {
  "/": [["inicio", ".hero-section"], ["o_grande_dia", "#o-evento"], ["mapa", ".map-container"]],
  "/nossa-historia": [["historia", ".section-container"]],
  "/dicas": [["dicas", ".section-title"], ["hospedagem", ".accordion-header", 0],
    ["transporte", ".accordion-header", 1], ["clima", ".accordion-header", 2], ["domingo", ".accordion-header", 3]],
  "/rsvp": [["confirmacao", "#form-rsvp"]],
  "/gifts": [["presentes", ".section-title"], ["essenciais", ".presentes-categoria-titulo", "Essenciais"],
    ["engracados", ".presentes-categoria-titulo", "Engraçados"], ["lua_de_mel", ".presentes-categoria-titulo", "Lua de mel"],
    ["pix_livre", "#btn-pix-livre"]],
  "/mural": [["mural", ".section-container"]],
  "/fotos": [["galeria", ".section-container"]],
};

export function criarMedidor({ optout, doc = document, win = window,
  agora = () => new Date(), relogio = () => performance.now(),
  uuid = () => crypto.randomUUID(), enviar = (dados) => fetch("/api/engajamento", {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify(dados), keepalive: true, cache: "no-store",
  }) } = {}) {
  let visita = null, ultimo = relogio(), visivel = doc.visibilityState === "visible";
  let timer = null;
  const limpar = () => { visita = null; ultimo = relogio(); };
  const nova = (rota) => ({ rota, visita: uuid(), dia: diaBrasilia(agora()),
    ms: 0, secoes: new Set(), cliques: new Map(), ultimoEnvio: "", seq: 0 });
  function atualizar() {
    const t = relogio();
    if (optout()) { limpar(); return; }
    if (visita && visita.dia !== diaBrasilia(agora())) {
      // Não transportar IDs ou duração acumulada para outro dia.
      visita = nova(visita.rota);
    } else if (visita && visivel) {
      visita.ms = Math.min(MAX_SEGUNDOS * 1000, visita.ms + Math.max(0, Math.min(t - ultimo, 5000)));
    }
    ultimo = t;
  }
  function coletar() {
    if (!visita || !visivel || optout()) return;
    for (const [id, seletor, indice = 0] of seletores[visita.rota] ?? []) {
      const elementos = doc.querySelectorAll(seletor);
      const el = typeof indice === "string"
        ? Array.from(elementos).find(e => e.textContent.trim() === indice) : elementos[indice];
      if (!el || !el.getClientRects().length) continue;
      const r = el.getBoundingClientRect();
      const altura = Math.min(r.bottom, win.innerHeight) - Math.max(r.top, 0);
      if (r.width > 0 && r.right > 0 && r.left < win.innerWidth &&
          r.height > 0 && altura >= Math.min(r.height * 0.5, 100)) visita.secoes.add(id);
    }
  }
  function flush({ medir = true } = {}) {
    if (medir) atualizar();
    if (!visita || optout()) return;
    const dados = { versao: 1, dia: visita.dia, visita: visita.visita, rota: visita.rota,
      segundos: Math.floor(visita.ms / 1000), secoes: [...visita.secoes].sort(),
      cliques: Object.fromEntries(visita.cliques) };
    const corpo = JSON.stringify(dados);
    if (corpo === visita.ultimoEnvio || (!dados.segundos && !dados.secoes.length && !visita.cliques.size)) return;
    visita.ultimoEnvio = corpo;
    const snapshot = visita;
    const seq = ++snapshot.seq;
    try {
      Promise.resolve(enviar({ ...dados, seq })).then(r => {
        if (r?.ok === false && snapshot.seq === seq) snapshot.ultimoEnvio = "";
      }).catch(() => { if (snapshot.seq === seq) snapshot.ultimoEnvio = ""; });
    } catch { snapshot.ultimoEnvio = ""; }
  }
  function pagina(rota) {
    flush();
    limpar();
    if (!Object.hasOwn(SECOES, rota) || optout()) return;
    visita = nova(rota);
    visivel = doc.visibilityState === "visible";
    ultimo = relogio();
    coletar();
    if (timer === null) {
      let ticks = 0;
      timer = win.setInterval(() => {
        atualizar(); coletar();
        if (++ticks % 60 === 0) flush({ medir: false });
      }, 1000);
    }
  }
  function clique(evento) {
    if (!evento.isTrusted || !visita || visita.rota !== "/gifts" || optout()) return;
    const botao = evento.target?.closest?.(".btn-pagar-mp[data-item]");
    if (!botao || botao.disabled || !botao.closest(".main-content")) return;
    const id = botao.dataset.item;
    if (!/^[a-z0-9_]{1,64}$/.test(id) || id === "presente_teste") return;
    atualizar();
    if (!visita) return;
    visita.cliques.set(id, Math.min(100, (visita.cliques.get(id) ?? 0) + 1));
    flush({ medir: false });
  }
  doc.addEventListener("click", clique, true);
  doc.addEventListener("visibilitychange", () => {
    atualizar();
    visivel = doc.visibilityState === "visible";
    if (!visivel) flush({ medir: false });
  });
  win.addEventListener("pagehide", () => flush());
  win.addEventListener("pageshow", () => { ultimo = relogio(); visivel = doc.visibilityState === "visible"; });
  return { pagina, flush, limpar };
}
