import { timingSafeEqual } from "node:crypto";
import { consultarPresentes } from "./_lib/presentes.js";
import { criarResumoDiario, assinarResumo } from "./_lib/relatorio-presentes.js";

export function criarCron({ fetcher = fetch, env = process.env, agora = () => new Date() } = {}) {
  return async function handler(req,res) {
    res.setHeader("Cache-Control","no-store");
    if (req.method !== "GET") return res.status(405).json({ok:false});
    const auth = Buffer.from(req.headers?.authorization ?? "");
    const esperado = Buffer.from("Bearer " + (env.CRON_SECRET ?? ""));
    if (!env.CRON_SECRET || auth.length !== esperado.length || !timingSafeEqual(auth,esperado))
      return res.status(401).json({ok:false});
    if (!env.MP_ACCESS_TOKEN || !env.PRESENTES_RELATORIO_SIGNING_KEY || !env.VITE_API_URL_LOGS)
      return res.status(503).json({ok:false});
    try {
      const instante = agora();
      const resultado = await consultarPresentes({fetcher,token:env.MP_ACCESS_TOKEN,agora:instante});
      const resumo = criarResumoDiario(resultado,instante);
      const assinado = assinarResumo(resumo,env.PRESENTES_RELATORIO_SIGNING_KEY);
      const url = new URL(env.VITE_API_URL_LOGS);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("Configuração inválida");
      const resposta = await fetcher(url,{method:"POST",body:new URLSearchParams({
        nivel:"INFO",acao:"PRESENTES_RELATORIO_DIARIO",detalhes:JSON.stringify(assinado)
      }),signal:AbortSignal.timeout(15000)});
      if (!resposta.ok) throw new Error("Falha na gravação");
      console.info("PRESENTES_RELATORIO_DIARIO_ENVIADO",resumo.dia);
      return res.status(200).json({ok:true});
    } catch {
      console.warn("PRESENTES_RELATORIO_DIARIO_FALHA");
      return res.status(502).json({ok:false});
    }
  }
}

export default criarCron();
