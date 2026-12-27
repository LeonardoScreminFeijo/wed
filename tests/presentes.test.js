import test from "node:test";
import assert from "node:assert/strict";
import { classificarPagamento, consultarPresentes, resumir } from "../api/_lib/presentes.js";
import { criarHandler } from "../api/admin-presentes.js";

const base = { id: 123, live_mode: true, currency_id: "BRL", transaction_amount: 750, description: "Passagens Aéreas", status: "approved" };
test("só identifica referências do casamento, separa possíveis legados e ignora testes", () => {
  const confirmado = classificarPagamento({ ...base, external_reference: "wed:presente:passagem" });
  assert.equal(confirmado.origem, "confirmada");
  assert.equal(classificarPagamento(base).origem, "legado");
  assert.equal(classificarPagamento({ ...base, live_mode: false }), null);
  assert.equal(classificarPagamento({ ...base, currency_id: "USD" }), null);
  assert.equal(classificarPagamento({ ...base, external_reference: "outra-loja" }), null);
  assert.equal(classificarPagamento({ ...base, transaction_amount: 20 }), null);
  assert.equal(classificarPagamento({ ...base, external_reference: "wed:presente:__proto__" }), null);
  assert.equal(classificarPagamento({ ...base, external_reference: "wed:presente:pix_livre", transaction_amount: 200 }).presente, "Pix Livre");
  assert.deepEqual(resumir([confirmado, classificarPagamento({...base,id:124}), {...confirmado,id:"125", status:"pending"}]), {aprovados:1, pendentes:1, outros:0, totalAprovado:750, possiveisLegados:1});
  assert.equal(resumir([classificarPagamento({...base,external_reference:"wed:presente:passagem",transaction_amount_refunded:50})]).totalAprovado,700);
});

test("consulta paginada, deduplica IDs e não devolve dados pessoais", async () => {
  const chamadas = [];
  const resultado = await consultarPresentes({
    token:"servidor-teste", agora:new Date("2026-12-27T15:00:00Z"),
    fetcher: async (url, opts) => {
      chamadas.push(Number(url.searchParams.get("offset")));
      assert.equal(opts.headers.Authorization, "Bearer servidor-teste");
      return {ok:true,json:async()=>({paging:{total:2},results:[{...base, id: chamadas.length, external_reference:"wed:presente:passagem",payer:{email:"privado@example.test"}}]})};
    }
  });
  assert.deepEqual(chamadas,[0,1]);
  assert.equal(resultado.resumo.aprovados,2);
  assert.equal(resultado.resumo.totalAprovado,1500);
  assert.equal("payer" in resultado.pagamentos[0],false);
  assert.equal(JSON.stringify(resultado).includes("privado@example.test"),false);
  await assert.rejects(consultarPresentes({ token:"x", fetcher:async()=>({ok:false}) }), /Falha/);
  await assert.rejects(consultarPresentes({ token:"x", fetcher:async()=>({ok:true,json:async()=>({paging:{total:1},results:[]})}) }), /incompleta/);
});

function resposta() {
  return { code:0, headers:{}, setHeader(k,v){this.headers[k]=v}, status(code){this.code=code;return this}, json(body){this.body=body;return this} };
}
const env = { VITE_API_URL_LOGIN:"https://auth.example.test", MP_ACCESS_TOKEN:"teste" };
const logger = {info(){},warn(){}};
const request = (body, origin="https://www.caroleleo.com.br") => ({method:"POST",headers:{origin},body});
test("recusa acesso direto, sessão forjada, origem indevida e senha incorreta", async () => {
  let chamadas=0;
  const handler=criarHandler({env,logger,fetcher:async()=>{chamadas++;return {ok:true,json:async()=>({sucesso:false})}}});
  for(const [req,code] of [
    [{method:"GET",headers:{}},405],
    [request({login:"leo"}),401],
    [request({login:"teste",senha:"fake"}),401],
    [request({login:"ana",senha:"fake"},"https://outro.example"),403],
    [request({login:"ana",senha:"fake"}),401],
  ]){
    const res=resposta(); await handler(req,res);assert.equal(res.code,code);assert.equal(res.headers["Cache-Control"],"private, no-store");
  }
  assert.equal(chamadas,1);
});
test("consulta API somente depois de validar a senha no servidor", async()=>{
  const urls=[];
  const handler=criarHandler({env,logger,fetcher:async(url,opts)=>{
    urls.push(url.hostname);
    if(url.hostname==="auth.example.test"){
      assert.deepEqual(JSON.parse(opts.body),{login:"ana",senha:"correta"});
      return {ok:true,json:async()=>({sucesso:true})};
    }
    return {ok:true,json:async()=>({paging:{total:0},results:[]})};
  }});
  const res=resposta();await handler(request({login:"ana",senha:"correta"}),res);
  assert.equal(res.code,200);
  assert.deepEqual(urls,["auth.example.test","api.mercadopago.com"]);
  assert.equal(res.body.resumo.aprovados,0);
});
