import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ITENS_PRESENTES } from "../api/_lib/itens-presentes.js";
import { classificarPagamento, resumir } from "../api/_lib/presentes.js";
import { criarResumoDiario } from "../api/_lib/relatorio-presentes.js";

test("card de teste usa o valor fixo de R$ 1 e a referência do casamento", () => {
  const html=readFileSync(new URL("../gifts.html",import.meta.url),"utf8");
  assert.match(html,/data-item="presente_teste"\s+data-valor="1\.00"\s+data-titulo="Presente teste"/);
  assert.equal(ITENS_PRESENTES.presente_teste.valor,1);
  assert.equal(ITENS_PRESENTES.presente_teste.livre,undefined);
  const pagamento=classificarPagamento({
    id:123,live_mode:true,currency_id:"BRL",transaction_amount:1,external_reference:"wed:presente:presente_teste",
    status:"approved",date_approved:"2026-12-27T17:00:00Z"
  });
  assert.equal(pagamento.presente,"Presente teste");
  assert.equal(pagamento.origem,"confirmada");
  const resumo=resumir([pagamento]);
  assert.equal(resumo.totalAprovado,1);
  const diario=criarResumoDiario({pagamentos:[pagamento],resumo},new Date("2026-12-28T11:00:00Z"));
  assert.deepEqual(diario.presentes,[{presente:"Presente teste",quantidade:1,centavos:100}]);
});
