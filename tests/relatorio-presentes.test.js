import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { criarResumoDiario, assinarResumo } from "../api/_lib/relatorio-presentes.js";
import { criarCron } from "../api/cron-presentes.js";

const agora = new Date("2026-12-28T11:00:00Z");
test("janela BRT, separação de legado e assinatura",()=>{
  const p={presente:"Presente",status:"approved",origem:"confirmada",valorAposEstornos:12.34};
  const resultado={pagamentos:[
    {...p,aprovadoEm:"2026-12-27T02:59:59Z"},
    {...p,aprovadoEm:"2026-12-27T03:00:00Z"},
    {...p,aprovadoEm:"2026-12-28T02:59:59Z"},
    {...p,aprovadoEm:"2026-12-28T03:00:00Z"},
    {...p,origem:"legado",aprovadoEm:"2026-12-27T10:00:00Z"},
  ],resumo:{pendentes:1}};
  const r=criarResumoDiario(resultado,agora);
  assert.equal(r.dia,"2026-12-27"); assert.equal(r.aprovados,2);
  assert.equal(r.valorAprovadoCentavos,2468); assert.equal(r.possiveisLegadosAprovados,1);
  const {privateKey,publicKey}=generateKeyPairSync("ed25519");
  const a=assinarResumo(r,privateKey.export({type:"pkcs8",format:"der"}).toString("base64"));
  assert.ok(verify(null,Buffer.from(a.payload),publicKey,Buffer.from(a.assinatura,"base64url")));
  assert.ok(!verify(null,Buffer.from(a.payload+"A"),publicKey,Buffer.from(a.assinatura,"base64url")));
});
test("cron rejeita chamada sem segredo antes de acessar API",async()=>{
  const fn=criarCron({env:{CRON_SECRET:"secreto"},fetcher:()=>{throw Error("não deveria consultar")}});
  const res={setHeader(){},status(n){this.code=n;return this},json(v){return v}};
  await fn({method:"GET",headers:{}},res);assert.equal(res.code,401);
});

test("cron autorizado grava apenas agregado assinado",async()=>{
  const {privateKey,publicKey}=generateKeyPairSync("ed25519");
  const env={CRON_SECRET:"secreto",MP_ACCESS_TOKEN:"token-ficticio",VITE_API_URL_LOGS:"https://logs.example.com",PRESENTES_RELATORIO_SIGNING_KEY:privateKey.export({type:"pkcs8",format:"der"}).toString("base64")};
  let chamada=0;
  const fetcher=async(url,opts)=>{
    chamada++;
    if(chamada===1){
      assert.equal(url.hostname,"api.mercadopago.com");
      assert.equal(opts.headers.Authorization,"Bearer token-ficticio");
      return {ok:true,json:async()=>({paging:{total:0},results:[]})};
    }
    assert.equal(url.hostname,"logs.example.com");
    assert.equal(opts.body.get("acao"),"PRESENTES_RELATORIO_DIARIO");
    const a=JSON.parse(opts.body.get("detalhes"));
    assert.ok(verify(null,Buffer.from(a.payload),publicKey,Buffer.from(a.assinatura,"base64url")));
    const r=JSON.parse(Buffer.from(a.payload,"base64url"));
    assert.equal(r.aprovados,0);assert.equal(r.dia,"2026-12-27");
    assert.ok(!JSON.stringify(r).includes("token-ficticio"));
    return {ok:true};
  };
  const fn=criarCron({env,fetcher,agora:()=>agora});
  const res={setHeader(){},status(n){this.code=n;return this},json(v){return v}};
  await fn({method:"GET",headers:{authorization:"Bearer secreto"}},res);
  assert.equal(res.code,200);assert.equal(chamada,2);
});
