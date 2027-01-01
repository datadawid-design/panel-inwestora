/* Wspólny komponent kafla: menu (Źródło / Edytuj wizualizację / Eksportuj CSV), zmiana rozmiaru, renderery. */
(function (root) {
  'use strict';
  var NF = {};
  function nf(d) { return NF[d] || (NF[d] = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d })); }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'html') n.innerHTML = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function svg(tag, attrs) { var n = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); }); return n; }
  function fmtNum(v, d) { return (v === null || v === undefined || v === '' || !isFinite(Number(v))) ? null : nf(d === undefined ? 2 : d).format(Number(v)); }
  function isNull(v) { return v === null || v === undefined || v === ''; }
  function withUnit(txt, unit) { return unit ? txt + (unit === '%' ? '%' : '\u00a0' + unit) : txt; }
  function safeUrl(u) { return typeof u === 'string' && /^https?:\/\//i.test(u) ? u : null; }
  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return String(u); } }
  function confWord(c) { return c >= 90 ? 'fakt' : c >= 70 ? 'wysoka' : c >= 50 ? 'średnia' : 'niska'; }
  var SIG_ICON = { buy: '▲', hold: '■', sell: '▼', nd: '–' };

  var PALETTE = ['#60A5FA', '#A3E635', '#FB923C', '#F472B6', '#FBBF24', '#A78BFA', '#2DD4BF', '#818CF8', '#22D3EE', '#FDA4AF'];
  var INK = { text: '#F3F5F9', muted: '#9AA3B5', grid: '#1A1F2B', border: '#222837', buy: '#34D399', hold: '#FBBF24', sell: '#FB7185', violet: '#A78BFA', action: '#5EEAD4' };
  var colorReg = { primary: INK.action, comparison: '#9AA3B5', total: INK.text, buy: INK.buy, hold: INK.hold, sell: INK.sell, violet: INK.violet, baseline: '#475069' };
  var palIdx = 0;
  function seriesColor(key) { if (!colorReg[key]) { colorReg[key] = PALETTE[palIdx % PALETTE.length]; palIdx++; } return colorReg[key]; }
  function registerColor(key, color) { colorReg[key] = color; }

  /* ---------- formatowanie komórek ---------- */
  function cellText(col, row) {              // wartość tekstowa (CSV, tooltip)
    var v = row[col.key];
    if (isNull(v)) return '';
    if (col.type === 'num' || col.type === 'pct' || col.type === 'conf' || col.type === 'risk') return Number(v);
    if (col.type === 'links') return (v || []).map(function (x) { return typeof x === 'string' ? x : (x.url || x.title || ''); }).join(' | ');
    if (col.type === 'spark') return (v || []).map(function (p) { return p.v.toFixed(2); }).join(' ');
    return String(v);
  }
  function renderCell(col, row, digitsOverride) {
    var v = row[col.key], td = el('td');
    var d = digitsOverride !== undefined && digitsOverride !== null && (col.type === 'num' || col.type === 'pct') ? digitsOverride : col.digits;
    if (col.type === 'num' || col.type === 'pct' || col.type === 'conf') td.className = 'num nowrap';
    if (col.type === 'text' && col.wrap) td.className = 'wrap' + (col.wide ? ' wide' : '');
    if (col.type === 'date' || col.type === 'signal' || col.type === 'badge' || col.type === 'risk') td.className = 'nowrap';
    if (col.type !== 'links' && col.type !== 'spark' && isNull(v)) { td.appendChild(el('span', { class: 'null', text: col.nullText || 'brak danych', title: 'Nie udało się potwierdzić tej wartości w źródle' })); return td; }
    switch (col.type) {
      case 'num': td.textContent = withUnit(fmtNum(v, d === undefined ? 2 : d), col.unitKey ? row[col.unitKey] : col.unit); break;
      case 'pct': { var n = Number(v); td.appendChild(el('span', { class: n > 0 ? 'pos' : n < 0 ? 'neg' : '', text: (n > 0 ? '+' : n < 0 ? '−' : '') + fmtNum(Math.abs(n), d === undefined ? 1 : d) + '%' })); break; }
      case 'signal': { var k = row[col.keyKey || 'signal'] || 'nd'; td.appendChild(el('span', { class: 'badge ' + k }, [el('span', { 'aria-hidden': 'true', text: SIG_ICON[k] || '–' }), String(v)])); break; }
      case 'badge': td.appendChild(el('span', { class: 'badge ' + (col.classKey ? 'lvl-' + row[col.classKey] : 'hold'), text: String(v) })); break;
      case 'conf': { var c = Number(v); td.appendChild(el('span', { class: 'conf ' + (c >= 70 ? '' : c >= 50 ? 'mid' : 'low'), title: 'Szacowany poziom prawdziwości: ' + c + '%' }, [el('span', { class: 'bar' }, [el('i', { style: 'width:' + Math.max(0, Math.min(100, c)) + '%' })]), c + '%', el('span', { class: 'w', text: confWord(c) })])); break; }
      case 'risk': { var r = Number(v), s = el('span', { class: 'risk', title: 'Ryzyko ' + r + ' z 7' }); for (var i = 1; i <= 7; i++) s.appendChild(el('i', { class: i <= r ? 'on' : '' })); s.appendChild(document.createTextNode(' ' + r + '/7')); td.appendChild(s); break; }
      case 'link': { var u = safeUrl(row[col.urlKey]); td.className = col.wrap ? 'wrap' : ''; td.appendChild(u ? el('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: String(v) }) : document.createTextNode(String(v))); break; }
      case 'links': { var list = (v || []).map(function (x) { return typeof x === 'string' ? { url: x } : x; }), span = el('span', { class: 'srcs' }), k2 = 0; list.forEach(function (x) { var u2 = safeUrl(x.url); k2++; if (u2) span.appendChild(el('a', { href: u2, target: '_blank', rel: 'noopener noreferrer', text: x.title ? x.title.slice(0, 40) : host(u2), title: u2 })); else span.appendChild(el('span', { class: 'null', text: String(x.url || x.title || '') + ' ' })); }); if (!k2) span.appendChild(el('span', { class: 'null', text: 'brak' })); td.appendChild(span); break; }
      case 'spark': td.appendChild(sparkline(v || [], row.color)); break;
      case 'name': { td.className = 'wrap'; td.appendChild(document.createTextNode(String(v))); if (col.subKey && row[col.subKey]) td.appendChild(el('span', { class: 'sub', text: row[col.subKey] })); break; }
      default: td.textContent = String(v);
    }
    if (col.clamp && (col.type === 'text' || !col.type) && String(v).length > 60) {   // długi tekst: skrót z rozwinięciem na kliknięcie
      var full = String(v), box = el('button', { type: 'button', class: 'clamp', style: '-webkit-line-clamp:' + col.clamp, title: 'Kliknij, aby rozwinąć lub zwinąć', 'aria-expanded': 'false', text: full });
      box.addEventListener('click', function (e) { e.stopPropagation(); var open = box.classList.toggle('open'); box.setAttribute('aria-expanded', open ? 'true' : 'false'); });
      td.textContent = ''; td.appendChild(box);
    }
    return td;
  }
  function sparkline(series, color) {
    var w = 96, h = 28, s = svg('svg', { class: 'spark', width: w, height: h, viewBox: '0 0 ' + w + ' ' + h, role: 'img' });
    if (!series || series.length < 2) { var t = svg('text', { x: 0, y: 18, 'font-size': 12, fill: '#6B7488' }); t.textContent = 'brak danych'; s.appendChild(t); return s; }
    var vals = series.map(function (p) { return p.v; }), mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), rg = mx - mn || 1;
    var pts = vals.map(function (v, i) { return (2 + i * (w - 4) / (vals.length - 1)).toFixed(1) + ',' + (h - 3 - (v - mn) / rg * (h - 6)).toFixed(1); }).join(' ');
    var title = svg('title', {}); title.textContent = 'Zmiana w okresie: ' + (vals[vals.length - 1] - 100 >= 0 ? '+' : '') + (vals[vals.length - 1] - 100).toFixed(1) + '% (' + series[0].d + ' → ' + series[series.length - 1].d + ')'; s.appendChild(title);
    s.appendChild(svg('polyline', { points: pts, fill: 'none', stroke: color || INK.action, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }));
    return s;
  }

  /* ---------- renderery ---------- */
  var R = {};
  R.kpi = function (t, body, res) {
    var r = res.rows[0] || {}, v = r.value;
    var txt = isNull(v) ? 'brak danych' : (typeof v === 'number' ? withUnit(fmtNum(v, r.digits === undefined ? 0 : r.digits), r.unit) : String(v));
    var node = el('div', { class: 'kpi-value' + (isNull(v) ? ' null' : ''), 'data-testid': 'kpi-' + t.def.id, text: txt });
    body.appendChild(node);
    body.classList.add('flow');
    if (node.scrollWidth > body.clientWidth) { node.classList.add('s2'); if (node.scrollWidth > body.clientWidth) { node.classList.remove('s2'); node.classList.add('s3'); } }
    t.footerText = r.note || '';
  };
  R.table = function (t, body, res, cfg) {
    var cols = res.columns.filter(function (c) { return !c.hidden; });
    var rows = sortRows(res.rows, cfg.sort, res.columns);
    if (cfg.limit) rows = rows.slice(0, cfg.limit);
    var wrap = el('div', { class: 'tbl-wrap' }), table = el('table', { class: 'tbl' }), thead = el('thead'), tr = el('tr'), tbody = el('tbody');
    cols.forEach(function (c) {
      var sortable = c.type !== 'links' && c.type !== 'spark';
      var th = el('th', { class: (c.type === 'num' || c.type === 'pct' || c.type === 'conf') ? 'num' : '', scope: 'col', 'aria-sort': cfg.sort && cfg.sort.key === c.key ? (cfg.sort.dir === 'asc' ? 'ascending' : 'descending') : null });
      if (sortable) th.appendChild(el('button', { type: 'button', title: 'Sortuj wg: ' + c.label, text: c.label + (cfg.sort && cfg.sort.key === c.key ? (cfg.sort.dir === 'asc' ? ' ↑' : ' ↓') : ''), onclick: function () {
        var cur = t.cfg.sort; t.cfg.sort = { key: c.key, dir: cur && cur.key === c.key && cur.dir === 'desc' ? 'asc' : 'desc' }; t.page = 0; t.render();
      } })); else th.textContent = c.label;
      tr.appendChild(th);
    });
    thead.appendChild(tr); table.appendChild(thead); table.appendChild(tbody); wrap.appendChild(table); body.appendChild(wrap);
    var pager = el('div', { class: 'pager' }); body.appendChild(pager);
    var total = rows.length;
    function paint(size) {
      var pages = Math.max(1, Math.ceil(total / size)); if (t.page >= pages) t.page = pages - 1; if (t.page < 0) t.page = 0;
      tbody.textContent = '';
      rows.slice(t.page * size, t.page * size + size).forEach(function (r) {
        var rowEl = el('tr');
        if (t.def.onRow) { rowEl.className = 'clickable' + (t.def.isSelected && t.def.isSelected(r) ? ' selected' : ''); rowEl.tabIndex = 0; rowEl.setAttribute('role', 'button'); rowEl.setAttribute('aria-label', 'Pokaż szczegóły: ' + (r.name || r[cols[0].key] || ''));
          var go = function () { t.def.onRow(r); }; rowEl.addEventListener('click', function (e) { if (e.target.closest('a')) return; go(); }); rowEl.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }); }
        cols.forEach(function (c) { rowEl.appendChild(renderCell(c, r, cfg.digits)); });
        tbody.appendChild(rowEl);
      });
      pager.textContent = '';
      if (pages > 1) {
        pager.appendChild(el('span', { text: 'Wiersze ' + (t.page * size + 1) + '–' + Math.min(total, (t.page + 1) * size) + ' z ' + total }));
        pager.appendChild(el('button', { class: 'btn', type: 'button', disabled: t.page === 0, text: 'Poprzednie', 'aria-label': 'Poprzednia strona: ' + t.title(), onclick: function () { t.page--; t.render(); } }));
        pager.appendChild(el('button', { class: 'btn', type: 'button', disabled: t.page >= pages - 1, text: 'Następne', 'aria-label': 'Następna strona: ' + t.title(), onclick: function () { t.page++; t.render(); } }));
      } else pager.appendChild(el('span', { text: total + (total === 1 ? ' wiersz' : (total % 10 >= 2 && total % 10 <= 4 && (total % 100 < 10 || total % 100 >= 20) ? ' wiersze' : ' wierszy')) }));
    }
    if (!total) { tbody.appendChild(el('tr', {}, [el('td', { colspan: cols.length, class: 'state', text: res.empty || 'Brak wierszy dla wybranych filtrów.' })])); pager.textContent = ''; return; }
    /* liczba wierszy na stronie dopasowana do wysokości kafla: dokładamy wiersze, dopóki tabela się mieści */
    var maxSize = Math.min(total, Math.max(1, cfg.pageSize || 50)), avail = body.clientHeight, size = 1;
    var start = t.page * (t.pageSize || maxSize);                       // zachowaj pierwszy widoczny wiersz przy zmianie rozmiaru
    function fits() { return body.scrollHeight <= avail + 1; }   // scrollHeight uwzględnia też marginesy między tabelą a stronicowaniem
    t.page = 0; paint(1);
    while (size < maxSize) { paint(size + 1); if (!fits()) { paint(size); break; } size++; }
    t.page = Math.floor(start / size); paint(size);
    if (!fits() && size > 1) { while (size > 1 && !fits()) { size--; t.page = Math.floor(start / size); paint(size); } }
    t.pageSize = size;
    if (body.scrollHeight > avail + 1) t.needGrow = body.scrollHeight - avail;
  };
  R.cards = function (t, body, res) {
    body.classList.add('flow');
    var box = el('div', { class: t.def.boxClass || 'cards' });
    var H = { el: el, svg: svg, renderCell: renderCell, confBadge: confBadge, sigBadge: sigBadge, links: linksSpan, fmtNum: fmtNum, pct: pctText, ink: INK, heatColor: heatColor, isNull: isNull, host: host, safeUrl: safeUrl, tile: t, res: res };
    if (!res.rows.length) box.appendChild(el('p', { class: 'state', text: res.empty || 'Brak pozycji dla wybranych filtrów.' }));
    if (t.def.before) { var pre = t.def.before(res, H); if (pre) body.appendChild(pre); }
    res.rows.forEach(function (r, i) { var c = t.def.card(r, H, i); if (c) box.appendChild(c); });
    body.appendChild(box);
    if (t.def.after) { var post = t.def.after(res, H); if (post) body.appendChild(post); }
  };
  function pctText(n, d) { return isNull(n) ? 'brak' : (n > 0 ? '+' : n < 0 ? '−' : '') + fmtNum(Math.abs(n), d === undefined ? 1 : d) + '%'; }
  /* Kolor komórki mapy: czerwień (spadek) → grafit (zero) → zieleń (wzrost); nasycenie rośnie do ±cap. */
  function heatColor(v, cap) {
    if (isNull(v)) return null;
    var x = Math.max(-1, Math.min(1, Number(v) / (cap || 10))), a = Math.abs(x);
    var from = [27, 31, 42], to = x >= 0 ? [5, 150, 105] : [190, 18, 60];
    var k = 0.18 + 0.82 * a;
    return 'rgb(' + from.map(function (c, i) { return Math.round(c + (to[i] - c) * k); }).join(',') + ')';
  }
  function confBadge(c) { return isNull(c) ? el('span', { class: 'null', text: 'pewność: brak' }) : renderCell({ key: 'c', type: 'conf' }, { c: c }).firstChild; }
  function sigBadge(key, pl) { return el('span', { class: 'badge ' + (key || 'nd') }, [el('span', { 'aria-hidden': 'true', text: SIG_ICON[key] || '–' }), pl]); }
  function linksSpan(list) { return renderCell({ key: 'l', type: 'links' }, { l: list }).firstChild; }

  R.gauges = function (t, body, res) {
    body.classList.add('flow');
    var box = el('div', { class: 'gauges' });
    if (!res.rows.length) box.appendChild(el('p', { class: 'state', text: 'Brak klas aktywów dla wybranych filtrów.' }));
    res.rows.forEach(function (r) { box.appendChild(gauge(r)); });
    body.appendChild(box);
  };
  function gauge(r) {
    var W = 200, H = 118, cx = 100, cy = 100, rad = 78;
    function pt(score, rr) { var a = Math.PI * (1 - (score + 2) / 4); return [cx + rr * Math.cos(a), cy - rr * Math.sin(a)]; }
    function arc(a, b, color) { var p1 = pt(a, rad), p2 = pt(b, rad); return svg('path', { d: 'M' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1) + ' A' + rad + ' ' + rad + ' 0 0 1 ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1), fill: 'none', stroke: color, 'stroke-width': 14 }); }
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': r.label + ': ' + r.signalPl + (isNull(r.score) ? '' : ', wynik ' + fmtNum(r.score, 2) + ' w skali od −2 do +2') + ', źródeł: ' + r.n + (isNull(r.q) ? '' : '; trend z notowań ' + fmtNum(r.q, 2)) });
    s.appendChild(arc(-2, -0.35, 'rgba(251,113,133,.55)')); s.appendChild(arc(-0.35, 0.35, 'rgba(251,191,36,.5)')); s.appendChild(arc(0.35, 2, 'rgba(52,211,153,.6)'));
    if (!isNull(r.q)) { var qp = pt(Math.max(-2, Math.min(2, r.q)), rad + 2); s.appendChild(svg('circle', { cx: qp[0].toFixed(1), cy: qp[1].toFixed(1), r: 5, fill: INK.violet, stroke: '#000', 'stroke-width': 2 })); }
    [['S', -1.2], ['T', 0], ['K', 1.2]].forEach(function (z) { var p = pt(z[1], rad + 16), tx = svg('text', { x: p[0], y: p[1] + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: INK.muted }); tx.textContent = z[0]; s.appendChild(tx); });
    if (!isNull(r.score)) { var tip = pt(r.score, rad - 12); s.appendChild(svg('line', { x1: cx, y1: cy, x2: tip[0].toFixed(1), y2: tip[1].toFixed(1), stroke: INK.text, 'stroke-width': 3, 'stroke-linecap': 'round' })); }
    s.appendChild(svg('circle', { cx: cx, cy: cy, r: 5, fill: INK.text }));
    return el('div', { class: 'gauge', 'data-testid': 'gauge-' + r.id }, [
      el('div', { class: 'g-name' }, [el('i', { style: 'background:' + (r.color || '#94A3B8') }), r.label]), s,
      el('div', { class: 'g-val' }, [sigBadge(r.signal, r.signalPl), el('span', { class: 'g-score', text: isNull(r.score) ? 'brak wyniku' : (r.score > 0 ? '+' : r.score < 0 ? '−' : '') + fmtNum(Math.abs(r.score), 2) })]),
      el('div', { class: 'g-parts' }, [
        el('span', {}, [el('i', { style: 'background:' + INK.text }), 'opinie ', el('b', { text: isNull(r.score) ? 'brak' : (r.score > 0 ? '+' : r.score < 0 ? '−' : '') + fmtNum(Math.abs(r.score), 2) })]),
        el('span', {}, [el('i', { style: 'background:' + INK.violet }), 'notowania ', el('b', { text: isNull(r.q) ? 'brak' : (r.q > 0 ? '+' : r.q < 0 ? '−' : '') + fmtNum(Math.abs(r.q), 2) })])]),
      el('div', { class: 'g-meta', text: 'Źródła: ' + r.n + ' (cel: 30)' + (r.analysts ? ' + ' + r.analysts + ' analityków' : '') }),
      el('div', { class: 'g-meta', text: 'Pewność ' + (isNull(r.confidence) ? '—' : r.confidence + '%') }),
      r.edge ? el('div', { class: 'g-meta edge', text: 'Wynik na granicy progu ±0,35' }) : null
    ]);
  }

  function sortRows(rows, sort, columns) {
    if (!sort || !sort.key) return rows.slice();
    var col = (columns || []).filter(function (c) { return c.key === sort.key; })[0];
    var numeric = col && (col.type === 'num' || col.type === 'pct' || col.type === 'conf' || col.type === 'risk');
    var dir = sort.dir === 'asc' ? 1 : -1;
    return rows.slice().sort(function (a, b) {
      var x = a[sort.key], y = b[sort.key], nx = isNull(x), ny = isNull(y);
      if (nx || ny) return nx && ny ? 0 : nx ? 1 : -1;          // braki zawsze na końcu
      return numeric ? (Number(x) - Number(y)) * dir : String(x).localeCompare(String(y), 'pl') * dir;
    });
  }

  function chartRenderer(kind) {
    return function (t, body, res, cfg) {
      var xKey = cfg.x, yKeys = [].concat(cfg.y || res.defaultY || []);
      var colBy = {}; res.columns.forEach(function (c) { colBy[c.key] = c; });
      var rows = res.rows.filter(function (r) { return yKeys.some(function (k) { return !isNull(r[k]); }); });
      if (kind !== 'line') rows = sortRows(rows, cfg.sort, res.columns);
      if (cfg.limit && kind !== 'line') rows = rows.slice(0, cfg.limit);
      var dropped = res.rows.length - res.rows.filter(function (r) { return yKeys.some(function (k) { return !isNull(r[k]); }); }).length;
      if (!rows.length || !yKeys.length) { body.appendChild(el('p', { class: 'state', text: res.empty || 'Brak danych do wykresu dla wybranych filtrów.' })); return; }
      var box = el('div', { class: 'chart-box' }), canvas = el('canvas', { role: 'img', 'aria-label': t.title() + ' — wykres; te same dane są dostępne w eksporcie CSV' });
      box.appendChild(canvas); body.appendChild(box);
      var d = cfg.digits === undefined || cfg.digits === null ? 1 : cfg.digits;
      var unit = (colBy[yKeys[0]] && colBy[yKeys[0]].unit) || '';
      var perRowColor = cfg.colorByRow && yKeys.length === 1 && rows.every(function (r) { return r.color; });
      var datasets = yKeys.map(function (k) {
        var color = seriesColor(colBy[k] && colBy[k].colorKey ? colBy[k].colorKey : k);
        var ds = { label: (colBy[k] && colBy[k].label) || k, data: rows.map(function (r) { return isNull(r[k]) ? null : Number(r[k]); }), backgroundColor: perRowColor ? rows.map(function (r) { return r.color; }) : color, borderColor: perRowColor ? rows.map(function (r) { return r.color; }) : color, borderWidth: kind === 'line' ? 2 : 0, pointRadius: kind === 'line' ? 0 : 3, pointHoverRadius: 4, tension: 0, spanGaps: kind === 'line' };
        if (kind === 'line' && colBy[k] && colBy[k].dash) ds.borderDash = colBy[k].dash;
        if (kind === 'scatter') { ds.data = rows.map(function (r) { return { x: Number(r[xKey]), y: Number(r[k]), _r: r }; }).filter(function (p) { return isFinite(p.x) && isFinite(p.y); }); ds.pointRadius = 5; ds.pointHoverRadius = 7; ds.showLine = false; }
        return ds;
      });
      var horizontal = kind === 'hbar';
      var compactBars = horizontal && body.clientWidth < 480;
      var valAxis = { beginAtZero: kind !== 'line' && kind !== 'scatter', grid: { color: INK.grid }, border: { display: false }, ticks: { color: INK.muted, font: { size: 12 }, callback: function (v) { return withUnit(fmtNum(v, Math.abs(v) < 10 && d > 0 ? d : 0), unit); } }, title: { display: !!cfg.yTitle, text: cfg.yTitle || '', color: INK.muted, font: { size: 12 } } };
      if (cfg.min !== undefined) valAxis.min = cfg.min; if (cfg.max !== undefined) valAxis.max = cfg.max;
      var catAxis = { grid: { display: false }, border: { color: INK.border }, ticks: { color: INK.muted, font: { size: 12 }, autoSkip: kind === 'line', maxRotation: horizontal ? 0 : 50, callback: function (v) { var l = this.getLabelForValue(v); return typeof l === 'string' && l.length > (horizontal ? 38 : 22) ? l.slice(0, horizontal ? 37 : 21) + '…' : l; } } };
      var scales = kind === 'scatter' ? { x: Object.assign({}, valAxis, { beginAtZero: false, title: { display: true, text: (colBy[xKey] && colBy[xKey].label) || xKey, color: INK.muted, font: { size: 12 } }, ticks: { color: INK.muted, font: { size: 12 }, stepSize: cfg.xStep || 1 } }), y: Object.assign({}, valAxis, { title: { display: true, text: (colBy[yKeys[0]] && colBy[yKeys[0]].label) || '', color: INK.muted, font: { size: 12 } } }) }
        : horizontal ? { x: valAxis, y: catAxis } : { x: catAxis, y: valAxis };
      if (kind === 'stacked') { scales.x.stacked = true; scales.y.stacked = true; }
      if (compactBars) {
        catAxis.ticks.callback = function (v) {
          var label = String(this.getLabelForValue(v)), ctx = this.chart.ctx;
          var width = Math.floor(body.clientWidth * 0.32);
          ctx.save(); ctx.font = '12px ' + getComputedStyle(document.body).fontFamily;
          var short = label;
          while (short && ctx.measureText(short + (short === label ? '' : '…')).width > width) short = short.slice(0, -1);
          ctx.restore();
          return short === label ? label : short + '…';
        };
        valAxis.ticks.maxTicksLimit = 3;
      }
      var labelPlugin = { id: 'vals', afterDatasetsDraw: function (chart) {
        if (!cfg.labels || kind === 'line' || kind === 'scatter' || kind === 'stacked') return;
        var ctx = chart.ctx; ctx.save(); ctx.font = '12px ' + getComputedStyle(document.body).fontFamily; ctx.fillStyle = INK.text;
        chart.data.datasets.forEach(function (ds, di) { chart.getDatasetMeta(di).data.forEach(function (bar, i) { var v = ds.data[i]; if (v === null || v === undefined) return; var txt = withUnit(fmtNum(v, d), unit);
          if (compactBars && chart.data.datasets.length === 1) {
            ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
            ctx.fillText(txt, chart.width - 1, bar.y, 58); return;
          }
          if (horizontal) { ctx.textAlign = v >= 0 ? 'left' : 'right'; ctx.textBaseline = 'middle'; ctx.fillText(txt, bar.x + (v >= 0 ? 4 : -4), bar.y); } else { ctx.textAlign = 'center'; ctx.textBaseline = v >= 0 ? 'bottom' : 'top'; ctx.fillText(txt, bar.x, bar.y + (v >= 0 ? -3 : 3)); } }); });
        ctx.restore();
      } };
      var chart = new root.Chart(canvas, {
        type: kind === 'line' ? 'line' : kind === 'scatter' ? 'scatter' : 'bar',
        data: { labels: rows.map(function (r) { return String(r[xKey]); }), datasets: datasets },
        options: { responsive: false, maintainAspectRatio: false, animation: false, indexAxis: horizontal ? 'y' : 'x', layout: { padding: { right: horizontal && cfg.labels ? 64 : 8, top: cfg.labels && !horizontal ? 18 : 4, left: horizontal && !compactBars && cfg.labels && rows.some(function (r) { return Number(r[yKeys[0]]) < 0; }) ? 56 : 0 } },
          interaction: { mode: kind === 'scatter' ? 'nearest' : 'index', intersect: false, axis: horizontal ? 'y' : 'x' },
          plugins: { legend: { display: false }, tooltip: { callbacks: {
            title: function (items) { if (kind === 'scatter') { var r = items[0].raw._r; return r.name || r.label || ''; } return items[0].label; },
            label: function (c) { if (kind === 'scatter') return ((colBy[xKey] && colBy[xKey].label) || xKey) + ': ' + fmtNum(c.raw.x, cfg.xDigits === undefined ? 0 : cfg.xDigits) + ' · ' + c.dataset.label + ': ' + withUnit(fmtNum(c.raw.y, d), unit); var v = horizontal ? c.parsed.x : c.parsed.y; return c.dataset.label + ': ' + (v === null ? 'brak danych' : withUnit(fmtNum(v, d), unit)); } } } },
          scales: scales },
        plugins: [labelPlugin, { id: 'quad', beforeDatasetsDraw: function (chart) { if (kind !== 'scatter' || !cfg.quadrants) return; var x0 = chart.scales.x.getPixelForValue(0), y0 = chart.scales.y.getPixelForValue(0), a = chart.chartArea, ctx = chart.ctx; ctx.save(); ctx.strokeStyle = '#3A4256'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(x0, a.top); ctx.lineTo(x0, a.bottom); ctx.moveTo(a.left, y0); ctx.lineTo(a.right, y0); ctx.stroke(); ctx.restore(); } }]
      });
      t.chart = chart;
      var size = function () { var w = body.clientWidth, h = body.clientHeight; if (w > 0 && h > 0) chart.resize(w, h); };
      size();
      t.resizeChart = size;
      var legendItems = (yKeys.length > 1 || kind === 'stacked') ? datasets.map(function (ds) { return { label: ds.label, color: ds.backgroundColor }; }) : (perRowColor && res.legend ? res.legend : null);
      t.legend = legendItems;
      if (dropped > 0) t.extraNote = 'Pominięto ' + dropped + ' poz. bez danych (nie zamieniamy braków na zera).';
    };
  }
  /* Pierścień: udział kategorii; środek pokazuje sumę. */
  R.donut = function (t, body, res, cfg) {
    var yKey = [].concat(cfg.y || res.defaultY || [])[0], xKey = cfg.x, colBy = {}; res.columns.forEach(function (c) { colBy[c.key] = c; });
    var rows = res.rows.filter(function (r) { return !isNull(r[yKey]) && Number(r[yKey]) > 0; });
    if (!rows.length) { body.appendChild(el('p', { class: 'state', text: res.empty || 'Brak danych do wykresu dla wybranych filtrów.' })); return; }
    var d = cfg.digits === undefined || cfg.digits === null ? 0 : cfg.digits, unit = (colBy[yKey] && colBy[yKey].unit) || '';
    var total = rows.reduce(function (s2, r) { return s2 + Number(r[yKey]); }, 0);
    var colors = rows.map(function (r, i) { return r.color || PALETTE[i % PALETTE.length]; });
    var box = el('div', { class: 'chart-box' }), canvas = el('canvas', { role: 'img', 'aria-label': t.title() + ' — wykres pierścieniowy; te same dane są dostępne w eksporcie CSV' });
    box.appendChild(canvas); body.appendChild(box);
    var center = { id: 'center', afterDraw: function (chart) { var a = chart.chartArea, ctx = chart.ctx; ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; var ff = getComputedStyle(document.body).fontFamily;
      ctx.fillStyle = INK.text; ctx.font = '800 22px ' + ff; ctx.fillText(withUnit(fmtNum(total, d), unit), (a.left + a.right) / 2, (a.top + a.bottom) / 2 - 8);
      ctx.fillStyle = INK.muted; ctx.font = '12px ' + ff; ctx.fillText(res.centerLabel || 'razem', (a.left + a.right) / 2, (a.top + a.bottom) / 2 + 14); ctx.restore(); } };
    var chart = new root.Chart(canvas, { type: 'doughnut', data: { labels: rows.map(function (r) { return String(r[xKey]); }), datasets: [{ data: rows.map(function (r) { return Number(r[yKey]); }), backgroundColor: colors, borderColor: '#0B0D12', borderWidth: 2, hoverOffset: 4 }] },
      options: { responsive: false, maintainAspectRatio: false, animation: false, cutout: '64%', layout: { padding: 6 }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return c.label + ': ' + withUnit(fmtNum(c.parsed, d), unit) + ' (' + fmtNum(100 * c.parsed / total, 0) + '%)'; } } } } }, plugins: [center] });
    t.chart = chart;
    var size = function () { var w = body.clientWidth, h = body.clientHeight; if (w > 0 && h > 0) chart.resize(w, h); };
    size(); t.resizeChart = size;
    t.legend = rows.map(function (r, i) { return { label: String(r[xKey]) + ' · ' + fmtNum(100 * Number(r[yKey]) / total, 0) + '%', color: colors[i] }; });
  };
  /* Radar: profil kilku pozycji na wspólnych osiach (kolumny liczbowe wskazane w cfg.y). */
  R.radar = function (t, body, res, cfg) {
    var yKeys = [].concat(cfg.y || res.defaultY || []), xKey = cfg.x, colBy = {}; res.columns.forEach(function (c) { colBy[c.key] = c; });
    var rows = res.rows.filter(function (r) { return yKeys.every(function (k) { return !isNull(r[k]); }); }).slice(0, cfg.limit || 4);
    if (!rows.length || yKeys.length < 3) { body.appendChild(el('p', { class: 'state', text: res.empty || 'Brak danych do wykresu dla wybranych filtrów.' })); return; }
    var box = el('div', { class: 'chart-box' }), canvas = el('canvas', { role: 'img', 'aria-label': t.title() + ' — wykres radarowy; te same dane są dostępne w eksporcie CSV' });
    box.appendChild(canvas); body.appendChild(box);
    var cols = [INK.action, INK.violet, INK.hold, '#60A5FA', '#F472B6'];
    var chart = new root.Chart(canvas, { type: 'radar', data: { labels: yKeys.map(function (k) { return (colBy[k] && colBy[k].label) || k; }), datasets: rows.map(function (r, i) { return { label: String(r[xKey]), data: yKeys.map(function (k) { return Number(r[k]); }), borderColor: cols[i % cols.length], backgroundColor: cols[i % cols.length] + '22', borderWidth: 2, pointRadius: 3, pointBackgroundColor: cols[i % cols.length] }; }) },
      options: { responsive: false, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false } }, scales: { r: { min: 0, max: cfg.max === undefined ? 10 : cfg.max, ticks: { stepSize: 2, color: INK.muted, backdropColor: 'transparent', font: { size: 11 } }, grid: { color: INK.border }, angleLines: { color: INK.border }, pointLabels: { color: INK.text, font: { size: 12, weight: '600' } } } } } });
    t.chart = chart;
    var size = function () { var w = body.clientWidth, h = body.clientHeight; if (w > 0 && h > 0) chart.resize(w, h); };
    size(); t.resizeChart = size;
    t.legend = rows.map(function (r, i) { return { label: String(r[xKey]), color: cols[i % cols.length] }; });
  };
  R.bar = chartRenderer('bar'); R.hbar = chartRenderer('hbar'); R.line = chartRenderer('line'); R.stacked = chartRenderer('stacked'); R.scatter = chartRenderer('scatter');
  var TYPE_PL = { table: 'Tabela', bar: 'Słupki pionowe', hbar: 'Słupki poziome', line: 'Linia', stacked: 'Słupki skumulowane', scatter: 'Wykres punktowy', gauges: 'Zegary barometru', cards: 'Karty', kpi: 'Wskaźnik', donut: 'Pierścień', radar: 'Radar' };
  var BODY_MIN = { kpi: 40, table: 150, bar: 200, hbar: 200, line: 200, stacked: 200, scatter: 220, gauges: 120, cards: 80, donut: 220, radar: 260 };

  /* ---------- kafel ---------- */
  function Tile(def, host) {
    this.def = def; this.host = host; this.cfg = clone(def.viz); this.draft = null; this.page = 0; this.chart = null;
    this.w = null; this.h = null;             // rozmiar ustawiony przez użytkownika (null = domyślny)
    var self = this;
    this.slot = el('div', { class: 'slot', 'data-tile': def.id });
    this.titleEl = el('h2', { class: 'tile-title' });
    this.flag = el('span', { class: 'draft-flag', hidden: true, text: 'Podgląd — niezastosowany' });
    this.menuBtn = el('button', { class: 'menu-btn', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'data-testid': 'menu-' + def.id, onclick: function () { host.openMenu(self); } }, []);
    this.menuBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="3" r="1.4" fill="currentColor"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/><circle cx="8" cy="13" r="1.4" fill="currentColor"/></svg>';
    this.body = el('div', { class: 'tile-body' });
    this.footer = el('div', { class: 'tile-footer' });
    this.handle = el('button', { class: 'handle', type: 'button', 'data-testid': 'handle-' + def.id });
    this.el = el('section', { class: 'tile' + (def.kind === 'kpi' ? ' kpi acc-' + (def.accent || 0) : '') + (def.hero ? ' hero' : ''), 'data-testid': 'tile-' + def.id }, [el('div', { class: 'tile-header' }, [this.titleEl, this.flag, this.menuBtn]), this.body, this.footer, this.handle]);
    this.slot.appendChild(this.el);
    bindResize(this);
  }
  function clone(o) { return JSON.parse(JSON.stringify(o || {})); }
  Tile.prototype.title = function () { var c = this.draft || this.cfg; return c.title || this.def.title; };
  Tile.prototype.activeCfg = function () { return this.draft || this.cfg; };
  Tile.prototype.result = function () { return this.def.result(this.host.view(), this.host.ctx()); };
  Tile.prototype.destroyChart = function () { if (this.chart) { this.chart.destroy(); this.chart = null; } this.resizeChart = null; };
  Tile.prototype.render = function () {
    var cfg = this.activeCfg(), res;
    this.destroyChart(); this.body.textContent = ''; this.body.className = 'tile-body'; this.footerText = ''; this.legend = null; this.extraNote = ''; this.needGrow = 0;
    this.titleEl.textContent = this.title();
    this.menuBtn.setAttribute('aria-label', 'Opcje kafla: ' + this.title());
    this.flag.hidden = !this.draft;
    try { res = this.result(); } catch (e) { this.body.appendChild(el('p', { class: 'state', text: 'Nie udało się przygotować danych tego kafla: ' + e.message })); this.lastResult = null; return; }
    this.lastResult = res;
    var type = cfg.type || 'table';
    try { (R[type] || R.table)(this, this.body, res, cfg); } catch (e2) { this.body.textContent = ''; this.body.appendChild(el('p', { class: 'state', text: 'Błąd rysowania: ' + e2.message })); }
    this.footer.textContent = '';
    if (this.legend) { var lg = el('div', { class: 'legend tile-legend' }); this.legend.forEach(function (i) { lg.appendChild(el('span', {}, [el('i', { style: 'background:' + i.color }), i.label])); }); this.footer.appendChild(lg); }
    var ft = [this.footerText, res.note, this.extraNote].filter(Boolean).join(' ');
    if (ft) this.footer.appendChild(el('span', { text: ft }));
    var scope = this.def.scopeNote && this.def.scopeNote(this.host.filters());
    if (scope) this.footer.appendChild(el('span', { class: 'scope', text: scope }));
    /* stopka powstaje po narysowaniu treści i zmniejsza pole kafla — tabela musi przeliczyć liczbę wierszy do nowej wysokości */
    if (type === 'table' && this.body.scrollHeight > this.body.clientHeight + 1) { this.needGrow = 0; this.body.textContent = ''; try { R.table(this, this.body, res, cfg); } catch (e3) { /* zostaje poprzedni stan */ } }
    this.updateHandleLabel();
  };
  Tile.prototype.minRows = function () {
    var type = this.activeCfg().type || 'table';
    var head = this.el.querySelector('.tile-header').offsetHeight, foot = this.footer.offsetHeight ? this.footer.offsetHeight + 8 : 0;
    var bodyNeed = BODY_MIN[type] || 150;
    if (type === 'kpi' && window.matchMedia('(max-width: 760px)').matches) {
      return Math.ceil((head + Math.max(36, this.body.firstElementChild?.offsetHeight || 0) + this.footer.offsetHeight + 54) / 32);
    }
    if (this.body.classList.contains('flow')) bodyNeed = Math.max(bodyNeed, this.body.scrollHeight);
    if (this.needGrow) bodyNeed = Math.max(bodyNeed, this.body.clientHeight + this.needGrow);
    return Math.ceil((head + 8 + bodyNeed + foot + 32 + 2 + 16) / 32);
  };
  Tile.prototype.minCols = function (boardW) { var px = this.def.kind === 'kpi' ? (boardW < 580 ? 156 : 200) : 300; return Math.min(60, Math.ceil((px + 16) / (boardW / 60))); };
  Tile.prototype.updateHandleLabel = function () { this.handle.setAttribute('aria-label', 'Zmień rozmiar kafla „' + this.title() + '”. Obecnie ' + (this.effW || '?') + ' z 60 kolumn i ' + (this.effH || '?') + ' wierszy. Strzałki zmieniają rozmiar, Home przywraca domyślny.'); };

  function bindResize(t) {
    var drag = null;
    function start(e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      t.handle.focus({ preventScroll: true });
      var r = t.el.getBoundingClientRect();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, w: r.width, h: r.height, boardW: t.host.boardWidth(), curW: r.width, curH: r.height, moved: false };
      try { t.handle.setPointerCapture(e.pointerId); } catch (err) { /* brak wsparcia */ }
      t.el.classList.add('dragging'); t.el.style.width = r.width + 'px'; t.el.style.height = r.height + 'px';
    }
    function move(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var slotR = t.slot.getBoundingClientRect(), boardR = t.host.boardRect();
      var maxW = boardR.right - slotR.left - 16, colW = drag.boardW / 60;
      var minW = t.minCols(drag.boardW) * colW - 16, minH = t.minRows() * 32 - 16;
      drag.curW = Math.max(minW, Math.min(maxW, drag.w + e.clientX - drag.x));
      drag.curH = Math.max(minH, drag.h + e.clientY - drag.y);
      drag.moved = drag.moved || Math.abs(e.clientX - drag.x) > 2 || Math.abs(e.clientY - drag.y) > 2;
      t.el.style.width = drag.curW + 'px'; t.el.style.height = drag.curH + 'px';
      if (t.resizeChart) t.resizeChart();
    }
    function clear() { t.el.classList.remove('dragging'); t.el.style.width = ''; t.el.style.height = ''; drag = null; }
    function end(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      var d = drag, bw = t.host.boardWidth();
      clear();
      if (!d.moved || Math.abs(bw - d.boardW) > 1) { t.host.layout(); return; }     // zmiana szerokości planszy w trakcie = anuluj
      var colW = bw / 60, dx = Math.abs(d.curW - d.w) > 2, dy = Math.abs(d.curH - d.h) > 2;
      var nw = dx ? Math.round((d.curW + 16) / colW) : null, nh = dy ? Math.round((d.curH + 16) / 32) : null;
      t.host.commitSize(t, nw, nh);
    }
    function cancel() { if (!drag) return; clear(); t.host.layout(); }
    t.handle.addEventListener('pointerdown', start);
    t.handle.addEventListener('pointermove', move);
    t.handle.addEventListener('pointerup', end);
    t.handle.addEventListener('pointercancel', cancel);
    t.handle.addEventListener('lostpointercapture', function () { if (drag) cancel(); });
    t.handle.addEventListener('blur', cancel);
    t.cancelDrag = cancel;
    t.handle.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { if (drag) { e.stopPropagation(); cancel(); } return; }
      var step = e.shiftKey ? 5 : 1, w = t.effW, h = t.effH;
      if (e.key === 'ArrowRight') w += step; else if (e.key === 'ArrowLeft') w -= step; else if (e.key === 'ArrowDown') h += step; else if (e.key === 'ArrowUp') h -= step;
      else if (e.key === 'Home') { e.preventDefault(); t.host.commitSize(t, 'default', 'default'); return; } else return;
      e.preventDefault();
      t.host.commitSize(t, w !== t.effW ? w : null, h !== t.effH ? h : null);
    });
  }

  /* ---------- CSV ---------- */
  function csvCell(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return String(v);
    var s = String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^[+\-]?\d+([.,]\d+)?$/.test(s)) s = "'" + s;    // neutralizacja formuł arkusza
    return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(res, cfg) {
    var cols = res.columns.filter(function (c) { return c.type !== 'spark' && !c.noExport; });
    var rows = sortRows(res.rows, cfg && cfg.sort, res.columns);
    var lines = [cols.map(function (c) { return csvCell(c.label + (c.unit ? ' (' + c.unit + ')' : '')); }).join(',')];
    rows.forEach(function (r) { lines.push(cols.map(function (c) { return csvCell(cellText(c, r)); }).join(',')); });
    return { text: '\uFEFF' + lines.join('\r\n') + '\r\n', rows: rows.length, cols: cols.length };
  }

  root.Tiles = { R: R, INK: INK, heatColor: heatColor, pctText: pctText, Tile: Tile, el: el, svg: svg, fmtNum: fmtNum, toCsv: toCsv, sortRows: sortRows, TYPE_PL: TYPE_PL, seriesColor: seriesColor, registerColor: registerColor, sigBadge: sigBadge, confBadge: confBadge, safeUrl: safeUrl, host: host, isNull: isNull, renderCell: renderCell };
})(window);
