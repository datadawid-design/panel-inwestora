#!/usr/bin/env node
// weekly.mjs — cotygodniowa kontrola opinii i cenników „Panelu Inwestora”.
// Node 20+, bez zależności, bez modelu językowego i bez kluczy. Uruchomienie z korzenia repozytorium:
//   node updater/weekly.mjs            — wykona się, gdy od ostatniej kontroli minęło co najmniej 6 dni
//   node updater/weekly.mjs --force    — wykona się zawsze
// Co robi:
//   1) konsensus analityków: spółki z USA z Nasdaq, spółki z GPW z BiznesRadar (rekomendacje z 12 mies.),
//   2) cenniki: otwiera każdą stronę cennika i sprawdza, czy liczby ze stawki nadal na niej są,
//   3) opinie: sprawdza, czy adresy opinii nadal działają,
//   4) nowe publikacje z 7 dni (Google News RSS) — do przeczytania, NIE wliczane do barometru.
// Wynik: data/weekly.json i data/weekly.js (window.PANEL_WEEKLY). Gdy źródło nie odpowiada, zostaje poprzednia wartość.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as W from './weekly-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT_JSON = path.join(ROOT, 'data', 'weekly.json');
const OUT_JS = path.join(ROOT, 'data', 'weekly.js');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const TIMEOUT_MS = 25000;
const MIN_AGE_DAYS = 6;
const FORCE = process.argv.includes('--force') || process.env.PANEL_WEEKLY_FORCE === '1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date());

function readJSON(p, fb) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fb; } }
const prev = readJSON(OUT_JSON, null);
if (prev && !FORCE) {
  const age = (Date.now() - Date.parse(prev.generated_at)) / 86400000;
  if (age < MIN_AGE_DAYS) { console.log(`Kontrola tygodniowa: ostatnia ${prev.generated_at} (${age.toFixed(1)} dnia temu) — pomijam.`); process.exit(0); }
}

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data', 'bundle.js'), 'utf8'), ctx);
const D = ctx.window.PANEL_DATA;

async function get(url, { headers = {}, as = 'text' } = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'pl-PL,pl;q=0.9,en;q=0.8', ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow' });
  if (as === 'status') { try { await r.body?.cancel(); } catch {} return { http: r.status }; }
  const buf = Buffer.from(await r.arrayBuffer());
  return { http: r.status, ok: r.ok, type: r.headers.get('content-type') || '', buf };
}
async function pool(list, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } }));
}
let hasPdfToText = true;
function pdfText(buf) {
  if (!hasPdfToText) return null;
  const tmp = path.join(ROOT, '.weekly-tmp.pdf');
  try { fs.writeFileSync(tmp, buf); return execFileSync('pdftotext', ['-q', '-layout', tmp, '-'], { maxBuffer: 64 << 20 }).toString('utf8'); }
  catch (e) { if (e.code === 'ENOENT') hasPdfToText = false; return null; }
  finally { try { fs.unlinkSync(tmp); } catch {} }
}

/* ---------- 1) konsensus analityków ---------- */
const BR_SLUG = { 'CDR.WA': 'CD-PROJEKT', 'ALE.WA': 'ALE', 'PKN.WA': 'ORLEN', 'LPP.WA': 'LPP' };
const consensus = {}, consensusLog = [];
for (const it of D.classes.stocks.items) {
  const t = it.ticker; if (!t) continue;
  const old = prev?.consensus?.[t] || null;
  try {
    if (BR_SLUG[t]) {
      const url = `https://www.biznesradar.pl/rekomendacje-spolki/${BR_SLUG[t]}`;
      const r = await get(url);
      const rows = r.ok ? W.parseBiznesRadarRecs(r.buf.toString('utf8')) : null;
      if (!rows) throw new Error(`HTTP ${r.http} / brak tabeli`);
      const c = W.consensusFromRecs(rows, today);
      consensus[t] = { n_analysts: c.n_analysts, buy: c.buy, hold: c.hold, sell: c.sell, target_avg: c.target_avg, target_currency: 'PLN', url, checked: today,
        source: `BiznesRadar – ${c.n_analysts} rekomendacji z 12 mies.` + (c.used.length ? ': ' + c.used.slice(0, 4).map((x) => `${x.author.replace(/^.*\(([^)]+)\).*$/, '$1')} ${x.rating} (${x.date})`).join(', ') : '') + '; cele skorygowane o dywidendy; średnia policzona automatycznie',
        recent: c.used.filter((x) => x.date > D.as_of).map((x) => ({ broker: x.author.replace(/^.*\(([^)]+)\).*$/, '$1'), author: x.author, date: x.date, rating: x.rating, bucket: x.bucket, target: x.target })) };
    } else if (!/\./.test(t)) {
      const url = `https://api.nasdaq.com/api/analyst/${encodeURIComponent(t)}/targetprice`;
      const r = await get(url, { headers: { Accept: 'application/json, text/plain, */*', Origin: 'https://www.nasdaq.com', Referer: 'https://www.nasdaq.com/' } });
      const c = r.ok ? W.parseNasdaqTarget(JSON.parse(r.buf.toString('utf8'))) : null;
      if (!c) throw new Error(`HTTP ${r.http} / brak konsensusu`);
      consensus[t] = { ...c, target_currency: 'USD', url: `https://www.nasdaq.com/market-activity/stocks/${t.toLowerCase()}/analyst-research`, checked: today,
        source: `Nasdaq (konsensus analityków): ${c.n_analysts} ocen, cel średni ${c.target_avg ?? 'brak'} USD` + (c.target_low !== null ? `, zakres ${c.target_low}–${c.target_high}` : '') };
    } else continue;
    consensusLog.push(`${t}: ${consensus[t].buy}/${consensus[t].hold}/${consensus[t].sell}`);
  } catch (e) {
    if (old) consensus[t] = { ...old, stale: true };
    consensusLog.push(`${t}: BŁĄD ${e.message}${old ? ' (zostaje poprzedni)' : ''}`);
  }
  await sleep(900);
}

