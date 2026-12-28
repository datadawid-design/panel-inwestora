// lib.mjs — czyste funkcje (bez sieci) używane przez update.mjs i testy.
// Wszystkie serie to tablice obiektów {d: "RRRR-MM-DD", c: zamknięcie, a: zamknięcie skorygowane}
// posortowane rosnąco po dacie.

export const BUY_TH = 0.35;   // próg sygnału „kupuj”
export const SELL_TH = -0.35; // próg sygnału „sprzedaj”

export const METHOD_PL =
  'Sygnał z notowań (skala od −2 do +2), liczony z dziennych cen zamknięcia BEZ korekty o dywidendy ' +
  '(wsadowe API Yahoo nie podaje adjclose; ta sama zasada dla źródeł zapasowych) — w dniu odcięcia dywidendy ' +
  'spółki i fundusze dystrybucyjne mają sztuczny spadek ceny; zmiany % w polu perf także z cen zamknięcia (jak w migawce i u brokera). ' +
  '(1) trend: odległość ceny od średniej 200-sesyjnej (SMA200), podzielona przez 10% i przycięta do ±1,0 ' +
  '(cena 10% lub więcej nad SMA200 = +1,0, 10% lub więcej pod = −1,0); ' +
  '(2) układ średnich: SMA50 powyżej SMA200 = +0,5, poniżej = −0,5; ' +
  '(3) momentum 12–1 mies.: zwrot od ceny sprzed 12 miesięcy do ceny sprzed 1 miesiąca, podzielony przez 40% ' +
  'i przycięty do ±1, razy 0,5 (czyli ±0,5); ' +
  '(4) RSI(14) Wildera: powyżej 70 = −0,25 (wykupienie), poniżej 30 = +0,25 (wyprzedanie), inaczej 0. ' +
  'Suma przycięta do [−2, +2]. Etykieta: „kupuj” przy wyniku ≥ +0,35, „sprzedaj” przy ≤ −0,35, w pozostałych przypadkach „trzymaj”. ' +
  'Wymaga co najmniej 200 sesji i 12 miesięcy historii — dla krótszych serii wynik = brak (null). ' +
  'Test wsteczny: ten sam wzór liczony dla każdej sesji z okresu od 365 do 30 dni przed ostatnim notowaniem, ' +
  'wyłącznie z danych dostępnych do tej sesji; wynik porównywany ze zwrotem po 30 dniach kalendarzowych. ' +
  'Okna 30-dniowe się nakładają, więc kolejne obserwacje nie są niezależne — to opis przeszłości, nie prognoza.';

// ---------- zaokrąglenia ----------
export function rp(x) { // ceny: 4 miejsca po przecinku, a dla cen < 1 — 4 cyfry znaczące
  if (x == null || !Number.isFinite(x)) return null;
  if (Math.abs(x) >= 1) return Number(x.toFixed(4));
  if (x === 0) return 0;
  return Number(x.toPrecision(4));
}
export function r2(x) { return x == null || !Number.isFinite(x) ? null : Number(x.toFixed(2)); }
export function r3(x) { return x == null || !Number.isFinite(x) ? null : Number(x.toFixed(3)); }

// ---------- daty ----------
export function addDays(iso, n) {
  const t = Date.parse(iso + 'T00:00:00Z') + n * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(d, last));
  return dt.toISOString().slice(0, 10);
}

// ---------- parsowanie odpowiedzi Yahoo ----------
// Zwraca {currency, series} albo rzuca błąd. Data sesji liczona w strefie giełdy (gmtoffset).
export function parseYahooChart(json) {
  const res = json?.chart?.result?.[0];
  if (!res) throw new Error('Yahoo: brak wyniku' + (json?.chart?.error ? ' (' + json.chart.error.code + ')' : ''));
  const ts = res.timestamp || [];
  const q = res.indicators?.quote?.[0] || {};
  const adj = res.indicators?.adjclose?.[0]?.adjclose || [];
  const off = res.meta?.gmtoffset || 0;
  const byDate = new Map();
  for (let i = 0; i < ts.length; i++) {
    const c = q.close?.[i];
    if (c == null || !Number.isFinite(c) || c <= 0) continue;
    const d = new Date((ts[i] + off) * 1000).toISOString().slice(0, 10);
    const a = adj[i] != null && Number.isFinite(adj[i]) && adj[i] > 0 ? adj[i] : c;
    byDate.set(d, { d, c, a }); // przy duplikacie dnia zostaje ostatni wiersz
  }
  const series = [...byDate.values()].sort((x, y) => (x.d < y.d ? -1 : 1));
  if (!series.length) throw new Error('Yahoo: pusta seria');
  return { currency: res.meta?.currency || null, series, meta: res.meta || {} };
}

