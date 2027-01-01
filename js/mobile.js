(function () {
  'use strict';
  const nav = document.getElementById('phone-nav');
  const more = document.getElementById('more-views');
  const toggle = document.getElementById('filter-toggle');
  const media = matchMedia('(max-width: 760px)');
  const icons = {
    overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    trends: 'M3 18l6-8 4 4 8-9m-7 0h7v7',
    barometer: 'M3 18a10 10 0 1 1 18 0M12 15l5-6M6 18h12',
    venues: 'M4 10v11h16V10M2 10l2-7h16l2 7a3.3 3.3 0 0 1-6.66 0 3.34 3.34 0 0 1-6.68 0A3.3 3.3 0 0 1 2 10ZM10 21v-6h4v6',
    more: 'M5 12h.01M12 12h.01M19 12h.01'
  };
  function button(id, label) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.view = id;
    if (icons[id]) {
      b.innerHTML = '<svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[id] + '"/></svg>';
    }
    b.append(label);
    return b;
  }
  const extra = button('more', 'Więcej');
  extra.setAttribute('aria-haspopup', 'dialog');
  extra.setAttribute('aria-controls', more.id);
  extra.onclick = () => more.showModal();
  more.addEventListener('click', e => {
    if (e.target === more && e.clientY < more.getBoundingClientRect().top) more.close();
  });
  for (const tab of window.PanelDefs.tabs) {
    const b = button(tab.id, tab.id === 'venues' ? 'Zakupy' : tab.label);
    if (tab.id === 'venues') b.setAttribute('aria-label', tab.label);
    b.onclick = () => {
      if (more.open) more.close();
      document.getElementById('tab-' + tab.id).click();
    };
    (icons[tab.id] ? nav : more).append(b);
  }
  nav.append(extra);
  function mark(id) {
    for (const b of document.querySelectorAll('[data-view]')) {
      if (b.dataset.view === id || (b === extra && !icons[id])) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    const current = window.PanelDefs.tabs.find(t => t.id === id);
    document.getElementById('mobile-title').textContent = current.label;
  }
  const title = document.createElement('h2');
  title.id = 'mobile-title';
  document.getElementById('workspace').before(title);
  mark(window.Panel.state.tab);
  document.addEventListener('panel-tab', e => mark(e.detail));
  toggle.onclick = () => {
    const expanded = document.getElementById('filterbar').classList.toggle('expanded');
    toggle.setAttribute('aria-expanded', String(expanded));
  };
  media.addEventListener('change', () => { if (!media.matches && more.open) more.close(); });
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./sw.js', {scope: './', updateViaCache: 'none'})
      .catch(() => { /* W trybie prywatnym panel nadal działa przez sieć. */ });
  }
})();