/* ---------- 2) cenniki ---------- */
const costRefs = []; // {key, venue, cls, url, value}
for (const [cls, v] of Object.entries(D.venues || {})) for (const x of v.venues || []) (x.costs || []).forEach((c, i) => {
  if (c.source_url) costRefs.push({ key: `${cls}:${x.id}:${i}`, cls, venue: x.name || x.id, url: c.source_url, value: c.value_pl || '', what: c.what_pl || '' });
});
const pages = {};
const urls = [...new Set(costRefs.map((c) => c.url))];
await pool(urls, 5, async (u) => {
  try {
    const r = await get(u);
    if (!r.ok) { pages[u] = { ok: false, http: r.http }; return; }
    const isPdf = /pdf/i.test(r.type) || /\.pdf(\?|$)/i.test(u) || r.buf.subarray(0, 5).toString() === '%PDF-';
    const text = isPdf ? pdfText(r.buf) : W.htmlToText(r.buf.toString('utf8'));
    if (!text || text.length < 200) { pages[u] = { ok: false, http: r.http, why: isPdf ? 'pdf' : 'pusta strona' }; return; }
    pages[u] = { ok: true, http: r.http, nums: W.numbersIn(text), fp: W.fingerprint(text) };
  } catch (e) { pages[u] = { ok: false, http: null, why: String(e.name || e.message) }; }
});
const costs = {};
for (const c of costRefs) {
  const p = pages[c.url], st = W.costStatus(c.value, p), old = prev?.costs?.[c.key];
  const confirmed = st.status === 'ok' || st.status === 'ok_text' ? today : (old?.confirmed || null);
  const changed = p?.ok && prev?.pages?.[c.url]?.fp ? prev.pages[c.url].fp !== p.fp : null;
  costs[c.key] = { status: st.status, missing: st.missing, confirmed, page_changed: changed, http: p?.http ?? null };
}
const pageFp = {}; for (const [u, p] of Object.entries(pages)) pageFp[u] = p.ok ? { fp: p.fp } : (prev?.pages?.[u] || { fp: null });

/* ---------- 3) adresy opinii ---------- */
const opUrls = new Set();
for (const c of Object.values(D.classes)) {
  (c.class_opinions || []).forEach((o) => o.url && opUrls.add(o.url));
  (c.items || []).forEach((it) => (it.opinions || []).forEach((o) => o.url && opUrls.add(o.url)));
}
const links = {};
await pool([...opUrls], 6, async (u) => {
  try { const r = await get(u, { as: 'status' }); links[u] = r.http; } catch { links[u] = null; }
});
const dead = Object.keys(links).filter((u) => links[u] === 404 || links[u] === 410);