// ---------- parsery źródeł zapasowych ----------
// Nasdaq.com: wiersze {date: "MM/DD/RRRR", close: "$123.45"}, od najnowszych
export function parseNasdaqRows(rows) {
  if (!Array.isArray(rows)) throw new Error('Nasdaq: brak wierszy');
  const out = [];
  for (const r of rows) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(r?.date || '');
    const c = Number(String(r?.close ?? '').replace(/[$,]/g, ''));
    if (!m || !Number.isFinite(c) || c <= 0) continue;
    out.push({ d: `${m[3]}-${m[1]}-${m[2]}`, c, a: c });
  }
  return dedupeSort(out);
}
// justETF: seria kalendarzowa {date, value:{raw}} — weekendy usuwane (wartość powielona z piątku)
export function parseJustEtf(series, mult = 1) {
  if (!Array.isArray(series)) throw new Error('justETF: brak serii');
  const out = [];
  for (const p of series) {
    const c = Number(p?.value?.raw) * mult;
    if (!p?.date || !Number.isFinite(c) || c <= 0) continue;
    const wd = new Date(p.date + 'T00:00:00Z').getUTCDay();
    if (wd === 0 || wd === 6) continue;
    out.push({ d: p.date, c, a: c });
  }
  return dedupeSort(out);
}
// CoinGecko market_chart: [[ms, cena], …]; punkt o 00:00 UTC dnia D to zamknięcie dnia D−1 (jak świeca dzienna UTC),
// ostatni punkt to cena bieżąca (dzień bieżący)
export function parseCoinGecko(prices) {
  if (!Array.isArray(prices) || !prices.length) throw new Error('CoinGecko: brak cen');
  const out = [];
  prices.forEach(([ms, c], i) => {
    if (!Number.isFinite(c) || c <= 0) return;
    const t = new Date(ms);
    const midnight = t.getUTCHours() === 0 && t.getUTCMinutes() === 0 && i !== prices.length - 1;
    const d = midnight ? addDays(t.toISOString().slice(0, 10), -1) : t.toISOString().slice(0, 10);
    out.push({ d, c, a: c });
  });
  return dedupeSort(out);
}
// CNBC charts/1Y.json: priceBars [{tradeTime: "RRRRMMDDhhmmss", close: "123.45"}]
export function parseCnbcBars(bars) {
  if (!Array.isArray(bars) || !bars.length) throw new Error('CNBC: brak świec');
  const out = [];
  for (const b of bars) {
    const t = String(b?.tradeTime || ''), c = Number(b?.close);
    if (!/^\d{8}/.test(t) || !Number.isFinite(c) || c <= 0) continue;
    out.push({ d: `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`, c, a: c });
  }
  return dedupeSort(out);
}
// liczba z formatu CNBC/BiznesRadar: "1,364.90", "5.026%", "32 340,00"
export function num(x) {
  if (x == null) return NaN;
  let s = String(x).replace(/[%$\s\u00a0]/g, '');
  if (/,\d{1,2}$/.test(s) && !/\.\d+,/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  return Number(s);
}
// BiznesRadar: tabela notowań historycznych (Data | Otwarcie | Max | Min | Zamknięcie | …), daty DD.MM.RRRR
export function parseBiznesRadarTable(html) {
  const i = html.indexOf('qTableFull');
  if (i < 0) throw new Error('BiznesRadar: brak tabeli');
  const t = html.slice(i, html.indexOf('</table>', i));
  const out = [];
  for (const row of t.split(/<tr[^>]*>/).slice(1)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim());
    const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(cells[0] || '');
    const c = num(cells[4]);
    if (!m || !Number.isFinite(c) || c <= 0) continue;
    out.push({ d: `${m[3]}-${m[2]}-${m[1]}`, c, a: c });
  }
  if (!out.length) throw new Error('BiznesRadar: pusta tabela');
  return dedupeSort(out);
}
// BiznesRadar: bieżący kurs z profilu (itemprop=price + <time datetime>)
export function parseBiznesRadarQuote(html) {
  const p = /itemprop="price"[^>]*content="([\d.]+)"/.exec(html);
  const t = /<time[^>]*datetime="(\d{4}-\d{2}-\d{2})T/.exec(html);
  if (!p || !t) throw new Error('BiznesRadar: brak kursu');
  return { d: t[1], c: Number(p[1]) };
}

