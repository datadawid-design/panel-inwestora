#!/usr/bin/env node
// update.mjs — dzienna aktualizacja notowań „Panelu Inwestora”.
// Node 20+, bez zależności. Uruchomienie z korzenia repozytorium:  node updater/update.mjs
// Zmienne środowiskowe (opcjonalne, do testów):
//   PANEL_FAIL_SYMBOLS="GC=F,NVDA"  — symulacja awarii podanych symboli
//   PANEL_DRY_RUN=1                 — policz wszystko, ale nie zapisuj plików
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT_JS = path.join(ROOT, 'data', 'live.js');
const OUT_JSON = path.join(ROOT, 'data', 'live.json');
const OUT_TRACK = path.join(ROOT, 'data', 'track.json');
const FEEDS = JSON.parse(fs.readFileSync(path.join(HERE, 'feeds.json'), 'utf8'));

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const TIMEOUT_MS = 20000;
const CONCURRENCY = 4;
const FAIL = new Set((process.env.PANEL_FAIL_SYMBOLS || '').split(',').map((s) => s.trim()).filter(Boolean));
const DRY = process.env.PANEL_DRY_RUN === '1';
const t0 = Date.now();

// ---------- sieć ----------
async function getJSON(url, headers = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow' });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${new URL(url).host}`);
  return r.json();
}

// 2 lata + zapas 45 dni (żeby test wsteczny sprzed 12 mies. miał pełne 12 mies. momentum)
const PERIOD2 = Math.floor(Date.now() / 1000);
const PERIOD1 = PERIOD2 - (730 + 45) * 86400;
const yahooCache = new Map();
function yahoo(symbol) {
  if (!yahooCache.has(symbol)) {
    yahooCache.set(symbol, L.withRetry(async (k) => {
      if (FAIL.has(symbol)) throw new Error('symulowana awaria');
      const host = k % 2 === 0 ? 'query1' : 'query2'; // zamiennie query1/query2
      const url = `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${PERIOD1}&period2=${PERIOD2}&interval=1d&includeAdjustedClose=true`;
      return L.parseYahooChart(await getJSON(url));
    }));
  }
  return yahooCache.get(symbol);
}

async function coingeckoPrice(id) {
  return L.withRetry(async () => {
    const j = await getJSON(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(id)}&vs_currencies=usd&include_last_updated_at=true`);
    const v = j?.[id]?.usd;
    if (v == null) throw new Error('CoinGecko: brak ceny');
    return { v, d: new Date((j[id].last_updated_at || PERIOD2) * 1000).toISOString().slice(0, 10) };
  });
}

async function fxRate(code) { // NBP tabela A, zapas: Frankfurter (EBC)
  try {
    return await L.withRetry(async () => {
      const j = await getJSON(`https://api.nbp.pl/api/exchangerates/rates/a/${code.toLowerCase()}/last/1/?format=json`);
      const r = j.rates[0];
      return { v: r.mid, d: r.effectiveDate, src: 'NBP, tabela A ' + r.no };
    });
  } catch (e) {
    return await L.withRetry(async (k) => {
      const host = k % 2 === 0 ? 'https://api.frankfurter.dev/v1' : 'https://api.frankfurter.app';
      const j = await getJSON(`${host}/latest?from=${code}&to=PLN`);
      return { v: j.rates.PLN, d: j.date, src: 'Frankfurter (kurs referencyjny EBC)' };
    });
  }
}

async function nbpGold() {
  return L.withRetry(async () => {
    const j = await getJSON('https://api.nbp.pl/api/cenyzlota/last/1/?format=json');
    return { v: j[0].cena, d: j[0].data, src: 'NBP, cena 1 g złota (próba 1000)' };
  });
}

async function fearGreed() {
  return L.withRetry(async () => {
    const j = await getJSON('https://api.alternative.me/fng/?limit=1');
    const x = j.data[0];
    return { v: Number(x.value), label: x.value_classification, d: new Date(Number(x.timestamp) * 1000).toISOString().slice(0, 10), src: 'Alternative.me Crypto Fear & Greed Index' };
  });
}

// ---------- poprzedni stan ----------
function readJSON(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}
const prev = readJSON(OUT_JSON, null);
const prevItem = (key) => {
  if (!prev) return null;
  if (key.startsWith('watch:')) return prev.watch?.[key.slice(6)] || null;
  return prev.items?.[key] || null;
};

// ---------- przebieg główny ----------
const keys = Object.keys(FEEDS);
const active = keys.filter((k) => FEEDS[k].provider !== 'none');
const results = {}; // klucz -> {item, bt, fresh}
const failed = [];

await L.mapLimit(active, CONCURRENCY, async (key) => {
  const f = FEEDS[key];
  try {
    if (f.provider !== 'yahoo') throw new Error('nieobsługiwany dostawca ' + f.provider);
    const parsed = await yahoo(f.symbol);
    results[key] = { ...L.buildItem(f, parsed, 'Yahoo Finance ' + f.symbol), fresh: true };
  } catch (e) {
    // zapas: CoinGecko (tylko ostatnia cena) dla kryptowalut
    if (f.fallback?.provider === 'coingecko') {
      try {
        const cg = await coingeckoPrice(f.fallback.id);
        const old = prevItem(key);
        const item = old ? { ...old } : { currency: f.currency, perf: null, monthly: [], daily: [], quant: null, backtest: null, kind: 'price', perf_unit: '%' };
        Object.assign(item, { price: L.rp(cg.v), date: cg.d, src: 'CoinGecko ' + f.fallback.id + ' (tylko cena; wskaźniki z poprzedniego przebiegu)', stale: false, partial: true });
        results[key] = { item, bt: null, fresh: true, note: 'zapas CoinGecko: ' + e.message };
        return;
      } catch (e2) { e.message += '; zapas CoinGecko: ' + e2.message; /* dalej ścieżka „stale” */ }
    }
    failed.push(key);
    const old = prevItem(key);
    if (old) results[key] = { item: { ...old, stale: true }, bt: null, fresh: false, note: e.message };
    else results[key] = { item: null, bt: null, fresh: false, note: e.message };
  }
});

