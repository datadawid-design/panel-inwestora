// Testy funkcji czystych: node --test updater/test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './lib.mjs';

// seria syntetyczna: dni robocze od daty startu, cena z funkcji f(i)
function synth(n, f, start = '2024-01-01', weekdaysOnly = true) {
  const out = [];
  let d = start, i = 0;
  while (out.length < n) {
    const wd = new Date(d + 'T00:00:00Z').getUTCDay();
    if (!weekdaysOnly || (wd !== 0 && wd !== 6)) { const c = f(i++); out.push({ d, c, a: c }); }
    d = L.addDays(d, 1);
  }
  return out;
}

test('SMA: średnia ostatnich n wartości, null przy braku danych', () => {
  assert.equal(L.sma([1, 2, 3, 4, 5], 5), 3);
  assert.equal(L.sma([1, 2, 3, 4, 5], 2), 4.5);
  assert.equal(L.sma([1, 2, 3, 4, 5], 2, 2), 2.5);
  assert.equal(L.sma([1, 2], 3), null);
});

test('RSI: same wzrosty = 100, same spadki = 0, stała = 50, zgodność wersji seryjnej', () => {
  const up = Array.from({ length: 30 }, (_, i) => 100 + i);
  const dn = Array.from({ length: 30 }, (_, i) => 100 - i);
  assert.equal(L.rsi(up, 14), 100);
  assert.equal(L.rsi(dn, 14), 0);
  assert.equal(L.rsi(Array(30).fill(5), 14), 50);
  assert.equal(L.rsi(up.slice(0, 10), 14), null);
  const zig = Array.from({ length: 80 }, (_, i) => 100 + Math.sin(i / 3) * 5 + i * 0.1);
  const ser = L.rsiSeries(zig, 14);
  for (const k of [14, 30, 79]) assert.ok(Math.abs(ser[k] - L.rsi(zig, 14, k)) < 1e-9);
  // znana wartość: naprzemiennie +1/−1 po równo → RSI blisko 50
  const alt = Array.from({ length: 200 }, (_, i) => 100 + (i % 2));
  assert.ok(Math.abs(L.rsi(alt, 14) - 50) < 5);
});

test('zmiany %: d1, w1, m1, ytd, y1 i brak danych przed startem serii', () => {
  const s = synth(300, (i) => 100 + i, '2025-01-01');
  const last = s[s.length - 1];
  const p = L.perfAll(s, 'c');
  assert.equal(p.d1, L.r2((last.c / s[s.length - 2].c - 1) * 100));
  const jW = L.idxOnOrBefore(s, L.addDays(last.d, -7));
  assert.equal(p.w1, L.r2((last.c / s[jW].c - 1) * 100));
  assert.equal(p.y1, L.r2((last.c / s[L.idxOnOrBefore(s, L.addMonths(last.d, -12))].c - 1) * 100));
  // seria krótsza niż rok → y1 = null (nigdy 0)
  const short = synth(40, (i) => 50 + i, '2026-11-01');
  const ps = L.perfAll(short, 'c');
  assert.equal(ps.y1, null);
  assert.equal(ps.ytd, null);
  assert.notEqual(ps.d1, null);
  assert.deepEqual(L.perfAll([], 'c'), { d1: null, w1: null, m1: null, m3: null, ytd: null, y1: null });
});

test('addMonths: koniec miesiąca przycinany (31.03 − 1 mies. = 28/29.02)', () => {
  assert.equal(L.addMonths('2026-03-31', -1), '2026-02-28');
  assert.equal(L.addMonths('2024-03-31', -1), '2024-02-29');
  assert.equal(L.addMonths('2026-01-15', -12), '2025-01-15');
});

test('sygnał: stały trend wzrostowy → +2 (kupuj), spadkowy → −2 (sprzedaj), krótka seria → null', () => {
  const up = synth(400, (i) => 100 * Math.exp(0.002 * i));
  const sUp = L.signalAt(up);
  assert.equal(sUp.parts.cross, 0.5);
  assert.equal(sUp.parts.trend, 1);
  assert.equal(sUp.parts.rsi, -0.25); // same wzrosty → RSI 100 → kara za wykupienie
  assert.equal(sUp.parts.mom, 0.5);
  assert.equal(sUp.score, 1.75);      // 1 + 0,5 + 0,5 − 0,25
  assert.equal(sUp.label, 'buy');
  const dn = synth(400, (i) => 100 * Math.exp(-0.002 * i));
  const sDn = L.signalAt(dn);
  assert.equal(sDn.label, 'sell');
  assert.ok(sDn.score <= -1.5);
  assert.equal(L.signalAt(synth(150, (i) => 100 + i)), null);
});