// Kraken OHLC (interval=1440): [czas otwarcia (s, 00:00 UTC), open, high, low, close, …]; data = dzień UTC świecy (jak Yahoo BTC-USD)
export function parseKraken(j) {
  if (j?.error?.length) throw new Error('Kraken: ' + j.error.join(', '));
  const k = Object.keys(j?.result || {}).find((x) => x !== 'last');
  const rows = k ? j.result[k] : [];
  const out = rows.map((r) => ({ d: new Date(r[0] * 1000).toISOString().slice(0, 10), c: Number(r[4]) })).filter((p) => Number.isFinite(p.c) && p.c > 0).map((p) => ({ ...p, a: p.c }));
  if (!out.length) throw new Error('Kraken: brak świec');
  return dedupeSort(out);
}

// bieżący kurs: zastępuje ostatnią świecę z tej samej daty (trwająca sesja) albo dopisuje nowy dzień
export function putLast(series, p) {
  const last = series[series.length - 1];
  if (!last || p.d > last.d) series.push(p);
  else if (p.d === last.d) series[series.length - 1] = p;
  return series;
}

// ---------- magazyn historii (data/history.json) ----------
// primary = true (Yahoo): seria zastępuje zapis w całości (pełna, spójna historia z jednego źródła);
// źródła zapasowe odświeżają tylko ostatni zapisany dzień i dopisują nowsze — nie przepisują starszej historii (np. inne rolowanie kontraktów).
// Kontrola: na wspólnych datach mediana |różnicy| musi być < maxDiffPct, inaczej źródło jest odrzucane.
export function mergeHistory(stored, incoming, { primary = false, maxDiffPct = 3, keepFrom = null } = {}) {
  const st = Array.isArray(stored) ? stored : [];
  const inc = Array.isArray(incoming) ? incoming : [];
  if (!inc.length) throw new Error('pusta seria');
  const map = new Map(st.map((p) => [p.d, p.c]));
  const diffs = [];
  for (const p of inc) { const v = map.get(p.d); if (v != null) diffs.push(Math.abs(p.c / v - 1) * 100); }
  const med = median(diffs);
  if (med != null && diffs.length >= 3 && med > maxDiffPct) throw new Error(`niezgodne z zapisaną historią (mediana różnicy ${med.toFixed(1)}%)`);
  let out;
  if (primary || !st.length) out = inc.map((p) => ({ d: p.d, c: p.c, a: p.c }));
  else {
    const last = st[st.length - 1].d;
    // ostatni zapisany dzień też jest odświeżany (mógł być kursem z trwającej sesji)
    const fresh = inc.filter((p) => p.d >= last);
    const base = fresh.length && fresh[0].d === last ? st.slice(0, -1) : st;
    out = base.map((p) => ({ d: p.d, c: p.c, a: p.c })).concat(fresh.map((p) => ({ d: p.d, c: p.c, a: p.c })));
  }
  if (keepFrom) out = out.filter((p) => p.d >= keepFrom);
  return { series: out, added: out.length - st.filter((p) => !keepFrom || p.d >= keepFrom).length, overlap: diffs.length, med_diff_pct: med == null ? null : r3(med) };
}
export const packHistory = (series) => series.map((p) => [p.d, rp(p.c)]);
export const unpackHistory = (arr) => (Array.isArray(arr) ? arr.map(([d, c]) => ({ d, c, a: c })) : []);

