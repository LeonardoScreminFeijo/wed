import test from "node:test";
import assert from "node:assert/strict";

function navegador(hostname, pathname = "/") {
  const origem = "https://" + hostname;
  globalThis.window = { location: { hostname, pathname, origin: origem } };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { doNotTrack: "1" } });
  const scripts = [];
  globalThis.document = {
    querySelector: () => null,
    head: { querySelector: () => scripts[0], appendChild: (script) => scripts.push(script) },
    createElement: () => ({ dataset: {} }),
  };
  return scripts;
}

test("registra a primeira visita e mudanças de rota sem duplicar", async () => {
  const scripts = navegador("www.caroleleo.com.br", "/index.html");
  const { iniciarAnalytics, registrarVisualizacao } = await import("../src/js/analytics.js?publico");
  iniciarAnalytics();
  iniciarAnalytics();
  registrarVisualizacao();
  registrarVisualizacao();
  window.location.pathname = "/rsvp.html";
  registrarVisualizacao();
  window.location.pathname = "/rsvp";
  registrarVisualizacao();
  window.location.pathname = "/";
  registrarVisualizacao();
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, "/_vercel/insights/script.js");
  assert.equal(scripts[0].dataset.disableAutoTrack, "1");
  const args = window.vaq.map((entrada) => Array.from(entrada));
  assert.deepEqual(args.filter(([tipo]) => tipo === "pageview").map(([, dados]) => dados.path), ["/", "/rsvp", "/"]);
  const antesDeEnviar = args.find(([tipo]) => tipo === "beforeSend")[1];
  assert.equal(antesDeEnviar({url: "https://www.caroleleo.com.br/rsvp.html?teste=1#form"}).url, "https://www.caroleleo.com.br/rsvp");
  assert.equal(antesDeEnviar({url: "https://www.caroleleo.com.br/admin"}), null);
  window.location.pathname = "/admin";
  registrarVisualizacao();
  assert.equal(window.vaq.length, args.length);
});

test("não registra localhost nem previews", async () => {
  for (const host of ["localhost", "wed-preview.vercel.app"]) {
    const scripts = navegador(host);
    const { iniciarAnalytics, registrarVisualizacao } = await import("../src/js/analytics.js?" + host);
    iniciarAnalytics();
    registrarVisualizacao();
    assert.equal(scripts.length, 0);
    assert.equal(window.vaq, undefined);
  }
});
