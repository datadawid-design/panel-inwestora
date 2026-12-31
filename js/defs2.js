/* Kafle dodane w wersji publikowanej: puls i mapa rynku, trend z notowań, ranking miejsc zakupu, infografiki osobiste, stan aktualizacji. */
(function (root) {
  'use strict';
  var P = root.PanelDefs, defs = P.defs, H = P.helpers, M = root.Model, T = root.Tiles, el = T.el, fmt = T.fmtNum, pct = T.pctText, INK = T.INK;
  function ctx() { return root.Panel.ctx(); }
  function signed(n, d) { return n === null || n === undefined ? '–' : (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n), d === undefined ? 2 : d); }
  function zl(n, d) { return n === null || n === undefined ? 'brak danych' : fmt(n, d === undefined ? 0 : d) + '\u00a0zł'; }
  function pos(score) { return Math.max(0, Math.min(100, (Number(score) + 2) / 4 * 100)); }
  function dt(iso) { try { return new Date(iso).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(iso); } }
  function days(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
  var SRC_LIVE = 'Codzienna aktualizacja: skrypt w repozytorium (GitHub Actions, raz na dobę) pobiera notowania z Yahoo Finance, kursy walut i cenę złota z NBP, zapasowo CoinGecko, oraz indeks Fear & Greed z Alternative.me. Nie używa modelu językowego ani płatnych kluczy. Gdy źródło nie odpowiada, zostaje poprzednia wartość z oznaczeniem daty.';
  var SRC_TREND = SRC_LIVE + '\n\nTrend z notowań (od −2 do +2) = odległość ceny od średniej z 200 sesji + układ średnich 50 i 200 sesji + zmiana z 12 miesięcy bez ostatniego + korekta RSI(14). Od +0,35 „wzrostowy”, do −0,35 „spadkowy”. To opis kierunku cen, nie prognoza: w teście wstecznym na 12 miesiącach nie był trafniejszy niż sama częstość wzrostów i spadków.';
  var SRC_VENUES = 'Cenniki, tabele opłat i regulaminy otwarte 28.12.2026 przez analityków klas (adres przy każdej stawce). Ocena łączna = 40% koszt + 25% bezpieczeństwo + 15% oferta + 10% wygoda + 10% podatki, każda składowa w skali 0–10 z uzasadnieniem. Koszt liczony dla jednego, opisanego koszyka w każdej kategorii. Każdy plik sprawdził inny analityk niż autor; rozbieżności poprawiono. Cenniki się zmieniają — przed zakupem sprawdź aktualną tabelę opłat.';

  /* ================= PRZEGLĄD ================= */
  function pulseRows(v) {
    return H.classRows(v).map(function (r) {
      var its = v.items.filter(function (i) { return i.classId === r.id; });
      function md(k) { var m = H.median(its.map(function (i) { return i[k]; })); return m === null ? null : +m.toFixed(2); }
      r.d1 = md('d1'); r.w1 = md('w1'); r.m1 = md('m1'); r.liveN = its.filter(function (i) { return i.isLive; }).length; r.itemN = its.length;
      return r;
    });
  }
  defs.push({ id: 'pulse', tab: 'overview', title: 'Puls rynku: opinie i notowania', w: 60, h: 9, viz: { type: 'cards' }, options: { types: ['cards', 'table'] }, typeLabels: { cards: 'Karty pulsu' }, boxClass: 'pulse',
    result: function (v) { return { columns: [{ key: 'label', label: 'Klasa aktywów', type: 'text' }, { key: 'signalPl', label: 'Barometr opinii', type: 'signal' }, { key: 'score', label: 'Wynik opinii', type: 'num', digits: 2 }, { key: 'n', label: 'Źródła', type: 'num', digits: 0 }, { key: 'qPl', label: 'Trend z notowań', type: 'signal', keyKey: 'qKey' }, { key: 'q', label: 'Trend (−2..+2)', type: 'num', digits: 2, nullText: '–' }, { key: 'agreePl', label: 'Opinie a trend', type: 'text' }, { key: 'd1', label: 'Mediana 1 dzień', type: 'pct', nullText: '–' }, { key: 'w1', label: 'Mediana 1 tydz.', type: 'pct', nullText: '–' }, { key: 'm1', label: 'Mediana 1 mies.', type: 'pct' }, { key: 'liveN', label: 'Pozycje z notowaniami dziennymi', type: 'num', digits: 0 }],
      rows: pulseRows(v), aggregated: true, note: 'Biały znacznik = średnia opinii źródeł, fioletowy = kierunek notowań z ostatniej aktualizacji. Gdy się rozchodzą, analitycy widzą wartość tam, gdzie ceny na razie jej nie potwierdzają (albo odwrotnie).' }; },
    card: function (r, h) {
      var meter = h.el('div', { class: 'meter', role: 'img', 'aria-label': 'Skala od sprzedaj do kupuj. Opinie: ' + signed(r.score) + ', trend z notowań: ' + signed(r.q) });
      if (r.score !== null) meter.appendChild(h.el('i', { style: 'left:' + pos(r.score) + '%', title: 'Opinie: ' + signed(r.score) }));
      if (r.q !== null) meter.appendChild(h.el('i', { class: 'q', style: 'left:' + pos(r.q) + '%', title: 'Trend z notowań: ' + signed(r.q) }));
      return h.el('div', { class: 'pulse-card', style: '--c:' + r.color, 'data-testid': 'pulse-' + r.id }, [
        h.el('div', { class: 'top' }, [h.el('span', { class: 'ico', 'aria-hidden': 'true', text: r.short || '' }), h.el('span', { text: r.label })]),
        h.el('div', { class: 'big' }, [h.el('span', { text: signed(r.score) }), h.sigBadge(r.signal, r.signalPl)]),
        meter,
        h.el('div', { class: 'rowk' }, [h.el('span', { text: 'Notowania' }), h.el('b', { class: 'q-' + r.qKey, text: r.q === null ? 'brak' : r.qPl + ' ' + signed(r.q) })]),
        h.el('div', { class: 'rowk' }, [h.el('span', { text: 'Zgodność' }), h.el('b', { class: 'ag-' + r.agree, text: r.agreePl })]),
        h.el('div', { class: 'tri' }, [['1 dzień', r.d1], ['1 tydz.', r.w1], ['1 mies.', r.m1]].map(function (x) { return h.el('span', {}, [h.el('small', { text: x[0] }), h.el('b', { class: x[1] === null ? '' : x[1] > 0 ? 'pos' : x[1] < 0 ? 'neg' : '', text: x[1] === null ? '–' : pct(x[1], 1) })]); })),
        h.el('div', { class: 'rowk' }, [h.el('span', { text: 'Źródła opinii' }), h.el('b', { text: String(r.n) })])
      ]);
    },
    source: function () { return { text: H.SRC_OPINIONS + '\n\n' + SRC_TREND }; }, scopeNote: H.NA_RS });

  defs.push({ id: 'confirmed', tab: 'overview', title: 'Warte uwagi: opinie i notowania mówią to samo', w: 60, h: 8, viz: { type: 'cards' }, options: { types: ['cards', 'table'] }, typeLabels: { cards: 'Karty pozycji' }, boxClass: 'winners',
    result: function (v) { var rows = v.items.filter(function (i) { return i.baro.ok && i.voices >= 5 && i.signal === 'buy' && i.qKey === 'buy'; }).sort(function (a, b) { return b.score - a.score || b.q - a.q; }).slice(0, 8).map(function (i) { var ven = v.venues[i.classId], top = ven ? ven.rows.filter(function (r) { return !r.inactive && r.total !== null; })[0] : null; return { key: i.classId + ':' + i.id, name: i.name, ticker: i.ticker, classId: i.classId, classLabel: i.classLabel, color: i.color, score: +i.score.toFixed(2), voices: i.voices, q: i.q, m1: i.m1, y1: i.y1, risk: i.risk, where: top ? top.name : null, priceDate: i.priceDate }; });
      return { columns: [{ key: 'name', label: 'Pozycja', type: 'name', subKey: 'ticker' }, { key: 'classLabel', label: 'Klasa', type: 'text' }, { key: 'score', label: 'Opinie (−2..+2)', type: 'num', digits: 2 }, { key: 'voices', label: 'Głosy', type: 'num', digits: 0 }, { key: 'q', label: 'Trend z notowań (−2..+2)', type: 'num', digits: 2 }, { key: 'm1', label: '1 mies.', type: 'pct' }, { key: 'y1', label: '1 rok', type: 'pct' }, { key: 'risk', label: 'Ryzyko', type: 'risk' }, { key: 'where', label: 'Najwyżej oceniane miejsce zakupu w klasie', type: 'text', nullText: '–' }],
        rows: rows, note: 'Pozycje z co najmniej 5 głosami, sygnałem „kupuj” w opiniach i wzrostowym kierunkiem notowań — do ośmiu o najwyższym wyniku opinii. Zgodność dwóch sygnałów nie jest prognozą: w teście wstecznym sam trend nie dawał przewagi. Zwróć uwagę na ryzyko na karcie: większość tych pozycji to pojedyncze akcje.', empty: 'Przy tych filtrach żadna pozycja nie ma jednocześnie sygnału kupna w opiniach i wzrostowych notowań.' }; },
    card: function (r, h) { return h.el('button', { type: 'button', class: 'win', style: '--c:' + r.color, 'data-testid': 'confirmed-' + r.key, onclick: function () { root.Panel.open(r.key); } }, [
      h.el('span', { class: 'cl', text: r.classLabel + (r.risk === null ? '' : ' · ryzyko ' + r.risk + '/7') }), h.el('span', { class: 'nm', text: r.name }),
      h.el('span', { class: 'sc' }, ['opinie ', h.el('b', { text: signed(r.score) }), ' (' + r.voices + ' gł.) · notowania ', h.el('b', { text: signed(r.q) })]),
      h.el('span', { class: 'ru', text: '1 mies. ' + (r.m1 === null ? '–' : pct(r.m1, 1)) + ' · 1 rok ' + (r.y1 === null ? '–' : pct(r.y1, 1)) + (r.where ? ' · gdzie kupić: ' + r.where : '') })]); },
    source: function () { return { text: H.SRC_OPINIONS + '\n\n' + SRC_TREND + '\n\n' + SRC_VENUES }; } });

  var HEAT = [['d1', '1 dzień', 3], ['w1', '1 tydzień', 6], ['m1', '1 miesiąc', 10], ['m3', '3 miesiące', 20], ['y1', '1 rok', 40]];
  defs.push({ id: 'heat', tab: 'overview', title: 'Mapa rynku', w: 60, h: 13, viz: { type: 'cards' }, options: { types: ['cards', 'table'] }, typeLabels: { cards: 'Mapa cieplna' }, boxClass: 'heat',
    result: function (v) { return { columns: [{ key: 'classLabel', label: 'Klasa', type: 'text' }, { key: 'name', label: 'Pozycja', type: 'name', subKey: 'ticker' }, { key: 'd1', label: '1 dzień', type: 'pct', nullText: '–' }, { key: 'w1', label: '1 tydz.', type: 'pct', nullText: '–' }, { key: 'm1', label: '1 mies.', type: 'pct' }, { key: 'm3', label: '3 mies.', type: 'pct' }, { key: 'y1', label: '1 rok', type: 'pct' }, { key: 'priceDate', label: 'Data notowania', type: 'date' }],
      rows: v.items.slice().sort(function (a, b) { return M.CLASS_ORDER.indexOf(a.classId) - M.CLASS_ORDER.indexOf(b.classId) || (a.rank || 99) - (b.rank || 99); }), note: 'Kolor = zmiana ceny w wybranym okresie, w walucie notowania. Szare pole = brak notowań dla tego okresu (nie zamieniamy braków na zera). Kliknij pole, aby przejść do szczegółów pozycji.', empty: 'Żadna pozycja nie spełnia wybranych filtrów.' }; },
    before: function (res, h) {
      var k = ctx().heatMetric || 'm1', cur = HEAT.filter(function (x) { return x[0] === k; })[0] || HEAT[2];
      var seg = h.el('div', { class: 'seg', role: 'group', 'aria-label': 'Okres zmiany ceny' });
      HEAT.forEach(function (x) { seg.appendChild(h.el('button', { type: 'button', 'aria-pressed': x[0] === cur[0] ? 'true' : 'false', 'data-testid': 'heat-' + x[0], text: x[1], onclick: function () { root.Panel.setCtx('heatMetric', x[0]); } })); });
      var wrap = h.el('div', { class: 'heat' }, [h.el('div', { class: 'heat-scale' }, [seg, h.el('span', { text: '−' + cur[2] + '%' }), h.el('span', { class: 'ramp', 'aria-hidden': 'true' }), h.el('span', { text: '+' + cur[2] + '%' })])]);
      var by = {}, order = [];
      res.rows.forEach(function (r) { if (!by[r.classId]) { by[r.classId] = []; order.push(r.classId); } by[r.classId].push(r); });
      order.forEach(function (cid) {
        var cells = h.el('div', { class: 'heat-cells' });
        by[cid].forEach(function (r) {
          var v = r[cur[0]], col = h.heatColor(v, cur[2]);
          cells.appendChild(h.el('button', { type: 'button', class: 'heat-cell' + (col ? '' : ' na'), style: col ? 'background:' + col : null, title: r.name + ': ' + (v === null ? 'brak danych' : pct(v, 1)) + ' (' + cur[1] + ')', 'aria-label': r.name + ', ' + cur[1] + ': ' + (v === null ? 'brak danych' : pct(v, 1)), onclick: function () { root.Panel.open(r.classId + ':' + r.id); } }, [h.el('span', { class: 'n', text: r.ticker || r.name }), h.el('span', { class: 'v', text: v === null ? 'brak' : pct(v, 1) })]));
        });
        wrap.appendChild(h.el('div', { class: 'heat-row' }, [h.el('div', { class: 'lab' }, [h.el('i', { style: 'background:' + M.classColor(cid) }), M.classLabel(cid)]), cells]));
      });
      return res.rows.length ? wrap : null;
    },
    card: function () { return null; },
    source: function () { return { text: H.SRC_MARKET + '\n\n' + SRC_LIVE }; } });

  /* ================= TRENDY ================= */
  defs.push({ id: 'movers', tab: 'trends', title: 'Największe ruchy tygodnia', w: 34, h: 14, viz: { type: 'hbar', x: 'name', y: 'w1', sort: { key: 'w1', dir: 'desc' }, digits: 1, labels: true, colorByRow: true }, options: { types: ['hbar', 'table'], x: ['name'], y: ['w1'] },
    result: function (v) { var all = v.items.filter(function (i) { return i.w1 !== null && i.perfUnit === '%'; }).sort(function (a, b) { return b.w1 - a.w1; }); var pick = all.length > 14 ? all.slice(0, 7).concat(all.slice(-7)) : all;
      return { columns: [{ key: 'name', label: 'Pozycja', type: 'name', subKey: 'ticker' }, { key: 'classLabel', label: 'Klasa', type: 'text' }, { key: 'w1', label: 'Zmiana 1 tydz.', type: 'pct', unit: '%' }, { key: 'd1', label: '1 dzień', type: 'pct' }, { key: 'm1', label: '1 mies.', type: 'pct' }, { key: 'qPl', label: 'Trend z notowań', type: 'signal', keyKey: 'qKey' }, { key: 'priceDate', label: 'Data notowania', type: 'date' }],
        rows: pick.map(function (i) { return { name: i.name, ticker: i.ticker, classLabel: i.classLabel, classId: i.classId, w1: i.w1, d1: i.d1, m1: i.m1, qPl: i.qPl, qKey: i.qKey, priceDate: i.priceDate, color: i.w1 >= 0 ? INK.buy : INK.sell }; }),
        note: 'Siedem największych wzrostów i siedem największych spadków z ostatnich 7 dni wśród pozycji z notowaniami dziennymi (' + all.length + ').', empty: 'Brak notowań dziennych dla wybranych filtrów.' }; },
    source: function () { return { text: SRC_LIVE }; } });

  defs.push({ id: 'trend_dist', tab: 'trends', title: 'Kierunek notowań wg klasy', w: 26, h: 14, viz: { type: 'stacked', x: 'label', y: ['qBuy', 'qHold', 'qSell'], digits: 0 }, options: { types: ['stacked', 'table'], x: ['label'], y: ['qBuy', 'qHold', 'qSell'], multi: true },
    result: function (v) { return { columns: [{ key: 'label', label: 'Klasa aktywów', type: 'text' }, { key: 'qBuy', label: 'Wzrostowy', type: 'num', digits: 0, colorKey: 'buy' }, { key: 'qHold', label: 'Boczny', type: 'num', digits: 0, colorKey: 'hold' }, { key: 'qSell', label: 'Spadkowy', type: 'num', digits: 0, colorKey: 'sell' }, { key: 'q', label: 'Mediana trendu (−2..+2)', type: 'num', digits: 2 }, { key: 'qN', label: 'Pozycje z oceną', type: 'num', digits: 0 }],
      rows: v.classes.filter(function (c) { return c.on && c.qN > 0; }).map(function (c) { return { label: c.label, classId: c.id, qBuy: c.qBuy, qHold: c.qHold, qSell: c.qSell, q: c.q, qN: c.qN }; }), aggregated: true, note: 'Liczba pozycji w każdym kierunku według wzoru trendu. Ruchomości i większość nieruchomości nie mają notowań dziennych, więc ich tu nie ma.', empty: 'Brak notowań dziennych.' }; },
    source: function () { return { text: SRC_TREND }; }, scopeNote: H.NA_RS });

  /* ================= BAROMETR ================= */
  /* k_b_age zastąpiony kaflem k_b_week (data kontroli tygodniowej i data opinii instytucji). */
  H.kpi('k_b_same', 'barometer', 'Opinie zgodne z trendem', function (v) { var a = v.items.filter(function (i) { return i.agree !== 'nd'; }); return { value: a.filter(function (i) { return i.agree === 'same'; }).length, note: 'z ' + a.length + ' pozycji mających oba sygnały' }; }, SRC_TREND);
  H.kpi('k_b_opp', 'barometer', 'Opinie sprzeczne z trendem', function (v) { var a = v.items.filter(function (i) { return i.agree === 'opp'; }); return { value: a.length, note: a.length ? 'np. ' + a.slice(0, 3).map(function (i) { return i.ticker || i.name; }).join(', ') : 'brak przy tych filtrach' }; }, SRC_TREND);
  H.kpi('k_b_fg', 'barometer', 'Nastroje krypto (Fear & Greed)', function (v) { var f = v.live && v.live.macro && v.live.macro.fear_greed; var PL = { 'Extreme Fear': 'skrajny strach', 'Fear': 'strach', 'Neutral': 'neutralnie', 'Greed': 'chciwość', 'Extreme Greed': 'skrajna chciwość' }; return { value: f ? f.v : null, note: f ? (PL[f.label] || f.label) + ' · skala 0–100 · ' + f.d : 'brak odczytu' }; }, SRC_LIVE, H.NA_ALL);

  defs.push({ id: 'op_donut', tab: 'barometer', title: 'Co mówią źródła łącznie', w: 18, h: 13, viz: { type: 'donut', x: 'k', y: 'n', digits: 0 }, options: { types: ['donut', 'table'], x: ['k'], y: ['n'] },
    result: function (v) { var s = { buy: 0, hold: 0, sell: 0 }; v.classes.filter(function (c) { return c.on; }).forEach(function (c) { s.buy += c.baro.buy; s.hold += c.baro.hold; s.sell += c.baro.sell; });
      return { columns: [{ key: 'k', label: 'Stanowisko', type: 'text' }, { key: 'n', label: 'Liczba głosów', type: 'num', digits: 0 }], rows: [{ k: 'Kupuj', n: s.buy, color: INK.buy }, { k: 'Trzymaj', n: s.hold, color: INK.hold }, { k: 'Sprzedaj', n: s.sell, color: INK.sell }], centerLabel: 'głosów', aggregated: true, note: 'Suma głosów niezależnych źródeł we wszystkich wybranych klasach (jedno źródło = jeden głos w klasie).' }; },
    source: function (v) { return { text: H.SRC_OPINIONS, links: H.linksFrom(v.sources, 'url', 80) }; }, scopeNote: H.NA_RS });

  defs.push({ id: 'op_vs_trend', tab: 'barometer', title: 'Opinie a notowania: gdzie się zgadzają', w: 30, h: 14, viz: { type: 'scatter', x: 'score', y: 'q', digits: 2, xDigits: 2, colorByRow: true, min: -2, max: 2, quadrants: true }, options: { types: ['scatter', 'table'], x: ['score'], y: ['q'] },
    result: function (v) { var rows = v.items.filter(function (i) { return i.baro.ok && i.q !== null; }).map(function (i) { return { name: i.name, ticker: i.ticker, classId: i.classId, classLabel: i.classLabel, color: i.color, score: +i.score.toFixed(2), q: i.q, signalPl: i.signalPl, signal: i.signal, qPl: i.qPl, qKey: i.qKey, agreePl: i.agreePl }; });
      return { columns: [{ key: 'name', label: 'Pozycja', type: 'name', subKey: 'ticker' }, { key: 'classLabel', label: 'Klasa', type: 'text' }, { key: 'score', label: 'Opinie (−2..+2)', type: 'num', digits: 2 }, { key: 'signalPl', label: 'Barometr', type: 'signal' }, { key: 'q', label: 'Trend z notowań (−2..+2)', type: 'num', digits: 2 }, { key: 'qPl', label: 'Trend', type: 'signal', keyKey: 'qKey' }, { key: 'agreePl', label: 'Opinie a trend', type: 'text' }],
        rows: rows, legend: H.classLegend(rows), note: 'W prawo = lepsze opinie analityków; w górę = mocniejszy trend cen. Prawy górny róg: oba sygnały na plus. Prawy dolny: analitycy kupują, a ceny spadają — to najczęstszy układ dla kruszców i krypto w tej migawce.', empty: 'Żadna pozycja nie ma jednocześnie 3 głosów i notowań dziennych.' }; },
    source: function () { return { text: H.SRC_OPINIONS + '\n\n' + SRC_TREND }; } });

  defs.push({ id: 'backtest', tab: 'barometer', title: 'Czy trend z notowań się sprawdzał (12 mies.)', w: 30, h: 14, viz: { type: 'bar', x: 'label', y: ['hit_buy', 'up_all', 'hit_sell', 'down_all'], digits: 0 }, options: { types: ['bar', 'table'], x: ['label'], y: ['hit_buy', 'up_all', 'hit_sell', 'down_all'], multi: true },
    result: function (v) { var rows = v.classes.filter(function (c) { return c.on && c.backtest && c.backtest.n; }).map(function (c) { var b = c.backtest; return { label: c.label, classId: c.id, hit_buy: b.hit_buy, up_all: b.up_all, hit_sell: b.hit_sell, down_all: b.down_all, avg_buy: b.avg_fwd_buy, avg_sell: b.avg_fwd_sell, avg_all: b.avg_fwd_all, n: b.n, n_buy: b.n_buy, n_sell: b.n_sell }; });
      return { columns: [{ key: 'label', label: 'Klasa aktywów', type: 'text' }, { key: 'hit_buy', label: 'Trafność „wzrostowy”', type: 'num', digits: 1, unit: '%', colorKey: 'buy' }, { key: 'up_all', label: 'Odsetek wzrostów ogółem', type: 'num', digits: 1, unit: '%', colorKey: 'baseline' }, { key: 'hit_sell', label: 'Trafność „spadkowy”', type: 'num', digits: 1, unit: '%', colorKey: 'sell' }, { key: 'down_all', label: 'Odsetek spadków ogółem', type: 'num', digits: 1, unit: '%', colorKey: 'violet' }, { key: 'avg_buy', label: 'Śr. zwrot 30 dni po „wzrostowy”', type: 'pct' }, { key: 'avg_sell', label: 'Śr. zwrot 30 dni po „spadkowy”', type: 'pct' }, { key: 'avg_all', label: 'Śr. zwrot 30 dni ogółem', type: 'pct' }, { key: 'n', label: 'Obserwacje', type: 'num', digits: 0 }],
        rows: rows, aggregated: true, note: 'Sygnał jest coś wart tylko wtedy, gdy zielony słupek jest wyraźnie wyższy od szarego (a czerwony od fioletowego). W większości klas są niemal równe, a w kryptowalutach sygnał „wzrostowy” wypadał dużo gorzej — dlatego trend pokazujemy obok opinii i nie wliczamy go do barometru. Okna 30-dniowe nakładają się, więc obserwacje nie są niezależne.', empty: 'Brak wyników testu wstecznego.' }; },
    source: function () { return { text: SRC_TREND }; }, scopeNote: H.NA_RS });

  /* ================= GDZIE KUPIĆ ================= */
  function vc(v) { var id = ctx().venueClass || 'etf'; return v.venues[id] || v.venues[Object.keys(v.venues)[0]] || { rows: [], rates: [], claims: [], gaps: [], storage: [], label: '', basket: '' }; }
  function active(c) { return c.rows.filter(function (r) { return !r.inactive && r.total !== null; }); }
  H.kpi('v_k_n', 'venues', 'Porównane miejsca', function (v) { var n = 0, k = 0; Object.keys(v.venues).forEach(function (id) { n += v.venues[id].rows.length; k++; }); return { value: n, note: 'w ' + k + ' kategoriach, stan cenników 28.12.2026' }; }, SRC_VENUES, H.NA_ALL);
  H.kpi('v_k_rates', 'venues', 'Stawki z adresem cennika', function (v) { var n = 0; Object.keys(v.venues).forEach(function (id) { n += v.venues[id].rates.filter(function (r) { return T.safeUrl(r.url); }).length; }); return { value: n, note: 'każda z datą sprawdzenia i oceną pewności' }; }, SRC_VENUES, H.NA_ALL);
  H.kpi('v_k_best', 'venues', 'Najlepsza ocena w kategorii', function (v) { var c = vc(v), a = active(c)[0]; return { value: a ? a.total : null, digits: 2, note: a ? a.name + ' · ' + c.label : 'brak danych' }; }, SRC_VENUES, H.NA_ALL);
  H.kpi('v_k_cheap', 'venues', 'Najniższy koszt koszyka', function (v) { var c = vc(v), a = active(c).filter(function (r) { return r.exampleCost !== null; }).sort(function (x, y) { return x.exampleCost - y.exampleCost; })[0]; return { value: a ? a.exampleCost : null, digits: 2, unit: 'zł', note: a ? a.name + (c.costPartial ? ' · znana część kosztu' : '') : 'koszyk bez wyceny liczbowej' }; }, SRC_VENUES, H.NA_ALL);

  defs.push({ id: 'v_winners', tab: 'venues', title: 'Najlepsze miejsce w każdej kategorii', w: 60, h: 9, viz: { type: 'cards' }, options: { types: ['cards', 'table'] }, typeLabels: { cards: 'Karty zwycięzców' }, boxClass: 'winners',
    result: function (v) { var rows = M.VENUE_ORDER.filter(function (id) { return v.venues[id]; }).map(function (id) { var c = v.venues[id], a = active(c); return { classId: id, label: c.label, color: c.color, winner: a[0] ? a[0].name : null, total: a[0] ? a[0].total : null, runner: a[1] ? a[1].name : null, runnerTotal: a[1] ? a[1].total : null, third: a[2] ? a[2].name : null, n: c.rows.length }; });
      return { columns: [{ key: 'label', label: 'Kategoria', type: 'text' }, { key: 'winner', label: 'Najwyższa ocena', type: 'text' }, { key: 'total', label: 'Ocena (0–10)', type: 'num', digits: 2 }, { key: 'runner', label: 'Drugie miejsce', type: 'text' }, { key: 'runnerTotal', label: 'Ocena drugiego', type: 'num', digits: 2 }, { key: 'third', label: 'Trzecie miejsce', type: 'text' }, { key: 'n', label: 'Porównane miejsca', type: 'num', digits: 0 }], rows: rows, aggregated: true, note: 'Kliknij kartę, aby zobaczyć pełny ranking, koszty i ostrzeżenia dla tej kategorii. Ocena zależy od przyjętego koszyka i wag — przy innej kwocie lub innym produkcie kolejność może być inna.' }; },
    card: function (r, h) { var on = (ctx().venueClass || 'etf') === r.classId; return h.el('button', { type: 'button', class: 'win', style: '--c:' + r.color, 'aria-pressed': on ? 'true' : 'false', 'data-testid': 'venue-class-' + r.classId, onclick: function () { root.Panel.setCtx('venueClass', r.classId, true); } }, [
      h.el('span', { class: 'cl', text: r.label }), h.el('span', { class: 'nm', text: r.winner || 'brak oceny' }),
      h.el('span', { class: 'sc' }, [h.el('b', { text: r.total === null ? '–' : fmt(r.total, 2) }), ' / 10 · ' + r.n + ' miejsc']),
      h.el('span', { class: 'ru', text: r.runner ? 'Dalej: ' + r.runner + (r.third ? ', ' + r.third : '') : '' })]); },
    source: function () { return { text: SRC_VENUES }; }, scopeNote: H.NA_ALL });

  var CRIT = ['cost', 'safety', 'range', 'convenience', 'tax'];
  var VCOLS = [{ key: 'rank', label: 'Miejsce', type: 'num', digits: 0, nullText: '–' }, { key: 'name', label: 'Gdzie', type: 'link', urlKey: 'url' }, { key: 'typePl', label: 'Rodzaj', type: 'text' }, { key: 'total', label: 'Ocena łączna (0–10)', type: 'num', digits: 2, nullText: 'nieaktywne' }, { key: 'cost', label: 'Koszt', type: 'num', digits: 0 }, { key: 'safety', label: 'Bezpieczeństwo', type: 'num', digits: 0 }, { key: 'range', label: 'Oferta', type: 'num', digits: 0 }, { key: 'convenience', label: 'Wygoda', type: 'num', digits: 0 }, { key: 'tax', label: 'Podatki', type: 'num', digits: 0 }, { key: 'exampleCost', label: 'Koszt koszyka', type: 'num', digits: 2, unit: 'zł', nullText: 'bez wyceny' }, { key: 'examplePct', label: 'Koszt koszyka (% kwoty)', type: 'num', digits: 2, unit: '%', hidden: true, nullText: '–' }, { key: 'exampleText', label: 'Jak policzono koszt', type: 'text', hidden: true }, { key: 'bestFor', label: 'Najlepsze do', type: 'text', hidden: true }, { key: 'regulation', label: 'Nadzór i ochrona', type: 'text', hidden: true }, { key: 'taxText', label: 'Podatki — opis', type: 'text', hidden: true }, { key: 'ikeIkze', label: 'IKE / IKZE', type: 'text', hidden: true }, { key: 'url', label: 'Adres', type: 'text', hidden: true }, { key: 'confidence', label: 'Pewność danych', type: 'conf' }];
  defs.push({ id: 'v_rank', tab: 'venues', title: 'Ranking miejsc zakupu', w: 60, h: 20, viz: { type: 'cards', sort: null, pageSize: 10 }, options: { types: ['cards', 'table'] }, typeLabels: { cards: 'Ranking z ocenami' }, boxClass: 'rank',
    result: function (v) { var c = vc(v); return { columns: VCOLS, rows: c.rows, cls: c, note: 'Ocena łączna = 40% koszt + 25% bezpieczeństwo + 15% oferta + 10% wygoda + 10% podatki. ' + (c.costPartial ? 'W tej kategorii „koszt koszyka” to tylko znana część kosztu wejścia — bez wypłaty na własny portfel i opłat zmiennych. ' : '') + 'Uzasadnienie każdej składowej jest w widoku tabeli i w eksporcie CSV.', empty: 'Brak rankingu dla tej kategorii.' }; },
    before: function (res, h) { var c = res.cls; return h.el('div', { class: 'rank-head', style: '--c:' + c.color }, [h.el('h3', { text: c.label }), c.basket ? h.el('p', {}, [h.el('span', { class: 'k', text: 'Koszyk porównawczy: ' }), c.basket]) : null]); },
    card: function (r, h, i) {
      if (!ctx().venueAll && i >= 6) return null;
      var u = h.safeUrl(r.url);
      var bars = h.el('div', { class: 'rank-bars' });
      CRIT.forEach(function (k) { var val = r[k]; bars.appendChild(h.el('div', { class: 'rank-bar', title: (r.basis && r.basis[k]) || '' }, [h.el('span', { text: M.VENUE_CRIT_PL[k] }), h.el('span', { class: 'trk' }, [h.el('i', { style: 'width:' + (val === null ? 0 : val * 10) + '%;background:' + (val >= 8 ? INK.buy : val >= 5 ? INK.hold : INK.sell) })]), h.el('b', { text: val === null ? '–' : String(val) })])); });
      var more = h.el('div', { class: 'rank-more' });
      if (r.regulation) more.appendChild(h.el('span', {}, [h.el('b', { text: 'Nadzór: ' }), r.regulation]));
      if (r.taxText) more.appendChild(h.el('span', {}, [h.el('b', { text: 'Podatki: ' }), r.taxText]));
      if (r.ikeIkze && !/^(brak|nie dotyczy)$/i.test(r.ikeIkze)) more.appendChild(h.el('span', {}, [h.el('b', { text: 'IKE / IKZE: ' }), r.ikeIkze]));
      r.risks.concat(r.cons).slice(0, 3).forEach(function (w) { more.appendChild(h.el('span', { class: 'warnt', text: 'Uwaga: ' + w })); });
      if (r.fit) more.appendChild(h.el('span', { class: 'fit' }, [h.el('b', { text: 'Dla Ciebie: ' }), r.fit]));
      more.appendChild(h.confBadge(r.confidence));
      return h.el('div', { class: 'rank-row' + (r.rank === 1 ? ' top1' : '') + (r.inactive ? ' off' : ''), 'data-testid': 'venue-' + r.id }, [
        h.el('div', { class: 'rank-no', text: r.rank === null ? '–' : String(r.rank) }),
        h.el('div', { class: 'rank-main' }, [
          h.el('h3', {}, [u ? h.el('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: r.name }) : r.name, r.typePl ? h.el('span', { class: 'chip', text: r.typePl }) : null, r.hasAccount ? h.el('span', { class: 'chip own', text: 'masz tu konto' }) : null, r.inactive ? h.el('span', { class: 'chip bad', text: 'nieaktywne' }) : null]),
          r.bestFor ? h.el('p', { text: r.bestFor }) : null,
          h.el('p', { class: 'k' }, [h.el('b', { text: r.exampleCost === null ? 'Koszt koszyka: bez wyceny liczbowej. ' : (r.costPartial ? 'Znana część kosztu: ' : 'Koszt koszyka: ') + zl(r.exampleCost, 2) + (r.examplePct === null ? '. ' : ' (' + fmt(r.examplePct, 2) + '%). ') }), r.exampleText])]),
        bars,
        h.el('div', { class: 'rank-score' }, [h.el('div', { class: 's', text: r.total === null ? '–' : fmt(r.total, 2) }), h.el('div', { class: 'l', text: 'na 10' })]),
        more]);
    },
    after: function (res, h) { if (res.rows.length <= 6) return null; var all = !!ctx().venueAll; return h.el('button', { type: 'button', class: 'btn', 'data-testid': 'venue-toggle', text: all ? 'Pokaż tylko 6 najlepszych' : 'Pokaż wszystkie miejsca (' + res.rows.length + ')', onclick: function () { root.Panel.setCtx('venueAll', !all); } }); },
    source: function (v) { var c = vc(v); return { text: SRC_VENUES, links: H.linksFrom(c.rates, 'url', 80) }; }, scopeNote: H.NA_ALL });

  defs.push({ id: 'v_radar', tab: 'venues', title: 'Profil czterech najlepszych', w: 22, h: 13, viz: { type: 'radar', x: 'name', y: CRIT, limit: 4 }, options: { types: ['radar', 'table'], x: ['name'] },
    result: function (v) { var c = vc(v); return { columns: [VCOLS[1], VCOLS[3], VCOLS[4], VCOLS[5], VCOLS[6], VCOLS[7], VCOLS[8]], rows: active(c).slice(0, 4), aggregated: true, note: c.label + ': im większe pole, tym lepiej. Każda oś to ocena 0–10.', empty: 'Brak ocen w tej kategorii.' }; },
    source: function () { return { text: SRC_VENUES }; }, scopeNote: H.NA_ALL });

  defs.push({ id: 'v_weights', tab: 'venues', title: 'Z czego składa się ocena', w: 14, h: 13, viz: { type: 'donut', x: 'k', y: 'w', digits: 0 }, options: { types: ['donut', 'table'], x: ['k'], y: ['w'] },
    result: function () { var cols = [INK.action, INK.violet, '#60A5FA', INK.hold, '#F472B6']; return { columns: [{ key: 'k', label: 'Składowa', type: 'text' }, { key: 'w', label: 'Waga', type: 'num', digits: 0, unit: '%' }, { key: 'd', label: 'Co oceniamy', type: 'text', wrap: true }], centerLabel: 'wag',
      rows: [{ k: 'Koszt', w: 40, d: 'Łączny koszt opisanego koszyka: prowizje, przewalutowanie, spread, opłaty roczne.' }, { k: 'Bezpieczeństwo', w: 25, d: 'Nadzór, system rekompensat lub gwarancji, oddzielenie aktywów klienta.' }, { k: 'Oferta', w: 15, d: 'Czy są tam produkty z tego panelu i jak szeroki jest wybór.' }, { k: 'Wygoda', w: 10, d: 'Język, wpłaty w PLN, aplikacja, czas otwarcia rachunku.' }, { k: 'Podatki', w: 10, d: 'PIT-8C lub samodzielne rozliczenie, dostęp do IKE i IKZE.' }].map(function (r, i) { r.color = cols[i]; return r; }), aggregated: true }; },
    source: function () { return { text: SRC_VENUES }; }, scopeNote: H.NA_ALL });

  defs.push({ id: 'v_cost', tab: 'venues', title: 'Koszt tego samego koszyka', w: 24, h: 13, viz: { type: 'hbar', x: 'name', y: 'exampleCost', sort: { key: 'exampleCost', dir: 'asc' }, digits: 2, labels: true, colorByRow: true }, options: { types: ['hbar', 'table'], x: ['name'], y: ['exampleCost', 'examplePct'] },
    result: function (v) { var c = vc(v); var rows = c.rows.filter(function (r) { return !r.inactive; }).map(function (r) { return { name: r.name, url: r.url, exampleCost: r.exampleCost, examplePct: r.examplePct, exampleText: r.exampleText, color: c.color }; });
      return { columns: [{ key: 'name', label: 'Gdzie', type: 'link', urlKey: 'url' }, { key: 'exampleCost', label: c.costPartial ? 'Znana część kosztu' : 'Koszt koszyka', type: 'num', digits: 2, unit: 'zł', nullText: 'bez wyceny' }, { key: 'examplePct', label: 'Jako % kwoty', type: 'num', digits: 2, unit: '%', nullText: '–' }, { key: 'exampleText', label: 'Jak policzono', type: 'text', wrap: true, wide: true, clamp: 2 }], rows: rows, aggregated: true,
        note: 'Koszyk opisany nad rankingiem. ' + (c.costPartial ? 'Słupki pokazują tylko znaną część kosztu wejścia, bez wypłaty na własny portfel i opłat zmiennych.' : 'Niższy słupek = taniej.'), empty: 'Brak wycen liczbowych w tej kategorii.' }; },
    source: function (v) { return { text: SRC_VENUES, links: H.linksFrom(vc(v).rates, 'url', 60) }; }, scopeNote: H.NA_ALL });

  defs.push({ id: 'v_rates', tab: 'venues', title: 'Stawki z cenników', w: 60, h: 15, viz: { type: 'table', sort: null, pageSize: 8 }, options: { types: ['table'] },
    result: function (v) { var c = vc(v); return { columns: [{ key: 'venue', label: 'Gdzie', type: 'text' }, { key: 'what', label: 'Opłata', type: 'text', wrap: true }, { key: 'value', label: 'Stawka', type: 'text', wrap: true, wide: true, clamp: 3 }, { key: 'src', label: 'Cennik', type: 'link', urlKey: 'url' }, { key: 'url', label: 'Adres cennika', type: 'text', hidden: true }, { key: 'checked', label: 'Sprawdzono', type: 'date' }, { key: 'auto', label: 'Kontrola tygodniowa', type: 'text', wrap: true }, { key: 'confidence', label: 'Pewność', type: 'conf' }], rows: c.rates.map(function (r) { r.src = T.safeUrl(r.url) ? T.host(r.url) : ''; return r; }), note: c.label + ': ' + c.rates.length + ' stawek. Pewność poniżej 90 oznacza, że stawka wynika z interpretacji tabeli albo strona nie pokazała jej wprost.' + (root.PANEL_WEEKLY ? ' Kontrola tygodniowa ' + root.PANEL_WEEKLY.date + ': automat otwiera cennik i sprawdza, czy liczby ze stawki nadal na nim są; „do sprawdzenia” znaczy, że stawka mogła się zmienić.' : ''), empty: 'Brak stawek dla tej kategorii.' }; },
    source: function (v) { return { text: SRC_VENUES, links: H.linksFrom(vc(v).rates, 'url', 120) }; }, scopeNote: H.NA_ALL });

  defs.push({ id: 'v_notes', tab: 'venues', title: 'Wnioski, zastrzeżenia i braki', w: 60, h: 12, viz: { type: 'cards' }, options: { types: ['cards', 'table'] },
    result: function (v) { var c = vc(v), rows = [];
      if (c.summary) rows.push({ section: 'Wniosek', text: c.summary, confidence: null, basis: '', sources: [] });
      c.claims.forEach(function (x) { rows.push({ section: 'Teza', text: x.text, confidence: x.confidence, basis: x.basis, sources: x.sources }); });
      c.storage.forEach(function (x) { rows.push({ section: 'Przechowanie', text: (x.what_pl || '') + ': ' + (x.value_pl || ''), confidence: M.num(x.confidence), basis: '', sources: x.source_url ? [x.source_url] : [] }); });
      if (c.transfer && typeof c.transfer === 'object') Object.keys(c.transfer).forEach(function (k) { rows.push({ section: 'Przeniesienie z obecnej instytucji — ' + k, text: String(c.transfer[k]), confidence: null, basis: '', sources: [] }); });
      c.gaps.forEach(function (g) { rows.push({ section: 'Czego nie potwierdzono', text: g, confidence: null, basis: '', sources: [] }); });
      return { columns: [{ key: 'section', label: 'Rodzaj', type: 'text' }, { key: 'text', label: 'Treść', type: 'text', wrap: true, wide: true }, { key: 'confidence', label: 'Pewność', type: 'conf', nullText: '–' }, { key: 'basis', label: 'Podstawa', type: 'text', wrap: true }, { key: 'sources', label: 'Źródła', type: 'links' }], rows: rows, empty: 'Brak uwag dla tej kategorii.' }; },
    card: function (r, h) { return h.el('div', { class: 'cardrow' + (r.section === 'Czego nie potwierdzono' ? ' gap' : '') }, [h.el('h3', { text: r.section }), h.el('p', { text: r.text }), r.basis ? h.el('p', { class: 'k', text: 'Podstawa: ' + r.basis }) : null, (r.confidence !== null || r.sources.length) ? h.el('div', { class: 'meta' }, [r.confidence !== null ? h.confBadge(r.confidence) : null, r.sources.length ? h.links(r.sources) : null]) : null]); },
    source: function (v) { return { text: SRC_VENUES, links: H.linksFrom(vc(v).claims, 'sources', 60) }; }, scopeNote: H.NA_ALL });

  /* ================= MOJE DECYZJE (część szyfrowana) ================= */
  function bulletRows(v) {
    var c = v.personal.calc, m = v.metalsCtx, rows = [], lv = root.PANEL_LIVE || {};
    if (m && m.positions) {
      var usd = lv.fx && lv.fx.USDPLN && lv.fx.USDPLN.v, spot = 0, ok = !!usd, dates = [];
      m.positions.forEach(function (p) { var it = lv.items && lv.items['metals:' + p.ticker]; if (!it || it.currency !== 'USD' || !isFinite(it.price)) { ok = false; return; } spot += p.quantity * it.price * usd; dates.push(it.date); });
      var now = ok ? Math.round(spot * 100) / 100 : m.total_spot_latest_pln, buyback = m.total_buyback_pln, paid = m.paid_pln;
      rows.push({ id: 'kr', title: 'Krugerrandy: ' + m.positions.map(function (p) { return p.quantity + ' × ' + p.name; }).join(' + '), sub: 'zakup ' + m.purchase_date, unit: 'zł', paid: paid, now: now, low: buyback, high: null, color: M.classColor('metals'),
        min: Math.min(now, buyback, paid) * 0.985, max: Math.max(now, buyback, paid) * 1.012, fill: [Math.min(now, paid), Math.max(now, paid)], fillColor: now >= paid ? INK.buy : INK.sell, marks: [{ v: paid, label: 'zapłacono', up: true, color: INK.text }, { v: buyback, label: 'skup u dealera 28.12', up: false, color: INK.hold }, { v: now, label: 'kruszec dziś', up: true, color: INK.violet }],
        text: 'Wartość samego kruszcu' + (ok ? ' wg notowań kontraktów z ' + dates[0] + ' i kursu NBP' : ' wg migawki z 28.12.2026') + ': ' + zl(now, 2) + ', czyli ' + pct(100 * (now / paid - 1), 1) + ' wobec zapłaconej kwoty. Skup u dealera (odczyt z 28.12.2026, nie odświeża się automatycznie): ' + zl(buyback, 2) + '. Różnica wobec zapłaconej kwoty to głównie VAT i marża na srebrze. Oś nie zaczyna się od zera.', confidence: ok ? 85 : 80 });
    }
    if (c && c.flat) { var f = c.flat;
      rows.push({ id: 'flat', title: f.name, sub: 'zakup ' + f.buy_date + ' · akt sprzedaży planowany ' + f.deed_date, unit: 'zł', paid: f.buy_pln, now: f.proposed_pln, low: f.val_lo_pln, high: f.val_hi_pln, color: M.classColor('realestate'),
        min: 400000, max: 800000, fill: [f.val_lo_pln, f.val_hi_pln], marks: [{ v: f.buy_pln, label: 'cena zakupu', up: true, color: INK.text }, { v: f.proposed_pln, label: 'propozycja pośrednika', up: false, color: INK.hold }],
        text: 'Przedział wyceny pośrednika z ' + f.valuation_date + ' to ' + zl(f.val_lo_pln) + '–' + zl(f.val_hi_pln) + ', czyli ' + pct(100 * (f.val_lo_pln / f.buy_pln - 1), 0) + ' do ' + pct(100 * (f.val_hi_pln / f.buy_pln - 1), 0) + ' ponad cenę zakupu. Faktycznej ceny sprzedaży nie ma w dokumentach.', confidence: f.confidence });
    }
    if (c && c.pension) { var p = c.pension;
      [['IKE', p.ike_paid, p.ike_limit, p.ike_limit_next], ['IKZE', p.ikze_paid, p.ikze_limit, p.ikze_limit_next]].forEach(function (x) {
        rows.push({ id: x[0].toLowerCase(), title: x[0] + ' ' + p.year + ' — ' + p.institution, sub: 'wpłata ' + p.paid_date, unit: 'zł', paid: x[1], now: x[1], low: x[2], high: x[3], color: M.classColor('pension'),
          min: 0, max: x[3] * 1.04, fill: [0, x[1]], marks: [{ v: x[2], label: 'limit ' + p.year, up: true, color: INK.text }, { v: x[3], label: 'limit ' + p.next_year, up: false, color: INK.violet }],
          text: 'Wykorzystano ' + fmt(100 * x[1] / x[2], 0) + '% limitu ' + p.year + '. Od 1.01.' + p.next_year + ' limit rośnie do ' + zl(x[3], 2) + ' (o ' + zl(x[3] - x[2], 2) + ').', confidence: p.confidence_2026 }); });
    }
    return rows;
  }
  defs.push({ id: 'me_bullets', tab: 'me', title: 'Twoje pozycje na tle rynku i limitów', w: 36, h: 15, viz: { type: 'cards' }, options: { types: ['cards', 'table'] }, typeLabels: { cards: 'Paski porównawcze' }, boxClass: 'bullets',
    result: function (v) { return { columns: [{ key: 'title', label: 'Pozycja', type: 'text', wrap: true }, { key: 'paid', label: 'Zapłacono / wpłacono', type: 'num', digits: 2, unit: 'zł' }, { key: 'now', label: 'Wartość odniesienia', type: 'num', digits: 2, unit: 'zł' }, { key: 'low', label: 'Dolna granica / limit', type: 'num', digits: 2, unit: 'zł', nullText: '–' }, { key: 'high', label: 'Górna granica / limit następny', type: 'num', digits: 2, unit: 'zł', nullText: '–' }, { key: 'text', label: 'Opis', type: 'text', wrap: true, wide: true }, { key: 'confidence', label: 'Pewność', type: 'conf' }], rows: bulletRows(v), note: 'Tylko pozycje, dla których w dokumentach są kwoty. Wartość kruszcu przelicza się po każdej dobowej aktualizacji notowań.', empty: 'Brak pozycji z udokumentowaną kwotą.' }; },
    card: function (r, h) {
      function x(v) { return Math.max(0, Math.min(100, 100 * (v - r.min) / (r.max - r.min))); }
      var track = h.el('div', { class: 'track', role: 'img', 'aria-label': r.title + '. ' + r.text });
      var a = r.fill[0] === null ? 0 : x(r.fill[0]), b = x(r.fill[1]);
      track.appendChild(h.el('span', { class: 'fill', style: 'left:' + a + '%;width:' + Math.max(0.5, b - a) + '%;background:color-mix(in srgb, ' + (r.fillColor || r.color) + ' 45%, transparent)' }));
      r.marks.forEach(function (m) { var px = x(m.v); track.appendChild(h.el('span', { class: 'mk', style: 'left:' + px + '%;background:' + m.color })); track.appendChild(h.el('span', { class: 'lb ' + (m.up ? 'up' : 'dn') + (px < 14 ? ' l' : px > 86 ? ' r' : ''), style: 'left:' + px + '%' }, [m.label + ' ', h.el('b', { text: fmt(m.v, 0) })])); });
      return h.el('div', { class: 'bullet', 'data-testid': 'bullet-' + r.id }, [h.el('h3', {}, [r.title, h.el('small', { text: r.sub })]), track, h.el('p', { text: r.text }), h.confBadge(r.confidence)]);
    },
    source: function (v) { var c = v.personal.calc; return { text: H.SRC_PERSONAL + '\n\n' + SRC_LIVE + (c && c.flat ? '\n\nMieszkanie: ' + c.flat.basis_pl : '') + (c && c.pension ? '\n\nIKE i IKZE: ' + c.pension.basis_pl : ''), links: c && c.pension ? c.pension.sources.map(function (u) { return { url: u }; }) : [] }; }, scopeNote: H.NA_ALL });

  defs.push({ id: 'me_amounts', tab: 'me', title: 'Udokumentowane zakupy i wpłaty wg klasy', w: 24, h: 15, viz: { type: 'donut', x: 'classLabel', y: 'sum', digits: 0 }, options: { types: ['donut', 'hbar', 'table'], x: ['classLabel'], y: ['sum', 'count'] },
    result: function (v) { var by = {}; v.personal.decisions.forEach(function (d) { if (d.amount === null || !(d.amount > 0) || d.currency !== 'PLN' || (d.action !== 'buy' && d.action !== 'deposit')) return; if (!by[d.classId]) by[d.classId] = { classId: d.classId, classLabel: d.classLabel, color: M.classColor(d.classId), sum: 0, count: 0 }; by[d.classId].sum += d.amount; by[d.classId].count++; });
      return { columns: [{ key: 'classLabel', label: 'Klasa', type: 'text' }, { key: 'sum', label: 'Suma kwot z dokumentów', type: 'num', digits: 2, unit: 'zł' }, { key: 'count', label: 'Liczba decyzji z kwotą', type: 'num', digits: 0 }], rows: Object.keys(by).map(function (k) { by[k].sum = Math.round(by[k].sum * 100) / 100; return by[k]; }).sort(function (a, b) { return b.sum - a.sum; }), centerLabel: 'w dokumentach', aggregated: true, note: 'Suma kwot zakupów i wpłat, które mają dokument z kwotą (od 2020 r.). To nie jest wartość portfela: brakuje sald rachunków maklerskich i funduszy, a nieruchomości dominują, bo ich ceny są znane.', empty: 'Brak decyzji z kwotą dla wybranych klas.' }; },
    source: function () { return { text: H.SRC_PERSONAL }; }, scopeNote: H.NA_RS });

  /* ================= METODA I JAKOŚĆ ================= */
  defs.push({ id: 'pipeline', tab: 'method', title: 'Skąd biorą się liczby i jak często się zmieniają', w: 60, h: 8, viz: { type: 'cards' }, options: { types: ['cards', 'table'] }, typeLabels: { cards: 'Schemat' }, boxClass: 'steps',
    result: function (v) { var L = v.live, n = v.sources.length;
      var rows = [
        { h: 'Opinie i analizy', t: n + ' opinii z ' + v.uniqueSources + ' niezależnych źródeł, każda z adresem i datą.', k: 'Migawka z ' + v.opinionsAsOf + '. Co tydzień automat odświeża konsensus spółek, sprawdza cenniki i adresy opinii.', c: INK.action },
        { h: 'Notowania', t: L ? 'Ostatnio pobrano ' + L.ok + ' z ' + L.total + ' serii. ' + L.noFeed + ' pozycji nie ma notowań dziennych.' : 'Brak pliku z notowaniami.', k: 'Co 24 godziny, automatycznie.', c: '#60A5FA' },
        { h: 'Trend z notowań', t: 'Jawny wzór na średnich 50 i 200 sesji, zmianie rocznej i RSI. Pokazywany obok opinii.', k: 'Przeliczany przy każdej aktualizacji.', c: INK.violet },
        { h: 'Barometr', t: 'Średnia ocen źródeł ważona świeżością. Opinie starsze niż 30, 90 i 180 dni ważą 0,8, 0,5 i 0,25; za świeże uznajemy te do 90 dni.', k: 'Wagi zmieniają się codziennie.', c: INK.hold },
        { h: 'Kontrola i publikacja', t: 'Testy logiki przed każdą publikacją. Przy awarii źródeł zostaje poprzedni stan z datą.', k: 'Bez modelu językowego i bez płatnych kluczy.', c: '#F472B6' }];
      return { columns: [{ key: 'h', label: 'Etap', type: 'text' }, { key: 't', label: 'Co się dzieje', type: 'text', wrap: true, wide: true }, { key: 'k', label: 'Częstotliwość', type: 'text', wrap: true }], rows: rows, aggregated: true }; },
    card: function (r, h, i) { return h.el('div', { class: 'step', style: '--c:' + r.c }, [h.el('span', { class: 'no', text: String(i + 1) }), h.el('h3', { text: r.h }), h.el('p', { text: r.t }), h.el('span', { class: 'k', text: r.k })]); },
    source: function () { return { text: SRC_LIVE + '\n\n' + H.SRC_OPINIONS }; }, scopeNote: H.NA_RS });

  defs.push({ id: 'live_status', tab: 'method', title: 'Stan ostatniej aktualizacji', w: 60, h: 7, viz: { type: 'cards' }, options: { types: ['cards', 'table'] }, typeLabels: { cards: 'Karty stanu' }, boxClass: 'pulse',
    result: function (v) { var L = v.live, rows = [];
      if (L) { var age = (Date.now() - Date.parse(L.generatedAt)) / 3600000;
        rows.push({ k: 'Ostatnia aktualizacja', val: dt(L.generatedAt), note: age < 36 ? 'aktualne (mniej niż 36 godz.)' : 'starsze niż 36 godz. — sprawdź, czy automat działa', c: age < 36 ? INK.buy : INK.hold });
        rows.push({ k: 'Pobrane serie notowań', val: L.ok + ' z ' + L.total, note: L.failed.length ? 'nieudane: ' + L.failed.slice(0, 6).join(', ') : 'wszystkie źródła odpowiedziały', c: L.failed.length ? INK.hold : INK.buy });
        rows.push({ k: 'Pozycje z nieświeżą ceną', val: String(L.stale), note: 'zachowana poprzednia wartość', c: L.stale ? INK.hold : INK.buy });
        if (L.fx.USDPLN) rows.push({ k: 'USD/PLN', val: fmt(L.fx.USDPLN.v, 4), note: L.fx.USDPLN.src + ' · ' + L.fx.USDPLN.d, c: '#60A5FA' });
        if (L.fx.EURPLN) rows.push({ k: 'EUR/PLN', val: fmt(L.fx.EURPLN.v, 4), note: L.fx.EURPLN.src + ' · ' + L.fx.EURPLN.d, c: '#60A5FA' });
        if (L.macro.nbp_gold_pln_g) rows.push({ k: 'Złoto NBP, 1 g', val: zl(L.macro.nbp_gold_pln_g.v, 2), note: L.macro.nbp_gold_pln_g.d, c: M.classColor('metals') });
        var W = root.PANEL_WEEKLY;
        if (W) { var ws = W.summary, wage = (Date.now() - Date.parse(W.generated_at)) / 86400000;
          rows.push({ k: 'Kontrola tygodniowa', val: dt(W.generated_at), note: wage < 9 ? 'aktualna (mniej niż 9 dni)' : 'starsza niż 9 dni — sprawdź, czy automat działa', c: wage < 9 ? INK.buy : INK.hold });
          rows.push({ k: 'Cenniki potwierdzone', val: ws.costs_ok + ' z ' + ws.costs_total, note: ws.costs_check + ' do sprawdzenia, ' + ws.costs_blocked + ' stron blokuje automat', c: ws.costs_check ? INK.hold : INK.buy });
          rows.push({ k: 'Konsensus spółek', val: ws.consensus_ok + ' z ' + ws.consensus_total, note: 'Nasdaq (USA) i BiznesRadar (GPW)', c: ws.consensus_ok < ws.consensus_total ? INK.hold : INK.buy });
          rows.push({ k: 'Martwe adresy opinii', val: String(ws.links_dead), note: 'z ' + ws.links_total + ' sprawdzonych', c: ws.links_dead ? INK.hold : INK.buy }); }
        rows.push({ k: 'Bez notowań dziennych', val: String(L.noFeed), note: 'obligacje detaliczne, ceny mieszkań, kolekcje', c: '#94A3B8' });
      }
      return { columns: [{ key: 'k', label: 'Wskaźnik', type: 'text' }, { key: 'val', label: 'Wartość', type: 'text' }, { key: 'note', label: 'Opis', type: 'text', wrap: true }], rows: rows, aggregated: true, empty: 'Brak pliku z notowaniami — panel pokazuje wyłącznie migawkę z ' + v.opinionsAsOf + '.' }; },
    card: function (r, h) { return h.el('div', { class: 'pulse-card', style: '--c:' + r.c }, [h.el('div', { class: 'top', text: r.k }), h.el('div', { class: 'big', text: r.val }), h.el('div', { class: 'rowk' }, [h.el('span', { text: r.note })])]); },
    source: function (v) { return { text: SRC_LIVE + (v.live && v.live.method ? '\n\n' + v.live.method : '') }; }, scopeNote: H.NA_ALL });

  /* ---------- kontrola tygodniowa ---------- */
  function wk() { return root.PANEL_WEEKLY || null; }
  defs.push({ id: 'b_news', tab: 'barometer', title: 'Nowe publikacje z ostatnich 7 dni', w: 60, h: 14, viz: { type: 'table', sort: { key: 'date', dir: 'desc' }, pageSize: 8 }, options: { types: ['table'] },
    result: function (v) { var W = wk(), rows = [];
      if (W) Object.keys(W.news || {}).forEach(function (cid) { if (v.classes.some(function (c) { return c.id === cid && c.on === false; })) return; (W.news[cid] || []).forEach(function (n) { rows.push({ title: n.title, url: n.url, source: n.source, date: n.date, classId: cid, classLabel: M.classLabel ? M.classLabel(cid) : cid }); }); });
      return { columns: [{ key: 'title', label: 'Tytuł', type: 'link', urlKey: 'url', wrap: true, wide: true }, { key: 'url', label: 'Adres', type: 'text', hidden: true }, { key: 'source', label: 'Wydawca', type: 'text' }, { key: 'date', label: 'Data', type: 'date' }, { key: 'classLabel', label: 'Klasa', type: 'text' }],
        rows: rows, note: W ? 'Lista do przeczytania z kontroli ' + W.date + ' (Google News, ostatnie 7 dni). Automat nie ocenia tych tekstów, więc nie wpływają na barometr.' : '', empty: 'Brak pliku kontroli tygodniowej.' }; },
    source: function () { var W = wk(); return { text: W ? W.method_pl : 'Brak pliku kontroli tygodniowej.' }; }, scopeNote: H.NA_RS });
  H.kpi('k_b_week', 'barometer', 'Kontrola tygodniowa', function () { var W = wk(); if (!W) return { value: 'brak', note: 'automat jeszcze się nie uruchomił' }; var s = W.summary; return { value: W.date.split('-').reverse().join('.'), note: 'konsensus ' + s.consensus_ok + '/' + s.consensus_total + ' spółek · cenniki ' + s.costs_ok + '/' + s.costs_total + ' potwierdzonych · opinie instytucji z ' + W.opinions_as_of.split('-').reverse().join('.') }; }, 'Cotygodniowa kontrola na serwerach GitHuba: konsensus analityków spółek, cenniki i adresy opinii. Bez modelu językowego i bez kluczy.', H.NA_ALL);

  /* ---------- kolejność kafli na zakładkach ---------- */
  var ORDER = {
    overview: ['k_classes', 'k_items', 'k_sources', 'k_conf', 'baro_classes', 'pulse', 'confirmed', 'heat', 'attention', 'perf_classes', 'summaries'],
    trends: ['movers', 'trend_dist', 'ranking', 'detail', 'history'],
    barometer: ['k_b_week', 'k_b_same', 'k_b_opp', 'k_b_fg', 'op_donut', 'baro_dist', 'op_vs_trend', 'backtest', 'baro_parts', 'baro_items', 'b_news', 'sources'],
    venues: ['v_k_n', 'v_k_rates', 'v_k_best', 'v_k_cheap', 'v_winners', 'v_rank', 'v_radar', 'v_weights', 'v_cost', 'v_rates', 'v_notes'],
    me: ['k_platforms', 'k_tx', 'k_acc', 'k_int', 'me_bullets', 'me_amounts', 'decisions', 'engagement', 'timeline', 'platforms', 'realestate_me', 'interests'],
    method: ['pipeline', 'live_status']
  };
  var idx = {}; defs.forEach(function (d, i) { idx[d.id] = i; });
  function ord(d) { var o = ORDER[d.tab] || [], k = o.indexOf(d.id); return k >= 0 ? k : o.length + idx[d.id]; }
  defs.sort(function (a, b) { return ord(a) - ord(b); });
  var by = {}; defs.forEach(function (d) { by[d.id] = d; });
  if (by.baro_dist) { by.baro_dist.w = 42; by.baro_dist.h = 13; }
  if (by.baro_parts) { by.baro_parts.w = 60; }
  if (by.engagement) { by.engagement.w = 24; }
})(window);
