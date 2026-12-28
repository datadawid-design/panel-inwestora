/* Barometr: deterministyczne uśrednianie opinii. Jedna implementacja dla przeglądarki i testów (node). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Barometer = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TARGET_SOURCES = 30;      // docelowa liczba niezależnych źródeł na klasę
  var MIN_VOICES = 3;           // poniżej tego progu nie wydajemy sygnału
  var BUY_T = 0.35, SELL_T = -0.35, STRONG_T = 1.2;
  var FORECAST_CAP = 65;        // sygnał dotyczy przyszłości -> pewność nigdy powyżej 65

  function parseDate(s) {
    if (!s || typeof s !== 'string') return null;
    var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s);
    if (!m) return null;
    return Date.UTC(+m[1], +m[2] - 1, m[3] ? +m[3] : 15);
  }
  function daysBetween(a, b) {
    var x = parseDate(a), y = parseDate(b);
    if (x === null || y === null) return null;
    return Math.round((y - x) / 86400000);
  }
  /* Waga świeżości: nowsze analizy liczą się mocniej. Brak daty traktujemy jak analizę przeterminowaną. */
  function recencyWeight(date, asOf, stale) {
    var d = daysBetween(date, asOf);
    if (d === null) return 0.25;
    if (stale || d > 180) return 0.25;
    if (d > 90) return 0.5;
    if (d > 30) return 0.8;
    return 1;
  }
  function clampScore(s) {
    var n = Number(s);
    if (!isFinite(n)) return null;
    return Math.max(-2, Math.min(2, n));
  }
  function normSource(s) {
    return String(s || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9ąćęłńóśźż]+/g, ' ').trim();
  }
  /* Jedno źródło = jeden głos. Gdy to samo źródło wypowiada się kilka razy, uśredniamy jego oceny. */
  function dedupe(opinions, asOf) {
    var map = {}, order = [];
    (opinions || []).forEach(function (o) {
      var sc = clampScore(o && o.score);
      if (sc === null) return;
      var key = normSource(o.source) || String(o.url || '');
      if (!key) return;
      var w = recencyWeight(o.date, asOf, o.stale);
      if (!map[key]) { map[key] = { source: o.source, sum: 0, cnt: 0, w: 0, urls: [], latest: o.date || null }; order.push(key); }
      var e = map[key];
      e.sum += sc; e.cnt += 1; e.w = Math.max(e.w, w);
      if (o.url && e.urls.indexOf(o.url) < 0) e.urls.push(o.url);
      if (o.date && (!e.latest || o.date > e.latest)) e.latest = o.date;
    });
    return order.map(function (k) {
      var e = map[k];
      return { source: e.source, score: e.sum / e.cnt, weight: e.w, urls: e.urls, date: e.latest, mentions: e.cnt };
    });
  }
  function validConsensus(c) {
    if (!c) return null;
    if ([c.buy, c.hold, c.sell].some(function (x) { return x === null || x === undefined || x === ''; })) return null;
    var b = Number(c.buy), h = Number(c.hold), s = Number(c.sell);
    if (![b, h, s].every(function (x) { return isFinite(x) && x >= 0; })) return null;
    var n = b + h + s;
    if (n <= 0) return null;
    return { buy: b, hold: h, sell: s, n: n };
  }
  function labelFor(score) {
    if (score === null || score === undefined || !isFinite(score)) return { key: 'nd', pl: 'Za mało danych' };
    score = Math.round(score * 100) / 100;      // etykieta liczona z tej samej dokładności, którą widać w panelu
    if (score >= STRONG_T) return { key: 'buy', pl: 'Mocne kupuj' };
    if (score >= BUY_T) return { key: 'buy', pl: 'Kupuj' };
    if (score <= -STRONG_T) return { key: 'sell', pl: 'Mocne sprzedaj' };
    if (score <= SELL_T) return { key: 'sell', pl: 'Sprzedaj' };
    return { key: 'hold', pl: 'Trzymaj' };
  }
  /* opinions: [{source,url,date,score,stale}], consensus: {buy,hold,sell} (każdy analityk = 1 głos) */
  function compute(opinions, consensus, asOf) {
    var entries = dedupe(opinions, asOf);
    var cons = validConsensus(consensus);
    var wSum = 0, sSum = 0, buy = 0, hold = 0, sell = 0, freshW = 0;
    entries.forEach(function (e) {
      wSum += e.weight; sSum += e.weight * e.score;
      if (e.weight >= 0.8) freshW += e.weight;
      if (e.score >= BUY_T) buy++; else if (e.score <= SELL_T) sell++; else hold++;
    });
    var voices = entries.length;
    if (cons) {
      wSum += cons.n; sSum += cons.buy - cons.sell; freshW += cons.n;
      buy += cons.buy; hold += cons.hold; sell += cons.sell; voices += cons.n;
    }
    if (voices < MIN_VOICES || wSum <= 0) {
      return { ok: false, n: entries.length, voices: voices, analysts: cons ? cons.n : 0, score: null, label: labelFor(null),
        buy: buy, hold: hold, sell: sell, sd: null, coverage: Math.min(1, voices / TARGET_SOURCES), agreement: null, fresh: null, confidence: null, entries: entries };
    }
    var mean = sSum / wSum;
    var v = 0;
    entries.forEach(function (e) { v += e.weight * Math.pow(e.score - mean, 2); });
    if (cons) v += cons.buy * Math.pow(1 - mean, 2) + cons.hold * Math.pow(0 - mean, 2) + cons.sell * Math.pow(-1 - mean, 2);
    var sd = Math.sqrt(v / wSum);
    var coverage = Math.min(1, voices / TARGET_SOURCES);
    var agreement = 1 - Math.min(1, sd / 1.5);
    var fresh = freshW / wSum;
    var raw = 100 * (0.45 * coverage + 0.35 * agreement + 0.20 * fresh);
    return { ok: true, n: entries.length, voices: voices, analysts: cons ? cons.n : 0, score: mean, label: labelFor(mean),
      buy: buy, hold: hold, sell: sell, sd: sd, coverage: coverage, agreement: agreement, fresh: fresh,
      confidence: Math.round(Math.min(FORECAST_CAP, raw)), entries: entries };
  }
  return { compute: compute, dedupe: dedupe, recencyWeight: recencyWeight, labelFor: labelFor, daysBetween: daysBetween,
    normSource: normSource, TARGET_SOURCES: TARGET_SOURCES, MIN_VOICES: MIN_VOICES, BUY_T: BUY_T, SELL_T: SELL_T, FORECAST_CAP: FORECAST_CAP };
});
