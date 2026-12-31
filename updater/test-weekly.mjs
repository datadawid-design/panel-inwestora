// Testy cotygodniowej kontroli: node --test updater/test-weekly.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from './weekly-lib.mjs';

test('liczby w zapisie polskim i angielskim', () => {
  const n = W.numbersIn('Prowizja 0,29%, min. 14 zł; 1 000 000 zł; 24.25 EUR; 5 000,00 zł; 1,234.50 USD');
  for (const x of ['0.29', '14', '1000000', '24.25', '5000', '1234.5']) assert.ok(n.has(x), x);
  assert.ok(W.numbersIn('0,025% salda').has('0.025'));
  assert.ok(!W.numbersIn('0,025% salda').has('25'));
});
test('daty i godziny nie są stawkami', () => {
  assert.deepEqual(W.keyNumbers('Od 29.11.2026 opłata 0,025% salda; notowanie 23:11:58; od 1.01.2027 150 zł'), ['0.025', '150']);
  assert.deepEqual(W.keyNumbers('0 EUR prowizji i 1 EUR opłaty'), []);
});
test('status stawki', () => {
  const page = { ok: true, nums: W.numbersIn('Opłata: 0,20 % rocznie, minimum 5 zł') };
  assert.equal(W.costStatus('0,20% (min. 5 zł)', page).status, 'ok');
  assert.equal(W.costStatus('0,29% (min. 14 zł)', page).status, 'check');
  assert.deepEqual(W.costStatus('0,29% (min. 14 zł)', page).missing, ['0.29', '14']);
  assert.equal(W.costStatus('brak opłaty', page).status, 'ok_text');
  assert.equal(W.costStatus('0,20%', { ok: false, http: 403 }).status, 'blocked');
});
test('tabela rekomendacji BiznesRadar', () => {
  const html = '<title>Rekomendacje dla CD PROJEKT RED (CDR)- BiznesRadar.pl</title><table class="qTableFull contentList ralign recommendations"><tr><th>Rodzaj</th></tr>' +
    '<tr><td><span class="buy-big"> kupuj </span></td><td class="bvalue">374.08</td><td>304.80</td><td>22.73%</td><td>284.54</td><td>09 gru 2026 08:22</td><td>Mateusz Chrzanowski (Noble Securities)</td><td></td></tr>' +
    '<tr><td><span> trzymaj </span></td><td class="bvalue">298.79</td><td>304.80</td><td>-1.97%</td><td>275.18</td><td>30 lis 2026 07:40</td><td>Tomasz Rodak (BOS DM)</td><td></td></tr>' +
    '<tr><td><span> sprzedaj </span></td><td class="bvalue">200</td><td>304.80</td><td></td><td></td><td>02 sty 2025 07:40</td><td>X (Stary DM)</td><td></td></tr></table>';
  const rows = W.parseBiznesRadarRecs(html);
  assert.equal(rows.length, 3);
  assert.deepEqual([rows[0].bucket, rows[0].target, rows[0].date], ['buy', 374.08, '2026-12-09']);
  const c = W.consensusFromRecs(rows, '2026-12-31');
  assert.deepEqual([c.n_analysts, c.buy, c.hold, c.sell, c.target_avg], [2, 1, 1, 0, 336.44]);
  assert.deepEqual(W.parseBiznesRadarRecs('<title>Rekomendacje dla ALLEGRO.EU (ALE)- BiznesRadar.pl</title><p>brak</p>'), []);
  assert.equal(W.parseBiznesRadarRecs('<title>Błąd</title>'), null);
});
test('konsensus Nasdaq', () => {
  const c = W.parseNasdaqTarget({ data: { consensusOverview: { lowPriceTarget: 130, highPriceTarget: 360, priceTarget: 220.93, buy: 35, sell: 1, hold: 9 } } });
  assert.deepEqual([c.n_analysts, c.buy, c.hold, c.sell, c.target_avg], [45, 35, 9, 1, 220.93]);
  assert.equal(W.parseNasdaqTarget({ data: null }), null);
});
test('RSS i wybór publikacji', () => {
  const xml = '<rss><channel><item><title>Gold forecast 2027 raised - Reuters</title><link>https://news.google.com/a</link><pubDate>Mon, 28 Dec 2026 10:00:00 GMT</pubDate><source url="x">Reuters</source></item>' +
    '<item><title>Gold forecast 2027 raised - Yahoo</title><link>https://news.google.com/b</link><pubDate>Mon, 28 Dec 2026 11:00:00 GMT</pubDate><source url="y">Yahoo</source></item>' +
    '<item><title>Old outlook</title><link>https://news.google.com/c</link><pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate><source url="z">Z</source></item></channel></rss>';
  const items = W.parseRss(xml);
  assert.equal(items[0].title, 'Gold forecast 2027 raised');
  assert.equal(items[0].source, 'Reuters');
  const p = W.pickNews(items, { asOf: '2026-12-31', days: 7, max: 6 });
  assert.equal(p.length, 1); // duplikat tytułu i stara pozycja odrzucone
});
