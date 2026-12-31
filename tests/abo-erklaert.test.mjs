// =============================================================================
// abo-erklaert.test.mjs — Preise und Knöpfe der Seite «Abo erklärt» (M80, 14.12.2026).
//
// Echte Vue-Instanz in jsdom (SFC mit @vue/compiler-sfc übersetzt), kein Netz.
// Die Seite trägt ihre Preise als Festtext. Darum prüft dieser Test sie gegen die LIVE-Datenbank:
//
//   LIVE gemessen 14.12.2026 (Supabase ztvqsxdudzdyqgeylujr, nur lesend):
//     plan_prices          basis/month aktiv 2900 Rappen · basis/year aktiv 31900 Rappen
//     credit_service_prices dokument_ohne_abo 6 · emily_10_fragen_ohne_abo 9
//     subscription_limits  basis: dokumente_limit 15 · emily_limit 30
//
// NICHT docs/claude/preise/preise-quelle.json: dort steht der Entwurf 42/462 (E65, noch nicht live).
// Wechselt der Preis live (Go zu A-040/M07), wird dieser Test absichtlich rot. Dann LIVE unten
// neu messen und zusammen mit dem Seitentext nachführen (Kunde sieht nie einen anderen Preis, als er zahlt).
//
// Aufruf: node --test tests/abo-erklaert.test.mjs   (node_modules als Symlink auf den Test-Cache)
// =============================================================================
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const LIVE = {
  gemessen: '2026-12-31', // Abo 47/517: Entscheid Richard, live nach Go
  aboMonatRappen: 4700,
  aboJahrRappen: 51700,
  dokumentOhneAbo: 6,
  emily10OhneAbo: 9,
  dokumenteLimitBasis: 15,
  emilyLimitBasis: 30,
};
const chf = (rappen) => rappen / 100;

const here = dirname(fileURLToPath(import.meta.url));
const tmp = join(here, '.tmp-abo-erklaert');

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://app.imploya.ch/abo-erklaert' });
const echtesWindow = dom.window;
globalThis.window = echtesWindow;
globalThis.document = echtesWindow.document;
for (const k of ['Node', 'Element', 'HTMLElement', 'SVGElement', 'Event', 'MouseEvent']) globalThis[k] = echtesWindow[k];
const { createApp, h, nextTick } = await import('vue');
const { parse, compileTemplate } = await import('@vue/compiler-sfc');

let KOMP;
before(async () => {
  mkdirSync(tmp, { recursive: true });
  const { descriptor } = parse(readFileSync(join(here, '..', 'src', 'wwElement.vue'), 'utf8'));
  const script = descriptor.script.content.replace('export default', 'const __comp =') + '\nexport { __comp };\n';
  const tpl = compileTemplate({ source: descriptor.template.content, id: 'abe', filename: 'wwElement.vue', compilerOptions: { mode: 'module' } });
  assert.deepEqual(tpl.errors, []);
  writeFileSync(join(tmp, 'script.mjs'), script);
  writeFileSync(join(tmp, 'render.mjs'), tpl.code);
  const { __comp } = await import(pathToFileURL(join(tmp, 'script.mjs')).href);
  const { render } = await import(pathToFileURL(join(tmp, 'render.mjs')).href);
  KOMP = { ...__comp, render };
});
after(() => rmSync(tmp, { recursive: true, force: true }));
afterEach(() => { document.body.innerHTML = ''; globalThis.window = echtesWindow; });

function montiere(content = {}) {
  const events = [];
  const el = document.createElement('div');
  document.body.appendChild(el);
  createApp({ render: () => h(KOMP, { content, uid: 't', onTriggerEvent: (e) => events.push(e) }) }).mount(el);
  return { el, events };
}
const text = (el) => el.textContent.replace(/\s+/g, ' ');

// ---------------------------------------------------------------------------
// Preise gegen die Live-Datenbank
// ---------------------------------------------------------------------------
test('Monatspreis im Tabellenkopf = aktiver Live-Preis basis/month', async () => {
  const { el } = montiere();
  await nextTick();
  assert.equal(el.querySelector('th.abe-col--abo .abe-price').textContent.trim(), `CHF ${chf(LIVE.aboMonatRappen)}/Mt.`);
});

