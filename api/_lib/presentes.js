import { ITENS_PRESENTES } from "./itens-presentes.js";

export const REFERENCIA_PREFIXO = "wed:presente:";
const LEGADOS = new Map(Object.entries(ITENS_PRESENTES).map(([id, item]) => [item.titulo, id]));
const PENDENTES = new Set(["pending", "in_process", "authorized", "in_mediation"]);
const LIMITE_POR_PAGINA = 100;
const MAX_PAGINAS = 20;
const centavos = (valor) => typeof valor === "number" && Number.isFinite(valor) && valor >= 0
  ? Math.round(valor * 100) : null;

export function classificarPagamento(p) {
  if (!p || p.live_mode !== true || p.currency_id !== "BRL" || p.id == null) return null;
  const valor = centavos(p.transaction_amount);
  if (valor === null) return null;
  const referencia = typeof p.external_reference === "string" ? p.external_reference : "";
  const identificado = referencia.startsWith(REFERENCIA_PREFIXO);
  // Compras anteriores à nova referência são apenas possíveis correspondências.
  if (referencia && !identificado) return null;
  const id = identificado ? referencia.slice(REFERENCIA_PREFIXO.length) : LEGADOS.get(p.description);
  if (!id || !Object.hasOwn(ITENS_PRESENTES, id)) return null;
  const item = ITENS_PRESENTES[id];
  if (!identificado && (item.livre
    ? valor < centavos(item.valorMinimo)
    : valor !== centavos(item.valor))) return null;
  const estornado = Math.min(valor, centavos(p.transaction_amount_refunded) ?? 0);
  return {
    id: String(p.id),
    presente: item.titulo,
    origem: identificado ? "confirmada" : "legado",
    status: typeof p.status === "string" ? p.status : "unknown",
    valor: valor / 100,
    estornado: estornado / 100,
    valorAposEstornos: (valor - estornado) / 100,
    criadoEm: typeof p.date_created === "string" ? p.date_created : null,
    aprovadoEm: typeof p.date_approved === "string" ? p.date_approved : null,
    metodo: typeof p.payment_type_id === "string" ? p.payment_type_id : null,
  };
}

export function resumir(pagamentos) {
  const confirmados = pagamentos.filter(p => p.origem === "confirmada");
  const aprovados = confirmados.filter(p => p.status === "approved");
  const pendentes = confirmados.filter(p => PENDENTES.has(p.status));
  const legados = pagamentos.filter(p => p.origem === "legado");
  return {
    aprovados: aprovados.length,
    pendentes: pendentes.length,
    outros: confirmados.length - aprovados.length - pendentes.length,
    totalAprovado: aprovados.reduce((s, p) => s + centavos(p.valorAposEstornos), 0) / 100,
    possiveisLegados: legados.length,
  };
}

export async function consultarPresentes({ fetcher = fetch, token, agora = new Date() }) {
  const inicio = new Date(agora.getTime() - 364 * 86400000).toISOString();
  const fim = agora.toISOString();
  const pagamentos = new Map();
  let offset = 0;
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const url = new URL("https://api.mercadopago.com/v1/payments/search");
    url.search = new URLSearchParams({
      sort: "date_created", criteria: "desc", range: "date_created",
      begin_date: inicio, end_date: fim,
      limit: String(LIMITE_POR_PAGINA), offset: String(offset),
    }).toString();
    const resposta = await fetcher(url, {
      headers: { Authorization: "Bearer " + token, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!resposta.ok) throw new Error("Falha na consulta de pagamentos");
    const dados = await resposta.json();
    const total = dados?.paging?.total;
    if (!Array.isArray(dados?.results) || !Number.isInteger(total) || total < 0) {
      throw new Error("Resposta inválida");
    }
    for (const p of dados.results) {
      const item = classificarPagamento(p);
      if (item) pagamentos.set(item.id, item);
    }
    offset += dados.results.length;
    if (offset >= total) {
      const lista = [...pagamentos.values()];
      return { inicio, fim, pagamentos: lista, resumo: resumir(lista) };
    }
    if (!dados.results.length) throw new Error("Paginação incompleta");
  }
  throw new Error("Limite de paginação atingido; consulta incompleta");
}
