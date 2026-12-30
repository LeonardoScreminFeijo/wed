// Identificadores fixos; nunca enviar texto digitado, links, fragmentos ou valores.
export const SECOES = Object.freeze({
  "/": ["inicio", "o_grande_dia", "mapa"],
  "/nossa-historia": ["historia"],
  "/dicas": ["dicas", "hospedagem", "transporte", "clima", "domingo"],
  "/rsvp": ["confirmacao"],
  "/gifts": ["presentes", "essenciais", "engracados", "lua_de_mel", "pix_livre"],
  "/mural": ["mural"],
  "/fotos": ["galeria"],
});
export const MAX_SEGUNDOS = 1800;
export const diaBrasilia = (data = new Date()) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
}).format(data);
