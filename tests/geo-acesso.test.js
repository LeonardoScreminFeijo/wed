import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,verify} from "node:crypto";
import {extrairGeo} from "../api/_lib/geo-acesso.js";
import {criarHandler} from "../api/geo-acesso.js";
const h={"x-vercel-ip-country":"BR","x-vercel-ip-country-region":"PR","x-vercel-ip-city":"S%C3%A3o%20Jos%C3%A9%20dos%20Pinhais","x-vercel-forwarded-for":"192.0.2.10",origin:"https://www.caroleleo.com.br"};
const hora=new Date("2026-12-30T02:59:59Z");
test("extrai localização aproximada, não grava IP e muda pseudônimo no dia de Brasília",()=>{
  const a=extrairGeo(h,"secret",hora), b=extrairGeo(h,"secret",new Date("2026-12-30T03:00:00Z"));
  assert.equal(a.cidade,"São José dos Pinhais");assert.equal(a.estado,"PR");assert.equal(a.pais,"BR");
  assert.equal(a.dia,"2026-12-29");assert.equal(b.dia,"2026-12-30");
  assert.equal(a.rede,extrairGeo(h,"secret",hora).rede);assert.notEqual(a.rede,b.rede);
  assert.ok(!JSON.stringify(a).includes("192.0.2.10"));
  assert.equal(extrairGeo({...h,"x-vercel-ip-city":"<script>"}, "s", hora).cidade,null);
  assert.equal(extrairGeo({}, "s", hora).rede,null);
});
test("só envia evento assinado, não guarda IP e respeita preferências e origem",async()=>{
  const {privateKey,publicKey}=generateKeyPairSync("ed25519");
  const env={CRON_SECRET:"secret",PRESENTES_RELATORIO_SIGNING_KEY:privateKey.export({type:"pkcs8",format:"der"}).toString("base64"),VITE_API_URL_LOGS:"https://logs.example.test"};
  let chamadas=0;
  const fn=criarHandler({env,agora:()=>hora,fetcher:async(url,opts)=>{
    chamadas++;assert.equal(opts.body.get("acao"),"ACESSO_GEO_V1");const a=JSON.parse(opts.body.get("detalhes"));
    assert.ok(verify(null,Buffer.from(a.payload),publicKey,Buffer.from(a.assinatura,"base64url")));
    const d=JSON.parse(Buffer.from(a.payload,"base64url"));assert.equal(d.tipo,"acesso_geo");assert.equal(d.pais,"BR");assert.ok(!JSON.stringify(d).includes("192.0.2.10"));return {ok:true};
  }});
  const res=()=>({setHeader(){},status(n){this.code=n;return this},end(){}});
  for(const [headers,code] of [[{...h,origin:"https://outro.test"},403],[{...h,dnt:"1"},204],[{...h,"sec-gpc":"1"},204],[h,204]]){const r=res();await fn({method:"POST",headers},r);assert.equal(r.code,code)}
  assert.equal(chamadas,1);
});
