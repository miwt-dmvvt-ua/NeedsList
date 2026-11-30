/* NeedsList v3.2.18 — шар анімацій (progressive enhancement).
   motion.dev  → поява блоків (stagger + inView).  animejs.com → лічильники KPI, вхід графіків.
   Area-графік у стилі shadcn/ui: плавна крива, градієнт, перехресна лінія й підказка.
   Бібліотеки з CDN; якщо вони недоступні (офлайн) — застосунок працює як раніше, без анімацій. */
(() => {
  'use strict';
  const doc = document;
  const store = { get(k) { try { return localStorage.getItem('nl.ui.' + k); } catch (e) { return null; } },
                  set(k, v) { try { localStorage.setItem('nl.ui.' + k, v); } catch (e) { /* приватний режим */ } } };
  const root = doc.documentElement;
  if (store.get('size')) root.dataset.uiSize = store.get('size');
  if (store.get('density')) root.dataset.uiDensity = store.get('density');
  if (store.get('motion') === 'off') root.classList.add('ui-nomotion');
  const reduce = (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || store.get('motion') === 'off';
  const LIBS = [
    'https://cdn.jsdelivr.net/npm/motion@12.23.0/dist/motion.js',
    'https://cdn.jsdelivr.net/npm/animejs@4.0.2/dist/bundles/anime.umd.min.js'
  ];
  let M = null, A = null;

  const loadScript = src => new Promise(res => {
    const s = doc.createElement('script');
    s.src = src; s.async = true;
    s.onload = () => res(true); s.onerror = () => res(false);
    doc.head.appendChild(s);
  });

  /* ---------- Шапка: тінь при прокрутці ---------- */
  function stickyHeader() {
    const h = doc.querySelector('body > header');
    if (!h) return;
    const on = () => h.classList.toggle('is-stuck', window.scrollY > 4);
    on(); window.addEventListener('scroll', on, { passive: true });
  }

  /* ---------- Поява блоків (Motion) ---------- */
  const REVEAL = '.card, .kpi, .chart-card, .tabs, .kpi-grid > *';
  const skip = el => el.closest('[hidden], dialog, .modal, .overlay, [role="dialog"]') || el.dataset.uiSeen;

  function reveal(root) {
    if (!M || reduce) return;
    const list = [...root.querySelectorAll(REVEAL)].filter(el => !skip(el) && el.offsetParent !== null).slice(0, 60);
    list.forEach((el, i) => {
      el.dataset.uiSeen = '1';
      el.classList.add('ui-pre');
      const done = () => { el.classList.remove('ui-pre'); el.style.opacity = ''; el.style.transform = ''; };
      const safety = setTimeout(done, 2500);
      M.inView(el, () => {
        try {
          const a = M.animate(el, { opacity: [0, 1], transform: ['translateY(14px)', 'translateY(0px)'] },
            { duration: .5, delay: Math.min(i, 8) * .05, ease: [.22, 1, .36, 1] });
          Promise.resolve(a.finished || a).then(() => { clearTimeout(safety); done(); }).catch(() => { clearTimeout(safety); done(); });
        } catch (e) { clearTimeout(safety); done(); }
      }, { amount: .08 });
    });
  }

  /* ---------- Лічильники KPI (anime.js) ---------- */
  const NUM = /^\s*\d[\d\s\u00a0.,]*\s*$/;
  function countUp(root) {
    if (!A || reduce) return;
    root.querySelectorAll('.kpi strong').forEach(el => {
      if (el.children.length || el.__uiBusy || el.dataset.uiCount === el.textContent) return;
      const txt = el.textContent;
      if (!NUM.test(txt)) return;
      const target = parseFloat(txt.replace(/[\s\u00a0]/g, '').replace(',', '.'));
      if (!isFinite(target) || target < 10 || target > 1e9) return;
      const dec = /[.,]\d{1,2}\s*$/.test(txt) ? (txt.trim().split(/[.,]/).pop().length) : 0;
      el.dataset.uiCount = txt; el.__uiBusy = true;
      const st = { n: 0 };
      A.animate(st, {
        n: target, duration: 900, ease: 'outExpo',
        onUpdate: () => { el.textContent = st.n.toLocaleString('uk-UA', { minimumFractionDigits: dec, maximumFractionDigits: dec }); },
        onComplete: () => { el.textContent = txt; el.__uiBusy = false; }   // точне початкове значення завжди відновлюється
      });
    });
  }

  /* ---------- Графіки ---------- */
  function monotone(p) {              // монотонна кубічна інтерполяція (як curveMonotoneX у shadcn/recharts)
    const n = p.length; if (n < 3) return p.map((q, i) => (i ? 'L' : 'M') + q.x + ',' + q.y).join(' ');
    const dx = [], m = [], t = new Array(n);
    for (let i = 0; i < n - 1; i++) { dx[i] = p[i + 1].x - p[i].x || 1e-6; m[i] = (p[i + 1].y - p[i].y) / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (let i = 0; i < n - 1; i++) if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; } else {
      const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
      if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
    }
    let d = 'M' + p[0].x + ',' + p[0].y;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += ' C' + (p[i].x + h) + ',' + (p[i].y + t[i] * h) + ' ' + (p[i + 1].x - h) + ',' + (p[i + 1].y - t[i + 1] * h) + ' ' + p[i + 1].x + ',' + p[i + 1].y;
    }
    return d;
  }

  function enhanceArea(box) {
    if (box.dataset.uiArea) return;
    const svg = box.querySelector('svg'); if (!svg) return;
    const circles = [...svg.querySelectorAll('circle')];
    const paths = [...svg.querySelectorAll('path')].filter(p => p.getAttribute('stroke') || (p.getAttribute('fill') || '').startsWith('url('));
    const line = paths.find(p => p.getAttribute('stroke')), area = paths.find(p => (p.getAttribute('fill') || '').startsWith('url('));
    if (circles.length < 2 || !line) return;
    box.dataset.uiArea = '1';
    const pts = circles.map(c => ({ x: +c.getAttribute('cx'), y: +c.getAttribute('cy'), c, tip: (c.querySelector('title') || {}).textContent || '' }));
    const base = Math.max(...[...svg.querySelectorAll('line')].map(l => +l.getAttribute('y1') || 0));
    const d = monotone(pts);
    line.setAttribute('d', d);
    if (area) area.setAttribute('d', d + ' L' + pts[pts.length - 1].x + ',' + base + ' L' + pts[0].x + ',' + base + ' Z');

    const vb = svg.viewBox.baseVal, xh = doc.createElementNS('http://www.w3.org/2000/svg', 'line');
    xh.setAttribute('class', 'ui-xhair'); xh.setAttribute('y1', 0); xh.setAttribute('y2', base);
    svg.insertBefore(xh, svg.firstChild.nextSibling);
    const tip = doc.createElement('div'); tip.className = 'ui-tip'; box.appendChild(tip);
    let cur = null;
    const move = e => {
      const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * vb.width;
      const p = pts.reduce((b, q) => Math.abs(q.x - x) < Math.abs(b.x - x) ? q : b, pts[0]);
      if (cur && cur !== p) cur.c.classList.remove('ui-active');
      cur = p; p.c.classList.add('ui-active');
      xh.setAttribute('x1', p.x); xh.setAttribute('x2', p.x); xh.style.opacity = 1;
      const parts = p.tip.split(': ');
      tip.innerHTML = '<b></b><span></span>';
      tip.firstChild.textContent = parts[0]; tip.lastChild.textContent = parts.slice(1).join(': ');
      const br = box.getBoundingClientRect();
      tip.style.left = (r.left - br.left + p.x / vb.width * r.width) + 'px';
      tip.style.top = (r.top - br.top + p.y / vb.height * r.height) + 'px';
      tip.classList.add('on');
    };
    const out = () => { if (cur) cur.c.classList.remove('ui-active'); cur = null; xh.style.opacity = 0; tip.classList.remove('on'); };
    svg.addEventListener('pointermove', move); svg.addEventListener('pointerleave', out);
  }

  function chartIn(card) {
    if (!A || reduce || card.dataset.uiChart) return;
    card.dataset.uiChart = '1';
    const bars = card.querySelectorAll('.vbar-svg rect'), line = card.querySelector('.line-svg-box svg path[stroke]');
    try {
      if (bars.length) A.animate(bars, { scaleY: [0, 1], duration: 700, delay: A.stagger(60), ease: 'outExpo' });
      if (line && line.getTotalLength) {
        const len = line.getTotalLength();
        line.style.strokeDasharray = len;
        A.animate(line, { strokeDashoffset: [len, 0], duration: 1100, ease: 'inOutQuad',
          onComplete: () => { line.style.strokeDasharray = ''; line.style.strokeDashoffset = ''; } });
      }
      const hb = card.querySelectorAll('.hbar-fill, .hbar-item span[style*="width"]');
      if (hb.length) A.animate(hb, { opacity: [0, 1], duration: 500, delay: A.stagger(50) });
    } catch (e) { /* лише декор */ }
  }


  /* ---------- Вкладки: ковзний індикатор ---------- */
  function tabsInd(root) {
    root.querySelectorAll('.tabs').forEach(tabs => {
      if (tabs.__uiInd) return;
      const ind = doc.createElement('span'); ind.className = 'ui-ind'; tabs.appendChild(ind);
      tabs.__uiInd = ind;
      let first = true;
      const place = () => {
        const b = tabs.querySelector('button.on'); if (!b || !b.offsetWidth) return;
        ind.style.width = b.offsetWidth + 'px';
        ind.style.transition = first || reduce ? 'none' : 'transform .38s cubic-bezier(.22,1,.36,1),width .38s cubic-bezier(.22,1,.36,1)';
        ind.style.transform = 'translateX(' + b.offsetLeft + 'px)';
        tabs.classList.add('ui-has-ind'); first = false;
      };
      const later = () => requestAnimationFrame(place);
      tabs.addEventListener('click', later);
      window.addEventListener('resize', later);
      new MutationObserver(later).observe(tabs, { attributes: true, subtree: true, attributeFilter: ['class'] });
      later();
    });
  }

  /* ---------- Модальні вікна: плавне відкриття ---------- */
  function modals() {
    doc.querySelectorAll('.modal-backdrop').forEach(m => {
      const vis = getComputedStyle(m).display !== 'none';
      if (vis && m.__uiVis === false && M && !reduce) {
        const card = m.querySelector('.modal-card');
        try {
          M.animate(m, { opacity: [0, 1] }, { duration: .2 });
          if (card) M.animate(card, { opacity: [0, 1], transform: ['translateY(14px) scale(.97)', 'translateY(0) scale(1)'] }, { duration: .35, ease: [.22, 1, .36, 1] });
        } catch (e) { /* декор */ }
      }
      m.__uiVis = vis;
    });
  }

  /* ---------- Таблиці й прогрес (перше відображення) ---------- */
  function rowsAndBars(root) {
    if (reduce) return;
    root.querySelectorAll('table').forEach(t => {
      if (t.__uiRows || !M || t.closest('.preview-box, .report-section, .doc-section')) return;
      const rows = [...t.querySelectorAll('tbody tr')].slice(0, 14);
      if (!rows.length || t.offsetParent === null) return;
      t.__uiRows = true;
      try { M.animate(rows, { opacity: [0, 1] }, { duration: .3, delay: M.stagger ? M.stagger(.025) : 0 }); } catch (e) { /* декор */ }
    });
    if (!A) return;
    root.querySelectorAll('.me-progress i').forEach(i => {
      if (i.__uiBar) return; i.__uiBar = true;
      try { A.animate(i, { scaleX: [0, 1], duration: 800, ease: 'outExpo' }); } catch (e) { /* декор */ }
    });
  }

  /* ---------- Індикатор прокрутки та «нагору» ---------- */
  function scrollUi() {
    const bar = doc.createElement('div'); bar.className = 'ui-progress';
    const top = doc.createElement('button'); top.type = 'button'; top.className = 'ui-top'; top.setAttribute('aria-label', 'Нагору'); top.textContent = '↑';
    doc.body.append(bar, top);
    top.addEventListener('click', () => window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }));
    let tick = false;
    const upd = () => {
      tick = false;
      const h = doc.documentElement, max = h.scrollHeight - h.clientHeight;
      bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, window.scrollY / max) : 0) + ')';
      top.classList.toggle('on', window.scrollY > 600);
    };
    window.addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(upd); } }, { passive: true });
    upd();
  }

  /* ---------- Профіль користувача (меню в шапці) ---------- */
  const fmtDate = t => { try { return new Date(t).toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return ''; } };
  const el = (tag, cls, txt) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
  const initials = name => { const w = name.replace(/[«»"'()]/g, ' ').split(/\s+/).filter(x => /\p{L}/u.test(x)); return ((w[0] || '?')[0] + (w[1] ? w[1][0] : '')).toUpperCase(); };

  function segment(label, key, opts, apply) {
    const row = el('div', 'ui-pf-row'); row.appendChild(el('span', '', label));
    const seg = el('span', 'ui-seg'); const cur = store.get(key) || opts[0][0];
    opts.forEach(([v, t]) => {
      const b = el('button', '', t); b.type = 'button'; b.setAttribute('aria-pressed', String(cur === v));
      b.addEventListener('click', () => { store.set(key, v); apply(v); seg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
      seg.appendChild(b);
    });
    row.appendChild(seg); return row;
  }

  function profileMenu() {
    const inner = doc.querySelector('body > header .top-inner');
    if (!inner || inner.querySelector('.ui-profile')) return;
    const titleEl = inner.querySelector('.user-title'); if (!titleEl) return;
    const name = titleEl.textContent.trim() || 'Користувач';
    const admin = name === 'Адміністратор';
    const box = el('div', 'ui-profile');
    const btn = el('button', 'ui-pf-btn'); btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'uiPfMenu');
    btn.append(el('span', 'ui-av', initials(name)), el('span', 'ui-pf-name', name), el('span', 'ui-pf-caret'));
    const menu = el('div', 'ui-pf-menu'); menu.id = 'uiPfMenu'; menu.hidden = true; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Профіль користувача');

    const head = el('div', 'ui-pf-head'); const who = el('div', 'ui-pf-who');
    who.append(el('b', '', name), el('span', 'ui-pf-role', admin ? 'Адміністратор системи' : 'Підприємство'));
    head.append(el('span', 'ui-av lg', initials(name)), who);

    const info = el('div', 'ui-pf-sec');
    const mail = el('span', '', '…'), last = el('span', '', '…'), exp = el('span', '', '…');
    const mailRow = el('div', 'ui-pf-row'); mailRow.append(el('span', '', 'Email'), mail);
    const copy = el('button', 'ui-mini', 'Копіювати'); copy.type = 'button'; copy.hidden = true;
    copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(mail.dataset.v); copy.textContent = 'Скопійовано ✓'; setTimeout(() => copy.textContent = 'Копіювати', 1600); } catch (e) { copy.textContent = 'Не вдалося'; } });
    mail.appendChild(copy);
    const lastRow = el('div', 'ui-pf-row'); lastRow.append(el('span', '', 'Останній вхід'), last);
    const expRow = el('div', 'ui-pf-row'); expRow.append(el('span', '', 'Сесія діє до'), exp);
    info.append(mailRow, lastRow, expRow);

    const links = el('nav', 'ui-pf-links'); links.setAttribute('aria-label', 'Швидкі переходи');
    (admin ? [['admin.html', '🏠 Панель адміністратора'], ['portfolio.html?new=1', '＋ Створити проєкт'], ['reports.html', '📄 Звіти / запити']]
           : [['enterprise.html', '🏠 Мої потреби'], ['reports.html', '📄 Звіти / запити']])
      .forEach(([h, t]) => { const a = el('a', '', t); a.href = h; links.appendChild(a); });

    const prefs = el('div', 'ui-pf-sec');
    prefs.append(
      segment('Розмір тексту', 'size', [['', 'A'], ['lg', 'A+'], ['xl', 'A++']], v => { if (v) root.dataset.uiSize = v; else delete root.dataset.uiSize; }),
      segment('Щільність', 'density', [['', 'Зручна'], ['compact', 'Компактна']], v => { if (v) root.dataset.uiDensity = v; else delete root.dataset.uiDensity; }),
      segment('Анімації', 'motion', [['', 'Увімк.'], ['off', 'Вимк.']], v => root.classList.toggle('ui-nomotion', v === 'off'))
    );
    const out = el('button', 'ui-pf-out', 'Вийти'); out.type = 'button';
    out.addEventListener('click', () => { const orig = inner.querySelector('button[onclick*="logout"]'); if (orig) orig.click(); else if (window.logout) window.logout(); });
    menu.append(head, info, links, prefs, out);
    box.append(btn, menu); titleEl.before(box); root.classList.add('ui-has-profile');

    const close = (ret) => { if (menu.hidden) return; menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (ret) btn.focus(); };
    const open = () => {
      menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
      if (M && !reduce) { try { M.animate(menu, { opacity: [0, 1], transform: ['translateY(-8px) scale(.97)', 'translateY(0) scale(1)'] }, { duration: .25, ease: [.22, 1, .36, 1] }); } catch (e) { /* декор */ } }
    };
    btn.addEventListener('click', () => menu.hidden ? open() : close(false));
    doc.addEventListener('click', e => { if (!box.contains(e.target)) close(false); });
    box.addEventListener('keydown', e => { if (e.key === 'Escape') close(true); });
    menu.querySelector('.ui-pf-links').addEventListener('click', () => close(false));

    // Дані сесії — лише з локального сховища Supabase (без додаткових запитів до БД)
    (async () => {
      try {
        const { data } = await window.sb.auth.getSession(); const ss = data && data.session; if (!ss) return;
        mail.firstChild.textContent = ss.user.email || '—'; mail.dataset.v = ss.user.email || ''; copy.hidden = !ss.user.email;
        last.textContent = ss.user.last_sign_in_at ? fmtDate(ss.user.last_sign_in_at) : '—';
        exp.textContent = ss.expires_at ? fmtDate(ss.expires_at * 1000) : '—';
      } catch (e) { mail.firstChild.textContent = '—'; last.textContent = '—'; exp.textContent = '—'; }
    })();
  }

  function scan(root) {
    root.querySelectorAll('.line-svg-box').forEach(enhanceArea);
    root.querySelectorAll('.chart-card').forEach(chartIn);
    reveal(root); countUp(root); tabsInd(root); rowsAndBars(root); modals(); profileMenu();
  }

  /* ---------- Запуск ---------- */
  let queued = false;
  function watch() {
    new MutationObserver(muts => {
      if (muts.every(m => m.type === 'attributes' && !(m.target.classList && m.target.classList.contains('modal-backdrop')))) return;
      if (muts.every(m => m.target.nodeType === 1 && m.target.closest && m.target.closest('.ui-tip, [data-ui-count]'))) return;
      if (queued) return; queued = true;
      requestAnimationFrame(() => { queued = false; scan(doc.body); });
    }).observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'style'] });
  }

  async function boot() {
    stickyHeader(); scrollUi(); watch();
    // Графіки покращуємо одразу — це чистий SVG і не залежить від бібліотек.
    doc.querySelectorAll('.line-svg-box').forEach(enhanceArea);
    if (!reduce) {
      const ok = await Promise.race([Promise.all(LIBS.map(loadScript)), new Promise(r => setTimeout(() => r([]), 3500))]);
      M = window.Motion || null; A = window.anime || null;
      if (M || A) doc.documentElement.classList.add('ui-motion');
    }
    scan(doc.body);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot();
})();