function dedupeSort(arr) {
  const m = new Map();
  for (const p of arr) m.set(p.d, p);
  return [...m.values()].sort((x, y) => (x.d < y.d ? -1 : 1));
}

// ---------- wyszukiwanie ----------
// indeks ostatniej sesji o dacie <= iso (albo -1)
export function idxOnOrBefore(series, iso, hi = series.length - 1) {
  let lo = 0, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].d <= iso) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}
// indeks pierwszej sesji o dacie >= iso (albo -1)
export function idxOnOrAfter(series, iso) {
  let lo = 0, hi = series.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].d >= iso) { ans = mid; hi = mid - 1; } else lo = mid + 1;
  }
  return ans;
}

// ---------- wskaźniki ----------
export function sma(values, n, end = values.length - 1) {
  if (end + 1 < n || n <= 0) return null;
  let s = 0;
  for (let i = end - n + 1; i <= end; i++) s += values[i];
  return s / n;
}

// RSI Wildera; liczony z całej dostępnej historii do `end` (wygładzanie od pierwszych n zmian)
export function rsi(values, n = 14, end = values.length - 1) {
  if (end < n) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) {
    const ch = values[i] - values[i - 1];
    if (ch > 0) g += ch; else l -= ch;
  }
  g /= n; l /= n;
  for (let i = n + 1; i <= end; i++) {
    const ch = values[i] - values[i - 1];
    g = (g * (n - 1) + (ch > 0 ? ch : 0)) / n;
    l = (l * (n - 1) + (ch < 0 ? -ch : 0)) / n;
  }
  if (l === 0) return g === 0 ? 50 : 100;
  return 100 - 100 / (1 + g / l);
}

// RSI dla wszystkich indeksów naraz (do testu wstecznego — O(n))
export function rsiSeries(values, n = 14) {
  const out = new Array(values.length).fill(null);
  if (values.length <= n) return out;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) {
    const ch = values[i] - values[i - 1];
    if (ch > 0) g += ch; else l -= ch;
  }
  g /= n; l /= n;
  const val = () => (l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l));
  out[n] = val();
  for (let i = n + 1; i < values.length; i++) {
    const ch = values[i] - values[i - 1];
    g = (g * (n - 1) + (ch > 0 ? ch : 0)) / n;
    l = (l * (n - 1) + (ch < 0 ? -ch : 0)) / n;
    out[i] = val();
  }
  return out;
}

function stdev(arr) {
  if (arr.length < 2) return null;
  const m = arr.reduce((s, x) => s + x, 0) / arr.length;
  return Math.sqrt(arr.reduce((s, x) => s + (x - m) ** 2, 0) / (arr.length - 1));
}

// liczba sesji w roku wyliczona z danych (≈252 dla giełd, ≈365 dla krypto)
export function periodsPerYear(series) {
  if (series.length < 2) return 252;
  const last = series[series.length - 1].d;
  const i = idxOnOrAfter(series, addDays(last, -365));
  const cnt = series.length - 1 - i;
  if (i < 0 || series[i].d > addDays(last, -350)) return 252; // za krótka historia — przyjmij giełdę
  return Math.max(200, Math.min(366, cnt));
}

// zmiana % między ostatnim zamknięciem a zamknięciem z sesji <= data odniesienia
export function pctSince(series, refIso, key = 'a') {
  const n = series.length;
  if (!n) return null;
  const j = idxOnOrBefore(series, refIso);
  if (j < 0 || j === n - 1) return null;
  // jeśli seria zaczyna się dużo później niż data odniesienia — brak (np. świeży debiut)
  if (series[0].d > refIso) return null;
  return (series[n - 1][key] / series[j][key] - 1) * 100;
}

export function perfAll(series, key = 'a') {
  const n = series.length;
  if (!n) return { d1: null, w1: null, m1: null, m3: null, ytd: null, y1: null };
  const last = series[n - 1].d;
  const d1 = n >= 2 ? (series[n - 1][key] / series[n - 2][key] - 1) * 100 : null;
  const yStart = (Number(last.slice(0, 4)) - 1) + '-12-31';
  return {
    d1: r2(d1),
    w1: r2(pctSince(series, addDays(last, -7), key)),
    m1: r2(pctSince(series, addMonths(last, -1), key)),
    m3: r2(pctSince(series, addMonths(last, -3), key)),
    ytd: r2(pctSince(series, yStart, key)),
    y1: r2(pctSince(series, addMonths(last, -12), key)),
  };
}

