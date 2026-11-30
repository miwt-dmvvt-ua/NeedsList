const sb = supabase.createClient(APP_CONFIG.SUPABASE_URL, APP_CONFIG.SUPABASE_ANON_KEY);
const $ = id => document.getElementById(id);

/** XSS-safe text escape */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Format number as UA currency-style */
function fmt(n) {
  return Number(n || 0).toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Compact money for charts */
function compactMoney(v) {
  const n = Number(v || 0);
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace('.', ',') + 'M';
  if (n >= 1000) return (n / 1000).toFixed(0) + 'k';
  return fmt(n);
}

const STATUS = {
  approved: 'Активна',
  new: 'Подана',
  rejected: 'Уточнення'
};

/* ========== Toast / status helpers ========== */
let _toastHost = null;
function ensureToastHost() {
  if (_toastHost && document.body.contains(_toastHost)) return _toastHost;
  _toastHost = document.createElement('div');
  _toastHost.id = 'nl-toast-host';
  _toastHost.setAttribute('aria-live', 'polite');
  _toastHost.setAttribute('aria-relevant', 'additions');
  document.body.appendChild(_toastHost);
  return _toastHost;
}

function toast(message, type = 'info', timeoutMs = 4200) {
  const host = ensureToastHost();
  const el = document.createElement('div');
  el.className = 'nl-toast nl-toast-' + type;
  el.textContent = message;
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 280);
  }, timeoutMs);
}

function setStatus(el, { loading = false, error = null, html = null, empty = null } = {}) {
  if (!el) return;
  if (loading) {
    el.innerHTML = '<div class="nl-loading" aria-live="polite"><span class="nl-spinner"></span> Завантаження…</div>';
    return;
  }
  if (error) {
    el.innerHTML = '<p class="err" role="alert">' + esc(typeof error === 'string' ? error : (error.message || String(error))) + '</p>';
    return;
  }
  if (empty) {
    el.innerHTML = '<p class="muted">' + esc(empty) + '</p>';
    return;
  }
  if (html != null) el.innerHTML = html;
}

/** Safe async wrapper with toast on error */
async function withErrorToast(fn, fallbackMsg = 'Сталася помилка') {
  try {
    return await fn();
  } catch (e) {
    console.error(e);
    toast(e.message || fallbackMsg, 'error');
    return null;
  }
}

const FALLBACK_SECTORS = [
  { id: 'hum', code: 'HUM', name_ua: 'Гуманітарна допомога', name_en: 'Humanitarian Aid' },
  { id: 'port', code: 'PORT', name_ua: 'Морські порти та портова інфраструктура', name_en: 'Maritime Ports & Port Infrastructure' },
  { id: 'fleet', code: 'FLEET', name_ua: 'Морський та річковий флот', name_en: 'Maritime & River Fleet' },
  { id: 'iwt', code: 'IWT', name_ua: 'Внутрішні водні шляхи', name_en: 'Inland Waterways' },
  { id: 'safety', code: 'SAFETY', name_ua: 'Безпека судноплавства та пошуково-рятувальне забезпечення', name_en: 'Maritime Safety & Search and Rescue' },
  { id: 'hydro', code: 'HYDRO', name_ua: 'Гідрографія та навігаційне забезпечення', name_en: 'Hydrography & Navigation Support' },
  { id: 'shipyard', code: 'SHIPYARD', name_ua: 'Суднобудування та судноремонт', name_en: 'Shipbuilding & Ship Repair' },
  { id: 'energy', code: 'ENERGY', name_ua: 'Енергозабезпечення та автономність', name_en: 'Energy Supply & Autonomy' }
];