test('sygnał: wzór liczy się dokładnie jak w opisie', () => {
  const s = synth(400, (i) => 100 + 10 * Math.sin(i / 20) + i * 0.05);
  const sig = L.signalAt(s);
  const v = s.map((p) => p.a), n = v.length - 1;
  const s50 = L.sma(v, 50), s200 = L.sma(v, 200);
  const trend = Math.max(-1, Math.min(1, (v[n] / s200 - 1) / 0.1));
  const d = s[n].d;
  const mom = v[L.idxOnOrBefore(s, L.addMonths(d, -1))] / v[L.idxOnOrBefore(s, L.addMonths(d, -12))] - 1;
  const r = L.rsi(v, 14);
  const exp = trend + (s50 > s200 ? 0.5 : -0.5) + 0.5 * Math.max(-1, Math.min(1, mom / 0.4)) + (r > 70 ? -0.25 : r < 30 ? 0.25 : 0);
  assert.ok(Math.abs(sig.score - Math.max(-2, Math.min(2, exp))) < 1e-12);
  assert.equal(sig.label, L.labelOf(sig.score));
});

test('etykiety progów ±0,35', () => {
  assert.equal(L.labelOf(0.35), 'buy');
  assert.equal(L.labelOf(0.34), 'hold');
  assert.equal(L.labelOf(-0.35), 'sell');
  assert.equal(L.labelOf(null), null);
});

test('test wsteczny: trend wzrostowy → 100% trafień kupna; brak zaglądania w przyszłość', () => {
  const up = synth(560, (i) => 100 * Math.exp(0.001 * i));
  const bt = L.backtest(up);
  assert.ok(bt.n > 200);
  assert.equal(bt.n_buy, bt.n);
  assert.equal(bt.hit_buy, 100);
  assert.equal(bt.n_sell, 0);
  assert.equal(bt.hit_sell, null);
  assert.ok(bt.avg_fwd_buy > 0);
  assert.equal(bt.up_all, 100);
  // brak zaglądania w przyszłość: zmiana danych po dniu X nie zmienia sygnału z dnia X
  const k = 400;
  const a = L.signalAt(up, k);
  const changed = up.map((p, i) => (i > k ? { ...p, c: 1, a: 1 } : p));
  const b = L.signalAt(changed, k);
  assert.equal(a.score, b.score);
});

test('test wsteczny: za krótka seria → n = 0 i wartości null', () => {
  const bt = L.backtest(synth(150, (i) => 100 + i));
  assert.equal(bt.n, 0);
  assert.equal(bt.hit_buy, null);
  assert.equal(bt.avg_fwd_all, null);
});

test('agregacja klas i odtworzenie z zapisanych statystyk', () => {
  const up = L.backtest(synth(560, (i) => 100 * Math.exp(0.001 * i)));
  const dn = L.backtest(synth(560, (i) => 100 * Math.exp(-0.001 * i)));
  const agg = L.aggregateBacktests([up, dn, null]);
  assert.equal(agg.n, up.n + dn.n);
  assert.equal(agg.items, 2);
  const re = L.accFromStored(L.stripAcc(up));
  assert.equal(re._acc.n, up._acc.n);
  assert.equal(re._acc.hb, up._acc.hb);
  assert.equal(L.median([3, null, 1, 2]), 2);
  assert.equal(L.median([]), null);
});

test('quantFor: zakres 30 dni, obsunięcie, brak wartości przy krótkiej serii', () => {
  const s = synth(300, (i) => 100 + (i % 5));
  const q = L.quantFor(s);
  assert.ok(q.range30.lo < s.at(-1).c && q.range30.hi > s.at(-1).c);
  assert.ok(q.dd52w <= 0);
  const short = L.quantFor(synth(20, (i) => 10 + i));
  assert.equal(short.score, null);
  assert.equal(short.vol30, null);
  assert.equal(short.sma200, null);
  assert.equal(short.range30, null);
});

