// Czyste funkcje cotygodniowej kontroli (bez sieci) — testowane w updater/test-weekly.mjs.

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€', oacute: 'ó', ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»', bdquo: '„', rdquo: '”', ldquo: '“', rsquo: '’', lsquo: '‘', middot: '·', deg: '°', shy: '' };
export function decodeEntities(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return isFinite(n) ? String.fromCodePoint(n) : m; }
    const k = e.toLowerCase(); return k in ENT ? ENT[k] : m;
  });
}
export function htmlToText(html) {
  return decodeEntities(String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/[\u00a0\u2009\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Liczby w zapisie polskim i angielskim: "0,20%", "1 000", "24.25", "€1.00", "5 000,00".
const NUM_RE = /(?<![\d,.])[1-9]\d{0,2}(?:[ .]\d{3})+(?:,\d+)?(?![\d])|(?<![\d,.])[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?(?![\d])|(?<![\d])\d+(?:[.,]\d+)?(?![\d])/g;
export function canonNum(tok) {
  let t = String(tok).trim();
  if (/^[1-9]\d{0,2}(?:[ .]\d{3})+(?:,\d+)?$/.test(t)) t = t.replace(/[ .]/g, '').replace(',', '.');
  else if (/^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else t = t.replace(',', '.');
  const n = Number(t);
  return isFinite(n) ? String(n) : null;
}
// Daty (28.12.2026, 1.01.2027, 2026-12-28) i godziny (23:11:58) nie są stawkami — usuwamy je przed wyszukaniem liczb.
export function stripDates(text) {
  return String(text || '').replace(/[\u00a0\u2009\u202f]/g, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ').replace(/\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b/g, ' ')
    .replace(/\b\d{1,2}[./]\d{1,2}\s*[–-]\s*/g, ' ').replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ');
}
export function numbersIn(text, { parts = true } = {}) {
  const out = new Set();
  for (const m of stripDates(text).matchAll(NUM_RE)) {
    const c = canonNum(m[0]); if (c !== null) out.add(c);
    // na stronie "1 000" bywa też zapisem dwóch liczb — dodaj części, żeby nie dawać fałszywych alarmów
    if (parts && /[ ]/.test(m[0])) m[0].split(' ').forEach((p) => { const q = canonNum(p); if (q !== null) out.add(q); });
  }
  return out;
}
// Liczby charakterystyczne dla stawki: pomijamy lata, numery list i jednocyfrowe liczby całkowite (występują wszędzie).
export function keyNumbers(valuePl) {
  const out = [];
  for (const c of numbersIn(valuePl, { parts: false })) {
    const n = Number(c);
    if (Number.isInteger(n) && n >= 1990 && n <= 2040) continue;
    if (Number.isInteger(n) && n < 10) continue;
    if (!out.includes(c)) out.push(c);
  }
  return out;
}
/* Status stawki po porównaniu ze stroną cennika.
   ok        — strona dostępna i każda liczba ze stawki jest na stronie
   ok_text   — strona dostępna, stawka nie ma liczb do porównania (np. „brak opłaty”)
   check     — strona dostępna, ale brakuje co najmniej jednej liczby → stawka mogła się zmienić
   blocked   — strona nie odpowiedziała automatowi (blokada, błąd) → bez zmian, poprzednia data */
export function costStatus(valuePl, page) {
  if (!page || !page.ok) return { status: 'blocked', missing: [], http: page ? page.http : null };
  const want = keyNumbers(valuePl);
  if (!want.length) return { status: 'ok_text', missing: [] };
  const have = page.nums;
  const missing = want.filter((x) => !have.has(x));
  return { status: missing.length ? 'check' : 'ok', missing };
}
export function fingerprint(text) { // FNV-1a 32-bit z tekstu bez liczb dat i godzin
  const s = String(text || '').replace(/\b\d{1,2}[:.]\d{2}(?::\d{2})?\b/g, '').toLowerCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/* ---------- Rekomendacje ---------- */
const PL_MONTH = { sty: 1, lut: 2, mar: 3, kwi: 4, maj: 5, cze: 6, lip: 7, sie: 8, wrz: 9, 'paź': 10, paz: 10, lis: 11, gru: 12 };
export function parsePlDate(s) { // "09 gru 2026 08:22" albo "2026-12-09 08:22"
  const t = String(s || '').trim().toLowerCase();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\s+([a-ząćęłńóśźż]{3})[a-ząćęłńóśźż]*\s+(\d{4})/.exec(t);
  if (m && PL_MONTH[m[2]]) return `${m[3]}-${String(PL_MONTH[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
export function ratingBucket(r) {
  const t = String(r || '').toLowerCase().trim();
  if (/^(kupuj|akumuluj|przeważaj|przewazaj|buy|overweight|outperform|strong buy|accumulate)/.test(t)) return 'buy';
  if (/^(trzymaj|neutraln|hold|neutral|equal|market perform)/.test(t)) return 'hold';
  if (/^(redukuj|sprzedaj|niedoważaj|niedowazaj|sell|underweight|underperform|reduce)/.test(t)) return 'sell';
  return null;
}
export function parseBiznesRadarRecs(html) { // tabela "recommendations" ze strony /rekomendacje-spolki/<SPÓŁKA>
  const h = String(html || '');
  const start = h.search(/<table[^>]*recommendations[^>]*>/i);
  if (start < 0) return /<title>\s*Rekomendacje dla /i.test(h) ? [] : null; // strona spółki bez tabeli = brak rekomendacji; inna strona = nie wiemy
  const end = h.indexOf('</table>', start);
  const body = h.slice(start, end < 0 ? undefined : end);
  const rows = [];
  for (const tr of body.split(/<tr[\s>]/i).slice(1)) {
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => htmlToText(m[1]));
    if (tds.length < 7) continue;
    const date = parsePlDate(tds[5]);
    const target = Number(String(tds[1]).replace(/\s/g, '').replace(',', '.'));
    rows.push({ rating: tds[0], bucket: ratingBucket(tds[0]), target: isFinite(target) && target > 0 ? target : null, date, author: tds[6] });
  }
  return rows;
}
export function consensusFromRecs(rows, asOf, windowDays = 365) {
  const lim = Date.parse(asOf) - windowDays * 86400000;
  const use = rows.filter((r) => r.bucket && r.date && Date.parse(r.date) >= lim);
  const c = { buy: 0, hold: 0, sell: 0 };
  use.forEach((r) => { c[r.bucket] += 1; });
  const t = use.map((r) => r.target).filter((x) => x !== null);
  return { n_analysts: use.length, buy: c.buy, hold: c.hold, sell: c.sell,
    target_avg: t.length ? Math.round(t.reduce((a, b) => a + b, 0) / t.length * 100) / 100 : null, used: use };
}
export function parseNasdaqTarget(j) { // api.nasdaq.com/api/analyst/<SYM>/targetprice
  const o = j && j.data && j.data.consensusOverview;
  if (!o) return null;
  const b = Number(o.buy), h = Number(o.hold), s = Number(o.sell);
  if (![b, h, s].every((x) => isFinite(x) && x >= 0) || b + h + s === 0) return null;
  const t = Number(o.priceTarget);
  return { n_analysts: b + h + s, buy: b, hold: h, sell: s, target_avg: isFinite(t) && t > 0 ? t : null,
    target_low: isFinite(Number(o.lowPriceTarget)) ? Number(o.lowPriceTarget) : null, target_high: isFinite(Number(o.highPriceTarget)) ? Number(o.highPriceTarget) : null };
}

/* ---------- Nowe publikacje (Google News RSS) ---------- */
export function parseRss(xml) {
  const out = [];
  for (const m of String(xml || '').matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const it = m[1];
    const g = (tag) => { const r = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`).exec(it); return r ? decodeEntities(r[1].replace(/^<!\[CDATA\[|\]\]>$/g, '')).trim() : ''; };
    const source = g('source');
    let title = g('title');
    if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
    const d = Date.parse(g('pubDate'));
    out.push({ title, url: g('link'), source, date: isFinite(d) ? new Date(d).toISOString().slice(0, 10) : null });
  }
  return out;
}
export function pickNews(items, { asOf, days = 7, max = 6, mustMatch = null } = {}) {
  const lim = Date.parse(asOf) - days * 86400000, seen = new Set(), out = [];
  items.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).forEach((it) => {
    if (!it.title || !/^https:\/\//.test(it.url) || !it.date || Date.parse(it.date) < lim) return;
    if (mustMatch && !mustMatch.test(it.title)) return;
    const key = it.title.toLowerCase().replace(/[^a-z0-9ąćęłńóśźż]+/g, ' ').trim().slice(0, 80);
    if (seen.has(key)) return; seen.add(key);
    if (out.length < max) out.push(it);
  });
  return out;
}