// Країни виробників (укр. назва + англ. у дужках). Сортування за українським алфавітом, без дублікатів.
const COUNTRIES_LIST = Array.from(new Set([
  'Австралія (Australia)',
  'Австрія (Austria)',
  'Азербайджан (Azerbaijan)',
  'Албанія (Albania)',
  'Алжир (Algeria)',
  'Ангола (Angola)',
  'Андорра (Andorra)',
  'Антигуа і Барбуда (Antigua and Barbuda)',
  'Аргентина (Argentina)',
  'Вірменія (Armenia)',
  'Афганістан (Afghanistan)',
  'Багамські Острови (Bahamas)',
  'Бангладеш (Bangladesh)',
  'Барбадос (Barbados)',
  'Бахрейн (Bahrain)',
  'Беліз (Belize)',
  'Бельгія (Belgium)',
  'Бенін (Benin)',
  'Білорусь (Belarus)',
  'Болгарія (Bulgaria)',
  'Болівія (Bolivia)',
  'Боснія і Герцеговина (Bosnia and Herzegovina)',
  'Ботсвана (Botswana)',
  'Бразилія (Brazil)',
  'Бруней (Brunei)',
  'Буркіна-Фасо (Burkina Faso)',
  'Бурунді (Burundi)',
  'Бутан (Bhutan)',
  'Вануату (Vanuatu)',
  'Ватикан (Vatican City)',
  'Велика Британія (United Kingdom)',
  'Венесуела (Venezuela)',
  'В’єтнам (Vietnam)',
  'Габон (Gabon)',
  'Гаїті (Haiti)',
  'Гайана (Guyana)',
  'Гамбія (Gambia)',
  'Гана (Ghana)',
  'Гватемала (Guatemala)',
  'Гвінея (Guinea)',
  'Гвінея-Бісау (Guinea-Bissau)',
  'Гондурас (Honduras)',
  'Гренада (Grenada)',
  'Греція (Greece)',
  'Грузія (Georgia)',
  'Данія (Denmark)',
  'Демократична Республіка Конго (Democratic Republic of the Congo)',
  'Джибуті (Djibouti)',
  'Домініка (Dominica)',
  'Домініканська Республіка (Dominican Republic)',
  'Еквадор (Ecuador)',
  'Екваторіальна Гвінея (Equatorial Guinea)',
  'Еритрея (Eritrea)',
  'Есватіні (Eswatini)',
  'Естонія (Estonia)',
  'Ефіопія (Ethiopia)',
  'Єгипет (Egypt)',
  'Ємен (Yemen)',
  'Замбія (Zambia)',
  'Зімбабве (Zimbabwe)',
  'Ізраїль (Israel)',
  'Індія (India)',
  'Індонезія (Indonesia)',
  'Ірак (Iraq)',
  'Іран (Iran)',
  'Ірландія (Ireland)',
  'Ісландія (Iceland)',
  'Іспанія (Spain)',
  'Італія (Italy)',
  'Йорданія (Jordan)',
  'Кабо-Верде (Cabo Verde)',
  'Казахстан (Kazakhstan)',
  'Камбоджа (Cambodia)',
  'Камерун (Cameroon)',
  'Канада (Canada)',
  'Катар (Qatar)',
  'Кенія (Kenya)',
  'Киргизстан (Kyrgyzstan)',
  'Кіпр (Cyprus)',
  'Кірибаті (Kiribati)',
  'Китай (China)',
  'КНДР (Democratic People’s Republic of Korea)',
  'Колумбія (Colombia)',
  'Коморські Острови (Comoros)',
  'Конго (Republic of the Congo)',
  'Коста-Рика (Costa Rica)',
  'Кот-д’Івуар (Côte d’Ivoire)',
  'Куба (Cuba)',
  'Кувейт (Kuwait)',
  'Лаос (Laos)',
  'Латвія (Latvia)',
  'Лесото (Lesotho)',
  'Литва (Lithuania)',
  'Ліберія (Liberia)',
  'Ліван (Lebanon)',
  'Лівія (Libya)',
  'Ліхтенштейн (Liechtenstein)',
  'Люксембург (Luxembourg)',
  'Маврикій (Mauritius)',
  'Мавританія (Mauritania)',
  'Мадагаскар (Madagascar)',
  'Малаві (Malawi)',
  'Малайзія (Malaysia)',
  'Малі (Mali)',
  'Мальдіви (Maldives)',
  'Мальта (Malta)',
  'Марокко (Morocco)',
  'Маршаллові Острови (Marshall Islands)',
  'Мексика (Mexico)',
  'Мікронезія (Federated States of Micronesia)',
  'Мозамбік (Mozambique)',
  'Молдова (Moldova)',
  'Монако (Monaco)',
  'Монголія (Mongolia)',
  'М’янма (Myanmar)',
  'Намібія (Namibia)',
  'Науру (Nauru)',
  'Непал (Nepal)',
  'Нігер (Niger)',
  'Нігерія (Nigeria)',
  'Нідерланди (Netherlands)',
  'Нікарагуа (Nicaragua)',
  'Німеччина (Germany)',
  'Нова Зеландія (New Zealand)',
  'Норвегія (Norway)',
  'Об’єднані Арабські Емірати (United Arab Emirates)',
  'Оман (Oman)',
  'Пакистан (Pakistan)',
  'Палау (Palau)',
  'Палестина (Palestine)',
  'Панама (Panama)',
  'Папуа-Нова Гвінея (Papua New Guinea)',
  'Парагвай (Paraguay)',
  'Перу (Peru)',
  'Південна Африка (South Africa)',
  'Південна Корея (Republic of Korea)',
  'Південний Судан (South Sudan)',
  'Північна Македонія (North Macedonia)',
  'Польща (Poland)',
  'Португалія (Portugal)',
  'Росія (Russia)',
  'Руанда (Rwanda)',
  'Румунія (Romania)',
  'Сальвадор (El Salvador)',
  'Самоа (Samoa)',
  'Сан-Марино (San Marino)',
  'Сан-Томе і Принсіпі (Sao Tome and Principe)',
  'Саудівська Аравія (Saudi Arabia)',
  'Сейшельські Острови (Seychelles)',
  'Сенегал (Senegal)',
  'Сент-Вінсент і Гренадини (Saint Vincent and the Grenadines)',
  'Сент-Кіттс і Невіс (Saint Kitts and Nevis)',
  'Сент-Люсія (Saint Lucia)',
  'Сербія (Serbia)',
  'Сирія (Syria)',
  'Сінгапур (Singapore)',
  'Словаччина (Slovakia)',
  'Словенія (Slovenia)',
  'Соломонові Острови (Solomon Islands)',
  'Сомалі (Somalia)',
  'Судан (Sudan)',
  'Суринам (Suriname)',
  'США (United States)',
  'Сьєрра-Леоне (Sierra Leone)',
  'Таджикистан (Tajikistan)',
  'Таїланд (Thailand)',
  'Тайвань (Taiwan)',
  'Танзанія (Tanzania)',
  'Тимор-Лешті (Timor-Leste)',
  'Того (Togo)',
  'Тонга (Tonga)',
  'Тринідад і Тобаго (Trinidad and Tobago)',
  'Тувалу (Tuvalu)',
  'Туніс (Tunisia)',
  'Туреччина (Turkey)',
  'Туркменістан (Turkmenistan)',
  'Уганда (Uganda)',
  'Угорщина (Hungary)',
  'Узбекистан (Uzbekistan)',
  'Україна (Ukraine)',
  'Уругвай (Uruguay)',
  'Фіджі (Fiji)',
  'Філіппіни (Philippines)',
  'Фінляндія (Finland)',
  'Франція (France)',
  'Хорватія (Croatia)',
  'Центральноафриканська Республіка (Central African Republic)',
  'Чад (Chad)',
  'Чехія (Czechia)',
  'Чилі (Chile)',
  'Чорногорія (Montenegro)',
  'Швейцарія (Switzerland)',
  'Швеція (Sweden)',
  'Шрі-Ланка (Sri Lanka)',
  'Ямайка (Jamaica)',
  'Японія (Japan)'
])).sort((a, b) => a.localeCompare(b, 'uk'));

