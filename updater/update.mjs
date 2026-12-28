#!/usr/bin/env node
// update.mjs — dzienna aktualizacja notowań „Panelu Inwestora”.
// Node 20+, bez zależności. Uruchomienie z korzenia repozytorium:  node updater/update.mjs
// Zmienne środowiskowe (opcjonalne, do testów):
//   PANEL_FAIL_SYMBOLS="GC=F,NVDA"  — symulacja awarii podanych symboli lub całych dostawców (np. "yahoo,nasdaq")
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
const TIMEOUT_MS = 15000;
const FAIL = new Set((process.env.PANEL_FAIL_SYMBOLS || '').split(',').map((s) => s.trim()).filter(Boolean));
const DRY = process.env.PANEL_DRY_RUN === '1';
const t0 = Date.now();

// ---------- sieć ----------
async function getJSON(url, headers = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow' });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${new URL(url).host}`);
  return r.json();
}

// ---------- łańcuch dostawców notowań ----------
// 1) Yahoo spark (wsadowo, do 20 symboli na zapytanie — 3 zapytania zamiast ~60; najmniej podatne na 429)
// 2) Yahoo chart v8 pojedynczo, po kolei, z odstępem i ciasteczkiem/crumbem
// 3) zapasowe źródła z feeds.json → alt: Nasdaq (USA), justETF (UCITS w EUR/GBp), CoinGecko (krypto, 365 dni)
// Wszędzie używane jest zamknięcie bez korekty (spark nie podaje adjclose) — spójnie niezależnie od dostawcy.
const KEEP_DAYS = 730 + 45; // 2 lata + zapas na pełne momentum 12 mies. w teście wstecznym
const PERIOD2 = Math.floor(Date.now() / 1000);
const PERIOD1 = PERIOD2 - KEEP_DAYS * 86400;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GAP_MS = Number(process.env.PANEL_GAP_MS || 1200); // odstęp między zapytaniami do jednego serwisu

function normalize(parsed) { // przytnij do okna i ujednolić: a = c (bez korekty o dywidendy)
  const cut = new Date((PERIOD1) * 1000).toISOString().slice(0, 10);
  const series = parsed.series.filter((p) => p.d >= cut).map((p) => ({ d: p.d, c: p.c, a: p.c }));
  if (!series.length) throw new Error('pusta seria po przycięciu');
  return { ...parsed, series };
}

async function yahooSpark(symbols) { // -> Map(symbol -> parsed)
  const out = new Map();
  for (let i = 0; i < symbols.length; i += 20) {
    const batch = symbols.slice(i, i + 20).filter((s) => !FAIL.has(s) && !FAIL.has('yahoo'));
    if (!batch.length) continue;
    try {
      const j = await L.withRetry(async (k) => {
        const host = k % 2 === 0 ? 'query1' : 'query2';
        return getJSON(`https://${host}.finance.yahoo.com/v7/finance/spark?symbols=${batch.map(encodeURIComponent).join(',')}&range=5y&interval=1d`);
      }, { baseMs: 2500, tries: 2 });
      for (const r of j?.spark?.result || []) {
        try { out.set(r.symbol, normalize(L.parseYahooChart({ chart: { result: r.response } }))); } catch { /* pojedynczy symbol bez danych */ }
      }
    } catch (e) {
      console.log(`  [spark] partia ${i / 20 + 1} nieudana: ${e.message}`);
      // 429 = blokada adresu IP runnera; kolejne partie i tak by jej nie ominęły
      if (/429/.test(e.message)) { console.log('  [spark] limit 429 — pomijam pozostałe partie Yahoo'); break; }
    }
    await sleep(GAP_MS);
  }
  return out;
}