test('Jahrespreis = aktiver Live-Preis basis/year, Ersparnis und Monate rechnen sich daraus', async () => {
  const { el } = montiere();
  await nextTick();
  const fein = el.querySelector('.abe-fine').textContent;
  const m = fein.match(/Im Jahresabo für CHF (\d+) sparst du CHF (\d+): 12 Monate nutzen, (\d+) bezahlen\./);
  assert.ok(m, `Satz zum Jahresabo nicht gefunden: ${fein}`);
  const [, jahr, gespart, mal] = m.map(Number);
  assert.equal(jahr, chf(LIVE.aboJahrRappen), 'Jahrespreis');
  assert.equal(12 * chf(LIVE.aboMonatRappen) - jahr, gespart, 'Ersparnis');
  assert.equal(mal * chf(LIVE.aboMonatRappen), jahr, `${mal} × Monatspreis muss den Jahrespreis ergeben`);
});

test('Einzelpreise ohne Abo: jede Stelle nennt CHF 6 pro Dokument und CHF 9 pro 10 Emily-Fragen (Live)', async () => {
  const { el } = montiere();
  await nextTick();
  const zeilen = [...el.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent.trim()));
  const zeile = (label) => zeilen.find((z) => z[0] === label);
  assert.equal(zeile('Dokumente pro Monat')[1], `CHF ${LIVE.dokumentOhneAbo}/Stück`);
  assert.equal(zeile('Emily-Fragen')[1], `CHF ${LIVE.emily10OhneAbo} / 10 Fragen`);
  for (const z of zeilen.filter((r) => r[1].startsWith('einzeln'))) assert.equal(z[1], `einzeln (CHF ${LIVE.dokumentOhneAbo}/Dok.)`, z[0]);
  const t = text(el.querySelector('.abe-save__text'));
  assert.match(t, new RegExp(`CHF ${LIVE.dokumentOhneAbo} pro Dokument`));
  assert.match(t, new RegExp(`CHF ${LIVE.emily10OhneAbo} pro 10 Emily-Fragen`));
});

test('Kontingente im Abo = subscription_limits basis (15 Dokumente, 30 Emily-Fragen)', async () => {
  const { el } = montiere();
  await nextTick();
  const zeilen = [...el.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent.trim()));
  assert.equal(zeilen.find((z) => z[0] === 'Dokumente pro Monat')[2], `${LIVE.dokumenteLimitBasis} inklusive`);
  assert.equal(zeilen.find((z) => z[0] === 'Emily-Fragen')[2], `${LIVE.emilyLimitBasis} pro Monat`);
  const t = text(el.querySelector('.abe-save__text'));
  assert.match(t, new RegExp(`Mit imploya sind ${LIVE.dokumenteLimitBasis} drin, dazu ${LIVE.emilyLimitBasis} Emily-Fragen pro Monat, für CHF ${chf(LIVE.aboMonatRappen)} im Monat`));
});

test('Rechenbeispiel stimmt: «Schon N Dokumente einzeln kosten CHF X» = N × Dokumentpreis', async () => {
  const { el } = montiere();
  await nextTick();
  const m = text(el.querySelector('.abe-save__text')).match(/Schon (\d+) Dokumente einzeln kosten CHF (\d+)/);
  assert.ok(m, 'Rechenbeispiel fehlt');
  assert.equal(Number(m[1]) * LIVE.dokumentOhneAbo, Number(m[2]));
});