function sectorFullName(sec, lang) {
  const mode = lang || 'uk';
  if (!sec) return mode === 'en' ? 'Not specified' : 'Не визначено';
  return mode === 'en'
    ? (sec.name_en || sec.name_ua || sec.code || 'Not specified')
    : (sec.name_ua || sec.name_en || sec.code || 'Не визначено');
}

function attachCountryCombobox(inputEl) {
  if (!inputEl) return;
  const listId = 'nl_countries_datalist';
  let dl = document.getElementById(listId);
  if (!dl) {
    dl = document.createElement('datalist');
    dl.id = listId;
    dl.innerHTML = COUNTRIES_LIST.map(c => '<option value="' + esc(c) + '"></option>').join('');
    document.body.appendChild(dl);
  }
  inputEl.setAttribute('list', listId);
}

async function fetchLoginUsers() {
  const CACHE_KEY = 'nl_cached_login_users_v1';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const rpcRes = await sb.rpc('nl_login_list');
      if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data.length > 0) {
        localStorage.setItem(CACHE_KEY, JSON.stringify(rpcRes.data));
        return rpcRes.data;
      }
      const tblRes = await sb.from('nl_enterprises').select('code,name').order('name');
      if (!tblRes.error && Array.isArray(tblRes.data) && tblRes.data.length > 0) {
        localStorage.setItem(CACHE_KEY, JSON.stringify(tblRes.data));
        return tblRes.data;
      }
    } catch (_) {}
    await new Promise(r => setTimeout(r, 300));
  }
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
    if (Array.isArray(cached) && cached.length > 0) return cached;
  } catch (_) {}
  return [];
}

async function getUser() {
  const { data } = await sb.auth.getSession();
  const session = data ? data.session : null;
  if (!session || !session.user) return null;
  const { data: profile } = await sb.from('nl_profiles')
    .select('role,enterprise_id').eq('user_id', session.user.id).maybeSingle();
  if (!profile) return null;
  if (profile.enterprise_id) {
    const { data: e } = await sb.from('nl_enterprises').select('name,name_en').eq('id', profile.enterprise_id).maybeSingle();
    profile.enterprises = e;
  }
  return { session: session, profile: profile };
}

function home(role) {
  location.href = role === 'admin' ? 'admin.html' : 'enterprise.html';
}

async function requireUser(role) {
  const u = await getUser();
  if (!u || !u.profile) {
    location.href = 'index.html';
    return null;
  }
  if (role && u.profile.role !== role) {
    home(u.profile.role);
    return null;
  }
  return u;
}

async function logout() {
  try { await sb.auth.signOut(); } catch (_) {}
  location.href = 'index.html';
}

