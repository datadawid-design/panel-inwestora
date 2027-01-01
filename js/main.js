/* Powłoka panelu: zakładki, filtry, układ kafli, menu kafla, dok (źródło / edycja / eksport), cofanie. */
(function (root) {
  'use strict';
  var D = root.PANEL_DATA, LIVE = root.PANEL_LIVE || null, PV = root.PanelPrivate, M = root.Model, T = root.Tiles, el = T.el, defs = root.PanelDefs.defs, tabs = root.PanelDefs.tabs;
  var snapshot = D;
  D = root.PANEL_DATA = root.withWeekly(snapshot, root.PANEL_WEEKLY);
  var $ = function (id) { return document.getElementById(id); };
  var state = { tab: 'overview', filters: M.defaultFilters(), view: null, ctx: { selected: null, venueClass: 'etf', venueAll: false, heatMetric: 'm1' }, undo: [], dock: null, menu: null };
  var tiles = {}, boards = {};
  var ws = $('workspace'), mainEl = $('main'), insp = $('inspector'), divider = $('divider');

  var host = {
    view: function () { return state.view; }, ctx: function () { return state.ctx; }, filters: function () { return state.filters; },
    boardWidth: function () { return boards[state.tab].getBoundingClientRect().width; }, boardRect: function () { return boards[state.tab].getBoundingClientRect(); },
    openMenu: openMenu, layout: function () { layout(true); },
    commitSize: function (t, w, h) {
      var prev = { w: t.w, h: t.h }, bw = host.boardWidth();
      if (w === 'default') { t.w = null; t.h = null; } else {
        if (w !== null && w !== undefined) t.w = Math.max(t.minCols(bw), Math.min(60, w));
        if (h !== null && h !== undefined) t.h = Math.max(t.minRows(), h);
      }
      if (prev.w === t.w && prev.h === t.h) { layout(true); return; }
      pushUndo({ type: 'size', id: t.def.id, prev: prev });
      layout(true);
      announce('Rozmiar kafla „' + t.title() + '”: ' + t.effW + ' kolumn, ' + t.effH + ' wierszy.');
    }
  };

  /* ---------- zakładki ---------- */
  function buildTabs() {
    var nav = $('tabs');
    tabs.forEach(function (tb) {
      var b = el('button', { class: 'tab', role: 'tab', type: 'button', id: 'tab-' + tb.id, 'aria-selected': 'false', 'aria-controls': 'board-' + tb.id, tabindex: '-1', 'data-testid': 'tab-' + tb.id, onclick: function () { setTab(tb.id, true); } }, [tb.label, tb.locked ? el('span', { class: 'lock', 'aria-hidden': 'true', text: '●' }) : null]);
      if (tb.locked) b.classList.add('is-locked');
      nav.appendChild(b);
      var board = el('div', { class: 'board', id: 'board-' + tb.id, role: 'tabpanel', 'aria-labelledby': 'tab-' + tb.id, hidden: true });
      boards[tb.id] = board; $('boards').appendChild(board);
    });
    nav.addEventListener('keydown', function (e) {
      var i = tabs.findIndex(function (t) { return t.id === state.tab; });
      if (e.key === 'ArrowRight') i = (i + 1) % tabs.length; else if (e.key === 'ArrowLeft') i = (i - 1 + tabs.length) % tabs.length; else if (e.key === 'Home') i = 0; else if (e.key === 'End') i = tabs.length - 1; else return;
      e.preventDefault(); setTab(tabs[i].id, true); $('tab-' + tabs[i].id).focus();
    });
    defs.forEach(function (d) { var t = new T.Tile(d, host); tiles[d.id] = t; boards[d.tab].appendChild(t.slot); });
  }
  function setTab(id, user) {
    if (state.dock) closeDock(false);
    state.tab = id;
    document.dispatchEvent(new CustomEvent('panel-tab', { detail: id }));
    tabs.forEach(function (tb) { var on = tb.id === id, b = $('tab-' + tb.id); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; boards[tb.id].hidden = !on; });
    layout(true);
    if (user) window.scrollTo(0, 0);
  }

  /* ---------- układ ---------- */
  function tabTiles() { return defs.filter(function (d) { return d.tab === state.tab; }).map(function (d) { return tiles[d.id]; }); }
  function layout(render) {
    var board = boards[state.tab], W = board.getBoundingClientRect().width;
    if (W <= 0) return;
    var tabDef = tabs.filter(function (x) { return x.id === state.tab; })[0], lockedNow = !!(tabDef && tabDef.locked && !D.unlocked);
    board.classList.toggle('is-locked', lockedNow);
    tabTiles().forEach(function (t) { t.slot.hidden = lockedNow; });
    var lb = board.querySelector('.lockbox');
    if (lockedNow) { tabTiles().forEach(function (t) { t.destroyChart(); }); if (!lb) board.appendChild(buildLockbox()); updateHeaderButtons(); return; }
    if (lb) lb.remove();
    var focusId = state.dock && state.dock.id;
    tabTiles().forEach(function (t) {
      var focused = focusId === t.def.id;
      t.slot.classList.toggle('focused', focused);
      if (focusId && !focused) { t.destroyChart(); return; }
      var dw = W >= 1100 ? t.def.w : (t.def.kind === 'kpi' && W >= 344 ? 30 : 60);
      var w = focused ? 60 : (t.w === null ? dw : t.w);
      w = Math.max(t.minCols(W), Math.min(60, w));
      var h = t.h === null ? t.def.h : t.h;
      if (focused && t.def.kind !== 'kpi') h = Math.max(h, 13);
      t.effW = w; t.effH = h;
      t.slot.style.gridColumn = 'span ' + w; t.slot.style.gridRow = 'span ' + h;
      if (render) t.render(); else if (t.resizeChart) t.resizeChart();
      var need = t.minRows();
      if (need > h) { t.effH = need; t.slot.style.gridRow = 'span ' + need; if (t.activeCfg().type === 'table') t.render(); else if (t.resizeChart) t.resizeChart(); }
      else if (t.resizeChart) t.resizeChart();
      t.updateHandleLabel();
    });
    updateHeaderButtons();
  }
  var lastW = 0;
  function onResize() {
    var W = ws.getBoundingClientRect().width;
    ws.classList.toggle('stacked', W < 1100);
    defs.forEach(function (d) { if (tiles[d.id].cancelDrag) tiles[d.id].cancelDrag(); });
    var bw = boards[state.tab].getBoundingClientRect().width;
    if (Math.abs(bw - lastW) > 0.5) { lastW = bw; layout(true); }
  }

  /* ---------- filtry ---------- */
  function buildFilters() {
    var box = $('filters'); box.textContent = '';
    $('filter-toggle').classList.toggle('active', M.filtersChanged(state.filters));
    var f = state.filters, all = state.view.classes;
    box.appendChild(dropdown('class', 'Klasa aktywów', f.classes ? f.classes.length + ' wybrane' : 'Wszystkie', !!f.classes, function (pop) {
      var row = el('div', { class: 'row' }, [el('button', { class: 'btn link', type: 'button', text: 'Zaznacz wszystkie', onclick: function () { state.filters.classes = null; apply(true); } }), el('button', { class: 'btn link', type: 'button', text: 'Wyczyść', onclick: function () { state.filters.classes = []; apply(true); } })]);
      pop.appendChild(row);
      all.forEach(function (c) {
        var cb = el('input', { type: 'checkbox', 'data-testid': 'filter-class-' + c.id }); cb.checked = !f.classes || f.classes.indexOf(c.id) >= 0;
        cb.addEventListener('change', function () { var cur = state.filters.classes ? state.filters.classes.slice() : all.map(function (x) { return x.id; }); if (cb.checked) { if (cur.indexOf(c.id) < 0) cur.push(c.id); } else cur = cur.filter(function (x) { return x !== c.id; }); state.filters.classes = cur.length === all.length ? null : M.CLASS_ORDER.filter(function (x) { return cur.indexOf(x) >= 0; }); apply(true); });
        pop.appendChild(el('label', {}, [cb, c.label]));
      });
    }));
    var RISK = [[7, 'Dowolne'], [2, 'do 2 (bardzo niskie)'], [3, 'do 3 (niskie)'], [4, 'do 4 (umiarkowane)'], [5, 'do 5'], [6, 'do 6']];
    box.appendChild(dropdown('risk', 'Maks. ryzyko', RISK.filter(function (r) { return r[0] === f.riskMax; })[0][1], f.riskMax !== 7, function (pop) { RISK.forEach(function (r) { pop.appendChild(el('button', { class: 'opt', type: 'button', role: 'menuitemradio', 'aria-checked': r[0] === f.riskMax ? 'true' : 'false', 'data-testid': 'filter-risk-' + r[0], text: r[1], onclick: function () { state.filters.riskMax = r[0]; apply(false); } })); }); }));
    var SIG = [['all', 'Wszystkie'], ['buy', 'Kupuj'], ['hold', 'Trzymaj'], ['sell', 'Sprzedaj']];
    box.appendChild(dropdown('signal', 'Sygnał barometru', SIG.filter(function (r) { return r[0] === f.signal; })[0][1], f.signal !== 'all', function (pop) { SIG.forEach(function (r) { pop.appendChild(el('button', { class: 'opt', type: 'button', role: 'menuitemradio', 'aria-checked': r[0] === f.signal ? 'true' : 'false', 'data-testid': 'filter-signal-' + r[0], text: r[1], onclick: function () { state.filters.signal = r[0]; apply(false); } })); }); }));
    if (M.filtersChanged(f)) box.appendChild(el('button', { class: 'btn link', type: 'button', 'data-testid': 'filters-reset', text: 'Resetuj', onclick: function () { state.filters = M.defaultFilters(); apply(false); } }));
  }
  var openDD = null;
  function dropdown(id, label, value, changed, fill) {
    var wrap = el('div', { class: 'dd' + (changed ? ' changed' : '') });
    var btn = el('button', { type: 'button', 'aria-haspopup': 'true', 'aria-expanded': openDD === id ? 'true' : 'false', 'data-testid': 'filter-' + id }, [el('span', { class: 'l', text: label + ': ' }), el('span', { class: 'v', text: value })]);
    btn.addEventListener('click', function (e) { e.stopPropagation(); openDD = openDD === id ? null : id; buildFilters(); if (openDD) { var p = document.querySelector('.dd .pop'); var first = p && p.querySelector('input,button'); if (first) first.focus(); } else { var b = document.querySelector('[data-testid="filter-' + id + '"]'); if (b) b.focus(); } });
    wrap.appendChild(btn);
    if (openDD === id) { var pop = el('div', { class: 'pop', role: 'group', 'aria-label': label }); pop.addEventListener('click', function (e) { e.stopPropagation(); }); fill(pop); wrap.appendChild(pop); }
    return wrap;
  }
  function closeDD(focusBack) { if (!openDD) return; var id = openDD; openDD = null; buildFilters(); if (focusBack) { var b = document.querySelector('[data-testid="filter-' + id + '"]'); if (b) b.focus(); } }
  function apply(keepOpen) {
    var keepId = keepOpen ? openDD : null, focusTid = keepOpen && document.activeElement ? document.activeElement.getAttribute('data-testid') : null;
    if (!keepOpen) { var was = openDD; openDD = null; focusTid = was ? 'filter-' + was : null; }
    state.view = M.build(D, state.filters, LIVE);
    defs.forEach(function (d) { tiles[d.id].page = 0; });
    openDD = keepId; buildFilters();
    if (focusTid) { var n = document.querySelector('[data-testid="' + focusTid + '"]'); if (n) n.focus(); }
    layout(true);
    if (state.dock) renderDock();
  }

  /* ---------- menu kafla ---------- */
  function openMenu(t) {
    closeMenu(false);
    var items = [['source', 'Źródło'], ['edit', 'Edytuj wizualizację'], ['export', 'Eksportuj CSV']];
    var menu = el('div', { class: 'tile-menu', role: 'menu', 'aria-label': 'Opcje kafla: ' + t.title() });
    items.forEach(function (it) { menu.appendChild(el('button', { type: 'button', role: 'menuitem', 'data-testid': 'menuitem-' + it[0], text: it[1], onclick: function () { closeMenu(false); openDock(t, it[0]); } })); });
    document.body.appendChild(menu);
    var r = t.menuBtn.getBoundingClientRect(), mw = menu.offsetWidth, mh = menu.offsetHeight;
    menu.style.left = Math.max(8, Math.min(window.innerWidth - mw - 8, r.right - mw)) + 'px';
    menu.style.top = (r.bottom + 4 + mh > window.innerHeight ? Math.max(8, r.top - mh - 4) : r.bottom + 4) + 'px';
    t.menuBtn.setAttribute('aria-expanded', 'true');
    state.menu = { el: menu, tile: t };
    menu.firstChild.focus();
    menu.addEventListener('keydown', function (e) {
      var bs = Array.prototype.slice.call(menu.querySelectorAll('button')), i = bs.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); bs[0].focus(); } else if (e.key === 'End') { e.preventDefault(); bs[bs.length - 1].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); } else if (e.key === 'Tab') { closeMenu(false); }
    });
  }
  function closeMenu(focusBack) { if (!state.menu) return; var m = state.menu; state.menu = null; m.el.remove(); m.tile.menuBtn.setAttribute('aria-expanded', 'false'); if (focusBack) m.tile.menuBtn.focus(); }

  /* ---------- dok ---------- */
  function openDock(t, mode) {
    if (state.dock && state.dock.id !== t.def.id) closeDock(false);
    if (state.dock && state.dock.mode === 'edit' && mode !== 'edit') { t.draft = null; }
    state.dock = { id: t.def.id, mode: mode, scrollY: state.dock ? state.dock.scrollY : window.scrollY };
    if (mode === 'edit' && !t.draft) t.draft = JSON.parse(JSON.stringify(effectiveCfg(t)));
    ws.classList.add('inspecting'); ws.classList.toggle('stacked', ws.getBoundingClientRect().width < 1100);
    insp.hidden = false; divider.hidden = false;
    layout(true); renderDock();
    window.scrollTo(0, 0);
    var h = insp.querySelector('h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }
  function closeDock(focusBack) {
    if (!state.dock) return;
    var t = tiles[state.dock.id], y = state.dock.scrollY; t.draft = null; state.dock = null;
    ws.classList.remove('inspecting'); insp.hidden = true; divider.hidden = true;
    layout(true);
    window.scrollTo(0, y || 0);
    if (focusBack) t.menuBtn.focus({ preventScroll: true });
  }
  function effectiveCfg(t) { var c = JSON.parse(JSON.stringify(t.cfg)); var res = t.lastResult || t.result(); if ((c.y === null || c.y === undefined) && res.defaultY) c.y = res.defaultY; return c; }
  function filterSummary() { var f = state.filters, p = []; p.push('Klasa aktywów: ' + (f.classes ? (f.classes.length ? f.classes.map(M.classLabel).join(', ') : 'żadna (0 wybranych)') : 'wszystkie')); p.push('Maks. ryzyko: ' + (f.riskMax === 7 ? 'dowolne' : 'do ' + f.riskMax)); p.push('Sygnał: ' + ({ all: 'wszystkie', buy: 'kupuj', hold: 'trzymaj', sell: 'sprzedaj' })[f.signal]); return p.join(' · '); }
  function renderDock() {
    var dk = state.dock; if (!dk) return; var t = tiles[dk.id];
    var head = $('insp-head'), body = $('insp-body'), acts = $('insp-actions');
    head.textContent = ''; body.textContent = ''; acts.textContent = '';
    var MODE = { source: 'Źródło', edit: 'Edytuj wizualizację', export: 'Eksportuj CSV' };
    head.appendChild(el('h2', {}, [el('span', { class: 'k', text: MODE[dk.mode] }), t.title()]));
    head.appendChild(el('button', { class: 'btn', type: 'button', 'data-testid': 'dock-close', text: 'Zamknij', onclick: function () { closeDock(true); } }));
    var res = t.lastResult || t.result();
    if (dk.mode === 'source') {
      var src = t.def.source(state.view, state.ctx) || {};
      body.appendChild(el('p', { class: 'field lab', text: 'Dane tego kafla nie pochodzą z zapytania SQL. Poniżej faktyczne pochodzenie.' }));
      body.appendChild(el('div', { class: 'codeblock', id: 'src-text', tabindex: '0', text: src.text || 'Brak opisu źródła.' }));
      body.appendChild(el('dl', { class: 'kv' }, [el('dt', { text: 'Notowania pobrano' }), el('dd', { text: LIVE && LIVE.generated_at ? new Date(LIVE.generated_at).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' }) + ' (czas warszawski)' : 'brak pliku z notowaniami' }), el('dt', { text: 'Opinie i cenniki zebrano' }), el('dd', { text: D.as_of }), el('dt', { text: 'Kontrola tygodniowa' }), el('dd', { text: D.weekly ? D.weekly.date : 'brak' }), el('dt', { text: 'Migawka zbudowana' }), el('dd', { text: new Date(D.built_at).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' }) + ' (czas warszawski)' }), el('dt', { text: 'Wiersze w kaflu' }), el('dd', { text: String(res.rows.length) })]));
      body.appendChild(el('p', { class: 'field why', text: 'Filtry i obliczenia (mediany, barometr) są stosowane lokalnie na tej migawce.' }));
      if (src.links && src.links.length) { body.appendChild(el('p', { class: 'field lab', text: 'Adresy źródłowe (' + src.links.length + ')' })); var ul = el('ol', { class: 'insp-list' }); src.links.forEach(function (l) { ul.appendChild(el('li', {}, [el('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', text: (l.title ? l.title + ' — ' : '') + T.host(l.url) })])); }); body.appendChild(ul); }
      acts.appendChild(el('button', { class: 'btn', type: 'button', text: 'Kopiuj opis źródła', onclick: function () { copyText(src.text || ''); } }));
    } else if (dk.mode === 'export') {
      var csv = T.toCsv(res, t.cfg);
      body.appendChild(el('dl', { class: 'kv' }, [el('dt', { text: 'Kafel' }), el('dd', { text: t.title() }), el('dt', { text: 'Zakres' }), el('dd', { text: filterSummary() }), el('dt', { text: 'Wiersze' }), el('dd', { 'data-testid': 'export-rows', text: String(csv.rows) + ' (komplet, nie tylko widoczna strona)' }), el('dt', { text: 'Kolumny' }), el('dd', { text: String(csv.cols) }), el('dt', { text: 'Rodzaj danych' }), el('dd', { text: res.aggregated ? 'Zagregowane (wyliczone z pozycji i opinii)' : 'Wiersze szczegółowe z migawki' }), el('dt', { text: 'Stan danych' }), el('dd', { text: 'Statyczna migawka, dane do 28.12.2026' }), el('dt', { text: 'Format' }), el('dd', { text: 'UTF-8, separator przecinek, liczby bez formatowania' })]));
      var scope = t.def.scopeNote && t.def.scopeNote(state.filters); if (scope) body.appendChild(el('p', { class: 'field why', text: scope }));
      acts.appendChild(el('button', { class: 'btn primary', type: 'button', 'data-testid': 'download-csv', disabled: !csv.rows, text: 'Pobierz CSV', onclick: function () { download(csv.text, fileName(t)); } }));
      if (!csv.rows) acts.appendChild(el('span', { class: 'field why', text: 'Brak wierszy przy tych filtrach.' }));
    } else renderEditor(t, res, body, acts);
  }
  function fileName(t) { var slug = t.title().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50); return 'panel-inwestora_' + slug + (M.filtersChanged(state.filters) ? '_filtr' : '') + '_' + ((LIVE && LIVE.generated_at) || D.as_of).slice(0, 10) + '.csv'; }
  function download(text, name) {
    try { var blob = new Blob([text], { type: 'text/csv;charset=utf-8' }), url = URL.createObjectURL(blob), a = el('a', { href: url, download: name, style: 'display:none' }); document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 2000); announce('Pobrano plik ' + name); }
    catch (e) { announce('Nie udało się pobrać pliku: ' + e.message); }
  }
  function copyText(s) { var done = function () { announce('Skopiowano opis źródła.'); }; try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(done, fallback); else fallback(); } catch (e) { fallback(); } function fallback() { var n = $('src-text'), r = document.createRange(); r.selectNodeContents(n); var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); try { document.execCommand('copy'); done(); } catch (e2) { announce('Zaznaczono tekst — skopiuj go ręcznie (Ctrl+C).'); } } }

  function renderEditor(t, res, body, acts) {
    var d = t.draft, opt = t.def.options || {}, types = opt.types || ['table'];
    var colBy = {}; res.columns.forEach(function (c) { colBy[c.key] = c; });
    function field(label, control, why) { var id = 'ed-' + Math.random().toString(36).slice(2, 8); if (control.tagName !== 'DIV') control.id = id; return el('div', { class: 'field' }, [control.tagName === 'DIV' ? el('span', { class: 'lab', text: label }) : el('label', { for: id, text: label }), control, why ? el('span', { class: 'why', text: why }) : null]); }
    function select(options, value, onchange, disabled, tid) { var s = el('select', { disabled: disabled, 'data-testid': tid }); options.forEach(function (o) { var op = el('option', { value: o[0], text: o[1] }); if (String(o[0]) === String(value)) op.selected = true; s.appendChild(op); }); s.addEventListener('change', function () { onchange(s.value); }); return s; }
    function refresh() { layout(true); renderDock(); var keep = document.querySelector('[data-testid="' + (refresh.focus || '') + '"]'); if (keep) keep.focus(); }
    var isChart = ['bar', 'hbar', 'line', 'stacked', 'scatter'].indexOf(d.type) >= 0, isTable = d.type === 'table';
    body.appendChild(field('Tytuł', (function () { var i = el('input', { type: 'text', value: d.title || t.def.title, maxlength: '90', 'data-testid': 'ed-title' }); i.addEventListener('input', function () { d.title = i.value.trim() || undefined; t.titleEl.textContent = t.title(); t.flag.hidden = false; }); return i; })()));
    body.appendChild(field('Typ wizualizacji', select(types.map(function (x) { return [x, (t.def.typeLabels && t.def.typeLabels[x]) || T.TYPE_PL[x] || x]; }), d.type, function (v) { d.type = v; if (v !== 'table' && v !== 'cards' && v !== 'gauges' && v !== 'kpi') { var ys = yOptions(); if (!d.x) d.x = (opt.x || [])[0]; if (!d.y || (Array.isArray(d.y) && !d.y.length)) d.y = opt.multi ? (res.defaultY || ys.slice(0, 5).map(function (o) { return o[0]; })) : (ys[0] && ys[0][0]); if (!opt.multi && Array.isArray(d.y)) d.y = d.y[0]; if (v === 'hbar' && !d.sort) d.sort = { key: Array.isArray(d.y) ? d.y[0] : d.y, dir: 'desc' }; } refresh.focus = 'ed-type'; refresh(); }, types.length < 2, 'ed-type'), types.length < 2 ? 'Ten kafel ma jedną sensowną formę prezentacji.' : null));
    function yOptions() { if (opt.y === 'series') return res.columns.filter(function (c) { return c.type === 'num' && c.key !== d.x; }).map(function (c) { return [c.key, c.label]; }); return (opt.y || []).map(function (k) { return [k, (colBy[k] && colBy[k].label) || k]; }); }
    var xs = (opt.x || []).map(function (k) { return [k, (colBy[k] && colBy[k].label) || k]; });
    body.appendChild(field('Wymiar (oś kategorii)', select(xs.length ? xs : [['', '—']], d.x, function (v) { d.x = v; refresh(); }, !isChart || xs.length < 2, 'ed-x'), !isChart ? 'Dotyczy tylko wykresów.' : xs.length < 2 ? 'Dla tych danych dostępny jest jeden wymiar.' : null));
    var ys = yOptions();
    if (opt.multi && isChart) {
      var box = el('div', { class: 'checks', role: 'group', 'aria-label': 'Serie na wykresie' }), cur = [].concat(d.y || res.defaultY || []);
      ys.forEach(function (o) { var cb = el('input', { type: 'checkbox', 'data-testid': 'ed-series-' + o[0] }); cb.checked = cur.indexOf(o[0]) >= 0; cb.addEventListener('change', function () { var c2 = [].concat(d.y || res.defaultY || []); if (cb.checked) c2.push(o[0]); else c2 = c2.filter(function (k) { return k !== o[0]; }); d.y = ys.map(function (z) { return z[0]; }).filter(function (k) { return c2.indexOf(k) >= 0; }); layout(true); t.flag.hidden = false; }); box.appendChild(el('label', {}, [cb, o[1]])); });
      body.appendChild(field('Serie (miary)', box, 'Zaznacz serie widoczne na wykresie. Agregacja jest stała — panel nie sumuje procentów ani nie uśrednia średnich.'));
    } else body.appendChild(field('Miara (oś wartości)', select(ys.length ? ys : [['', '—']], Array.isArray(d.y) ? d.y[0] : d.y, function (v) { d.y = v; if (d.sort && d.type !== 'table' && ys.some(function (o) { return o[0] === d.sort.key; })) d.sort.key = v; refresh.focus = 'ed-y'; refresh(); }, !isChart || ys.length < 2, 'ed-y'), !isChart ? 'Dotyczy tylko wykresów.' : ys.length < 2 ? 'Dla tych danych dostępna jest jedna miara.' : 'Sposób liczenia miary jest stały (zdefiniowany w metodzie).'));
    var sortCols = res.columns.filter(function (c) { return c.type !== 'links' && c.type !== 'spark' && !c.hidden; }).map(function (c) { return [c.key, c.label]; });
    var canSort = isTable || d.type === 'bar' || d.type === 'hbar' || d.type === 'stacked';
    body.appendChild(field('Sortuj według', select([['', 'Kolejność domyślna']].concat(sortCols), d.sort ? d.sort.key : '', function (v) { d.sort = v ? { key: v, dir: (d.sort && d.sort.dir) || 'desc' } : null; refresh.focus = 'ed-sort'; refresh(); }, !canSort, 'ed-sort'), canSort ? null : 'Ta forma ma stałą kolejność (np. oś czasu).'));
    body.appendChild(field('Kierunek', select([['desc', 'Malejąco'], ['asc', 'Rosnąco']], d.sort ? d.sort.dir : 'desc', function (v) { if (d.sort) d.sort.dir = v; refresh.focus = 'ed-dir'; refresh(); }, !canSort || !d.sort, 'ed-dir'), canSort && !d.sort ? 'Najpierw wybierz kolumnę sortowania.' : null));
    var canDigits = isChart || isTable;
    body.appendChild(field('Miejsca po przecinku', select([['', 'Domyślnie'], ['0', '0'], ['1', '1'], ['2', '2']], d.digits === undefined || d.digits === null ? '' : d.digits, function (v) { d.digits = v === '' ? undefined : +v; refresh.focus = 'ed-digits'; refresh(); }, !canDigits, 'ed-digits'), canDigits ? 'Zmienia tylko wyświetlanie; eksport CSV zachowuje pełną precyzję.' : 'Nie dotyczy tej formy.'));
    var canLabels = d.type === 'bar' || d.type === 'hbar';
    var lab = el('input', { type: 'checkbox', disabled: !canLabels, 'data-testid': 'ed-labels' }); lab.checked = !!d.labels && canLabels; lab.addEventListener('change', function () { d.labels = lab.checked; layout(true); t.flag.hidden = false; });
    body.appendChild(el('div', { class: 'field' }, [el('label', { style: 'display:flex;gap:8px;align-items:center;font-size:14px;color:inherit' }, [lab, 'Pokaż wartości przy słupkach']), canLabels ? null : el('span', { class: 'why', text: 'Dostępne dla wykresów słupkowych.' })]));
    var canLimit = d.type === 'bar' || d.type === 'hbar' || d.type === 'stacked';
    body.appendChild(field('Liczba pozycji na wykresie', select([['', 'Wszystkie'], ['5', '5'], ['10', '10'], ['20', '20']], d.limit || '', function (v) { d.limit = v ? +v : undefined; refresh.focus = 'ed-limit'; refresh(); }, !canLimit, 'ed-limit'), canLimit ? 'Eksport CSV zawsze zawiera komplet wierszy.' : 'Dostępne dla wykresów słupkowych.'));
    body.appendChild(el('p', { class: 'field why', text: 'Podgląd widać na kaflu obok. Zmiany obowiązują do przeładowania strony (prototyp: brak trwałego zapisu).' }));
    acts.appendChild(el('button', { class: 'btn primary', type: 'button', 'data-testid': 'ed-apply', text: 'Zastosuj', onclick: function () { pushUndo({ type: 'viz', id: t.def.id, prev: JSON.parse(JSON.stringify(t.cfg)) }); t.cfg = JSON.parse(JSON.stringify(t.draft)); t.page = 0; closeDock(true); announce('Zastosowano zmiany wizualizacji.'); } }));
    acts.appendChild(el('button', { class: 'btn', type: 'button', 'data-testid': 'ed-cancel', text: 'Anuluj', onclick: function () { closeDock(true); } }));
    acts.appendChild(el('button', { class: 'btn', type: 'button', 'data-testid': 'ed-reset', text: 'Resetuj podgląd', onclick: function () { t.draft = JSON.parse(JSON.stringify(t.def.viz)); if ((t.draft.y === null || t.draft.y === undefined) && res.defaultY) t.draft.y = res.defaultY; refresh.focus = 'ed-reset'; refresh(); } }));
  }

  /* ---------- dzielnik doku ---------- */
  function setDockWidth(px) { var total = ws.getBoundingClientRect().width; var w = Math.max(344, Math.min(560, px)); if (total - w - 8 < 420) w = Math.max(344, total - 428); ws.style.setProperty('--inspector-width', w + 'px'); divider.setAttribute('aria-valuenow', String(Math.round(w))); layout(false); }
  (function () {
    var drag = null;
    divider.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, w: insp.getBoundingClientRect().width }; try { divider.setPointerCapture(e.pointerId); } catch (er) { /* */ } e.preventDefault(); });
    divider.addEventListener('pointermove', function (e) { if (drag) setDockWidth(drag.w - (e.clientX - drag.x)); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { divider.addEventListener(ev, function () { drag = null; }); });
    divider.addEventListener('keydown', function (e) { var w = insp.getBoundingClientRect().width; if (e.key === 'ArrowLeft') { e.preventDefault(); setDockWidth(w + 16); } else if (e.key === 'ArrowRight') { e.preventDefault(); setDockWidth(w - 16); } else if (e.key === 'Home') { e.preventDefault(); setDockWidth(400); } });
  })();

  /* ---------- cofanie / reset ---------- */
  function pushUndo(entry) { state.undo.push(entry); if (state.undo.length > 50) state.undo.shift(); updateHeaderButtons(); }
  function undo() {
    var e = state.undo.pop(); if (!e) return;
    if (e.type === 'size') { var t = tiles[e.id]; t.w = e.prev.w; t.h = e.prev.h; }
    else if (e.type === 'viz') { tiles[e.id].cfg = e.prev; tiles[e.id].page = 0; }
    else if (e.type === 'reset') { Object.keys(e.prev).forEach(function (id) { tiles[id].w = e.prev[id].w; tiles[id].h = e.prev[id].h; }); }
    if (state.dock) closeDock(false); else layout(true);
    announce('Cofnięto ostatnią zmianę.');
  }
  function resetLayout() {
    var prev = {}, any = false; defs.forEach(function (d) { var t = tiles[d.id]; if (t.w !== null || t.h !== null) { any = true; prev[d.id] = { w: t.w, h: t.h }; t.w = null; t.h = null; } });
    if (!any) return; pushUndo({ type: 'reset', prev: prev }); layout(true); announce('Przywrócono domyślny układ kafli.');
  }
  function updateHeaderButtons() { $('btn-undo').disabled = !state.undo.length; $('btn-reset').disabled = !defs.some(function (d) { return tiles[d.id].w !== null || tiles[d.id].h !== null; }); }
  var toastTimer = null;
  function announce(msg) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 3200); }

  root.Panel = { select: function (key) { state.ctx.selected = key; ['ranking', 'detail', 'history'].forEach(function (id) { if (defs.some(function (d) { return d.id === id && d.tab === state.tab; })) tiles[id].render(); }); layout(false); var dt = tiles.detail; if (dt && state.tab === 'trends') announce('Wybrano pozycję — szczegóły poniżej rankingu.'); }, ctx: function () { return state.ctx; }, state: state, tiles: tiles,
    setCtx: function (k, v, scrollToRank) { state.ctx[k] = v; if (k === 'venueClass') state.ctx.venueAll = false; var act = document.activeElement && document.activeElement.getAttribute('data-testid'); defs.forEach(function (d) { tiles[d.id].page = 0; }); layout(true); if (act) { var n = document.querySelector('[data-testid="' + act + '"]'); if (n) n.focus({ preventScroll: true }); } if (k === 'venueClass') announce('Kategoria: ' + M.classLabel(v) + ' — ranking poniżej.'); },
    open: function (key) { state.ctx.selected = key; setTab('trends', true); var d = tiles.detail; if (d) d.slot.scrollIntoView({ block: 'start' }); announce('Szczegóły pozycji w zakładce Trendy.'); },
    unlock: tryUnlock, isUnlocked: function () { return !!D.unlocked; } };

  /* ---------- część prywatna ---------- */
  var KEY_STORE = 'panel-inwestora-klucz';
  function stored() { try { return root.localStorage.getItem(KEY_STORE); } catch (e) { return null; } }
  function remember(v) { try { if (v) root.localStorage.setItem(KEY_STORE, v); else root.localStorage.removeItem(KEY_STORE); } catch (e) { /* pamięć niedostępna */ } }
  function tryUnlock(pass, keep) {
    if (!D.locked || !PV) return Promise.reject(new Error('Ta wersja panelu nie zawiera części prywatnej.'));
    return PV.unlock(snapshot, pass).then(function (full) {
      snapshot = full;
      D = root.PANEL_DATA = root.withWeekly(snapshot, root.PANEL_WEEKLY);
      if (keep) remember(PV.normalize(pass));
      state.view = M.build(D, state.filters, LIVE);
      document.body.classList.add('unlocked');
      updateChip(); buildFilters(); layout(true);
      return true;
    });
  }
  function buildLockbox() {
    var err = el('p', { class: 'err', role: 'alert' }), inp = el('input', { type: 'password', autocomplete: 'current-password', placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX', 'aria-label': 'Hasło do części prywatnej', 'data-testid': 'lock-input' });
    var keep = el('input', { type: 'checkbox', 'data-testid': 'lock-keep' }), btn = el('button', { class: 'btn primary', type: 'submit', 'data-testid': 'lock-submit', text: 'Odblokuj' });
    var form = el('form', {}, [inp, btn]);
    form.addEventListener('submit', function (e) {
      e.preventDefault(); if (!inp.value.trim()) { err.textContent = 'Wpisz hasło.'; return; }
      btn.disabled = true; btn.textContent = 'Odszyfrowuję…'; err.textContent = '';
      tryUnlock(inp.value, keep.checked).then(function () { announce('Część prywatna odblokowana.'); }, function (ex) { btn.disabled = false; btn.textContent = 'Odblokuj'; err.textContent = /szyfrowania|prywatnej/.test(String(ex && ex.message)) ? ex.message : 'Hasło nie pasuje. Sprawdź znaki i spróbuj ponownie.'; inp.focus(); });
    });
    return el('div', { class: 'lockbox', 'data-testid': 'lockbox' }, [
      el('div', { class: 'ico', 'aria-hidden': 'true', html: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>' }),
      el('h2', { text: 'Ta zakładka zawiera Twoje dane' }),
      el('p', { text: 'Decyzje, kwoty i komentarze osobiste są w pliku strony zaszyfrowane (AES-256). Odszyfrowanie odbywa się w tej przeglądarce — hasło nigdzie nie jest wysyłane. Pozostałe zakładki działają bez hasła.' }),
      form, el('label', { class: 'chk' }, [keep, 'Zapamiętaj na tym urządzeniu']), err]);
  }
  function updateChip() {
    var chip = $('livechip'); if (!chip) return;
    var when = LIVE && LIVE.generated_at ? Date.parse(LIVE.generated_at) : null, age = when ? (Date.now() - when) / 3600000 : null;
    chip.className = 'livechip' + (age === null ? ' off' : age > 48 ? ' old' : '');
    chip.textContent = '';
    chip.appendChild(el('i', { 'aria-hidden': 'true' }));
    chip.appendChild(el('span', {}, [age === null ? 'Brak notowań dziennych' : 'Notowania: ', age === null ? null : el('b', { text: new Date(when).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }), age !== null && age > 48 ? ' · starsze niż 48 godz.' : '']));
    $('fresh').textContent = (LIVE && LIVE.generated_at ? 'Notowania odświeżane co 24 godz. · ' : 'Statyczna migawka · ') + (D.weekly ? 'Konsensus i cenniki sprawdzane co tydzień (ostatnio ' + D.weekly.date.split('-').reverse().join('.') + ') · Opinie instytucji: ' + D.as_of.split('-').reverse().join('.') : 'Opinie i cenniki: stan na ' + D.as_of.split('-').reverse().join('.')) + (D.unlocked ? ' · Część prywatna odblokowana' : '');
  }


  /* Pobierz opublikowane dane po powrocie do aplikacji. Nie uruchamia aktualizatora. */
  var syncing = false, checked = 0;
  async function readFeed(name, current) {
    var response = await fetch('./data/' + name + '.json', {cache: 'no-cache'});
    if (!response.ok) throw new Error('HTTP ' + response.status);
    var feed = await response.json(), date = Date.parse(feed.generated_at);
    if (feed.schema !== 1 || !Number.isFinite(date) ||
        (name === 'live' ? !feed.items || !feed.classes : !feed.date || !feed.summary)) {
      throw new Error('Niepełne dane');
    }
    return !current || date > Date.parse(current.generated_at) ? feed : null;
  }
  async function syncFeeds(force) {
    if (syncing || document.hidden) return;
    var status = $('sync-status');
    updateChip();
    if (!navigator.onLine) { status.textContent = 'Offline · ostatni zapis'; return; }
    if (!force && Date.now() - checked < 60000) return;
    syncing = true;
    try {
      var feeds = await Promise.allSettled([readFeed('live', LIVE), readFeed('weekly', root.PANEL_WEEKLY)]);
      var live = feeds[0].value, weekly = feeds[1].value;
      if (live || weekly) {
        var next = weekly ? root.withWeekly(snapshot, weekly) : D;
        var view = M.build(next, state.filters, live || LIVE);
        if (weekly) { root.PANEL_WEEKLY = weekly; root.PANEL_DATA = D = next; }
        if (live) root.PANEL_LIVE = LIVE = live;
        state.view = view;
        updateChip(); layout(true);
        if (state.dock) renderDock();
      }
      var ok = feeds.every(function (feed) { return feed.status === 'fulfilled'; });
      status.textContent = ok ? '' : 'Nie udało się sprawdzić części danych';
      if (ok) checked = Date.now();
    } catch (e) { status.textContent = 'Nie udało się sprawdzić danych'; }
    finally { syncing = false; }
  }

  /* ---------- start ---------- */
  function init() {
    if (!D || !D.classes) { $('boards').appendChild(el('p', { class: 'state', text: 'Nie udało się wczytać migawki danych.' })); return; }
    state.view = M.build(D, state.filters, LIVE);
    updateChip();
    buildTabs(); buildFilters();
    $('btn-undo').addEventListener('click', undo); $('btn-reset').addEventListener('click', resetLayout);
    $('btn-back').addEventListener('click', function () { closeDock(true); });
    document.addEventListener('click', function (e) { if (state.menu && !state.menu.el.contains(e.target) && !e.target.closest('.menu-btn')) closeMenu(false); if (openDD && !e.target.closest('.dd')) closeDD(false); });
    document.addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; if (state.menu) { closeMenu(true); return; } if (openDD) { closeDD(true); return; } if (state.dock) closeDock(true); });
    window.addEventListener('resize', onResize);
    if (root.ResizeObserver) new ResizeObserver(onResize).observe(ws);
    setTab('overview', false);
    window.addEventListener('online', function () { syncFeeds(true); });
    window.addEventListener('offline', function () { $('sync-status').textContent = 'Offline · ostatni zapis'; });
    window.addEventListener('pageshow', function (e) { if (e.persisted) syncFeeds(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) syncFeeds(); });
    if (!navigator.onLine || !LIVE || !D.weekly || Date.now() - Date.parse(LIVE.generated_at) > 86400000) syncFeeds();
    lastW = boards[state.tab].getBoundingClientRect().width;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { layout(true); });
    /* klucz w adresie (#k=…) albo zapamiętany na urządzeniu → odblokuj bez pytania */
    var m = /[#&]k=([A-Za-z0-9-]+)/.exec(root.location.hash || ''), key = m ? m[1] : stored();
    if (key && D.locked && PV && PV.available()) tryUnlock(key, false).catch(function () { if (!m) remember(null); });
  }
  init();
})(window);
