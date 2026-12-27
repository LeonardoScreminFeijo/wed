import { consultarPresentes } from "./_lib/presentes.js";
import { ServerLogger } from "./_lib/server-logger.js";

const ORIGENS = new Set(["https://www.caroleleo.com.br", "https://caroleleo.com.br"]);
const NOIVOS = new Set(["ana", "leo"]);

export function criarHandler({ fetcher = fetch, env = process.env, logger = ServerLogger } = {}) {
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ mensagem: "Método não permitido." });
    }
    // O Origin é proteção complementar, não autenticação: o backend
    // existente valida as credenciais em cada consulta, sem confiar no browser.
    if (!ORIGENS.has(req.headers?.origin)) return res.status(403).json({ mensagem: "Acesso não permitido." });
    const { login, senha } = req.body || {};
    if (!NOIVOS.has(login) || typeof senha !== "string" || !senha || senha.length > 256) {
      return res.status(401).json({ mensagem: "Credenciais inválidas." });
    }
    const { VITE_API_URL_LOGIN, MP_ACCESS_TOKEN } = env;
    if (!VITE_API_URL_LOGIN || !MP_ACCESS_TOKEN) return res.status(503).json({ mensagem: "Consulta indisponível neste ambiente." });
    try {
      const authUrl = new URL(VITE_API_URL_LOGIN);
      if (authUrl.protocol !== "https:" || authUrl.username || authUrl.password) throw new Error("Configuração inválida");
      const auth = await fetcher(authUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login, senha }),
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
      if (auth.status === 401 || auth.status === 403) return res.status(401).json({ mensagem: "Credenciais inválidas." });
      if (auth.status === 429) return res.status(429).json({ mensagem: "Muitas tentativas. Aguarde e tente novamente." });
      if (!auth.ok) throw new Error("Autenticação indisponível");
      const dados = await auth.json();
      if (dados.sucesso !== true) return res.status(401).json({ mensagem: "Credenciais inválidas." });
      const resultado = await consultarPresentes({ fetcher, token: MP_ACCESS_TOKEN });
      logger.info("CONSULTA_PRESENTES_SUCESSO");
      return res.status(200).json(resultado);
    } catch {
      // Não registrar senhas, tokens, dados de pagadores nem respostas brutas da API.
      logger.warn("CONSULTA_PRESENTES_FALHA");
      return res.status(502).json({ mensagem: "Não foi possível consultar o Mercado Pago. Tente novamente." });
    }
  };
}

export default criarHandler();
