import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { criarMedidor } from "../src/js/engajamento.js";
import { validarSnapshot, criarHandler } from "../api/engajamento.js";

const id = "12345678-1234-4234-8234-123456789abc";
const data = new Date("2026-12-30T13:00:00Z");
const base = { versao: 1, dia: "2026-12-30", visita: id, rota: "/gifts", segundos: 25,
  secoes: ["presentes"], cliques: { robo_aspirador: 2 }, seq: 1 };
test("API aceita apenas schema fechado e itens do catálogo, sem dados pessoais", () => {
  const v = validarSnapshot({ ...base, email: "private@example.test", ip: "192.0.2.1" }, data);
  assert.equal(v.cliques[0].quantidade, 2);
  assert.equal(v.tipo, "engajamento");
  assert.ok(!JSON.stringify(v).includes("private@example.test"));
  assert.ok(!JSON.stringify(v).includes("192.0.2.1"));
  for (const alteracao of [
    { rota: "/admin" }, { rota: "/" }, { dia: "2026-12-29" }, { segundos: 1801 },
    { secoes: ["senha"] }, { cliques: { presente_teste: 1 } }, { cliques: { unknown: 1 } },
    { visita: "nome" }, { seq: 0 }, { cliques: { robo_aspirador: -1 } },
  ]) assert.equal(validarSnapshot({ ...base, ...alteracao }, data), null);
});
test("handler assina evento; bloqueia origem, DNT/GPC e formato incorreto", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const env = { PRESENTES_RELATORIO_SIGNING_KEY: privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"),
    VITE_API_URL_LOGS: "https://logs.example.test" };
  let chamadas = 0;
  const fn = criarHandler({ env, agora: () => data, fetcher: async (_url, opts) => {
    chamadas++; assert.equal(opts.body.get("acao"), "ENGAJAMENTO_V1");
    const a = JSON.parse(opts.body.get("detalhes"));
    assert.ok(verify(null, Buffer.from(a.payload), publicKey, Buffer.from(a.assinatura, "base64url")));
    assert.equal(JSON.parse(Buffer.from(a.payload, "base64url")).segundos, 25);
    return { ok: true };
  } });
  const headers = { origin: "https://www.caroleleo.com.br", "content-type": "application/json" };
  for (const [h, code] of [[{...headers, origin:"https://evil.test"},403], [{...headers,dnt:"1"},204],
    [{...headers,"sec-gpc":"1"},204], [{...headers,"content-type":"text/plain"},415], [headers,204]]) {
    const res = { setHeader(){}, status(n){this.code=n;return this}, end(){} };
    await fn({ method:"POST",headers:h,body:base },res); assert.equal(res.code,code);
  }
  assert.equal(chamadas,1);
});
test("medidor coleta apenas área visível, cliques reais, sem duplicar snapshot nem contar aba oculta", () => {
  let t=0, desativado=false, tick;
  const eventos={}, janela={}, enviados=[];
  const el={getClientRects:()=>[{}],getBoundingClientRect:()=>({top:0,bottom:200,height:200,width:200,left:0,right:200})};
  const doc={visibilityState:"visible",querySelectorAll:s=>s===".section-title"?[el]:[],
    addEventListener:(e,cb)=>eventos[e]=cb};
  const win={innerHeight:800,innerWidth:500,setInterval:cb=>{tick=cb;return 1},
    addEventListener:(e,cb)=>janela[e]=cb};
  const medidor=criarMedidor({doc,win,optout:()=>desativado,agora:()=>data,relogio:()=>t,uuid:()=>id,
    enviar:d=>{enviados.push(d);return Promise.resolve({ok:true})}});
  medidor.pagina("/gifts"); t=1000;tick();
  const botao={dataset:{item:"robo_aspirador"},closest:()=>true};
  eventos.click({isTrusted:false,target:{closest:()=>botao}});
  eventos.click({isTrusted:true,target:{closest:()=>botao}});
  assert.equal(enviados.length,1);
  assert.equal(enviados[0].cliques.robo_aspirador,1);
  assert.equal(enviados[0].segundos,1);
  assert.deepEqual(enviados[0].secoes,["presentes"]);
  t=2000;doc.visibilityState="hidden";eventos.visibilitychange();
  t=9000;tick();janela.pagehide();
  assert.equal(enviados.length,2);
  assert.equal(enviados[1].segundos,2);
  desativado=true;medidor.limpar();medidor.flush();
  assert.equal(enviados.length,2);
});
