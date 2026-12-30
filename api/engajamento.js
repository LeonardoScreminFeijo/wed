import { assinarResumo } from "./_lib/relatorio-presentes.js";
import { ITENS_PRESENTES } from "./_lib/itens-presentes.js";
import { SECOES, MAX_SEGUNDOS, diaBrasilia } from "../src/js/engajamento-schema.js";
import { randomUUID } from "node:crypto";

const ORIGENS = new Set(["https://caroleleo.com.br", "https://www.caroleleo.com.br"]);
const inteiro = (v, max) => Number.isSafeInteger(v) && v >= 0 && v <= max;
export function validarSnapshot(body, agora) {
  if (typeof body === "string") {
    if (body.length > 8192) return null;
    try { body = JSON.parse(body); } catch { return null; }
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { versao, dia, visita, rota, segundos, secoes, cliques, seq } = body;
  if (versao !== 1 || dia !== diaBrasilia(agora) ||
      typeof visita !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(visita) ||
      !Object.hasOwn(SECOES, rota) || !inteiro(segundos, MAX_SEGUNDOS) || !inteiro(seq, 10000) || seq === 0 ||
      !Array.isArray(secoes) || secoes.length > SECOES[rota].length ||
      !secoes.every(s => SECOES[rota].includes(s)) ||
      !cliques || typeof cliques !== "object" || Array.isArray(cliques)) return null;
  const itens = Object.entries(cliques);
  if (itens.length > Object.keys(ITENS_PRESENTES).length || (rota !== "/gifts" && itens.length) ||
      !itens.every(([id, n]) => id !== "presente_teste" && Object.hasOwn(ITENS_PRESENTES, id) && inteiro(n, 100) && n > 0)) return null;
  // Constrói novo objeto exclusivamente com campos permitidos; nada de IP, PII ou pagamento.
  return { versao: 1, tipo: "engajamento", evento: randomUUID(), dia, visita, rota, seq,
    segundos, secoes: [...new Set(secoes)], cliques: itens.map(([id, quantidade]) =>
      ({ id, presente: ITENS_PRESENTES[id].titulo, quantidade })), recebidoEm: agora.toISOString() };
}

export function criarHandler({ fetcher = fetch, env = process.env, agora = () => new Date() } = {}) {
  return async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "POST") return res.status(405).end();
    const h = req.headers ?? {};
    if (!ORIGENS.has(h.origin) || (h["sec-fetch-site"] && h["sec-fetch-site"] !== "same-origin")) return res.status(403).end();
    if (h.dnt === "1" || h["sec-gpc"] === "1") return res.status(204).end();
    if (!/^application\/json(?:;|$)/i.test(h["content-type"] ?? "")) return res.status(415).end();
    if (Number(h["content-length"]) > 8192) return res.status(413).end();
    const dado = validarSnapshot(req.body, agora());
    if (!dado) return res.status(400).end();
    if (!env.PRESENTES_RELATORIO_SIGNING_KEY || !env.VITE_API_URL_LOGS) return res.status(503).end();
    try {
      const url = new URL(env.VITE_API_URL_LOGS);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("Configuração inválida");
      const assinado = assinarResumo(dado, env.PRESENTES_RELATORIO_SIGNING_KEY);
      const r = await fetcher(url, { method: "POST", body: new URLSearchParams({
        nivel: "INFO", acao: "ENGAJAMENTO_V1", detalhes: JSON.stringify(assinado)
      }), signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error("Falha na gravação");
      return res.status(204).end();
    } catch {
      console.warn("ENGAJAMENTO_FALHA");
      return res.status(502).end();
    }
  };
}
export default criarHandler();