// zmiany w punktach procentowych (dla rentowności obligacji)
export function perfAllPP(series) {
  const n = series.length;
  if (!n) return { d1: null, w1: null, m1: null, m3: null, ytd: null, y1: null };
  const last = series[n - 1].d, v = series[n - 1].c;
  const at = (iso) => { const j = idxOnOrBefore(series, iso); return j < 0 || j === n - 1 || series[0].d > iso ? null : r3(v - series[j].c); };
  return {
    d1: n >= 2 ? r3(v - series[n - 2].c) : null,
    w1: at(addDays(last, -7)), m1: at(addMonths(last, -1)), m3: at(addMonths(last, -3)),
    ytd: at((Number(last.slice(0, 4)) - 1) + '-12-31'), y1: at(addMonths(last, -12)),
  };
}

// ostatnie zamknięcia miesięczne (nieskorygowane, jak w migawce)
export function monthlyCloses(series, n = 25) {
  const m = new Map();
  for (const p of series) m.set(p.d.slice(0, 7), p.c);
  return [...m.entries()].slice(-n).map(([d, c]) => ({ d, c: rp(c) }));
}

// ---------- sygnał ----------
// Liczy sygnał dla sesji o indeksie `end`, używając wyłącznie series[0..end].
// `ctx` (opcjonalny) zawiera prekomputowane RSI dla szybkości testu wstecznego.
export function signalAt(series, end = series.length - 1, ctx = null) {
  if (end < 199) return null;                       // za mało sesji na SMA200
  const vals = ctx?.vals || series.map((p) => p.a);
  const p = vals[end];
  const d = series[end].d;
  const i12 = idxOnOrBefore(series, addMonths(d, -12), end);
  const i1 = idxOnOrBefore(series, addMonths(d, -1), end);
  if (i12 < 0 || series[0].d > addMonths(d, -12)) return null; // brak 12 mies. historii
  const s50 = sma(vals, 50, end), s200 = sma(vals, 200, end);
  const r = ctx?.rsi ? ctx.rsi[end] : rsi(vals, 14, end);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const trend = clamp((p / s200 - 1) / 0.10, -1, 1);
  const cross = s50 > s200 ? 0.5 : s50 < s200 ? -0.5 : 0;
  const mom12_1 = vals[i1] / vals[i12] - 1;
  const mom = 0.5 * clamp(mom12_1 / 0.40, -1, 1);
  const rs = r == null ? 0 : r > 70 ? -0.25 : r < 30 ? 0.25 : 0;
  const score = clamp(trend + cross + mom + rs, -2, 2);
  return {
    score, label: labelOf(score),
    parts: { trend, cross, mom, rsi: rs, mom12_1_pct: mom12_1 * 100 },
    rsi14: r, sma50: s50, sma200: s200,
  };
}

export function labelOf(score) {
  if (score == null) return null;
  return score >= BUY_TH ? 'buy' : score <= SELL_TH ? 'sell' : 'hold';
}