/* ---------- 4) nowe publikacje (7 dni) ---------- */
const FORECAST = /(forecast|outlook|predict|target|expects?|strategist|analyst|view|call|2027|prognoz|rekomend|perspektyw|analityk|oczekiw|cel|kupuj|sprzedaj)/i;
const QUERIES = {
  etf: [['ETF outlook 2027', 'en'], ['ETF inwestycje 2027 prognoza', 'pl']],
  stocks: [['stock market outlook 2027 strategist', 'en'], ['WIG20 prognoza 2027', 'pl']],
  bonds: [['bond market outlook 2027', 'en'], ['obligacje RPP stopy prognoza', 'pl']],
  metals: [['gold price forecast 2027', 'en'], ['złoto prognoza 2027', 'pl']],
  realestate: [['ceny mieszkań prognoza 2027', 'pl'], ['ceny mieszkań Gdańsk', 'pl']],
  movables: [['collectibles market outlook 2027', 'en'], ['luxury watch market 2027', 'en'], ['rynek kolekcjonerski aukcje', 'pl']],
  crypto: [['bitcoin price forecast 2027', 'en'], ['bitcoin prognoza', 'pl']],
};
const TOPIC = {
  etf: /\bETFs?\b|fundusz|index fund|tracker/i,
  stocks: /stock|equit|S&P|Nasdaq|Dow\b|WIG|akcj|giełd|spół/i,
  bonds: /bond|treasur|yield|gilt|bund|obligac|rentown|stop[ya]? procent|RPP|\bFed\b|ECB|EBC/i,
  metals: /gold|silver|platinum|copper|złot|srebr|platyn|miedź|kruszc/i,
  realestate: /mieszka|nieruchom|housing|real estate|property|deweloper|m²/i,
  movables: /collect|kolekcj|watch|zegark|wine|\bwin[ao]\b|whisk|\bart\b|sztuk|LEGO|trading card|klasyk|classic car|auction|aukcj/i,
  crypto: /bitcoin|\bBTC\b|crypto|krypto|ether|\bETH\b/i,
};
const news = {};
for (const [cls, qs] of Object.entries(QUERIES)) {
  let all = [];
  for (const [q, lang] of qs) {
    const loc = lang === 'pl' ? 'hl=pl&gl=PL&ceid=PL:pl' : 'hl=en-US&gl=US&ceid=US:en';
    try {
      const r = await get(`https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:7d')}&${loc}`);
      if (r.ok) all = all.concat(W.parseRss(r.buf.toString('utf8')).map((x) => ({ ...x, lang })));
    } catch {}
    await sleep(1500);
  }
  const picked = W.pickNews(all.filter((x) => TOPIC[cls].test(x.title)), { asOf: today, days: 7, max: 6, mustMatch: FORECAST });
  news[cls] = picked.length ? picked : (prev?.news?.[cls] || []);
}

/* ---------- zapis ---------- */
const cs = Object.values(costs);
const summary = {
  consensus_ok: Object.values(consensus).filter((c) => !c.stale && c.checked === today).length,
  consensus_total: D.classes.stocks.items.filter((i) => i.ticker && (BR_SLUG[i.ticker] || !/\./.test(i.ticker))).length,
  costs_total: cs.length,
  costs_ok: cs.filter((c) => c.status === 'ok' || c.status === 'ok_text').length,
  costs_check: cs.filter((c) => c.status === 'check').length,
  costs_blocked: cs.filter((c) => c.status === 'blocked').length,
  pages_changed: Object.entries(pages).filter(([u, p]) => p.ok && prev?.pages?.[u]?.fp && prev.pages[u].fp !== p.fp).length,
  links_total: opUrls.size, links_dead: dead.length,
  news: Object.values(news).reduce((a, b) => a + b.length, 0),
  pdf_supported: hasPdfToText,
};
const out = { schema: 1, generated_at: new Date().toISOString(), date: today, opinions_as_of: D.as_of, summary, consensus, costs, pages: pageFp, dead_links: dead, news,
  method_pl: 'Cotygodniowa kontrola na serwerach GitHuba, bez modelu językowego i bez kluczy. Konsensus: Nasdaq (spółki z USA) i BiznesRadar (GPW, rekomendacje z 12 mies.). Cenniki: automat otwiera stronę cennika i sprawdza, czy każda liczba ze stawki (bez lat i liczb jednocyfrowych) nadal na niej jest; „do sprawdzenia” oznacza, że stawka mogła się zmienić i wymaga przeczytania. Opinie instytucji (banki, domy maklerskie) automat tylko sprawdza pod kątem działających adresów — ich ocena wymaga przeczytania tekstu. Nowe publikacje z 7 dni są listą do przeczytania i nie wpływają na barometr.' };
console.log('Konsensus:', consensusLog.join(' · '));
console.log('Podsumowanie:', JSON.stringify(summary));
if (process.env.PANEL_DRY_RUN === "1") { fs.writeFileSync("/tmp/weekly-dry.json", JSON.stringify(out)); process.exit(0); }
const json = JSON.stringify(out);
fs.writeFileSync(OUT_JSON, json + '\n');
fs.writeFileSync(OUT_JS, '// Wygenerowane automatycznie przez updater/weekly.mjs — nie edytuj ręcznie.\nwindow.PANEL_WEEKLY = ' + json + ';\n');
