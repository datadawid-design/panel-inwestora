/* Nakłada wynik cotygodniowej kontroli (data/weekly.js → window.PANEL_WEEKLY) na migawkę PANEL_DATA.
   Konsensus spółek: zastępuje migawkę, gdy pobrano świeży. Cenniki: dopisuje status kontroli i datę potwierdzenia.
   Opinie: oznacza martwe adresy. Nowe publikacje: tylko do wyświetlenia, barometr ich nie liczy. */
(function (root) {
  'use strict';
  // Always start from the original snapshot, never from last week's opinions.
  root.withWeekly = function (snapshot, weekly) {
    if (!snapshot || !weekly) return snapshot;
    var copy = JSON.parse(JSON.stringify(snapshot));
    overlay(copy, weekly);
    return copy;
  };
  function overlay(D, Wk) {
  D.weekly = Wk;
  var stocks = D.classes && D.classes.stocks;
  if (stocks && Wk.consensus) (stocks.items || []).forEach(function (it) {
    var c = Wk.consensus[it.ticker];
    if (!c || c.stale) return;
    var SC = { buy: 1, hold: 0, sell: -1 }, PL = { buy: 'kupuj', hold: 'trzymaj', sell: 'sprzedaj' };
    /* Rekomendacje GPW wydane po dacie migawki stają się nowymi opiniami (jedna rekomendacja = jedna opinia z datą i adresem). */
    (c.recent || []).forEach(function (r) {
      if (!r.bucket || !r.date || r.date <= D.as_of) return;
      it.opinions = it.opinions || [];
      it.opinions.push({ source: r.broker + ' – ' + r.author.replace(/\s*\([^)]*\)\s*$/, '') + ' (via BiznesRadar)', url: c.url, date: r.date, stance: r.bucket, score: SC[r.bucket], horizon: '12 mies.', stale: false, auto: true,
        summary_pl: 'Rekomendacja „' + r.rating + '”' + (r.target ? ', cena docelowa ' + String(r.target).replace('.', ',') + ' zł' : '') + ' (' + PL[r.bucket] + '). Dodana automatycznie przez kontrolę tygodniową.' });
    });
    /* GPW: BiznesRadar bywa węższy niż migawka (Bankier/Notoria) — konsensus zastępujemy tylko, gdy obejmuje co najmniej tyle rekomendacji. */
    var snapN = it.consensus && Number(it.consensus.n_analysts) || 0;
    if (c.target_currency === 'PLN' && c.n_analysts < snapN) return;
    it.consensus_snapshot = it.consensus;
    it.consensus = { n_analysts: c.n_analysts, buy: c.buy, hold: c.hold, sell: c.sell, target_avg: c.target_avg, target_currency: c.target_currency, source: c.source + ' (pobrano ' + c.checked + ')', url: c.url };
  });
  var dead = {}; (Wk.dead_links || []).forEach(function (u) { dead[u] = true; });
  Object.keys(D.classes || {}).forEach(function (k) {
    var cls = D.classes[k];
    function mark(o) { if (o && o.url && dead[o.url]) o.link_dead = true; }
    (cls.class_opinions || []).forEach(mark);
    (cls.items || []).forEach(function (it) { (it.opinions || []).forEach(mark); });
  });
  var LBL = { ok: 'potwierdzona', ok_text: 'strona dostępna', check: 'do sprawdzenia', blocked: 'strona blokuje automat' };
  Object.keys(D.venues || {}).forEach(function (cls) {
    (D.venues[cls].venues || []).forEach(function (v) {
      (v.costs || []).forEach(function (c, i) {
        var s = Wk.costs && Wk.costs[cls + ':' + v.id + ':' + i];
        if (!s) return;
        c.auto_status = s.status;
        c.auto_pl = LBL[s.status] + (s.status === 'check' && s.missing.length ? ': na stronie nie ma ' + s.missing.slice(0, 3).map(function (x) { return x.replace('.', ','); }).join('; ') + ' (stawka lub cena mogła się zmienić albo była wyliczona)' : '') + (s.page_changed ? ' · strona zmieniona od poprzedniej kontroli' : '');
        if (s.confirmed && (!c.checked || s.confirmed > c.checked)) c.checked = s.confirmed;
      });
    });
  });
  }
})(typeof self !== 'undefined' ? self : this);
