import { createPrivateKey, sign } from "node:crypto";

// São Paulo usa UTC-3 no período do casamento. Calcule as fronteiras com
// Intl para identificar o dia civil, em vez de usar o dia UTC.
export function janelaAnterior(agora) {
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
  const fim = new Date(local + "T00:00:00-03:00");
  const inicio = new Date(fim.getTime() - 86400000);
  return { dia: inicio.toISOString().slice(0,10), inicio, fim };
}

export function criarResumoDiario(resultado, agora) {
  const { dia, inicio, fim } = janelaAnterior(agora);
  const lista = resultado.pagamentos.filter(p => {
    const data = Date.parse(p.aprovadoEm);
    return p.status === "approved" && data >= +inicio && data < +fim;
  });
  const confirmados = lista.filter(p => p.origem === "confirmada");
  const porPresente = new Map();
  for (const p of confirmados) {
    const item = porPresente.get(p.presente) ?? { presente: p.presente, quantidade: 0, centavos: 0 };
    item.quantidade++;
    item.centavos += Math.round(p.valorAposEstornos * 100);
    porPresente.set(p.presente, item);
  }
  return {
    versao: 1, dia, geradoEm: agora.toISOString(),
    aprovados: confirmados.length,
    valorAprovadoCentavos: [...porPresente.values()].reduce((s,p)=>s+p.centavos,0),
    presentes: [...porPresente.values()],
    possiveisLegadosAprovados: lista.filter(p=>p.origem==="legado").length,
    pendentesAtuais: resultado.resumo.pendentes,
    aprovadosSemData: resultado.pagamentos.filter(p=>p.origem==="confirmada" && p.status==="approved" && !Number.isFinite(Date.parse(p.aprovadoEm))).length,
  };
}

export function assinarResumo(resumo, chave) {
  const payload = Buffer.from(JSON.stringify(resumo)).toString("base64url");
  const key = createPrivateKey({key:Buffer.from(chave,"base64"),type:"pkcs8",format:"der"});
  return {payload, assinatura:sign(null,Buffer.from(payload),key).toString("base64url")};
}