let crumb = null, cookie = '';
async function yahooSession() { // ciasteczko + crumb (bywa wymagane z adresów chmurowych)
  try {
    const r = await fetch('https://fc.yahoo.com/', { headers: { 'User-Agent': UA }, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    cookie = (r.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
    const c = await fetch('https://query2.finance.yahoo.com/v1/test/getcrumb', { headers: { 'User-Agent': UA, Cookie: cookie }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (c.ok) crumb = (await c.text()).trim();
  } catch { /* bez crumba też próbujemy */ }
}
async function yahooChart(symbol) {
  if (FAIL.has(symbol) || FAIL.has('yahoo')) throw new Error('symulowana awaria');
  return L.withRetry(async (k) => {
    const host = k % 2 === 0 ? 'query2' : 'query1';
    const q = crumb ? '&crumb=' + encodeURIComponent(crumb) : '';
    return normalize(L.parseYahooChart(await getJSON(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d${q}`, cookie ? { Cookie: cookie } : {})));
  }, { baseMs: 3000 });
}

async function nasdaq(alt) {
  const from = new Date(PERIOD1 * 1000).toISOString().slice(0, 10), to = new Date().toISOString().slice(0, 10);
  const j = await L.withRetry(() => getJSON(`https://api.nasdaq.com/api/quote/${encodeURIComponent(alt.symbol)}/historical?assetclass=${alt.assetclass || 'stocks'}&fromdate=${from}&todate=${to}&limit=9999`,
    { Accept: 'application/json, text/plain, */*', Origin: 'https://www.nasdaq.com', Referer: 'https://www.nasdaq.com/' }), { tries: 2 });
  return { currency: 'USD', series: L.parseNasdaqRows(j?.data?.tradesTable?.rows) };
}
async function justetf(alt) {
  const cur = alt.currency === 'GBp' ? 'GBP' : alt.currency;
  const from = new Date(PERIOD1 * 1000).toISOString().slice(0, 10), to = new Date().toISOString().slice(0, 10);
  const j = await L.withRetry(() => getJSON(`https://www.justetf.com/api/etfs/${alt.isin}/performance-chart?locale=en&currency=${cur}&valuesType=MARKET_VALUE&reduceData=false&includeDividends=false&features=DIVIDENDS&dateFrom=${from}&dateTo=${to}`));
  return { currency: alt.currency, series: L.parseJustEtf(j?.series, alt.currency === 'GBp' ? 100 : 1) };
}
async function coingeckoChart(alt) { // darmowe API: maks. 365 dni
  const j = await L.withRetry(() => getJSON(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(alt.id)}/market_chart?vs_currency=usd&days=365&interval=daily`), { baseMs: 4000 });
  return { currency: 'USD', series: L.parseCoinGecko(j?.prices) };
}
async function getText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'pl-PL,pl;q=0.9' }, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow' });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${new URL(url).host}`);
  return r.text();
}
// CNBC: ok. 2 lata świec dziennych (charts/1Y.json) + bieżący kurs (restQuote) — historia bywa opóźniona o 1–2 sesje
async function cnbc(alt) {
  const j = await L.withRetry(() => getJSON(`https://ts-api.cnbc.com/harmony/app/charts/1Y.json?symbol=${encodeURIComponent(alt.symbol)}`), { tries: 2 });
  const series = L.parseCnbcBars(j?.barData?.priceBars);
  try {
    await sleep(400);
    const q = await getJSON(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${encodeURIComponent(alt.symbol)}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`);
    const fq = q?.FormattedQuoteResult?.FormattedQuote?.[0];
    const v = L.num(fq?.last), d = String(fq?.last_time || '').slice(0, 10);
    if (Number.isFinite(v) && v > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d)) L.putLast(series, { d, c: v, a: v });
  } catch { /* sama historia wystarczy */ }
  return { currency: alt.currency || null, series };
}
// BiznesRadar (GPW): pierwsza strona notowań historycznych (ok. 50 sesji) + bieżący kurs z profilu
async function biznesradar(alt) {
  const series = L.parseBiznesRadarTable(await getText(`https://www.biznesradar.pl/notowania-historyczne/${encodeURIComponent(alt.symbol)}`));
  try {
    await sleep(GAP_MS);
    const q = L.parseBiznesRadarQuote(await getText(`https://www.biznesradar.pl/notowania/${encodeURIComponent(alt.symbol)}`));
    L.putLast(series, { d: q.d, c: q.c, a: q.c });
  } catch { /* sama tabela wystarczy */ }
  return { currency: 'PLN', series };
}
// Kraken: publiczne świece dzienne (ok. 720 dni) dla par krypto/USD
async function kraken(alt) {
  const j = await L.withRetry(() => getJSON(`https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(alt.pair)}&interval=1440`), { tries: 2 });
  return { currency: 'USD', series: L.parseKraken(j) };
}
const ALT = { nasdaq, justetf, coingecko: coingeckoChart, cnbc, biznesradar, kraken };
// bezpiecznik: dostawca, który zawiódł 2 razy z rzędu, jest pomijany do końca przebiegu
const strikes = new Map();
const tripped = (p) => (strikes.get(p) || 0) >= 2;
const ALT_LABEL = { nasdaq: 'Nasdaq.com', justetf: 'justETF', coingecko: 'CoinGecko', cnbc: 'CNBC', biznesradar: 'BiznesRadar', kraken: 'Kraken' };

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

// magazyn historii: pozwala źródłom zapasowym (które dają tylko ostatnie tygodnie) dopisywać nowe dni do pełnej historii
const OUT_HIST = path.join(ROOT, 'data', 'history.json');
const hist = readJSON(OUT_HIST, { schema: 1, series: {} });
const KEEP_FROM = new Date(PERIOD1 * 1000).toISOString().slice(0, 10);

// etap 1: Yahoo spark dla wszystkich symboli naraz (partiami po 20)
const ySyms = [...new Set(active.filter((k) => FEEDS[k].provider === 'yahoo').map((k) => FEEDS[k].symbol))];
const got = await yahooSpark(ySyms);
const viaSpark = got.size;
// etap 2: brakujące symbole — Yahoo chart v8 po kolei (pomijany, gdy spark całkiem zablokowany: ten sam limit IP)
const missing = ySyms.filter((s) => !got.has(s));
const errs = new Map();
let chartOk = 0;
if (missing.length && viaSpark > 0) {
  await yahooSession();
  let streak = 0; // bezpiecznik: po 3 kolejnych awariach (np. 429) nie męczymy dalej Yahoo
  for (const s of missing) {
    if (streak >= 3) { errs.set(s, 'pominięty (Yahoo chart: 3 awarie z rzędu)'); continue; }
    try { got.set(s, await yahooChart(s)); streak = 0; chartOk++; } catch (e) { errs.set(s, e.message); if (!FAIL.has(s)) streak++; }
    await sleep(GAP_MS);
  }
} else if (missing.length) for (const s of missing) errs.set(s, FAIL.has(s) || FAIL.has('yahoo') ? 'symulowana awaria' : 'Yahoo zablokowane (spark: 429/błąd dla wszystkich partii)');

// etap 3: dla każdego symbolu — Yahoo albo pierwszy działający dostawca zapasowy; wynik scalony z magazynem historii
const symRes = new Map(); // symbol -> {series, src, note}
const provCount = {};
for (const sym of ySyms) {
  const key0 = active.find((k) => FEEDS[k].symbol === sym);
  const f = FEEDS[key0];
  const stored = L.unpackHistory(hist.series[sym]);
  let note = '';
  if (got.has(sym)) {
    try {
      const m = L.mergeHistory(stored, got.get(sym).series, { primary: true, keepFrom: KEEP_FROM, maxDiffPct: 10 });
      symRes.set(sym, { series: m.series, src: (missing.includes(sym) ? 'Yahoo Finance (chart) ' : 'Yahoo Finance ') + sym, currency: got.get(sym).currency });
      provCount.yahoo = (provCount.yahoo || 0) + 1;
      continue;
    } catch (e) { note = 'Yahoo: ' + e.message; }
  } else note = 'Yahoo: ' + (errs.get(sym) || 'brak w odpowiedzi');
  for (const alt of f.alt || []) {
    try {
      if (tripped(alt.provider)) throw new Error('pominięty (bezpiecznik po 2 awariach)');
      let p;
      try {
        if (FAIL.has(alt.provider)) throw new Error('symulowana awaria');
        p = await ALT[alt.provider](alt);
        strikes.set(alt.provider, 0);
      } catch (e) { strikes.set(alt.provider, (strikes.get(alt.provider) || 0) + 1); throw e; }
      const m = L.mergeHistory(stored, p.series, { primary: false, keepFrom: KEEP_FROM });
      symRes.set(sym, { series: m.series, src: `${ALT_LABEL[alt.provider]} ${alt.symbol || alt.pair || alt.isin || alt.id}`, src_check: stored.length ? `zgodność z zapisaną historią: ${m.overlap} wspólnych dni, mediana różnicy ${m.med_diff_pct ?? '—'}%, nowych dni ${m.added}` : null, note, currency: f.currency });
      provCount[alt.provider] = (provCount[alt.provider] || 0) + 1;
      break;
    } catch (e) { note += `; ${alt.provider}: ${e.message}`; }
    finally { if (!tripped(alt.provider)) await sleep(alt.provider === 'coingecko' ? 6000 : GAP_MS); }
  }
  if (!symRes.has(sym)) symRes.set(sym, { series: null, note });
}

for (const key of active) {
  const f = FEEDS[key];
  const r = symRes.get(f.symbol);
  if (r?.series?.length) {
    const b = L.buildItem(f, { series: r.series, currency: r.currency }, r.src);
    if (r.src_check) b.item.src_check = r.src_check;
    results[key] = { ...b, fresh: true, note: r.note };
    continue;
  }
  let note = r?.note || 'brak źródła';
  // ostatnia deska: sama cena z CoinGecko (krypto), reszta wskaźników z poprzedniego przebiegu
  if (f.fallback?.provider === 'coingecko') {
    try {
      const cg = await coingeckoPrice(f.fallback.id);
      const old = prevItem(key);
      const item = old ? { ...old } : { currency: f.currency, perf: null, monthly: [], daily: [], quant: null, backtest: null, kind: 'price', perf_unit: '%' };
      Object.assign(item, { price: L.rp(cg.v), date: cg.d, src: 'CoinGecko ' + f.fallback.id + ' (tylko cena; wskaźniki z poprzedniego przebiegu)', stale: false, partial: true });
      results[key] = { item, bt: null, fresh: true, note };
      continue;
    } catch (e2) { note += '; CoinGecko cena: ' + e2.message; }
  }
  failed.push(key);
  const old = prevItem(key);
  results[key] = old ? { item: { ...old, stale: true }, bt: null, fresh: false, note } : { item: null, bt: null, fresh: false, note };
}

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
console.log(`Źródła (symbole): Yahoo spark ${viaSpark}/${ySyms.length}, Yahoo chart ${chartOk}/${missing.length}; wg dostawcy: ${JSON.stringify(provCount)}`);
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
// magazyn historii — tylko serie pobrane w tym przebiegu (pozostałe zostają bez zmian)
for (const [sym, r] of symRes) if (r.series?.length) hist.series[sym] = L.packHistory(r.series);
hist.updated = live.generated_at;
writeAtomic(OUT_HIST, JSON.stringify(hist) + '\n');
const track = L.upsertTrack(readJSON(OUT_TRACK, []), day, trackItems, 400);
writeAtomic(OUT_TRACK, JSON.stringify(track) + '\n');
console.log(`Zapisano: data/live.js, data/live.json, data/history.json, data/track.json (wpis ${day}, dni w dzienniku: ${track.length}).`);
process.exit(0);
