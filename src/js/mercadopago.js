import { dispararConfetes } from "./confetti.js";
import { isTestUser } from "./login.js";
import { mostrarErro, mostrarSucesso } from "./toast.js";
import { Logger } from "./logger.js";

const PUBLIC_KEY = import.meta.env.VITE_MP_PUBLIC_KEY;

let sdkPromise = null;
let brickController = null;
let consultaAtiva = null;
let geracaoModal = 0;

function carregarSdk() {
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    if (window.MercadoPago) {
      resolve(window.MercadoPago);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://sdk.mercadopago.com/js/v2";
    script.onload = () => resolve(window.MercadoPago);
    script.onerror = () => {
      // Descarta a tentativa para o próximo clique poder tentar de novo
      sdkPromise = null;
      script.remove();
      reject(new Error("Falha ao carregar SDK do Mercado Pago"));
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

function criarModal() {
  if (document.getElementById("modal-pagamento")) return;

  const modal = document.createElement("div");
  modal.id = "modal-pagamento";
  modal.className = "login-modal-overlay";
  modal.innerHTML = `
    <div class="login-modal-card mp-modal-card" role="dialog" aria-modal="true">
      <button class="login-modal-fechar" id="btn-fechar-modal-pagamento" aria-label="Fechar">✕</button>
      <div class="login-modal-header">
        <p class="login-modal-subtitulo" id="mp-item-titulo"></p>
        <p class="mp-aviso-seguranca">
          <span aria-hidden="true">🔒</span>
          Toda a transação é realizada pelo Mercado Pago. Seus dados estarão seguros.
        </p>
      </div>
      <div id="mp-resultado" class="mp-resultado" hidden></div>
      <div id="paymentBrick_container"></div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.addEventListener("click", (e) => {
    if (e.target === modal) fecharModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal.classList.contains("active")) fecharModal();
  });
  document
    .getElementById("btn-fechar-modal-pagamento")
    .addEventListener("click", fecharModal);
}

function fecharModal() {
  const modal = document.getElementById("modal-pagamento");
  if (!modal) return;
  geracaoModal++;
  pararConsulta();
  modal.classList.remove("active");
  if (brickController) {
    brickController.unmount();
    brickController = null;
  }
  document.getElementById("paymentBrick_container").innerHTML = "";
  document.getElementById("mp-resultado").hidden = true;
}

function pararConsulta() {
  if (!consultaAtiva) return;
  clearTimeout(consultaAtiva.timer);
  consultaAtiva.abort?.abort();
  document.removeEventListener("visibilitychange", consultaAtiva.visibilidade);
  window.removeEventListener("focus", consultaAtiva.visibilidade);
  consultaAtiva = null;
}

function mostrarConfirmacao() {
  pararConsulta();
  const container = document.getElementById("mp-resultado");
  document.getElementById("paymentBrick_container").hidden = true;
  container.hidden = false;
  container.innerHTML = `
    <div class="mp-confirmacao" role="status" aria-live="polite">
      <div class="mp-confirmacao-icone" aria-hidden="true">✓</div>
      <h2>Pagamento confirmado!</h2>
      <p>Recebemos o seu presente. Muito obrigado pelo carinho!</p>
      <button type="button" class="btn-comprar" id="mp-concluir">Voltar aos presentes</button>
    </div>
  `;
  document.getElementById("mp-concluir").addEventListener("click", fecharModal);
  dispararConfetes();
}

function acompanharPagamento(token) {
  pararConsulta();
  const aviso = document.getElementById("mp-status-aviso");
  const botao = document.getElementById("mp-verificar");
  if (!token) {
    aviso.textContent = "Não foi possível iniciar a confirmação automática. Confira o comprovante no seu banco.";
    botao.hidden = true;
    return;
  }
  const estado = {timer:null, abort:null, fazendo:false, inicio:Date.now(), visibilidade:null};
  consultaAtiva = estado;
  const agendar = () => {
    clearTimeout(estado.timer);
    if (consultaAtiva !== estado || document.hidden) return;
    if (Date.now() - estado.inicio >= 5*60*1000) {
      aviso.textContent = "A consulta automática foi pausada. Se já pagou, toque em verificar.";
      return;
    }
    estado.timer = setTimeout(verificar, 5000);
  };
  async function verificar() {
    if (consultaAtiva !== estado || estado.fazendo) return;
    clearTimeout(estado.timer);
    estado.fazendo = true;
    botao.disabled = true;
    aviso.textContent = "Verificando o pagamento…";
    estado.abort = new AbortController();
    const limite = setTimeout(()=>estado.abort.abort(), 12000);
    try {
      const resposta = await fetch("/api/mp-status-pagamento", {
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({token}), cache:"no-store", signal:estado.abort.signal
      });
      if (!resposta.ok) throw new Error("Consulta indisponível");
      const resultado = await resposta.json();
      if (consultaAtiva !== estado) return;
      if (!resultado.sucesso) throw new Error("Consulta indisponível");
      if (resultado.status === "approved") { mostrarConfirmacao(); return; }
      if (resultado.status === "closed") {
        pararConsulta();
        aviso.textContent = "Pagamento encerrado ou recusado. Não faça outro Pix para este código.";
        botao.hidden = true;
        document.getElementById("mp-pix-dados")?.setAttribute("hidden","");
        return;
      }
      aviso.textContent = "Aguardando confirmação do Mercado Pago. Se já pagou, não pague novamente.";
    } catch {
      if (consultaAtiva === estado) aviso.textContent = "Não conseguimos consultar agora. Tente verificar novamente; não repita o pagamento.";
    } finally {
      clearTimeout(limite);
      if (consultaAtiva === estado) {
        estado.fazendo = false;
        botao.disabled = false;
        agendar();
      }
    }
  }
  estado.visibilidade = () => {
    if (!document.hidden && consultaAtiva === estado) verificar();
    else clearTimeout(estado.timer);
  };
  botao.addEventListener("click", verificar);
  document.addEventListener("visibilitychange", estado.visibilidade);
  window.addEventListener("focus", estado.visibilidade);
  verificar();
}

function mostrarResultadoPix(resultado) {
  const dados = resultado.point_of_interaction?.transaction_data;
  const container = document.getElementById("mp-resultado");
  container.hidden = false;
  container.innerHTML = `
    <div id="mp-pix-dados">
      <p>Escaneie o QR Code ou copie o código Pix:</p>
      <img id="mp-pix-img" alt="QR Code Pix" />
      <button type="button" class="btn-copiar-pix" id="btn-copiar-pix-mp">
        <span class="btn-texto">Copiar código Pix</span>
      </button>
    </div>
    <p id="mp-status-aviso" class="mp-status-aviso" role="status" aria-live="polite">Aguardando confirmação do pagamento…</p>
    <button type="button" class="btn-comprar" id="mp-verificar">Já paguei — verificar</button>
  `;
  document.getElementById("paymentBrick_container").hidden = true;
  const pix = document.getElementById("mp-pix-dados");
  if (dados?.qr_code && dados?.qr_code_base64) {
    document.getElementById("mp-pix-img").src = "data:image/png;base64," + dados.qr_code_base64;
    document.getElementById("btn-copiar-pix-mp").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(dados.qr_code); mostrarSucesso("Código Pix copiado!"); }
      catch { mostrarErro("Não foi possível copiar o código Pix."); }
    });
  } else {
    pix.hidden = true;
  }
  acompanharPagamento(resultado.consulta_token);
}

async function renderizarBrick(item, valor, titulo, geracao) {
  const MercadoPago = await carregarSdk();
  if (geracao !== geracaoModal) return;
  const mp = new MercadoPago(PUBLIC_KEY, { locale: "pt-BR" });
  const bricksBuilder = mp.bricks();

  document.getElementById("mp-item-titulo").innerText = titulo;
  document.getElementById("paymentBrick_container").hidden = false;

  brickController = await bricksBuilder.create("payment", "paymentBrick_container", {
    initialization: { amount: valor },
    customization: {
      paymentMethods: { creditCard: "all", bankTransfer: "all" },
    },
    callbacks: {
      onReady: () => {},
      onError: (erro) => {
        Logger.error("MP_BRICK_ERRO", erro, { item });
        mostrarErro("Erro ao carregar o formulário de pagamento.");
      },
      onSubmit: ({ selectedPaymentMethod, formData }) => {
        if (isTestUser()) {
          Logger.info("MP_PAGAMENTO_TESTE", { item, metodo: selectedPaymentMethod });
          mostrarSucesso("Pagamento simulado com sucesso! (Modo Teste)");
          dispararConfetes();
          fecharModal();
          return Promise.resolve();
        }

        return fetch("/api/mp-criar-pagamento", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ item, valor, selectedPaymentMethod, formData }),
        })
          .then((resposta) => resposta.json())
          .then((resultado) => {
            if (geracao !== geracaoModal) return;
            if (!resultado.sucesso) {
              mostrarErro(resultado.mensagem || "Não foi possível processar o pagamento.");
              return;
            }

            Logger.info("MP_PAGAMENTO_ENVIADO", {
              item,
              metodo: selectedPaymentMethod,
              status: resultado.status,
            });

            if (resultado.status === "approved") {
              mostrarConfirmacao();
            } else if (selectedPaymentMethod === "bank_transfer") {
              mostrarResultadoPix(resultado);
            } else {
              mostrarErro("Pagamento não aprovado. Tente outro cartão.");
            }
          })
          .catch((erro) => {
            Logger.error("MP_PAGAMENTO_FALHOU", erro, { item });
            mostrarErro("Não foi possível processar o pagamento. Tente novamente.");
          });
      },
    },
  });
}

export function abrirModalPagamento(item, valor, titulo) {
  criarModal();
  const modal = document.getElementById("modal-pagamento");
  modal.classList.add("active");
  pararConsulta();
  const geracao = ++geracaoModal;
  document.getElementById("mp-resultado").hidden = true;
  renderizarBrick(item, valor, titulo, geracao).catch((erro) => {
    Logger.error("MP_SDK_FALHOU", erro, { item });
    mostrarErro("Não foi possível carregar o pagamento. Tente novamente mais tarde.");
  });
}

export function iniciarPagamentos() {
  const botoesPagar = document.querySelectorAll(".btn-pagar-mp");
  if (!botoesPagar.length) return;

  botoesPagar.forEach((botao) => {
    if (botao.dataset.mpLigado === "1") return; // evita duplicar na navegação suave
    botao.dataset.mpLigado = "1";

    botao.addEventListener("click", () => {
      const item = botao.getAttribute("data-item");
      const titulo = botao.getAttribute("data-titulo");

      // Pix Livre: o valor vem do input, com um mínimo obrigatório
      if (botao.dataset.livre === "true") {
        const minimo = parseFloat(botao.dataset.valorMinimo) || 0;
        const input = document.getElementById("input-pix-livre");
        const valor = parseFloat(input?.value);

        if (Number.isNaN(valor) || valor < minimo) {
          mostrarErro(
            `Informe um valor de no mínimo R$ ${minimo.toFixed(2).replace(".", ",")}.`,
          );
          input?.focus();
          return;
        }

        abrirModalPagamento(item, valor, titulo);
        return;
      }

      const valor = parseFloat(botao.getAttribute("data-valor"));
      abrirModalPagamento(item, valor, titulo);
    });
  });
}
