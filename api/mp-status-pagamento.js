import { validarConsulta } from "./_lib/consulta-pagamento.js";
import { classificarPagamento } from "./_lib/presentes.js";

const PENDENTES = new Set(["pending","in_process","authorized","in_mediation"]);
const ENCERRADOS = new Set(["rejected","cancelled","refunded","charged_back"]);

export function criarHandler({fetcher = fetch, env = process.env, agora = () => Date.now()} = {}) {
  return async function handler(req,res) {
    res.setHeader("Cache-Control","private, no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    if (req.method !== "POST") return res.status(405).json({sucesso:false});
    const id = validarConsulta(req.body?.token,env.CRON_SECRET,agora());
    if (!id) return res.status(401).json({sucesso:false});
    if (!env.MP_ACCESS_TOKEN) return res.status(503).json({sucesso:false});
    try {
      const resposta = await fetcher("https://api.mercadopago.com/v1/payments/" + id,{
        headers:{Authorization:"Bearer " + env.MP_ACCESS_TOKEN,Accept:"application/json"},
        redirect:"error",signal:AbortSignal.timeout(8000)
      });
      if (!resposta.ok) return res.status(502).json({sucesso:false});
      const p = await resposta.json();
      const item = classificarPagamento(p);
      if (!item || item.id !== id || item.origem !== "confirmada") return res.status(404).json({sucesso:false});
      const status = p.status === "approved" ? "approved" : PENDENTES.has(p.status) ? "pending" : ENCERRADOS.has(p.status) ? "closed" : "unknown";
      if (status === "approved") console.info("PAGAMENTO_CONFIRMADO", {payment_id:id,item:item.presente,status:"approved"});
      return res.status(200).json({sucesso:true,status});
    } catch {
      return res.status(502).json({sucesso:false});
    }
  };
}

export default criarHandler();
