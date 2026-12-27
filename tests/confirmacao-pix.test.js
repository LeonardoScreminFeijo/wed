import test from "node:test";
import assert from "node:assert/strict";
import { emitirConsulta, validarConsulta } from "../api/_lib/consulta-pagamento.js";
import { criarHandler } from "../api/mp-status-pagamento.js";
const agora=1798391900000, secret="secret-teste";
const token=emitirConsulta("123",secret,agora);
test("token vinculado ao ID, expira e rejeita adulteração",()=>{
  assert.equal(validarConsulta(token,secret,agora),"123");
  assert.equal(validarConsulta(token.replace(/^123/,"124"),secret,agora),null);
  assert.equal(validarConsulta(token,"outro",agora),null);
  assert.equal(validarConsulta(token,secret,agora+86400000),null);
  assert.equal(emitirConsulta("123",null,agora),null);
});
const req=t=>({method:"POST",body:{token:t}});
const res=()=>({setHeader(){},status(code){this.code=code;return this},json(body){this.body=body;return this}});
const env={CRON_SECRET:secret,MP_ACCESS_TOKEN:"token-servidor"};
const pagamento={id:123,live_mode:true,currency_id:"BRL",transaction_amount:1,external_reference:"wed:presente:presente_teste",payer:{email:"privado@example.test"}};
test("status só consulta Mercado Pago após validar capacidade e não retorna dados pessoais",async()=>{
  let chamadas=0;
  const fn=criarHandler({env,agora:()=>agora,fetcher:async(url,opts)=>{
    chamadas++;assert.equal(url,"https://api.mercadopago.com/v1/payments/123");assert.equal(opts.headers.Authorization,"Bearer token-servidor");
    return {ok:true,json:async()=>({...pagamento,status:"approved"})};
  }});
  const invalido=res();await fn(req("123"),invalido);assert.equal(invalido.code,401);assert.equal(chamadas,0);
  const ok=res();await fn(req(token),ok);assert.equal(ok.code,200);assert.deepEqual(ok.body,{sucesso:true,status:"approved"});
});
test("distingue pendente, encerrado, desconhecido e falha sem aprovação falsa",async()=>{
  for(const [status,esperado] of [["pending","pending"],["in_process","pending"],["cancelled","closed"],["refunded","closed"],["outro","unknown"]]){
    const fn=criarHandler({env,agora:()=>agora,fetcher:async()=>({ok:true,json:async()=>({...pagamento,status})})});
    const r=res();await fn(req(token),r);assert.equal(r.body.status,esperado);
  }
  const fn=criarHandler({env,agora:()=>agora,fetcher:async()=>({ok:false})});
  const r=res();await fn(req(token),r);assert.equal(r.code,502);assert.equal(r.body.sucesso,false);
});
test("rejeita compra alheia, modo teste e ID divergente",async()=>{
  for(const p of [{...pagamento,id:124},{...pagamento,external_reference:"outra-loja"},{...pagamento,live_mode:false}]){
    const fn=criarHandler({env,agora:()=>agora,fetcher:async()=>({ok:true,json:async()=>({...p,status:"approved"})})});
    const r=res();await fn(req(token),r);assert.equal(r.code,404);
  }
});