// pełny pakiet wskaźników dla ostatniej sesji
export function quantFor(series) {
  const n = series.length;
  if (!n) return null;
  const vals = series.map((p) => p.a);
  const last = series[n - 1];
  const sig = signalAt(series, n - 1, { vals });
  // zmienność 30 sesji (log-zwroty), annualizowana liczbą sesji w roku
  const ppy = periodsPerYear(series);
  let vol = null, sdDaily = null;
  if (n >= 31) {
    const lr = [];
    for (let i = n - 30; i < n; i++) lr.push(Math.log(vals[i] / vals[i - 1]));
    sdDaily = stdev(lr);
    vol = sdDaily * Math.sqrt(ppy);
  }
  // obsunięcie od maksimum 52-tyg. (na cenach nieskorygowanych — tak widzi je inwestor)
  const i52 = idxOnOrAfter(series, addDays(last.d, -364));
  let mx = -Infinity;
  for (let i = Math.max(0, i52); i < n; i++) mx = Math.max(mx, series[i].c);
  const dd = (last.c / mx - 1) * 100;
  // typowy zakres na 30 dni: cena ± 1 odchylenie (dzienna zmienność × √(liczba sesji w 30 dniach))
  const h = ppy * 30 / 365; // ≈21 dla giełd, ≈30 dla krypto
  const range = sdDaily == null ? null : { lo: rp(last.c * (1 - sdDaily * Math.sqrt(h))), hi: rp(last.c * (1 + sdDaily * Math.sqrt(h))) };
  return {
    score: sig ? r2(sig.score) : null,
    label: sig ? sig.label : null,
    parts: sig ? { trend: r3(sig.parts.trend), cross: sig.parts.cross, mom: r3(sig.parts.mom), rsi: sig.parts.rsi, mom12_1_pct: r2(sig.parts.mom12_1_pct) } : null,
    rsi14: r2(sig ? sig.rsi14 : rsi(vals, 14)),
    sma50: rp(sig ? sig.sma50 : sma(vals, 50)),
    sma200: rp(sig ? sig.sma200 : sma(vals, 200)),
    vol30: r2(vol == null ? null : vol * 100),
    dd52w: r2(dd),
    range30: range,
  };
}

// ---------- test wsteczny ----------
// Dla każdej sesji z okna [ostatnia−365 dni, ostatnia−30 dni] liczy sygnał tylko z przeszłości
// i zwrot po 30 dniach kalendarzowych (pierwsza sesja w dniu d+30 lub później).
export function backtest(series, { lookbackDays = 365, horizonDays = 30 } = {}) {
  const n = series.length;
  const empty = { n: 0, n_buy: 0, hit_buy: null, n_sell: 0, hit_sell: null, avg_fwd_buy: null, avg_fwd_sell: null, avg_fwd_all: null, up_all: null, down_all: null, horizon_days: horizonDays };
  if (n < 230) return empty;
  const vals = series.map((p) => p.a);
  const ctx = { vals, rsi: rsiSeries(vals, 14) };
  const last = series[n - 1].d;
  const from = addDays(last, -lookbackDays), to = addDays(last, -horizonDays);
  const acc = { n: 0, up: 0, sAll: 0, nb: 0, hb: 0, sb: 0, ns: 0, hs: 0, ss: 0 };
  for (let i = 0; i < n; i++) {
    const d = series[i].d;
    if (d < from || d > to) continue;
    const sig = signalAt(series, i, ctx);
    if (!sig) continue;
    const j = idxOnOrAfter(series, addDays(d, horizonDays));
    if (j < 0) continue;
    const fwd = (vals[j] / vals[i] - 1) * 100;
    acc.n++; acc.sAll += fwd; if (fwd > 0) acc.up++;
    if (sig.score >= BUY_TH) { acc.nb++; acc.sb += fwd; if (fwd > 0) acc.hb++; }
    else if (sig.score <= SELL_TH) { acc.ns++; acc.ss += fwd; if (fwd < 0) acc.hs++; }
  }
  return finishBacktest(acc, horizonDays);
}

function finishBacktest(a, horizonDays = 30) {
  return {
    n: a.n,
    n_buy: a.nb, hit_buy: a.nb ? r2((a.hb / a.nb) * 100) : null,
    n_sell: a.ns, hit_sell: a.ns ? r2((a.hs / a.ns) * 100) : null,
    avg_fwd_buy: a.nb ? r2(a.sb / a.nb) : null,
    avg_fwd_sell: a.ns ? r2(a.ss / a.ns) : null,
    avg_fwd_all: a.n ? r2(a.sAll / a.n) : null,
    up_all: a.n ? r2((a.up / a.n) * 100) : null, // odsetek wszystkich dni ze zwrotem > 0 (punkt odniesienia dla hit_buy)
    down_all: a.n ? r2(((a.n - a.up) / a.n) * 100) : null, // odsetek dni ze zwrotem ≤ 0 (punkt odniesienia dla hit_sell)
    horizon_days: horizonDays,
    _acc: a, // surowe sumy do agregacji (usuwane przed zapisem)
  };
}