test('parseYahooChart: pomija null, deduplikuje dzień, używa gmtoffset', () => {
  const json = { chart: { result: [{ meta: { currency: 'PLN', gmtoffset: 3600 }, timestamp: [1798441200, 1798444800, 1798527600, 1798531200], indicators: { quote: [{ close: [10, 11, null, 12] }], adjclose: [{ adjclose: [9, 10, null, null] }] } }] } };
  const p = L.parseYahooChart(json);
  assert.equal(p.series.length, 2);
  assert.deepEqual(p.series[0], { d: '2026-12-28', c: 11, a: 10 });
  assert.equal(p.series[1].a, 12); // brak adjclose → close
  assert.throws(() => L.parseYahooChart({ chart: { result: null, error: { code: 'Not Found' } } }), /Not Found/);
});

test('reguła 60%: zapis tylko przy co najmniej 60% udanych', () => {
  assert.equal(L.shouldWrite(36, 60), true);
  assert.equal(L.shouldWrite(35, 60), false);
  assert.equal(L.shouldWrite(0, 0), false);
});

test('track.json: jeden wpis na dzień, limit 400 dni', () => {
  let t = [];
  t = L.upsertTrack(t, '2026-12-27', { a: [1, 0] });
  t = L.upsertTrack(t, '2026-12-28', { a: [2, 1] });
  t = L.upsertTrack(t, '2026-12-28', { a: [3, 1] });
  assert.equal(t.length, 2);
  assert.deepEqual(t[1].items.a, [3, 1]);
  let big = [];
  for (let i = 0; i < 410; i++) big = L.upsertTrack(big, L.addDays('2025-01-01', i), {}, 400);
  assert.equal(big.length, 400);
  assert.equal(big[0].d, L.addDays('2025-01-01', 10));
});

test('withRetry i mapLimit: ponawianie i ograniczenie równoległości', async () => {
  let calls = 0;
  const v = await L.withRetry(async () => { if (++calls < 3) throw new Error('x'); return 7; }, { sleep: async () => {} });
  assert.equal(v, 7);
  await assert.rejects(L.withRetry(async () => { throw new Error('zawsze'); }, { sleep: async () => {} }), /zawsze/);
  let now = 0, peak = 0;
  const out = await L.mapLimit([1, 2, 3, 4, 5, 6, 7, 8, 9], 4, async (x) => { now++; peak = Math.max(peak, now); await new Promise((r) => setTimeout(r, 5)); now--; return x * 2; });
  assert.equal(peak, 4);
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12, 14, 16, 18]);
});

test('zaokrąglenia: ceny 4 miejsca / 4 cyfry znaczące, null zostaje null', () => {
  assert.equal(L.rp(123.456789), 123.4568);
  assert.equal(L.rp(0.765432), 0.7654);
  assert.equal(L.rp(null), null);
  assert.equal(L.r2(NaN), null);
});

test('parsery zapasowe: Nasdaq, justETF (bez weekendów), CoinGecko (przesunięcie daty)', () => {
  const n = L.parseNasdaqRows([{ date: '12/28/2026', close: '$1,141.85' }, { date: '12/24/2026', close: '$140.00' }, { date: 'x', close: 'N/A' }]);
  assert.deepEqual(n.map((p) => [p.d, p.c]), [['2026-12-24', 140], ['2026-12-28', 1141.85]]);
  const j = L.parseJustEtf([{ date: '2026-12-25', value: { raw: 10 } }, { date: '2026-12-26', value: { raw: 10 } }, { date: '2026-12-28', value: { raw: 11 } }], 100);
  assert.deepEqual(j.map((p) => [p.d, p.c]), [['2026-12-25', 1000], ['2026-12-28', 1100]]);
  const g = L.parseCoinGecko([[Date.UTC(2026, 11, 27), 100], [Date.UTC(2026, 11, 28), 101], [Date.UTC(2026, 11, 28, 22, 5), 102]]);
  assert.deepEqual(g.map((p) => [p.d, p.c]), [['2026-12-26', 100], ['2026-12-27', 101], ['2026-12-28', 102]]);
  assert.throws(() => L.parseNasdaqRows(null));
});

