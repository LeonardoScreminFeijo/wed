import { createHmac, timingSafeEqual } from "node:crypto";

const DURACAO = 24 * 60 * 60 * 1000;
const idValido = id => /^\d{1,20}$/.test(id);
const assinatura = (id, exp, secret) => createHmac("sha256", secret)
  .update("wed:confirmacao-pix:v1:" + id + ":" + exp).digest("base64url");

// Capacidade de leitura limitada a um pagamento, não uma credencial da conta.
export function emitirConsulta(id, secret, agora = Date.now()) {
  id = String(id);
  if (!secret || !idValido(id)) return null;
  const exp = agora + DURACAO;
  return id + "." + exp + "." + assinatura(id, exp, secret);
}

export function validarConsulta(token, secret, agora = Date.now()) {
  if (!secret || typeof token !== "string" || token.length > 150) return null;
  const partes = token.split(".");
  if (partes.length !== 3) return null;
  const [id, exp, sig] = partes;
  if (!idValido(id) || !/^\d{13}$/.test(exp) || Number(exp) <= agora || Number(exp) > agora + DURACAO || !/^[A-Za-z0-9_-]{43}$/.test(sig)) return null;
  const a = Buffer.from(sig), b = Buffer.from(assinatura(id, exp, secret));
  return timingSafeEqual(a,b) ? id : null;
}