function topbar(u) {
  const topEl = $('top');
  if (!topEl || !u || !u.profile) return;
  const adm = u.profile.role === 'admin';
  const page = (location.pathname.split('/').pop() || '').toLowerCase();
  const links = [
    [adm ? 'admin.html' : 'enterprise.html', adm ? 'Адміністратор' : 'Мої потреби']
  ];
  if (adm) {
    links.push(
      ['dashboard.html', 'Головна аналітика'],
      ['qa.html', 'Контроль якості'],
      ['proposal.html', 'Проєктна пропозиція'],
      ['portfolio.html', 'Портфель проєктів'],
      ['monitoring.html', 'Моніторинг / M&E'],
      ['assistance.html', 'Міжнародна допомога'],
      ['forms.html', 'Форми документів']
    );
  }
  links.push(['reports.html', 'Звіти / запити']);

  const userTitle = adm ? 'Адміністратор' : ((u.profile.enterprises && u.profile.enterprises.name) || 'Підприємство');
  const navLinks = links.map(item =>
    '<a href="' + item[0] + '" class="top-link' + (page === item[0] ? ' on' : '') + '">' + esc(item[1]) + '</a>'
  ).join('');

  topEl.innerHTML =
    '<div class="top-inner">' +
      '<button type="button" class="nav-toggle" id="navToggle" aria-label="Меню" aria-expanded="false">☰</button>' +
      '<nav class="top-nav" id="topNav">' + navLinks + '</nav>' +
      '<span class="sp"></span>' +
      '<span class="user-title">' + esc(userTitle) + '</span>' +
      '<button type="button" class="ghost" onclick="logout()">Вийти</button>' +
    '</div>';

  const toggle = $('navToggle');
  const nav = $('topNav');
  if (toggle && nav) {
    toggle.onclick = () => {
      const open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    // Close menu after click on mobile
    nav.querySelectorAll('a').forEach(a => {
      a.addEventListener('click', () => {
        nav.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    });
  }
}

function renderChartWidget(cfg) {
  const id = cfg.id;
  const title = cfg.title;
  const subtitle = cfg.subtitle || '';
  const rawItems = cfg.items && cfg.items.length ? cfg.items : [{ label: 'Немає даних', count: 0, value: 0 }];
  const items = rawItems.map(x => ({
    label: x.label,
    count: Number(x.count || 0),
    value: Number(x.value || 0)
  }));
  const defaultType = cfg.defaultType || 'bar';
  const types = [
    ['bar', 'Стовпці'],
    ['hbar', 'Горизонт.'],
    ['donut', 'Кільце'],
    ['line', 'Лінія']
  ];
  const maxVal = Math.max(1, ...items.map(x => x.value));
  const totalVal = items.reduce((a, x) => a + x.value, 0);
  const palette = ['#1d6e96', '#16324a', '#a56b12', '#1e6b45', '#8d4b32', '#5e6a74', '#3d84a8', '#7a6a4f']; /* v3.2.16: тільки кольори */
  const pctStr = v => totalVal > 0 ? ((v / totalVal) * 100).toFixed(1) + '%' : '0.0%';
  const compactMoney = v => {
    if (v >= 1000000) return (v / 1000000).toFixed(1).replace('.', ',') + 'M';
    if (v >= 1000) return (v / 1000).toFixed(0) + 'k';
    return fmt(v);
  };

  let bodyHtml = '';
  if (defaultType === 'hbar') {
    bodyHtml = '<div class="hbar-list">' + items.map((it, idx) => {
      const widthPct = it.value > 0 ? Math.max(3, Math.round((it.value / maxVal) * 100)) : 0;
      const color = palette[idx % palette.length];
      return '<div class="hbar-item">' +
        '<div class="hbar-top"><span class="hbar-name">' + esc(it.label) + '</span>' +
        '<span class="hbar-meta">' + fmt(it.value) + ' USD (' + it.count + ')<em>' + pctStr(it.value) + '</em></span></div>' +
        '<div class="hbar-rail"><div class="hbar-fill" style="width:' + widthPct + '%;background:' + color + '"></div></div>' +
        '</div>';
    }).join('') + '</div>';
  } else if (defaultType === 'donut') {
    const r = 54;
    const circ = 2 * Math.PI * r;
    let offset = 0;
    const segments = items.map((it, idx) => {
      const share = totalVal > 0 ? (it.value / totalVal) : 0;
      const dash = share * circ;
      const color = palette[idx % palette.length];
      const circle = share > 0
        ? '<circle cx="74" cy="74" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="20" stroke-dasharray="' + dash.toFixed(2) + ' ' + circ.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '"><title>' + esc(it.label + ': ' + fmt(it.value) + ' USD (' + pctStr(it.value) + ')') + '</title></circle>'
        : '';
      offset += dash;
      return circle;
    }).join('');

    const baseRing = totalVal === 0
      ? '<circle cx="74" cy="74" r="' + r + '" fill="none" stroke="#e2e8f0" stroke-width="20"/>'
      : '<circle cx="74" cy="74" r="' + r + '" fill="none" stroke="#f1f5f9" stroke-width="20"/>';

    bodyHtml = '<div class="donut-layout">' +
      '<div class="donut-svg-box"><svg viewBox="0 0 148 148">' + baseRing + segments + '</svg>' +
      '<div class="donut-center"><b>' + esc(compactMoney(totalVal)) + '</b><small>USD</small></div></div>' +
      '<ul class="donut-leg">' + items.map((it, idx) => {
        const color = palette[idx % palette.length];
        return '<li><span class="sw" style="background:' + color + '"></span>' +
          '<span class="lbl">' + esc(it.label) + '</span>' +
          '<span class="val">' + fmt(it.value) + ' USD<small>' + pctStr(it.value) + ' · ' + it.count + ' поз.</small></span></li>';
      }).join('') + '</ul></div>';
  } else if (defaultType === 'line') {
    const w = 440, h = 185, padL = 16, padR = 16, padT = 24, padB = 28;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const pts = items.map((it, i) => {
      const x = items.length === 1 ? (w / 2) : (padL + (i * plotW) / (items.length - 1));
      const y = padT + plotH - Math.round((it.value / maxVal) * plotH);
      return { x: x, y: y, it: it };
    });
    const linePath = pts.map((p, i) => (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ');
    const areaPath = pts.length > 1
      ? linePath + ' L' + pts[pts.length - 1].x.toFixed(1) + ',' + (padT + plotH) + ' L' + pts[0].x.toFixed(1) + ',' + (padT + plotH) + ' Z'
      : '';
    const gridLines = [0, 0.5, 1].map(frac => {
      const gy = padT + plotH - frac * plotH;
      return '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + gy.toFixed(1) + '" stroke="#e2e8f0" stroke-dasharray="4 4" stroke-width="1"/>';
    }).join('');

    bodyHtml = '<div class="line-svg-box"><svg viewBox="0 0 ' + w + ' ' + h + '">' +
      '<defs><linearGradient id="areaGrad_' + esc(id) + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1f6fa8" stop-opacity="0.22"/><stop offset="100%" stop-color="#1f6fa8" stop-opacity="0.01"/></linearGradient></defs>' +
      gridLines +
      (areaPath ? '<path d="' + areaPath + '" fill="url(#areaGrad_' + esc(id) + ')"/>' : '') +
      (pts.length > 1 ? '<path d="' + linePath + '" fill="none" stroke="#1f6fa8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' : '') +
      pts.map(p => '<g><circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5" fill="#0a2540" stroke="#ffffff" stroke-width="2"><title>' + esc(p.it.label + ': ' + fmt(p.it.value) + ' USD') + '</title></circle>' +
        '<text x="' + p.x.toFixed(1) + '" y="' + Math.max(12, p.y - 9).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="600" fill="#0a2540">' + esc(compactMoney(p.it.value)) + '</text></g>').join('') +
      '</svg><div class="line-foot">' + pts.map(p => '<span><b>' + esc(p.it.label) + ':</b> ' + fmt(p.it.value) + ' USD</span>').join('') + '</div></div>';
  } else {
    const w = 440, h = 190, padL = 12, padR = 12, padT = 24, padB = 26;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const step = plotW / Math.max(1, items.length);
    const barW = Math.min(54, Math.max(24, step * 0.52));

    const barsSvg = items.map((it, idx) => {
      const bh = it.value > 0 ? Math.max(6, Math.round((it.value / maxVal) * plotH)) : 0;
      const cx = padL + step * idx + step / 2;
      const bx = cx - barW / 2;
      const by = padT + plotH - bh;
      const color = palette[idx % palette.length];
      return '<g>' +
        '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (w - padR) + '" y2="' + (padT + plotH) + '" stroke="#cbd5e1" stroke-width="1"/>' +
        '<rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh + '" rx="5" fill="' + color + '"><title>' + esc(it.label + ': ' + fmt(it.value) + ' USD (' + pctStr(it.value) + ')') + '</title></rect>' +
        '<text x="' + cx.toFixed(1) + '" y="' + Math.max(12, by - 6).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#0a2540">' + esc(compactMoney(it.value)) + '</text>' +
        '<text x="' + cx.toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle" font-size="10" fill="#475569">#' + (idx + 1) + ' (' + pctStr(it.value) + ')</text>' +
        '</g>';
    }).join('');

    bodyHtml = '<div class="vbar-svg-wrap"><svg class="vbar-svg" viewBox="0 0 ' + w + ' ' + h + '">' + barsSvg + '</svg>' +
      '<div class="vbar-legend">' + items.map((it, idx) => '<span><i style="background:' + palette[idx % palette.length] + '"></i><b>#' + (idx + 1) + '</b> ' + esc(it.label) + ' — ' + fmt(it.value) + ' USD</span>').join('') + '</div></div>';
  }

  return '<article class="card chart-card" data-chart-id="' + esc(id) + '" data-chart-type="' + esc(defaultType) + '">' +
    '<div class="chart-head"><div><h3>' + esc(title) + '</h3>' + (subtitle ? '<p>' + esc(subtitle) + '</p>' : '') + '</div>' +
    '<div class="chart-switch">' + types.map(t => '<button type="button" class="' + (t[0] === defaultType ? 'on' : '') + '" data-type="' + t[0] + '">' + t[1] + '</button>').join('') + '</div></div>' +
    '<div class="chart-body">' + bodyHtml + '</div></article>';
}

function bindChartSwitchers(container, chartConfigs) {
  if (!container) return;
  const cfgs = chartConfigs || {};
  container.querySelectorAll('.chart-card').forEach(card => {
    const id = card.dataset.chartId;
    const cfg = cfgs[id];
    if (!cfg) return;
    card.querySelectorAll('.chart-switch button').forEach(btn => {
      btn.onclick = () => {
        const nextType = btn.dataset.type;
        const freshHtml = renderChartWidget({
          id: id,
          title: (card.querySelector('.chart-head h3') && card.querySelector('.chart-head h3').textContent) || '',
          subtitle: (card.querySelector('.chart-head p') && card.querySelector('.chart-head p').textContent) || '',
          items: cfg.items || [],
          defaultType: nextType
        });
        const temp = document.createElement('div');
        temp.innerHTML = freshHtml.trim();
        card.replaceWith(temp.firstElementChild);
        bindChartSwitchers(container, cfgs);
      };
    });
  });
}

async function crud(table, fields, targetEl) {
  if (!targetEl) return;
  const loadRows = async () => {
    const { data, error } = await sb.from(table).select('*').order('id', { ascending: true });
    if (error) {
      targetEl.innerHTML = '<p class="err">Помилка завантаження (' + esc(table) + '): ' + esc(error.message) + '</p>';
      return;
    }
    const items = data || [];
    targetEl.innerHTML =
      '<form class="crud-add bar">' +
      fields.map(f => '<input name="' + esc(f[0]) + '" placeholder="' + esc(f[1]) + '" required>').join('') +
      '<button type="submit">Додати</button></form>' +
      '<table><thead><tr>' + fields.map(f => '<th>' + esc(f[1]) + '</th>').join('') + '<th>Дії</th></tr></thead><tbody>' +
      (items.map(row => '<tr data-id="' + row.id + '">' +
        fields.map(f => '<td><input data-k="' + esc(f[0]) + '" value="' + esc(row[f[0]] == null ? '' : row[f[0]]) + '"></td>').join('') +
        '<td style="white-space:nowrap"><button type="button" class="small save-row">Зберегти</button> <button type="button" class="small danger del-row">✕</button></td></tr>').join('') ||
        '<tr><td colspan="' + (fields.length + 1) + '" class="muted">Записів ще немає.</td></tr>') +
      '</tbody></table>';

    const addForm = targetEl.querySelector('.crud-add');
    addForm.onsubmit = async ev => {
      ev.preventDefault();
      const payload = {};
      fields.forEach(f => {
        const val = addForm.querySelector('[name="' + f[0] + '"]').value.trim();
        payload[f[0]] = val || null;
      });
      const { error: insErr } = await sb.from(table).insert(payload);
      if (insErr) { toast(insErr.message, 'error'); return; }
      toast('Додано', 'success');
      await loadRows();
    };

    targetEl.querySelectorAll('tbody tr[data-id]').forEach(tr => {
      const id = tr.dataset.id;
      tr.querySelector('.save-row').onclick = async () => {
        const payload = {};
        fields.forEach(f => {
          const inp = tr.querySelector('input[data-k="' + f[0] + '"]');
          payload[f[0]] = inp ? (inp.value.trim() || null) : null;
        });
        const { error: updErr } = await sb.from(table).update(payload).eq('id', id);
        if (updErr) { toast(updErr.message, 'error'); return; }
        toast('Збережено', 'success');
      };
      tr.querySelector('.del-row').onclick = async () => {
        if (!(await confirmAsync('Видалити запис?'))) return;
        const { error: delErr } = await sb.from(table).delete().eq('id', id);
        if (delErr) { toast(delErr.message, 'error'); return; }
        toast('Видалено', 'success');
        await loadRows();
      };
    });
  };
  await loadRows();
}

/* ========== Pagination helper ========== */
function paginate(items, page, pageSize) {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const p = Math.min(Math.max(1, page), pages);
  const start = (p - 1) * pageSize;
  return {
    page: p,
    pages,
    total,
    pageSize,
    slice: items.slice(start, start + pageSize),
    hasPrev: p > 1,
    hasNext: p < pages
  };
}

function renderPagination(container, state, onChange) {
  if (!container) return;
  if (state.pages <= 1) {
    container.innerHTML = state.total
      ? '<span class="muted">Усього: ' + state.total + '</span>'
      : '';
    return;
  }
  container.innerHTML =
    '<div class="nl-pagination">' +
      '<button type="button" class="ghost small" data-act="prev" ' + (state.hasPrev ? '' : 'disabled') + '>←</button>' +
      '<span>Стор. ' + state.page + ' / ' + state.pages + ' (усього ' + state.total + ')</span>' +
      '<button type="button" class="ghost small" data-act="next" ' + (state.hasNext ? '' : 'disabled') + '>→</button>' +
      '<select class="page-size" aria-label="Розмір сторінки">' +
        [10, 25, 50, 100].map(n =>
          '<option value="' + n + '"' + (n === state.pageSize ? ' selected' : '') + '>' + n + ' / стор.</option>'
        ).join('') +
      '</select>' +
    '</div>';
  container.querySelector('[data-act="prev"]').onclick = () => onChange(state.page - 1, state.pageSize);
  container.querySelector('[data-act="next"]').onclick = () => onChange(state.page + 1, state.pageSize);
  container.querySelector('.page-size').onchange = e => onChange(1, +e.target.value);
}

/* ========== Debounce ========== */
function debounce(fn, ms) {
  let t;
  return function (...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), ms);
  };
}

/* ========== Confirm helper (Promise) ========== */
function confirmAsync(message) {
  return Promise.resolve(window.confirm(message));
}

/* ========== Download helper ========== */
function downloadBlob(filename, mime, content) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function downloadCsv(filename, rows) {
  const bom = (APP_CONFIG && APP_CONFIG.EXPORT && APP_CONFIG.EXPORT.CSV_BOM) ? '\uFEFF' : '';
  const lines = rows.map(r =>
    r.map(cell => {
      const s = String(cell == null ? '' : cell);
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',')
  );
  downloadBlob(filename, 'text/csv;charset=utf-8', bom + lines.join('\r\n'));
}

/* ========== Simple client-side filter ========== */
function filterNeeds(list, { enterpriseId, sectorId, urgency, destinationId, query } = {}) {
  const q = (query || '').trim().toLowerCase();
  return (list || []).filter(n => {
    if (enterpriseId && String(n.enterprise_id) !== String(enterpriseId)) return false;
    if (sectorId && String(n.sector_id) !== String(sectorId)) return false;
    if (urgency && n.urgency !== urgency) return false;
    if (destinationId === 'empty') {
      if ((n.destination_ids || []).length) return false;
    } else if (destinationId) {
      if (!(n.destination_ids || []).map(String).includes(String(destinationId))) return false;
    }
    if (q) {
      const hay = [
        n.name, n.name_en, n.manufacturers, n.origin_country,
        n.specs, n.specs_en, n.justification, n.justification_en
      ].map(x => String(x || '').toLowerCase()).join(' ');
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/* ========== Money helper ========== */
function money(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/* ========== Init global keyboard / a11y helpers ========== */
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    const openNav = document.querySelector('.top-nav.open');
    if (openNav) {
      openNav.classList.remove('open');
      const t = document.getElementById('navToggle');
      if (t) t.setAttribute('aria-expanded', 'false');
    }
    // Escape closes the topmost open modal (via its own close button when it has one)
    const modals = [...document.querySelectorAll('.modal-backdrop')].filter(m => !m.hidden && getComputedStyle(m).display !== 'none');
    const top = modals[modals.length - 1];
    if (top) {
      const closeBtn = top.querySelector('button[id$="Close"], button[id$="close"], button[data-close], .modal-close');
      if (closeBtn) closeBtn.click(); else top.hidden = true;
    }
  }
});



/* ========== Local fallback store (when Supabase table missing / offline) ========== */
const LocalStore = {
  key(table) { return 'nl_local_v1_' + table; },
  all(table) {
    try { const x = JSON.parse(localStorage.getItem(this.key(table)) || '[]'); return Array.isArray(x) ? x : []; }
    catch (_) { return []; }
  },
  write(table, rows) { localStorage.setItem(this.key(table), JSON.stringify(rows)); },
  uuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'loc-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  },
  list(table) { return this.all(table); },
  insert(table, row) {
    const rows = this.all(table);
    const rec = Object.assign({}, row, {
      id: row.id || this.uuid(),
      created_at: row.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString()
    });
    rows.unshift(rec);
    this.write(table, rows);
    return { data: rec, error: null };
  },
  update(table, id, patch) {
    const rows = this.all(table);
    const i = rows.findIndex(r => String(r.id) === String(id));
    if (i < 0) return { data: null, error: { message: 'Запис не знайдено (local)' } };
    rows[i] = Object.assign({}, rows[i], patch, { updated_at: new Date().toISOString() });
    this.write(table, rows);
    return { data: rows[i], error: null };
  },
  remove(table, id) {
    const rows = this.all(table).filter(r => String(r.id) !== String(id));
    this.write(table, rows);
    return { error: null };
  }
};

/** Try Supabase first; on missing-table / schema errors fall back to LocalStore */
async function dataSelect(table, orderCol) {
  try {
    let q = sb.from(table).select('*');
    if (orderCol) q = q.order(orderCol, { ascending: false });
    const { data, error } = await q;
    if (error) {
      const msg = (error.message || '').toLowerCase();
      if (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('permission') || msg.includes('row-level')) {
        console.warn('Supabase select fallback for', table, error.message);
        return { data: LocalStore.list(table), error: null, source: 'local', notice: error.message };
      }
      return { data: null, error, source: 'supabase' };
    }
    return { data: data || [], error: null, source: 'supabase' };
  } catch (e) {
    return { data: LocalStore.list(table), error: null, source: 'local', notice: String(e.message || e) };
  }
}

async function dataInsert(table, row) {
  try {
    const { data, error } = await sb.from(table).insert(row).select('*').maybeSingle();
    if (error) {
      console.warn('Supabase insert fallback for', table, error.message);
      return Object.assign(LocalStore.insert(table, row), { source: 'local', notice: error.message });
    }
    return { data, error: null, source: 'supabase' };
  } catch (e) {
    return Object.assign(LocalStore.insert(table, row), { source: 'local', notice: String(e.message || e) });
  }
}

async function dataUpdate(table, id, patch) {
  try {
    const { data, error } = await sb.from(table).update(patch).eq('id', id).select('*').maybeSingle();
    if (error) {
      console.warn('Supabase update fallback for', table, error.message);
      return Object.assign(LocalStore.update(table, id, patch), { source: 'local', notice: error.message });
    }
    return { data, error: null, source: 'supabase' };
  } catch (e) {
    return Object.assign(LocalStore.update(table, id, patch), { source: 'local', notice: String(e.message || e) });
  }
}

async function dataDelete(table, id) {
  try {
    const { error } = await sb.from(table).delete().eq('id', id);
    if (error) {
      console.warn('Supabase delete fallback for', table, error.message);
      return Object.assign(LocalStore.remove(table, id), { source: 'local', notice: error.message });
    }
    return { error: null, source: 'supabase' };
  } catch (e) {
    return Object.assign(LocalStore.remove(table, id), { source: 'local', notice: String(e.message || e) });
  }
}



/* ── Unified modal open/close with animation ── */
function closeKpiModal() {
  const m = document.getElementById('kpiModal') || document.getElementById('historyModal');
  if (!m) return;
  m.classList.remove('is-open');
  const finish = () => {
    if (m.classList.contains('is-open')) return;
    m.hidden = true;
    m.setAttribute('hidden', '');
    m.style.display = 'none';
    document.body.classList.remove('modal-open');
  };
  const onEnd = (e) => {
    if (e.target !== m) return;
    m.removeEventListener('transitionend', onEnd);
    finish();
  };
  m.addEventListener('transitionend', onEnd);
  setTimeout(finish, 280);
}

function openKpiModalEl(modalId) {
  const m = document.getElementById(modalId || 'kpiModal');
  if (!m) return;
  m.hidden = false;
  m.removeAttribute('hidden');
  m.style.display = 'flex';
  document.body.classList.add('modal-open');
  // force reflow then animate
  void m.offsetWidth;
  requestAnimationFrame(() => m.classList.add('is-open'));
}

function bindKpiModalChrome() {
  if (window.__kpiModalBound) return;
  window.__kpiModalBound = true;
  document.addEventListener('click', function (e) {
    const t = e.target;
    if (!t) return;
    if (t.id === 'kpiModalClose' || (t.closest && t.closest('#kpiModalClose'))) {
      e.preventDefault();
      e.stopPropagation();
      closeKpiModal();
      return;
    }
    if (t.id === 'historyClose' || (t.closest && t.closest('#historyClose'))) {
      e.preventDefault();
      closeKpiModal();
      return;
    }
    if (t.id === 'kpiModal' || t.id === 'historyModal') closeKpiModal();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    const open = document.querySelector('.modal-backdrop.is-open, .modal-backdrop:not([hidden])');
    if (open) closeKpiModal();
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindKpiModalChrome);
  else bindKpiModalChrome();
}

/* Expose shared API on window for inline page scripts during migration */
if (typeof window !== 'undefined') {
  Object.assign(window, {
    sb, $, esc, fmt, compactMoney, STATUS, FALLBACK_SECTORS, COUNTRIES_LIST,
    sectorFullName, attachCountryCombobox, fetchLoginUsers, getUser, home,
    requireUser, logout, topbar, renderChartWidget, bindChartSwitchers, crud,
    toast, setStatus, withErrorToast, paginate, renderPagination, debounce,
    confirmAsync, downloadBlob, downloadCsv, filterNeeds, money, APP_CONFIG, LocalStore, dataSelect, dataInsert, dataUpdate, dataDelete,
    closeKpiModal, openKpiModalEl, bindKpiModalChrome
  });
}
