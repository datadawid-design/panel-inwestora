/* Model pochodny: z migawki danych + filtrów buduje zestawy wierszy dla kafli. Czyste funkcje (testowane w node). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./barometer.js'));
  else root.Model = factory(root.Barometer);
})(typeof self !== 'undefined' ? self : this, function (Barometer) {
  'use strict';

  var CLASS_ORDER = ['etf', 'stocks', 'bonds', 'metals', 'realestate', 'movables', 'crypto'];
  var CLASS_META = {
    etf: { label: 'ETF-y', color: '#22D3EE', short: 'ETF' },
    stocks: { label: 'Akcje', color: '#60A5FA', short: 'AK' },
    bonds: { label: 'Obligacje', color: '#A3E635', short: 'OB' },
    metals: { label: 'Kruszce', color: '#FBBF24', short: 'Au' },
    realestate: { label: 'Nieruchomości', color: '#FB923C', short: 'm²' },
    movables: { label: 'Ruchomości', color: '#F472B6', short: 'RU' },
    crypto: { label: 'Kryptowaluty', color: '#A78BFA', short: '₿' },
    accounts: { label: 'Konta IKE / IKZE', color: '#2DD4BF', short: 'IKE' },
    pension: { label: 'Emerytalne (IKE/IKZE/PPK)', color: '#2DD4BF', short: 'IKE' },
    funds: { label: 'Fundusze', color: '#818CF8', short: 'FI' },
    other: { label: 'Inne', color: '#94A3B8', short: '··' }
  };
  var VENUE_ORDER = ['etf', 'stocks', 'bonds', 'metals', 'realestate', 'movables', 'crypto', 'accounts'];
  var VENUE_WEIGHTS = { cost: 0.40, safety: 0.25, range: 0.15, convenience: 0.10, tax: 0.10 };
  var VENUE_CRIT_PL = { cost: 'Koszt', safety: 'Bezpieczeństwo', range: 'Oferta', convenience: 'Wygoda', tax: 'Podatki' };
  var QUANT_PL = { buy: 'Wzrostowy', hold: 'Boczny', sell: 'Spadkowy', nd: 'Brak danych' };
  /* Łączna ocena miejsca zakupu: 40% koszt + 25% bezpieczeństwo + 15% oferta + 10% wygoda + 10% podatki (skala 0–10). */
  function venueTotal(scores) {
    var s = 0, ks = Object.keys(VENUE_WEIGHTS);
    for (var i = 0; i < ks.length; i++) { var v = scores ? Number(scores[ks[i]]) : NaN; if (scores == null || scores[ks[i]] === null || !isFinite(v) || v < 0 || v > 10) return null; s += VENUE_WEIGHTS[ks[i]] * v; }
    return Math.round(s * 100) / 100;
  }
  var EVIDENCE_PL = { transaction: 'Transakcja potwierdzona', account: 'Konto potwierdzone', interest: 'Zainteresowanie', user_statement: 'Deklaracja użytkownika' };
  var EVIDENCE_RANK = { transaction: 3, user_statement: 2, account: 2, interest: 1 };

  function num(x) { var n = Number(x); return (x === null || x === undefined || x === '' || !isFinite(n)) ? null : n; }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function classLabel(id) { return (CLASS_META[id] || CLASS_META.other).label; }
  function classColor(id) { return (CLASS_META[id] || CLASS_META.other).color; }

  function defaultFilters() { return { classes: null, riskMax: 7, signal: 'all' }; }
  function filtersChanged(f) { return !!(f.classes || f.riskMax !== 7 || f.signal !== 'all'); }
  function classOn(f, id) { return !f.classes || f.classes.indexOf(id) >= 0; }

  /* Seria indeksowana do 100 na pierwszym punkcie (do porównań między aktywami w różnych walutach). */
  function indexSeries(history, fromMonth) {
    var h = arr(history).filter(function (p) { return p && num(p.c) !== null && p.d && (!fromMonth || String(p.d).slice(0, 7) >= fromMonth); });
    if (h.length < 2 || !num(h[0].c)) return [];
    var base = num(h[0].c);
    return h.map(function (p) { return { d: String(p.d).slice(0, 7), v: 100 * num(p.c) / base }; });
  }

  /* Oceny brokerów pobrane narzędziem (bez adresu) są już policzone w konsensusie — nie liczymy ich drugi raz. */
  function isToolOpinion(o) { return !!o && !/^https?:\/\//i.test(String(o.url || '')) && (o.tool === true || /finance_analyst_research/i.test(String(o.source || ''))); }
  function webOpinions(list) { return arr(list).filter(function (o) { return !isToolOpinion(o); }); }
  function itemBaro(item, asOf) { return Barometer.compute(webOpinions(item.opinions), item.consensus, asOf); }

  function classBaro(cls, asOf) {
    var ops = arr(cls.class_opinions).slice();
    arr(cls.items).forEach(function (it) { webOpinions(it.opinions).forEach(function (o) { ops.push(o); }); });
    return Barometer.compute(ops, null, asOf);
  }

  function ymd(iso) { return iso ? String(iso).slice(0, 10) : null; }
  function qKey(score) { return score === null || score === undefined ? 'nd' : score >= 0.35 ? 'buy' : score <= -0.35 ? 'sell' : 'hold'; }
  /* Zgodność opinii (barometr) z kierunkiem notowań. Nie łączymy ich w jedną liczbę: trend nie wykazał przewagi w teście wstecznym. */
  function agreeOf(sig, q) {
    if (sig === 'nd' || q === 'nd') return { key: 'nd', pl: 'Brak porównania' };
    if (sig === q) return { key: 'same', pl: 'Zgodne' };
    if ((sig === 'buy' && q === 'sell') || (sig === 'sell' && q === 'buy')) return { key: 'opp', pl: 'Sprzeczne' };
    return { key: 'part', pl: 'Częściowo zgodne' };
  }

  function build(data, filters, live) {
    var f = filters || defaultFilters();
    live = live && live.items ? live : null;
    var liveDay = live ? ymd(live.generated_at) : null;
    var asOf = liveDay && liveDay > data.as_of ? liveDay : data.as_of;     // opinie starzeją się względem dnia ostatniej aktualizacji
    var classes = [], items = [], sources = [], claims = [], gaps = [], watch = [];
    var fromMonth = asOf ? (Number(String(asOf).slice(0, 4)) - 2) + '-' + String(asOf).slice(5, 7) : null;   // okno 24 miesięcy

    CLASS_ORDER.forEach(function (cid) {
      var cls = data.classes && data.classes[cid];
      if (!cls) return;
      var meta = CLASS_META[cid];
      var baro = classBaro(cls, asOf);
      var on = classOn(f, cid);
      var lc = live && live.classes && live.classes[cid] || null;
      var crow = { id: cid, label: meta.label, color: meta.color, short: meta.short, summary: cls.summary_pl || '', baro: baro, on: on, itemCount: arr(cls.items).length, method: cls.method_pl || '',
        q: lc && num(lc.quant) !== null ? num(lc.quant) : null, qN: lc ? num(lc.n_scored) || 0 : 0, qBuy: lc ? lc.buy : null, qHold: lc ? lc.hold : null, qSell: lc ? lc.sell : null, backtest: lc && lc.backtest || null };
      crow.qKey = qKey(crow.q); crow.qPl = QUANT_PL[crow.qKey]; crow.agree = agreeOf(baro.ok ? baro.label.key : 'nd', crow.qKey);
      classes.push(crow);
      if (!on) return;

      arr(cls.class_opinions).forEach(function (o) { sources.push(srcRow(o, cid, null)); });
      arr(cls.class_claims).forEach(function (c) { claims.push(claimRow(c, cid, 'Klasa: ' + meta.label)); });
      arr(cls.gaps).forEach(function (g) { gaps.push({ classId: cid, classLabel: meta.label, text: String(g) }); });

      function addItem(it, list, isWatch) {
        var b = itemBaro(it, asOf);
        var risk = num(it.risk_level);
        var lv = live ? (isWatch ? (live.watch && live.watch[it.ticker || it.id]) : live.items[cid + ':' + it.id]) : null;
        if (lv && num(lv.price) === null) lv = null;
        var pf = lv && lv.perf || null, snap = it.perf_pct || {};
        function perf(k) { return pf && num(pf[k]) !== null ? num(pf[k]) : num(snap[k]); }
        var hist = lv && arr(lv.monthly).length >= 2 ? lv.monthly : it.history;
        var qs = lv && lv.quant ? num(lv.quant.score) : null, qk = qKey(qs);
        var row = {
          id: it.id, classId: cid, classLabel: meta.label, color: meta.color, name: it.name || it.id, ticker: it.ticker || '', category: it.category || '',
          price: lv ? num(lv.price) : (it.price ? num(it.price.value) : null), currency: lv ? (lv.currency || '') : (it.price && it.price.currency || ''), priceDate: lv ? (lv.date || '') : (it.price && it.price.date || ''),
          priceSource: lv ? (lv.src || '') : (it.price && (it.price.source_url || it.price.source) || ''), isLive: !!lv, stale: !!(lv && lv.stale), perfUnit: lv && lv.perf_unit || '%',
          d1: pf ? num(pf.d1) : null, w1: pf ? num(pf.w1) : null,
          m1: perf('m1'), m3: perf('m3'), ytd: perf('ytd'), y1: perf('y1'), y3: num(snap.y3),
          history: indexSeries(hist, fromMonth), rank: num(it.trending && it.trending.rank), why: it.trending && it.trending.why_pl || '',
          trendSources: arr(it.trending && it.trending.sources), risk: risk, riskText: it.risk_pl || '', fit: it.fit_low_risk_pl || '',
          baro: b, signal: b.label.key, signalPl: b.ok ? b.label.pl : 'Za mało danych', score: b.ok ? b.score : null, voices: b.voices, baroConf: b.confidence,
          q: qs, qKey: qk, qPl: QUANT_PL[qk], quant: lv && lv.quant || null, backtest: lv && lv.backtest || null,
          rsi: lv && lv.quant ? num(lv.quant.rsi14) : null, vol30: lv && lv.quant ? num(lv.quant.vol30) : null, dd52w: lv && lv.quant ? num(lv.quant.dd52w) : null,
          rangeLo: lv && lv.quant && lv.quant.range30 ? num(lv.quant.range30.lo) : null, rangeHi: lv && lv.quant && lv.quant.range30 ? num(lv.quant.range30.hi) : null,
          consensus: it.consensus || null, availableOn: arr(it.available_on), claims: arr(it.claims), opinions: arr(it.opinions), watch: !!isWatch,
          sinceRef: num(it.perf_pct && it.perf_pct.since_ref !== undefined ? it.perf_pct.since_ref : it.change_since_2026_10_02_pct), refDate: it.ref_date || null
        };
        var ag = agreeOf(row.signal, qk); row.agree = ag.key; row.agreePl = ag.pl;
        var pass = (risk === null ? f.riskMax === 7 : risk <= f.riskMax) && (f.signal === 'all' || row.signal === f.signal);
        if (pass) list.push(row);
        if (pass && !isWatch) {
          webOpinions(it.opinions).forEach(function (o) { sources.push(srcRow(o, cid, row)); });
          arr(it.claims).forEach(function (c) { claims.push(claimRow(c, cid, row.name)); });
        }
      }
      arr(cls.items).forEach(function (it) { addItem(it, items, false); });
      arr(cls.watchlist_user).forEach(function (it) { addItem(it, watch, true); });
    });

    arr(data.commentary).forEach(function (c) {
      if (c.asset_class && !classOn(f, c.asset_class) && CLASS_ORDER.indexOf(c.asset_class) >= 0) return;
      claims.push({ text: c.comment_pl || c.text_pl, confidence: num(c.confidence), basis: c.basis_pl || '', sources: arr(c.sources), classId: c.asset_class || 'other', classLabel: classLabel(c.asset_class), scope: 'Komentarz: ' + (c.topic_pl || '') });
    });

    items.sort(function (a, b) { return (a.rank === null ? 99 : a.rank) - (b.rank === null ? 99 : b.rank) || CLASS_ORDER.indexOf(a.classId) - CLASS_ORDER.indexOf(b.classId); });

    var uniq = {};
    sources.forEach(function (s) { uniq[Barometer.normSource(s.source)] = 1; });

    return { asOf: asOf, opinionsAsOf: data.as_of, classes: classes, items: items, watch: watch, sources: sources, claims: claims, gaps: gaps,
      uniqueSources: Object.keys(uniq).length, personal: personalView(data.personal, f), commentary: commentaryView(data, f, classes), venues: venuesView(data), live: liveView(live, data), metalsCtx: data.classes && data.classes.metals && data.classes.metals.user_context || null, unlocked: !!data.unlocked };
  }

  /* Ranking miejsc zakupu: wiersze posortowane po łącznej ocenie; koszt koszyka nigdy nie jest zamieniany na zero, gdy go brakuje. */
  function venuesView(data) {
    var out = {};
    VENUE_ORDER.forEach(function (cid) {
      var d = data.venues && data.venues[cid]; if (!d) return;
      var meta = CLASS_META[cid];
      var partial = cid === 'crypto';
      var rows = arr(d.venues).map(function (v) {
        var sc = v.scores || {}, total = venueTotal(sc), inactive = v.status === 'unavailable';
        return { id: v.id, classId: cid, classLabel: meta.label, color: meta.color, name: v.name || v.id, type: v.type || '', typePl: v.type ? String(v.type).charAt(0).toUpperCase() + String(v.type).slice(1) : '', url: v.url || '',
          products: v.products_pl || '', bestFor: v.best_for_pl || '', total: inactive ? null : total, cost: num(sc.cost), safety: num(sc.safety), range: num(sc.range), convenience: num(sc.convenience), tax: num(sc.tax),
          basis: v.score_basis_pl || {}, exampleText: v.example_cost_pl || '', exampleCost: inactive ? null : num(v.example_cost_value), examplePct: inactive ? null : num(v.example_cost_pct), costPartial: partial,
          regulation: v.regulation_pl || '', ikeIkze: v.ike_ikze_pl || '', taxText: v.tax_pl || '', pros: arr(v.pros_pl).map(String), cons: arr(v.cons_pl).map(String), risks: arr(v.risks_pl).map(String), costScope: v.cost_scope_pl || '', sources: arr(v.sources), confidence: num(v.confidence),
          hasAccount: v.user_has_account === true, fit: v.user_fit_pl || '', inactive: inactive, status: v.status || '', segment: v.segment || '', costs: arr(v.costs) };
      });
      rows.sort(function (a, b) { return (b.total === null ? -1 : b.total) - (a.total === null ? -1 : a.total) || String(a.name).localeCompare(String(b.name), 'pl'); });
      rows.forEach(function (r, i) { r.rank = r.total === null ? null : i + 1; });
      var rates = []; rows.forEach(function (r) { r.costs.forEach(function (c) { rates.push({ venue: r.name, venueId: r.id, classId: cid, classLabel: meta.label, what: c.what_pl || '', value: c.value_pl || '', url: c.source_url || '', checked: c.checked || '', auto: c.auto_pl || '', confidence: num(c.confidence) }); }); });
      out[cid] = { id: cid, label: meta.label, color: meta.color, short: meta.short, summary: d.summary_pl || '', basket: typeof d.basket_pl === 'string' ? d.basket_pl : '', rows: rows, rates: rates,
        claims: arr(d.claims).map(function (c) { return claimRow(c, cid, 'Gdzie kupić: ' + meta.label); }), gaps: arr(d.gaps).map(String), storage: arr(d.storage_costs), transfer: d.transfer_from_nn_pl || null, costPartial: partial };
    });
    return out;
  }
  function liveView(live, data) {
    if (!live) return null;
    var keys = Object.keys(live.items || {}), stale = keys.filter(function (k) { return live.items[k] && live.items[k].stale; });
    var noFeed = live.no_feed ? (Array.isArray(live.no_feed) ? live.no_feed.length : Object.keys(live.no_feed).length) : 0;
    return { generatedAt: live.generated_at, ok: num(live.ok), total: num(live.total), failed: arr(live.failed), stale: stale.length, noFeed: noFeed, fx: live.fx || {}, macro: live.macro || {}, method: live.method_pl || '', classes: live.classes || {}, opinionsAsOf: data.as_of };
  }

  function srcRow(o, cid, item) {
    var lab = Barometer.labelFor(num(o.score));
    return { source: o.source || '', url: o.url || '', date: o.date || '', stance: lab.key, stancePl: lab.pl, score: num(o.score), horizon: o.horizon || '',
      summary: o.summary_pl || '', stale: !!o.stale, classId: cid, classLabel: classLabel(cid), itemId: item ? item.id : '', itemName: item ? item.name : 'Cała klasa' };
  }
  function claimRow(c, cid, scope) {
    return { text: c.text_pl || '', confidence: num(c.confidence), basis: c.basis_pl || '', sources: arr(c.sources), classId: cid, classLabel: classLabel(cid), scope: scope };
  }

  function personalView(p, f) {
    p = p || {};
    function on(ac) { return !f.classes || CLASS_ORDER.indexOf(ac) < 0 || f.classes.indexOf(ac) >= 0; }
    var decisions = arr(p.decisions).filter(function (d) { return on(d.asset_class); }).map(function (d) {
      return { date: d.date || '', classId: d.asset_class || 'other', classLabel: classLabel(d.asset_class), action: d.action || '', what: d.what_pl || '', amount: num(d.amount), currency: d.currency || '',
        level: d.evidence_level || 'interest', levelPl: EVIDENCE_PL[d.evidence_level] || d.evidence_level || '', confidence: num(d.confidence), evidence: arr(d.evidence) };
    }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    var platforms = arr(p.platforms).map(function (x) {
      return { id: x.id, name: x.name || x.id, products: arr(x.products).join(', '), status: x.status_pl || '', level: x.evidence_level || 'account', levelPl: EVIDENCE_PL[x.evidence_level] || x.evidence_level || '',
        first: x.first_seen || '', last: x.last_seen || '', confidence: num(x.confidence), evidenceCount: arr(x.evidence).length, amounts: arr(x.known_amounts), evidence: arr(x.evidence) };
    });
    var realEstate = arr(p.real_estate).filter(function () { return on('realestate'); }).map(function (r) {
      return { name: r.name || '', role: r.role || '', city: r.city || '', district: r.district || '', developer: r.developer || '', price: num(r.price), area: num(r.area_m2), dates: r.dates || {}, confidence: num(r.confidence), evidenceCount: arr(r.evidence).length, note: r.note_pl || r.notes_pl || '' };
    });
    var interests = arr(p.interests).filter(function (i) { return on(i.asset_class); }).map(function (i) {
      return { topic: i.topic_pl || '', classId: i.asset_class || 'other', classLabel: classLabel(i.asset_class), signals: num(i.signal_count) || 0, period: i.period || '', strength: i.strength || '' };
    });
    var timeline = arr(p.timeline).filter(function (t) { return on(t.asset_class); }).map(function (t) {
      return { date: t.date || '', event: t.event_pl || '', classId: t.asset_class || 'other', classLabel: classLabel(t.asset_class), level: t.evidence_level || '', levelPl: EVIDENCE_PL[t.evidence_level] || t.evidence_level || '' };
    }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    var counts = { transaction: 0, account: 0, interest: 0, user_statement: 0 };
    decisions.forEach(function (d) { if (counts[d.level] !== undefined) counts[d.level]++; });
    /* zaangażowanie wg klasy: liczba sygnałów (decyzje + zainteresowania) i najwyższy poziom dowodu */
    var eng = {};
    function bump(cid, n, level) {
      if (!eng[cid]) eng[cid] = { classId: cid, classLabel: classLabel(cid), signals: 0, top: 'interest' };
      eng[cid].signals += n;
      if ((EVIDENCE_RANK[level] || 0) > (EVIDENCE_RANK[eng[cid].top] || 0)) eng[cid].top = level;
    }
    decisions.forEach(function (d) { bump(d.classId, 1, d.level); });
    interests.forEach(function (i) { bump(i.classId, i.signals || 1, 'interest'); });
    var engagement = Object.keys(eng).map(function (k) { eng[k].topPl = EVIDENCE_PL[eng[k].top]; return eng[k]; });
    return { calc: p.calc || null, profile: p.profile || {}, decisions: decisions, platforms: platforms, realEstate: realEstate, interests: interests, timeline: timeline, counts: counts, engagement: engagement, gaps: arr(p.gaps), method: p.method_pl || '' };
  }

  function commentaryView(data, f, classes) {
    var byId = {}; classes.forEach(function (c) { byId[c.id] = c; });
    return arr(data.commentary).filter(function (c) { return !f.classes || CLASS_ORDER.indexOf(c.asset_class) < 0 || f.classes.indexOf(c.asset_class) >= 0; }).map(function (c) {
      var cl = byId[c.asset_class];
      return { topic: c.topic_pl || '', classId: c.asset_class || 'other', classLabel: classLabel(c.asset_class), your: c.your_decision_pl || '', level: c.evidence_level || '', levelPl: EVIDENCE_PL[c.evidence_level] || '',
        market: c.market_pl || '', signalPl: cl ? (cl.baro.ok ? cl.baro.label.pl : 'Za mało danych') : 'Nie dotyczy', signal: cl ? cl.baro.label.key : 'nd', score: cl && cl.baro.ok ? cl.baro.score : null,
        verdict: c.verdict || '', verdictPl: c.verdict_pl || '', comment: c.comment_pl || '', confidence: num(c.confidence), basis: c.basis_pl || '', sources: arr(c.sources) };
    });
  }

  return { build: build, isToolOpinion: isToolOpinion, defaultFilters: defaultFilters, filtersChanged: filtersChanged, indexSeries: indexSeries, classLabel: classLabel, classColor: classColor,
    CLASS_ORDER: CLASS_ORDER, CLASS_META: CLASS_META, EVIDENCE_PL: EVIDENCE_PL, num: num,
    VENUE_ORDER: VENUE_ORDER, VENUE_WEIGHTS: VENUE_WEIGHTS, VENUE_CRIT_PL: VENUE_CRIT_PL, venueTotal: venueTotal, agreeOf: agreeOf, qKey: qKey, QUANT_PL: QUANT_PL };
});
