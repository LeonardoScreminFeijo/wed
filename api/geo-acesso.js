import { extrairGeo } from "./_lib/geo-acesso.js";
import { assinarResumo } from "./_lib/relatorio-presentes.js";

const ORIGENS = new Set(["https://caroleleo.com.br","https://www.caroleleo.com.br"]);
export function criarHandler({fetcher=fetch,env=process.env,agora=()=>new Date()}={}) {
  return async function handler(req,res) {
    res.setHeader("Cache-Control","private, no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    if(req.method!=="POST") return res.status(405).end();
    if(!ORIGENS.has(req.headers?.origin) || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"]!=="same-origin")) return res.status(403).end();
    if(req.headers.dnt==="1" || req.headers["sec-gpc"]==="1") return res.status(204).end();
    if(!env.CRON_SECRET || !env.PRESENTES_RELATORIO_SIGNING_KEY || !env.VITE_API_URL_LOGS) return res.status(503).end();
    try {
      const dado=extrairGeo(req.headers,env.CRON_SECRET,agora());
      const assinado=assinarResumo(dado,env.PRESENTES_RELATORIO_SIGNING_KEY);
      const url=new URL(env.VITE_API_URL_LOGS);
      if(url.protocol!=="https:" || url.username || url.password) throw new Error("Configuração inválida");
      const r=await fetcher(url,{method:"POST",body:new URLSearchParams({nivel:"INFO",acao:"ACESSO_GEO_V1",detalhes:JSON.stringify(assinado)}),signal:AbortSignal.timeout(10000)});
      if(!r.ok) throw new Error("Falha na gravação");
      return res.status(204).end();
    } catch {
      console.warn("ACESSO_GEO_FALHA");
      return res.status(502).end();
    }
  }
}
export default criarHandler();