// agregacja testów wstecznych (sumowanie obserwacji ze wszystkich pozycji klasy)
export function aggregateBacktests(list) {
  const acc = { n: 0, up: 0, sAll: 0, nb: 0, hb: 0, sb: 0, ns: 0, hs: 0, ss: 0 };
  let k = 0;
  for (const b of list) {
    if (!b || !b._acc || !b._acc.n) continue;
    k++;
    for (const key of Object.keys(acc)) acc[key] += b._acc[key];
  }
  const out = finishBacktest(acc);
  out.items = k;
  return out;
}

// odtworzenie sum z zapisanych (zaokrąglonych) statystyk — dla pozycji „stale” z poprzedniego przebiegu
export function accFromStored(b) {
  if (!b || !b.n) return null;
  const a = {
    n: b.n, up: Math.round(((b.up_all ?? 0) * b.n) / 100), sAll: (b.avg_fwd_all ?? 0) * b.n,
    nb: b.n_buy || 0, hb: Math.round(((b.hit_buy ?? 0) * (b.n_buy || 0)) / 100), sb: (b.avg_fwd_buy ?? 0) * (b.n_buy || 0),
    ns: b.n_sell || 0, hs: Math.round(((b.hit_sell ?? 0) * (b.n_sell || 0)) / 100), ss: (b.avg_fwd_sell ?? 0) * (b.n_sell || 0),
  };
  return { ...b, _acc: a };
}

export function stripAcc(b) { if (!b) return b; const { _acc, ...rest } = b; return rest; }

export function median(xs) {
  const a = xs.filter((x) => x != null && Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

// ---------- budowa pozycji ----------
export function buildItem(feed, parsed, src) {
  const s = parsed.series;
  const last = s[s.length - 1];
  const isYield = feed.kind === 'yield';
  const bt = isYield ? null : backtest(s);
  return {
    item: {
      price: rp(last.c), currency: feed.currency || parsed.currency, date: last.d, src, stale: false,
      kind: feed.kind || 'price',
      perf: isYield ? perfAllPP(s) : perfAll(s, 'c'), // zmiany cen (jak u brokera i w migawce)
      perf_unit: isYield ? 'pp' : '%',
      monthly: monthlyCloses(s, 25),
      daily: s.slice(-60).map((p) => rp(p.c)),
      quant: isYield ? null : quantFor(s),
      backtest: bt ? stripAcc(bt) : null,
    },
    bt,
  };
}

// ---------- klasy ----------
export function classSummary(entries) { // entries: [{item, bt}]
  const scores = entries.map((e) => e.item?.quant?.score).filter((x) => x != null);
  const labels = entries.map((e) => e.item?.quant?.label);
  const agg = aggregateBacktests(entries.map((e) => e.bt));
  return {
    quant: r2(median(scores)),
    n: entries.filter((e) => e.item && e.item.price != null).length,
    n_scored: scores.length,
    buy: labels.filter((l) => l === 'buy').length,
    hold: labels.filter((l) => l === 'hold').length,
    sell: labels.filter((l) => l === 'sell').length,
    backtest: stripAcc(agg),
  };
}

// ---------- reguła 60% ----------
export function shouldWrite(okCount, total, minShare = 0.6) {
  if (!total) return false;
  return okCount / total >= minShare;
}

// ---------- dziennik track.json ----------
export function upsertTrack(track, day, items, maxDays = 400) {
  const arr = Array.isArray(track) ? track.filter((e) => e && e.d !== day) : [];
  arr.push({ d: day, items });
  arr.sort((a, b) => (a.d < b.d ? -1 : 1));
  return arr.slice(-maxDays);
}

// ---------- pomocnicze sieciowe (czyste, testowalne) ----------
export async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= list.length) return;
      out[i] = await fn(list[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

export async function withRetry(fn, { tries = 3, baseMs = 800, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let err;
  for (let k = 0; k < tries; k++) {
    try { return await fn(k); } catch (e) { err = e; if (k < tries - 1) await sleep(baseMs * (k + 1) * (k + 1)); }
  }
  throw err;
}
