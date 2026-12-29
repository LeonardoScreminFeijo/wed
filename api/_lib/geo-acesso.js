import { createHmac, randomUUID } from "node:crypto";
import { isIP } from "node:net";

const diaLocal = d => new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
const texto = (valor, max, regex) => {
  if (typeof valor !== "string" || valor.length > max*3) return null;
  let s;
  try { s=decodeURIComponent(valor).normalize("NFC").trim(); } catch { return null; }
  return s.length <= max && regex.test(s) ? s : null;
};
export function extrairGeo(headers, secret, agora = new Date()) {
  const dia=diaLocal(agora);
  const pais=texto(headers["x-vercel-ip-country"],2,/^[A-Z]{2}$/);
  const estado=texto(headers["x-vercel-ip-country-region"],3,/^[A-Z0-9]{1,3}$/);
  const cidade=texto(headers["x-vercel-ip-city"],80,/^[\p{L}\p{M}\p{N} .’'()-]+$/u);
  const ip=headers["x-vercel-forwarded-for"] ?? headers["x-forwarded-for"];
  // Não armazenar IP, nem usar cabeçalho enviado no corpo pelo navegador.
  // O HMAC muda a cada dia; não é identificação de pessoa/visitante.
  const rede=typeof ip==="string" && isIP(ip.trim())
    ? createHmac("sha256",secret).update("wed:geo:rede:v1:"+dia+":"+ip.trim().toLowerCase()).digest("base64url")
    : null;
  return {versao:1,tipo:"acesso_geo",evento:randomUUID(),dia,horaUTC:agora.toISOString().slice(0,13)+":00:00Z",pais,estado,cidade,rede};
}