const okCount = Object.values(results).filter((r) => r.fresh).length;

// makro i kursy — awaria nie blokuje zapisu, zostaje poprzednia wartość z stale: true
async function keep(fn, old) {
  try { return await fn(); } catch (e) { return old ? { ...old, stale: true } : null; }
}
const [USDPLN, EURPLN, gold, fng] = await Promise.all([
  keep(() => fxRate('USD'), prev?.fx?.USDPLN),
  keep(() => fxRate('EUR'), prev?.fx?.EURPLN),
  keep(nbpGold, prev?.macro?.nbp_gold_pln_g),
  keep(fearGreed, prev?.macro?.fear_greed),
]);

// ---------- klasy ----------
const CLASSES = ['etf', 'stocks', 'bonds', 'metals', 'realestate', 'movables', 'crypto'];
const items = {}, watch = {}, noFeed = {};
for (const k of keys) {
  const f = FEEDS[k];
  if (f.provider === 'none') { noFeed[k] = f.note_pl; continue; }
  const r = results[k];
  if (!r?.item) continue;
  if (k.startsWith('watch:')) watch[k.slice(6)] = r.item; else items[k] = r.item;
}
const classes = {};
for (const c of CLASSES) {
  const entries = Object.keys(items).filter((k) => k.startsWith(c + ':')).map((k) => ({ item: items[k], bt: results[k].bt || L.accFromStored(items[k].backtest) }));
  classes[c] = L.classSummary(entries);
}

const live = {
  schema: 1,
  generated_at: new Date().toISOString(),
  ok: okCount,
  total: active.length,
  failed: failed.sort(),
  method_pl: L.METHOD_PL,
  fx: { USDPLN, EURPLN },
  macro: { fear_greed: fng, nbp_gold_pln_g: gold },
  items,
  classes,
  watch,
  no_feed: noFeed,
};

// ---------- podsumowanie ----------
const pad = (s, n) => String(s ?? '—').padEnd(n);
console.log(`Panel Inwestora — aktualizacja ${live.generated_at}`);
console.log(`Pozycje z notowaniami: ${okCount}/${active.length} świeże, ${failed.length} nieudane, ${keys.length - active.length} bez źródła dziennego`);
for (const k of active) {
  const r = results[k], it = r?.item;
  const st = r?.fresh ? (it.partial ? 'ZAPAS' : 'OK') : it ? 'STALE' : 'BRAK';
  console.log(`  ${pad(st, 6)}${pad(k, 28)}${pad(it?.price, 12)}${pad(it?.currency, 5)}${pad(it?.date, 12)}sygnał ${pad(it?.quant?.score, 6)}${pad(it?.quant?.label, 5)}${r?.note ? ' — ' + r.note : ''}`);
}
console.log('Klasy (mediana sygnału | kupuj/trzymaj/sprzedaj | test wsteczny: trafność kupna vs odsetek dni wzrostowych, trafność sprzedaży):');
for (const [c, s] of Object.entries(classes)) {
  const b = s.backtest;
  console.log(`  ${pad(c, 11)} ${pad(s.quant, 6)} | ${s.buy}/${s.hold}/${s.sell} | n=${b.n} kupno ${b.hit_buy ?? '—'}% (n=${b.n_buy}, śr. ${b.avg_fwd_buy ?? '—'}%) vs bazowo ${b.up_all ?? '—'}% (śr. ${b.avg_fwd_all ?? '—'}%); sprzedaż ${b.hit_sell ?? '—'}% (n=${b.n_sell}, śr. ${b.avg_fwd_sell ?? '—'}%)`);
}
console.log(`USD/PLN ${USDPLN?.v ?? '—'} (${USDPLN?.src ?? '—'}), EUR/PLN ${EURPLN?.v ?? '—'}, złoto NBP ${gold?.v ?? '—'} PLN/g, Fear&Greed ${fng?.v ?? '—'} ${fng?.label ?? ''}`);
console.log(`Czas: ${((Date.now() - t0) / 1000).toFixed(1)} s`);

// ---------- reguła 60% i zapis ----------
if (!L.shouldWrite(okCount, active.length)) {
  console.error(`BŁĄD: powiodło się tylko ${okCount}/${active.length} (< 60%) — pliki NIE zostały nadpisane.`);
  process.exit(2);
}
if (DRY) { console.log('PANEL_DRY_RUN=1 — bez zapisu.'); process.exit(0); }

function writeAtomic(p, text) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, p);
}
const json = JSON.stringify(live);
writeAtomic(OUT_JSON, json + '\n');
writeAtomic(OUT_JS, '// Wygenerowane automatycznie przez updater/update.mjs — nie edytuj ręcznie.\nwindow.PANEL_LIVE = ' + json + ';\n');

// dziennik do oceny trafności „na żywo” — jeden wpis na dzień (data w strefie Europe/Warsaw)
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date());
const trackItems = {};
for (const k of active) {
  const r = results[k];
  if (!r?.fresh || !r.item) continue; // tylko świeże notowania
  trackItems[k] = [r.item.price, r.item.quant?.score ?? null];
}
const track = L.upsertTrack(readJSON(OUT_TRACK, []), day, trackItems, 400);
writeAtomic(OUT_TRACK, JSON.stringify(track) + '\n');
console.log(`Zapisano: data/live.js, data/live.json, data/track.json (wpis ${day}, dni w dzienniku: ${track.length}).`);
process.exit(0);