test('keine fremden CHF-Beträge und keine Aktions-Sätze (Preis-Wächter A-040)', async () => {
  const { el } = montiere();
  await nextTick();
  const t = text(el);
  const erlaubt = new Set([chf(LIVE.aboMonatRappen), chf(LIVE.aboJahrRappen), LIVE.dokumentOhneAbo, LIVE.emily10OhneAbo, 8 * LIVE.dokumentOhneAbo]);
  const betraege = [...t.matchAll(/CHF\s*(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
  assert.ok(betraege.length >= 8, 'Seite nennt ihre Preise');
  for (const b of betraege) assert.ok(erlaubt.has(b), `CHF ${b} ist kein Live-Preis`);
  assert.doesNotMatch(t, /Aktionspreis|ab 2028|statt CHF|2 Monate (gratis|geschenkt)|CHF 290\b/);
});

test('Beratung steht als «zubuchbar», nie als «inklusive» (nicht im Abo)', async () => {
  const { el } = montiere();
  await nextTick();
  const z = [...el.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent.trim())).find((r) => r[0] === 'Experten-Beratung');
  assert.deepEqual(z, ['Experten-Beratung', 'zubuchbar', 'zubuchbar']);
  assert.match(el.querySelector('.abe-fine').textContent, /Beratung ist nicht im Abo inklusive/);
});

// ---------------------------------------------------------------------------
// Knöpfe
// ---------------------------------------------------------------------------
function mitStubWindow(fn) {
  const stub = { location: { href: 'https://app.imploya.ch/abo-erklaert' } };
  globalThis.window = stub;
  try { fn(); } finally { globalThis.window = echtesWindow; }
  return stub.location.href;
}

test('«Abo wählen»: Ereignis choose-plan und Weg auf /abo (Standard)', async () => {
  const { el, events } = montiere();
  await nextTick();
  const knopf = [...el.querySelectorAll('button')].find((b) => /Abo wählen/.test(b.textContent));
  const ziel = mitStubWindow(() => knopf.click());
  assert.equal(ziel, '/abo');
  assert.deepEqual(events, [{ name: 'choose-plan', event: {} }]);
});

test('«Abo wählen» folgt der Eigenschaft aboUrl', async () => {
  const { el } = montiere({ aboUrl: '/abo-auswahl?von=erklaert' });
  await nextTick();
  const knopf = [...el.querySelectorAll('button')].find((b) => /Abo wählen/.test(b.textContent));
  assert.equal(mitStubWindow(() => knopf.click()), '/abo-auswahl?von=erklaert');
});

test('«Zurück» erscheint nur mit backUrl; Klick meldet back und führt dorthin', async () => {
  const ohne = montiere();
  await nextTick();
  assert.equal([...ohne.el.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Zurück'), false);
  const mit = montiere({ backUrl: '/dashboard' });
  await nextTick();
  const zurueck = [...mit.el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Zurück');
  assert.ok(zurueck);
  assert.equal(mitStubWindow(() => zurueck.click()), '/dashboard');
  assert.deepEqual(mit.events, [{ name: 'back', event: {} }]);
});

test('genau eine Hauptaktion auf der Seite (Stil A)', async () => {
  const { el } = montiere({ backUrl: '/x' });
  await nextTick();
  assert.equal(el.querySelectorAll('.abe-fw').length, 1);
});

// FUND (M80, niedrig): aboUrl/backUrl gehen ungeprüft in window.location.href. Gutschein-einloesen
// lässt seit A1-08-004 nur «/…» oder https gleicher Herkunft zu. Hier könnte ein falsch gebundener
// Wert (z.B. «javascript:…» oder eine fremde Seite) die Kundin wegschicken. Nur im Editor setzbar.
test('aboUrl «javascript:…» oder fremde Seite wird nicht angesprungen',
  { todo: 'Fund M80: src/wwElement.vue:151-152 und :163/:168 ohne Link-Prüfung (vgl. sichererLink in gutschein-einloesen)' }, async () => {
    for (const boes of ['javascript:alert(1)', 'https://boese.example/abo']) {
      document.body.innerHTML = '';
      const { el } = montiere({ aboUrl: boes });
      await nextTick();
      const knopf = [...el.querySelectorAll('button')].find((b) => /Abo wählen/.test(b.textContent));
      const ziel = mitStubWindow(() => knopf.click());
      assert.ok(ziel === '/abo' || ziel === 'https://app.imploya.ch/abo-erklaert', `${boes} -> ${ziel}`);
    }
  });