test('parsery CNBC, BiznesRadar, Kraken i liczby', () => {
  const c = L.parseCnbcBars([{ tradeTime: '20261223000000', close: '131.24' }, { tradeTime: '20261222000000', close: '130.5' }, { tradeTime: 'x', close: '1' }]);
  assert.deepEqual(c.map((p) => [p.d, p.c]), [['2026-12-22', 130.5], ['2026-12-23', 131.24]]);
  assert.throws(() => L.parseCnbcBars([]));
  assert.equal(L.num('1,364.90'), 1364.9);
  assert.equal(L.num('5.026%'), 5.026);
  assert.equal(L.num('32 340,00'), 32340);
  const html = '<table class="qTableFull"><tr><th>Data</th></tr><tr><td>23.12.2026</td><td>300</td><td>310</td><td>299</td><td>306,90</td><td>1</td></tr>'
    + '<tr><td>22.12.2026</td><td>1</td><td>1</td><td>1</td><td>301.5</td></tr></table>';
  assert.deepEqual(L.parseBiznesRadarTable(html).map((p) => [p.d, p.c]), [['2026-12-22', 301.5], ['2026-12-23', 306.9]]);
  assert.throws(() => L.parseBiznesRadarTable('<html></html>'));
  assert.deepEqual(L.parseBiznesRadarQuote('<span itemprop="price" content="306.9"></span><time datetime="2026-12-28T17:04:53+0100">'), { d: '2026-12-28', c: 306.9 });
  const k = L.parseKraken({ error: [], result: { XXBTZUSD: [[Date.UTC(2026, 11, 27) / 1000, '1', '1', '1', '49244.1'], [Date.UTC(2026, 11, 28) / 1000, '1', '1', '1', '48546.4']], last: 1 } });
  assert.deepEqual(k.map((p) => [p.d, p.c]), [['2026-12-27', 49244.1], ['2026-12-28', 48546.4]]);
  assert.throws(() => L.parseKraken({ error: ['EQuery:Unknown asset pair'] }));
});

test('magazyn historii: zapasowe źródło tylko dopisuje nowe dni i jest odrzucane przy niezgodności', () => {
  const st = [['2026-12-21', 100], ['2026-12-22', 101], ['2026-12-23', 102]].map(([d, c]) => ({ d, c, a: c }));
  const inc = [['2026-12-21', 100.2], ['2026-12-22', 101.1], ['2026-12-23', 102.3], ['2026-12-28', 105]].map(([d, c]) => ({ d, c, a: c }));
  const m = L.mergeHistory(st, inc);
  assert.deepEqual(m.series.map((p) => [p.d, p.c]), [['2026-12-21', 100], ['2026-12-22', 101], ['2026-12-23', 102.3], ['2026-12-28', 105]]);
  assert.equal(m.added, 1);
  assert.equal(m.overlap, 3);
  // źródło główne zastępuje całość
  assert.equal(L.mergeHistory(st, inc, { primary: true }).series[0].c, 100.2);
  // zła jednostka (np. GBP zamiast GBp) → odrzucenie
  assert.throws(() => L.mergeHistory(st, inc.map((p) => ({ ...p, c: p.c / 100 }))), /niezgodne/);
  // obcięcie okna
  assert.equal(L.mergeHistory(st, inc, { keepFrom: '2026-12-22' }).series.length, 3);
  assert.deepEqual(L.unpackHistory(L.packHistory(st)).map((p) => p.c), [100, 101, 102]);
});

test('putLast: kurs bieżący zastępuje świecę z tej samej daty, starszy jest ignorowany', () => {
  const s = [{ d: '2026-12-24', c: 1 }, { d: '2026-12-28', c: 2 }];
  L.putLast(s, { d: '2026-12-28', c: 3 });
  assert.deepEqual(s.map((p) => p.c), [1, 3]);
  L.putLast(s, { d: '2026-12-23', c: 9 });
  assert.equal(s.length, 2);
  L.putLast(s, { d: '2026-12-29', c: 4 });
  assert.deepEqual(s.map((p) => p.d), ['2026-12-24', '2026-12-28', '2026-12-29']);
});
