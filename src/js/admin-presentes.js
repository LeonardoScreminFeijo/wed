import { obterUsuario, isNoivos } from "./login.js";

const dinheiro = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const data = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const situacoes = { approved: "Aprovado", pending: "Pendente", in_process: "Em análise", authorized: "Autorizado", in_mediation: "Em disputa", rejected: "Recusado", cancelled: "Cancelado", refunded: "Estornado", charged_back: "Chargeback" };
const criar = (tag, classe, texto) => {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texto != null) el.textContent = String(texto);
  return el;
};

function formatarData(valor) {
  if (!valor) return "—";
  const d = new Date(valor);
  return Number.isFinite(d.getTime()) ? data.format(d) : "—";
}

function renderizar(dados, saida) {
  const { resumo, pagamentos } = dados;
  const cards = criar("div", "admin-stats-grid");
  for (const [rotulo, valor] of [
    ["Presentes aprovados", resumo.aprovados],
    ["Valor aprovado (após estornos, antes de taxas)", dinheiro.format(resumo.totalAprovado)],
    ["Pagamentos em aberto", resumo.pendentes],
    ["Possíveis presentes antigos", resumo.possiveisLegados],
  ]) {
    const card = criar("div", "admin-stat-card");
    card.append(criar("span", "stat-numero", valor), criar("span", "stat-label", rotulo));
    cards.append(card);
  }
  saida.replaceChildren(cards);
  saida.append(criar("p", "admin-aviso", "Consulta de " + formatarData(dados.inicio) + " até " + formatarData(dados.fim) + " (Brasília). Valores aprovados não equivalem ao saldo já liberado. Possíveis presentes antigos não entram nos totais confirmados."));
  if (!pagamentos.length) {
    saida.append(criar("p", "admin-aviso", "Nenhum presente ou possível presente encontrado nesse período."));
    return;
  }
  const scroll = criar("div", "admin-tabela-scroll");
  const tabela = criar("table", "admin-table");
  const cabecalho = criar("thead");
  const linha = criar("tr");
  for (const nome of ["Presente", "Valor", "Situação", "Data de criação", "Data de aprovação", "Identificação"]) linha.append(criar("th", "", nome));
  cabecalho.append(linha);
  const corpo = criar("tbody");
  for (const p of pagamentos) {
    const tr = criar("tr");
    for (const valor of [
      p.presente, dinheiro.format(p.valor), situacoes[p.status] || "Desconhecido",
      formatarData(p.criadoEm), formatarData(p.aprovadoEm), p.origem === "confirmada" ? "Site do casamento" : "Possível legado",
    ]) tr.append(criar("td", "", valor));
    corpo.append(tr);
  }
  tabela.append(cabecalho, corpo);
  scroll.append(tabela);
  saida.append(scroll);
}

export function iniciarPresentes() {
  const form = document.getElementById("admin-presentes-form");
  if (!form) return;
  const saida = document.getElementById("admin-presentes-resultado");
  const aviso = document.getElementById("admin-presentes-aviso");
  const senha = document.getElementById("admin-presentes-senha");
  const btn = document.getElementById("admin-presentes-consultar");
  form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (!isNoivos()) {
      saida.replaceChildren();
      aviso.textContent = "Faça login como um dos noivos.";
      return;
    }
    if (btn.disabled) return;
    btn.disabled = true;
    saida.replaceChildren();
    aviso.textContent = "Consultando pagamentos...";
    const login = obterUsuario();
    try {
      const resposta = await fetch("/api/admin-presentes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login, senha: senha.value }),
        cache: "no-store",
        signal: AbortSignal.timeout(60000),
      });
      senha.value = "";
      const dados = await resposta.json();
      if (!resposta.ok) throw new Error(dados.mensagem || "Consulta indisponível.");
      if (!isNoivos() || obterUsuario() !== login) return;
      renderizar(dados, saida);
      aviso.textContent = "Consulta atualizada.";
    } catch (erro) {
      aviso.textContent = erro.message || "Erro ao consultar pagamentos.";
    } finally {
      senha.value = "";
      btn.disabled = false;
    }
  });
}
