/* Финансы Кудренко — учёт денег семьи. Данные: Supabase (таблицы fin_*), доступ только участникам из fin_members. */
'use strict';
const SB_URL = 'https://ottuadjdksxipfjytlyv.supabase.co';
const SB_KEY = 'sb_publishable_OyN1810CuHrR9Ys0VTSExA_XY-nO7zo';
const sb = supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'fin-auth' } });
const F = window.FinParse;
const CUTOFF = '2026-12-01'; // всё раньше этой даты уже есть в журнале финки
const MON = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONF = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const SKIP = new Set(['перевод', 'дивиденды']); // не учитываются в доходах и расходах

const S = { me: null, tab: location.hash.slice(1) || 'home', monthly: null, balances: null, rules: null, cats: null, imps: [], ops: { month: '', cat: '', q: '' }, open: new Set(), year: null, month: null };

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 0) => (v === null || v === undefined || isNaN(v)) ? '' : (+v).toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
const mln = (v) => (v === null || v === undefined) ? '' : (Math.abs(v) < 0.05e6 && v !== 0 ? '≈0' : fmt(v / 1e6, 1));
const pct = (a, b) => (!b || !isFinite(a / b)) ? null : Math.round((a / b - 1) * 100);
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2800); }
const errText = (e) => (e && (e.message || e.error_description)) || String(e);

/* ---------- разделы, как в дашборде ---------- */
const FIXED = {
  'продажи': ['Бизнес', 'Выручка'], 'закуп': ['Бизнес', 'Закуп'], 'зп': ['Бизнес', 'Зарплаты'], 'аренда': ['Бизнес', 'Аренда магазинов'], 'упаковка': ['Бизнес', 'Упаковка'], 'доставка': ['Бизнес', 'Доставка'], 'реклама': ['Бизнес', 'Реклама'], 'налоги': ['Бизнес', 'Налоги'], 'оборудование': ['Бизнес', 'Оборудование и хозтовары'], 'хоз товары': ['Бизнес', 'Оборудование и хозтовары'], 'аренда склад': ['Бизнес', 'Аренда склада'],
  'астана': ['Астана', 'Ваша доля'],
  'уборка': ['Квартиры', 'Уборка и комиссии'], 'аренда квартир': ['Квартиры', 'Уборка и комиссии'],
  'покупка квартиры air': ['Вложения', 'Покупка и продажа квартир'], 'склад': ['Вложения', 'Склад'], 'машина покупка': ['Прочее', 'Покупка/продажа машины'],
  'акции': ['Инвестиции', 'Акции'], 'форекс': ['Инвестиции', 'Форекс'], 'deep инв': ['Инвестиции', 'Deep, Адеми, Regnote, крипта'], 'адеми инв': ['Инвестиции', 'Deep, Адеми, Regnote, крипта'], 'инвеств regnote': ['Инвестиции', 'Deep, Адеми, Regnote, крипта'], 'крипта': ['Инвестиции', 'Deep, Адеми, Regnote, крипта'],
  'астана инв': ['Прочее', 'Астана инв'], 'онкоцентр инв': ['Прочее', 'Онкоцентр инв'], 'forever инв': ['Прочее', 'Forever инв'], 'лиза долг': ['Прочее', 'Лиза долг'],
  'приложение': ['Инвестиции', 'Проект: приложение'], 'футбол': ['Инвестиции', 'Проект: футбол'], 'sam linkoln': ['Инвестиции', 'Проект: Sam Lincoln'],
  'продукты': ['Семья', 'Продукты'], 'кафе': ['Семья', 'Кафе'], 'здоровье': ['Семья', 'Здоровье'], 'дом': ['Семья', 'Дом'], 'няня': ['Семья', 'Няня'], 'луна': ['Семья', 'Дети'], 'подарки': ['Семья', 'Подарки'], 'одежда': ['Семья', 'Одежда'], 'электроника': ['Семья', 'Электроника'], 'развлечения': ['Семья', 'Развлечения'], 'красота': ['Семья', 'Красота'], 'машина': ['Семья', 'Машина'], 'транспорт': ['Семья', 'Транспорт'], 'ипотека': ['Семья', 'Ипотека'],
  'зарплата': ['Доходы семьи', 'Зарплата и бонусы'], 'бонусы': ['Доходы семьи', 'Зарплата и бонусы']
};
function where(cat, y) {
  cat = (cat || '').toLowerCase().trim();
  if (cat.startsWith('бизнес: ')) { const c = cat.slice(8); if (['дивиденды', 'кредит', 'зп у', 'еда', 'общие'].includes(c)) return null; return ['БизнесАрхив', c === 'продажи' ? 'Выручка' : (FIXED[c] ? FIXED[c][1] : c[0].toUpperCase() + c.slice(1))]; }
  if (cat === 'аренда' && y < 2026) return ['Бизнес', 'Аренда склада'];
  if (FIXED[cat]) return FIXED[cat];
  let m = cat.match(/^аренда (\d+)$/); if (m) return ['Квартиры', 'Аренда · кв ' + m[1]];
  m = cat.match(/^ремонт (\d+)$/); if (m) return ['Вложения', 'Ремонт · кв ' + m[1]];
  if (SKIP.has(cat)) return null;
  if (['sunshine', 'moon', 'forever'].includes(cat)) return y < 2026 ? ['Бизнес', 'Прибыль (как записано)'] : null;
  return ['Прочее', cat || '(без категории)'];
}
const SECTIONS = ['Бизнес', 'Астана', 'Квартиры', 'Доходы семьи', 'Семья', 'Проекты', 'Вложения', 'Инвестиции', 'Прочее'];
const TOTALS = [['Заработали', ['Бизнес', 'Астана', 'Квартиры', 'Доходы семьи']], ['Расходы семьи', ['Семья']], ['Осталось', ['Бизнес', 'Астана', 'Квартиры', 'Доходы семьи', 'Семья']]];

/* ---------- данные ---------- */
async function fetchAll(make) {
  const out = []; for (let from = 0; ; from += 1000) { const { data, error } = await make().range(from, from + 999); if (error) throw error; out.push(...data); if (data.length < 1000) break; } return out;
}
async function loadMonthly(force) { if (S.monthly && !force) return S.monthly; S.monthly = await fetchAll(() => sb.from('fin_monthly').select('y,m,category,amount').order('y').order('m').order('category')); return S.monthly; }
async function loadBalances(force) { if (S.balances && !force) return S.balances; const { data, error } = await sb.from('fin_balances').select('*').order('sort'); if (error) throw error; S.balances = data; return data; }
async function loadRules(force) { if (S.rules && !force) return S.rules; const { data, error } = await sb.from('fin_rules').select('*').order('pattern'); if (error) throw error; S.rules = data; return data; }
async function loadCats(force) { if (S.cats && !force) return S.cats; const { data, error } = await sb.from('fin_categories').select('category,n').order('n', { ascending: false }); if (error) throw error; S.cats = data.map((r) => r.category).filter(Boolean); return S.cats; }
function invalidate() { S.monthly = null; S.cats = null; }

/* ---------- файлы из «Поделиться» ---------- */
async function takeShared() {
  try {
    const c = await caches.open('fin-share'); const keys = await c.keys(); const files = [];
    for (const k of keys) { const r = await c.match(k); const b = await r.blob(); files.push(new File([b], decodeURIComponent(r.headers.get('x-name') || 'выписка'), { type: b.type })); await c.delete(k); }
    if (!files.length) return;
    toast('Получила файлов: ' + files.length);
    const wait = () => new Promise((ok) => { const t = setInterval(() => { if ($('#drop')) { clearInterval(t); ok(); } }, 100); });
    await wait(); startImport(files);
  } catch (e) { toast('Не удалось принять файл: ' + errText(e)); }
}

/* ---------- вход ---------- */
async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return renderLogin();
  const email = session.user.email;
  const { data, error } = await sb.from('fin_members').select('email,name');
  if (error) return renderMsg('Не удалось проверить доступ: ' + errText(error), true);
  const me = (data || []).find((r) => r.email.toLowerCase() === (email || '').toLowerCase());
  if (!me) return renderMsg(`У ${esc(email)} нет доступа к финансам. Попросите Ольгу добавить этот адрес в «Настройках».`, true);
  S.me = me;
  if (location.hash === '#import-shared') { S.tab = 'import'; history.replaceState(null, '', '#import'); render(); takeShared(); return; }
  render();
}
function renderLogin() {
  $('#app').innerHTML = `<div class="login card"><h2>Финансы</h2><p class="note" style="margin:0 0 12px">Вход по той же почте и паролю, что в Silver.</p>
  <form id="lf"><input type="email" id="em" placeholder="Почта" autocomplete="username" required><input type="password" id="pw" placeholder="Пароль" autocomplete="current-password" required>
  <button class="btn" style="width:100%">Войти</button></form></div>`;
  $('#lf').onsubmit = async (e) => { e.preventDefault(); const { error } = await sb.auth.signInWithPassword({ email: $('#em').value.trim(), password: $('#pw').value }); if (error) return toast('Не удалось войти: ' + errText(error)); boot(); };
}
function renderMsg(html, withLogout) {
  $('#app').innerHTML = `<div class="center">${html}${withLogout ? '<p><button class="btn sec" id="out">Выйти</button></p>' : ''}</div>`;
  if (withLogout) $('#out').onclick = async () => { await sb.auth.signOut(); renderLogin(); };
}

/* ---------- каркас ---------- */
const ICON = {
  aw: '<circle cx="12" cy="9" r="6" fill="currentColor"/><path d="M8.5 14 7 22l5-2.5 5 2.5-1.5-8" fill="currentColor" opacity=".6"/>',
  fc: '<path d="M3 19h18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4 15l5-5 4 3 7-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 6h4v4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  story: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H11v17H5.5A1.5 1.5 0 0 1 4 18.5z" fill="currentColor" opacity=".85"/><path d="M13 3h5.5A1.5 1.5 0 0 1 20 4.5v14a1.5 1.5 0 0 1-1.5 1.5H13z" fill="currentColor" opacity=".5"/>',
  biz: '<rect x="3" y="8" width="18" height="12" rx="2.5" fill="currentColor" opacity=".85"/><path d="M8 8V5.5A1.5 1.5 0 0 1 9.5 4h5A1.5 1.5 0 0 1 16 5.5V8" fill="none" stroke="currentColor" stroke-width="2"/>',
  rec: '<path d="M4 12.5l4.5 4.5L20 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  home: '<path d="M12 3a9 9 0 1 0 9 9h-9z" fill="currentColor"/><path d="M14 1.1V10h8.9A9 9 0 0 0 14 1.1z" fill="currentColor" opacity=".55"/>',
  an: '<circle cx="8" cy="9" r="5" fill="currentColor"/><circle cx="17" cy="7" r="3.3" fill="currentColor" opacity=".6"/><circle cx="16" cy="17" r="4.3" fill="currentColor" opacity=".8"/>',
  money: '<rect x="2" y="6" width="20" height="13" rx="3" fill="currentColor" opacity=".85"/><rect x="2" y="9" width="20" height="3" fill="#fff" opacity=".7"/><circle cx="17" cy="15.5" r="1.6" fill="#fff"/>',
  ops: '<rect x="3" y="4" width="3" height="3" rx="1" fill="currentColor"/><rect x="8" y="4.5" width="13" height="2" rx="1" fill="currentColor"/><rect x="3" y="10.5" width="3" height="3" rx="1" fill="currentColor"/><rect x="8" y="11" width="13" height="2" rx="1" fill="currentColor"/><rect x="3" y="17" width="3" height="3" rx="1" fill="currentColor"/><rect x="8" y="17.5" width="13" height="2" rx="1" fill="currentColor"/>',
  import: '<rect x="4" y="3" width="13" height="18" rx="2.5" fill="currentColor" opacity=".85"/><path d="M14 12h7m-3-3 3 3-3 3" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  set: '<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm9 3.5-2.2-.6a7 7 0 0 0-.7-1.7l1.1-2-1.8-1.8-2 1.1a7 7 0 0 0-1.7-.7L13 3.6h-2l-.6 2.2a7 7 0 0 0-1.7.7l-2-1.1-1.8 1.8 1.1 2a7 7 0 0 0-.7 1.7L3 12v2l2.2.6c.2.6.4 1.2.7 1.7l-1.1 2 1.8 1.8 2-1.1c.5.3 1.1.5 1.7.7l.6 2.2h2l.6-2.2c.6-.2 1.2-.4 1.7-.7l2 1.1 1.8-1.8-1.1-2c.3-.5.5-1.1.7-1.7L21 14z" fill="currentColor"/>'
};
ICON.air = '<path d="M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill="currentColor"/>';
ICON.help = '<circle cx="12" cy="12" r="9.5" fill="currentColor" opacity=".3"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>';
ICON.tbl = '<rect x="3" y="4" width="18" height="16" rx="2.5" fill="currentColor" opacity=".3"/><path d="M3 9h18M3 14h18M9 4v16" stroke="currentColor" stroke-width="1.6"/>';
const TABS = [['home', 'Главное'], ['biz', 'Бизнес'], ['money', 'Капитал'], ['air', 'Airbnb'], ['ops', 'Журнал'], ['rec', 'Сверка'], ['story', 'Наша история'], ['fc', 'Прогноз'], null, ['t-dd', 'Движение денег', 'Как раньше'], ['t-biz', 'Бизнес по статьям'], ['t-air', 'Airbnb по статьям'], ['t-cap', 'Капитал по сверкам'], null, ['import', 'Импорт выписок'], ['help', 'Как пользоваться'], ['set', 'Настройки']];
const ico = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${ICON[k]}</svg>`;
function oldOpen() { if (S.oldOpen === undefined) { try { S.oldOpen = localStorage.getItem('fin-old') === '1'; } catch (e) { S.oldOpen = false; } } return S.oldOpen || S.tab.startsWith('t-'); }
function render() {
  if (!TABS.some((t) => t && t[0] === S.tab)) S.tab = 'home';
  $('#app').innerHTML = `<div class="shell">
    <aside class="side" id="side"><div class="brand"><span class="logo">₸</span><div><b>Финансы</b><div class="muted" style="font-size:12px">семья Кудренко</div></div></div>
      <nav>${TABS.map((t) => t ? `${t[2] ? `<div class="nav-h click" id="oldtog">${t[2]} <span>${oldOpen() ? '▾' : '▸'}</span></div>` : ''}<button data-t="${t[0]}" class="${S.tab === t[0] ? 'on' : ''}" ${t[0].startsWith('t-') && !oldOpen() ? 'hidden' : ''}>${ico(t[0].startsWith('t-') ? 'tbl' : t[0])}<span>${t[1]}</span></button>` : '<div class="sep"></div>').join('')}</nav>
      <div class="side-f muted">${esc(S.me.name || S.me.email)}</div></aside>
    <div class="scrim" id="scrim"></div>
    <main class="main"><button class="burger" id="burger" aria-label="Меню"><span></span><span></span><span></span></button><div id="view"><div class="center muted">Загрузка…</div></div></main><button class="fab" id="fab" title="Записать наличные">+</button></div>`;
  $('#fab').onclick = () => addRecord();
  document.querySelectorAll('.side nav button').forEach((b) => b.onclick = () => { S.tab = b.dataset.t; history.replaceState(null, '', '#' + S.tab); document.body.classList.remove('nav-open'); render(); window.scrollTo(0, 0); });
  $('#oldtog').onclick = () => { const v = !oldOpen(); try { localStorage.setItem('fin-old', v ? '1' : ''); } catch (e) {} S.oldOpen = v; document.querySelectorAll('.side nav button[data-t^="t-"]').forEach((x) => { x.hidden = !v; }); $('#oldtog span').textContent = v ? '▾' : '▸'; };
  $('#burger').onclick = () => document.body.classList.add('nav-open');
  $('#scrim').onclick = () => document.body.classList.remove('nav-open');
  const fn = { home: viewHome, an: viewAnalytics, money: viewMoney, ops: viewOps, rec: viewRec, story: viewStory, fc: viewForecast, aw: viewAwards, biz: viewHome, air: viewAirbnb, help: viewHelp, import: viewImport, set: viewSet, 't-dd': () => viewTable('dd'), 't-biz': () => viewTable('biz'), 't-air': () => viewTable('air'), 't-cap': viewCapTable }[S.tab];
  fn().catch((e) => { $('#view').innerHTML = `<div class="center bad">Ошибка: ${esc(errText(e))}</div>`; });
}

/* ---------- Airbnb ---------- */
async function viewAirbnb() {
  const [rows, { data: CAP, error }] = await Promise.all([loadMonthly(), sb.from('fin_capital').select('item,value').ilike('item', 'Квартира %')]);
  if (error) throw error;
  S.airT ||= 20; const T = S.airT;
  let last = 0; for (const r of rows) if (/^аренда \d+$/.test(r.category)) last = Math.max(last, r.y * 12 + r.m);
  const win = (n) => (r) => { const k = r.y * 12 + r.m; return k > last - n && k <= last; };
  const sum = (f) => rows.filter(f).reduce((a, r) => a + +r.amount, 0);
  const rent12 = sum((r) => /^аренда \d+$/.test(r.category) && win(12)(r)), cost12 = -sum((r) => (r.category === 'уборка' || r.category === 'аренда квартир') && win(12)(r));
  const ratio = rent12 > 0 ? Math.min(0.6, Math.max(0, cost12 / rent12)) : 0;
  const flats = CAP.map((c) => { const n = (c.item.match(/\d+/) || [])[0]; return { n, value: +c.value }; }).filter((f) => f.n && f.value > 0).sort((a, b) => a.n - b.n);
  for (const f of flats) {
    const is = (r) => r.category === 'аренда ' + f.n;
    f.r3 = sum((r) => is(r) && win(3)(r)) / 3; f.r12 = sum((r) => is(r) && win(12)(r));
    f.netY = T / 100 * f.value; f.grossY = f.netY / (1 - ratio);
    f.net3 = f.r3 * (1 - ratio); f.yield = f.value ? f.net3 * 12 / f.value * 100 : 0;
    f.hist = []; for (let i = 11; i >= 0; i--) { const k = last - i; f.hist.push({ k, v: sum((r) => is(r) && r.y * 12 + r.m === k) }); }
  }
  const tot = { value: flats.reduce((a, f) => a + f.value, 0), r3: flats.reduce((a, f) => a + f.r3, 0), grossY: flats.reduce((a, f) => a + f.grossY, 0) };
  const lm = ((last - 1) % 12);
  const card = (f) => { const need = f.grossY / 12, pc = need ? f.r3 / need * 100 : 0, ok = pc >= 100; const mx = Math.max(need, ...f.hist.map((h) => h.v), 1);
    return `<div class="card"><div class="row" style="justify-content:space-between"><div class="row" style="gap:10px">${houseSvg(f.n, pc, f.r3 > 0)}<h2 style="margin:0">Квартира ${f.n}</h2></div><span class="chip ${ok ? 'ok' : ''}" style="${ok ? '' : 'background:#fde8e8;color:var(--bad)'}">${f.r3 ? `сейчас ${f.yield.toFixed(1)}% годовых` : 'пока не сдаётся'}</span></div>
      <div class="muted" style="font-size:12px;margin:2px 0 10px">стоимость ${tg(f.value)}</div>
      <div class="air3"><div><span>в месяц</span><b>${tg(need)}</b></div><div><span>в неделю</span><b>${tg(f.grossY / 52)}</b></div><div><span>в сутки</span><b>${tg(f.grossY / 365)}</b></div></div>
      <div class="inc-h" style="margin-top:12px"><span>Факт, среднее за 3 мес</span><b>${tg(f.r3)} · ${Math.round(pc)}% от нужного</b></div>
      <div class="inc-b"><i style="width:${Math.min(100, pc)}%;background:${ok ? 'var(--good)' : pc >= 70 ? '#f0932b' : 'var(--bad)'}"></i></div>
      <div class="muted" style="font-size:12px;margin-top:4px">${ok ? `выше цели на ${tg(f.r3 - need)} в месяц` : `не хватает ${tg(need - f.r3)} в месяц`} · при загрузке 70% ночь должна стоить ${tg(f.grossY / 365 / 0.7)}</div>
      <div class="airbars">${f.hist.map((h) => `<span title="${MONF[(h.k - 1) % 12]}: ${tg(h.v)}"><i style="height:${Math.max(2, h.v / mx * 100)}%;background:${h.v >= need ? 'var(--good)' : '#b8c7f0'}"></i><em>${MON[(h.k - 1) % 12][0]}</em></span>`).join('')}<u style="bottom:${14 + need / mx * 46}px"></u></div></div>`; };
  $('#view').innerHTML = `<div class="top"><h1>Airbnb</h1><div class="row"><span class="muted">Цель, % в год</span><div class="yrow">${[10, 15, 20, 25].map((t) => `<button data-airt="${t}" class="${t === T ? 'on' : ''}">${t}%</button>`).join('')}</div></div></div>
  <div class="kpis">
    <div class="kpi accent"><div class="l">Чтобы квартиры давали ${T}% в год</div><div class="v">${tg(tot.grossY / 12)}</div><div class="n">аренды в месяц со всех квартир</div></div>
    <div class="kpi"><div class="l">Сейчас приносят</div><div class="v">${tg(tot.r3)}</div><div class="n muted">в месяц, среднее за 3 мес · ${tot.grossY ? Math.round(tot.r3 / (tot.grossY / 12) * 100) : 0}% от цели</div></div>
    <div class="kpi"><div class="l">Фактическая доходность</div><div class="v">${tot.value ? (tot.r3 * (1 - ratio) * 12 / tot.value * 100).toFixed(1) : 0}%</div><div class="n muted">годовых после расходов, на ${tg(tot.value)} вложений</div></div>
    <div class="kpi"><div class="l">Расходы на квартиры</div><div class="v">${Math.round(ratio * 100)}%</div><div class="n muted">от аренды: уборка, стирка, комиссии — за 12 мес</div></div>
  </div>
  <p class="note" style="margin:-4px 2px 12px">Домик закрашен настолько, насколько квартира выполняет цель: зелёный — цель выполнена, оранжевый — близко, красный — далеко.</p>
  <div class="grid2">${flats.map(card).join('')}</div>
  <p class="note">Как считается: прибыль ${T}% в год = ${T}% от стоимости квартиры с листа «Капитал». К ней прибавлены расходы (${Math.round(ratio * 100)}% от аренды, поровну на все квартиры — в журнале уборка не разбита по квартирам). «В сутки» — если квартира занята каждый день. Столбики — аренда по месяцам за год, линия — нужный уровень; последний месяц в данных — ${MONF[lm]}.</p>`;
  document.querySelectorAll('[data-airt]').forEach((b) => b.onclick = () => { S.airT = +b.dataset.airt; viewAirbnb(); });
}


/* золото: граммы в заметке «gold_g:N», цена пересчитывается по сегодняшнему курсу */
async function goldPerGram() {
  if (S.gold && Date.now() - S.gold.t < 30 * 60e3) return S.gold.v;
  const get = (u) => Promise.race([fetch(u).then((r) => r.json()), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 6000))]);
  try {
    const [g, fx] = await Promise.all([get('https://api.gold-api.com/price/XAU'), get('https://open.er-api.com/v6/latest/USD')]);
    const v = g.price / 31.1035 * fx.rates.KZT; if (!(v > 0)) throw new Error('bad');
    S.gold = { v, t: Date.now() }; return v;
  } catch (e) { return null; }
}
async function applyGold(CAP) {
  const items = CAP.filter((c) => /^gold_g:/.test(c.note || '')); if (!items.length) return;
  const pg = await goldPerGram();
  for (const c of items) {
    const g = +c.note.slice(7); c.item = `${c.item} (${g} г)`;
    if (pg) { const v = Math.round(g * pg); if (Math.abs(v - +c.value) >= 1) sb.from('fin_capital').update({ value: v, as_of: new Date().toISOString().slice(0, 10) }).eq('item', c.item.replace(/ \(.*\)$/, '')).then(() => {}); c.value = v; }
  }
}


/* ---------- Сверка: факт на счетах и в наличных против журнала ---------- */
async function viewRec() {
  const [rows, B] = await Promise.all([loadMonthly(), loadBalances(true)]);
  const journal = rows.filter((r) => !r.category.startsWith('бизнес: ')).reduce((a, r) => a + +r.amount, 0);
  const live = B.filter((r) => r.kind !== 'ip' && !/не в остатках/i.test(r.grp));
  const fact = live.reduce((a, r) => a + +r.value, 0); const diff = Math.round(fact - journal);
  const cash = live.filter((r) => r.kind === 'cash'), other = live.filter((r) => r.kind !== 'cash');
  const today = new Date().toISOString().slice(0, 10); const age = (d) => d ? Math.round((new Date(today) - new Date(d)) / 864e5) : 999;
  const dd = (d) => d ? d.split('-').reverse().join('.') : '—';
  const ok = Math.abs(diff) < 1000;
  $('#view').innerHTML = `<div class="top"><h1>Сверка</h1></div>
  <div class="plain ${ok ? 'up' : 'down'}">${ok ? `Всё сходится: на счетах и в наличных <b>${tg(fact)}</b>, по журналу столько же${diff ? ` (разница ${tg(diff)} — копейки)` : ''}.` : diff < 0 ? `По журналу должно быть <b>${tg(journal)}</b>, а по факту <b>${tg(fact)}</b>. Денег меньше на <b>${tg(-diff)}</b> — значит, какой-то расход не записан (чаще всего наличные).` : `По журналу должно быть <b>${tg(journal)}</b>, а по факту <b>${tg(fact)}</b>. Денег больше на <b>${tg(diff)}</b> — значит, какой-то доход не записан.`}</div>
  <div class="card" style="padding-bottom:8px">${scalesSvg(fact, journal, ok)}</div>
  <div class="kpis"><div class="kpi"><div class="l">По факту</div><div class="v">${tg(fact)}</div><div class="n muted">счета + наличные</div></div>
    <div class="kpi"><div class="l">По журналу</div><div class="v">${tg(journal)}</div><div class="n muted">все записи с 2020 года</div></div>
    <div class="kpi accent"><div class="l">Разница</div><div class="v">${diff > 0 ? '+' : ''}${tg(diff)}</div><div class="n">${ok ? 'сходится' : 'нужно найти'}</div></div></div>
  <div class="grid2">
    <div class="card"><h2>1. Посчитайте наличные</h2><p class="note" style="margin-top:-6px">Введите, сколько лежит сейчас, и нажмите «Сохранить». Карты и депозиты сюда не вводятся — они берутся из выписок.</p>
      ${cash.map((r) => `<div class="frm"><label>${esc(r.account)} <span class="muted" style="font-size:12px">· было ${tg(+r.value)} на ${dd(r.as_of)}</span></label><input type="text" inputmode="decimal" data-cash="${esc(r.account)}" placeholder="${fmt(+r.value)}"></div>`).join('')}
      <button class="btn" id="cashsave" style="margin-top:10px">Сохранить наличные</button></div>
    <div class="card"><h2>2. Счета из выписок</h2><p class="note" style="margin-top:-6px">Остаток обновляется сам, когда загружаете выписку. Если дата старая — загрузите свежую выписку.</p>
      ${other.map((r) => { const a = age(r.as_of); const manual = !r.auto_update; return `<div class="inc-h" style="padding:5px 0;border-bottom:1px solid #f0f0f5"><span>${esc(r.account)}<br><span class="muted" style="font-size:12px">${manual ? 'выписка не читается — остаток через чат' : 'из выписки'} · ${dd(r.as_of)}${a > 10 ? ' · <b style="color:var(--bad)">давно не обновлялся</b>' : ''}</span></span><b>${tg(+r.value)}</b></div>`; }).join('')}</div>
  </div>
  <div class="card"><h2>3. Если не сходится</h2>
    <p style="margin:0 0 6px">Разница — это операции, которых нет в журнале. Где искать:</p>
    <ul style="margin:0;padding-left:20px;line-height:1.6"><li>наличные, которые потратили или получили и не записали — допишите через «+»;</li><li>счёт, по которому не загружена свежая выписка (в списке выше он отмечен красным);</li><li>перевод между своими счетами, записанный только с одной стороны.</li></ul>
    <p class="note" style="margin-bottom:0">Порядок раз в месяц: загрузить все выписки → посчитать наличные здесь → посмотреть разницу. Если не можете найти — напишите в чат, я проверю по выпискам.</p></div>`;
  $('#cashsave').onclick = async () => {
    const ch = [...document.querySelectorAll('[data-cash]')].filter((i) => i.value.trim()).map((i) => ({ account: i.dataset.cash, value: F.parseAmount(i.value) }));
    if (!ch.length) return toast('Введите хотя бы одну сумму');
    if (ch.some((c) => c.value === null || isNaN(c.value))) return toast('Не понимаю сумму');
    for (const c of ch) { const { error } = await sb.from('fin_balances').update({ value: c.value, as_of: today }).eq('account', c.account); if (error) return toast(errText(error)); }
    S.balances = null; toast('Наличные сохранены'); viewRec();
  };
}


/* ---------- Наша история: по финке с 2020 года ---------- */
const STORY = {
  2020: ['Начало учёта', 'С июля 2020 года всё записано в финку. Капитал за полгода вырос с 33 до 85 миллионов. Главным источником стал Sunshine: семье он дал 39,6 млн, а продажи магазинов за год — почти 130 млн. Параллельно отдавали долг ТФС (17,3 млн) и вложили 21,2 млн в Forever.'],
  2021: ['Год, когда капитал почти утроился', 'Капитал вырос с 90 до 249 миллионов. Продажи магазинов — 232 млн, Sunshine дал семье 76 млн. Самый большой расход года — ипотека, 48,3 млн. Закрыли долг ТФС, Forever вернул вложенные 21,2 млн, впервые появились акции и доход из Астаны — 10,6 млн. Купили машину.'],
  2022: ['Два магазина работают на семью', 'Капитал — с 257 до 431 миллиона. Sunshine дал 104 млн, Forever — 28 млн, Астана — 14,8 млн. На ипотеку ушло ещё 34,6 млн. Вложили 14,75 млн в Адеми и дали папе 12,4 млн — они вернулись в следующем году.'],
  2023: ['Расширение', 'Капитал — с 458 до 640 миллионов, продажи магазинов — 451 млн. Вложились в склад (29,3 млн) и новую машину (19,8 млн). Семья стала тратить заметно больше — 44,7 млн за год, вдвое больше, чем годом раньше.'],
  2024: ['Появился Moon', 'Капитал — с 641 до 833 миллионов. Moon за первый год дал семье 131,5 млн — больше, чем Sunshine (97 млн). Продажи магазинов — 572 млн. Крупно гасили ипотеку — 92,3 млн. Купили первую квартиру под Airbnb (52 млн). 90 млн вложили в онкоцентр, 42,9 млн дали в долг Лизе.'],
  2025: ['Первый миллиард', 'В декабре капитал перешагнул миллиард: с 839 млн до 1 037 млн. Главное событие года — квартиры для Airbnb: на покупку ушло 214,5 млн и ещё ремонт. В акции вложили 103 млн. Онкоцентр вернул 90 млн, Лиза начала возвращать долг. Продажи магазинов — 641 млн, Moon дал 113 млн, Sunshine — 80,5 млн.'],
  2026: ['Квартиры начали работать', 'Капитал — с 1 055 до 1 197 миллионов (на 2 декабря). С этого года бизнес и семья ведутся в одном журнале: продажи магазинов за 11 месяцев — 558 млн. Квартиры принесли около 53 млн аренды. Лёша ведёт три своих проекта — приложение, футбол и Sam Lincoln. Идёт ремонт 39-й квартиры, а Гагарину и Республику решили закрыть после 8 марта.']
};
async function viewStory() {
  const { data: H, error } = await sb.from('fin_capital_hist').select('d,total').order('d'); if (error) throw error;
  const byY = {}; for (const h of H) { const y = +h.d.slice(0, 4); (byY[y] ||= []).push(h); }
  const ys = Object.keys(STORY).map(Number);
  const pts = ys.map((y) => { const a = byY[y] || []; return { y, first: a.length ? +a[0].total : null, last: a.length ? +a[a.length - 1].total : null }; });
  const chart = lineChart([{ name: 'Капитал', color: '#6c5ce7', vals: pts.map((p) => ({ x: String(p.y), v: p.last })) }], { labels: pts.map((p) => p.y) });
  $('#view').innerHTML = `<div class="top"><h1>Наша история</h1></div>
  <div class="card"><h2>Капитал на конец каждого года</h2>${chart}<p class="note" style="margin:6px 0 0">С ${fmt(pts[0].first / 1e6, 0)} млн в июле 2020 до ${fmt(pts[pts.length - 1].last / 1e6, 0)} млн сейчас — в ${Math.round(pts[pts.length - 1].last / pts[0].first)} раз.</p></div>
  <div class="story">${pts.slice().reverse().map((p) => { const [t, txt] = STORY[p.y]; const k = p.first ? p.last / p.first : null;
    return `<div class="card st"><div class="st-y">${p.y}</div><div><h2 style="margin:0 0 4px">${t}</h2>
      <div class="st-k"><span>было <b>${fmt(p.first / 1e6, 0)} млн</b></span><span>стало <b>${fmt(p.last / 1e6, 0)} млн</b></span>${k ? `<span class="good">+${fmt((p.last - p.first) / 1e6, 0)} млн</span>` : ''}</div>
      <div class="st-bar" title="капитал на конец года"><i style="width:${(p.last / pts[pts.length - 1].last * 100).toFixed(1)}%"></i><u style="width:${(p.first / pts[pts.length - 1].last * 100).toFixed(1)}%"></u></div>
      <p style="margin:8px 0 0;line-height:1.55">${txt}</p></div></div>`; }).join('')}</div>
  <p class="note">Написано по финке «Кудренко семейный бюджет», архиву магазинов и листу «Капитал». Суммы округлены.</p>`;
}


/* ---------- Прогноз капитала ---------- */
async function viewForecast() {
  const [{ data: H, error }, rows] = await Promise.all([sb.from('fin_capital_hist').select('d,total').order('d'), loadMonthly()]);
  if (error) throw error; if (!H.length) { $('#view').innerHTML = '<div class="card center">Нет сверок капитала.</div>'; return; }
  const last = H[H.length - 1], now = +last.total, dNow = new Date(last.d);
  const ago = new Date(dNow); ago.setFullYear(ago.getFullYear() - 1);
  const prev = [...H].reverse().find((h) => new Date(h.d) <= ago) || H[0];
  const days = (dNow - new Date(prev.d)) / 864e5; const G = (now - +prev.total) / days * 365; // прирост капитала в год
  // деньги семьи за последние 12 месяцев
  const { A, lastY, lastM } = aggregate(rows); let inc = 0, exp = 0;
  for (let k = 0; k < 12; k++) { let y = lastY, m = lastM - k; while (m < 1) { m += 12; y--; } inc += totSum(A, y, TOTALS[0][1], m, m); exp += -totSum(A, y, TOTALS[1][1], m, m); }
  const y0 = dNow.getFullYear(), rest0 = (new Date(y0, 11, 31) - dNow) / 864e5 / 365;
  const SC = [['Осторожно', 0.7, 0, '#e1b382'], ['Как сейчас', 1, 0, '#6c5ce7'], ['Если рост ускорится', 1, 0.1, '#16a085']];
  const years = [y0, y0 + 1, y0 + 2, y0 + 3, y0 + 4, y0 + 5];
  const proj = SC.map(([name, k, acc, color]) => { let v = now + G * k * rest0, inc1 = G * k; const vals = [v]; for (let i = 1; i < years.length; i++) { inc1 *= 1 + acc; v += inc1; vals.push(v); } return { name, color, vals }; });
  const histEnd = {}; for (const h of H) histEnd[+h.d.slice(0, 4)] = +h.total; const hy = Object.keys(histEnd).map(Number).filter((y) => y < y0);
  const labels = [...hy, ...years];
  const series = [{ name: 'Было', color: '#8b8ea3', vals: [...hy.map((y) => ({ x: String(y), v: histEnd[y] })), { x: String(y0), v: now }, ...years.slice(1).map(() => ({ v: null }))] },
    ...proj.map((p) => ({ name: p.name, color: p.color, dash: true, dots: false, vals: [...hy.map(() => ({ v: null })), ...p.vals.map((v, i) => ({ x: String(years[i]), v }))] }))];
  series.forEach((s) => s.vals.forEach((p, i) => { if (p.x === undefined) p.x = String(labels[i]); }));
  const when = (p, goal) => { const i = p.vals.findIndex((v) => v >= goal); return i < 0 ? `после ${years[years.length - 1]}` : `в ${years[i]}`; };
  const mln = (v) => fmt(Math.round(v / 1e6)) + ' млн';
  $('#view').innerHTML = `<div class="top"><h1>Прогноз</h1></div>
  <div class="plain up">Если всё пойдёт как последние 12 месяцев, к концу ${y0 + 1} года капитал будет около <b>${mln(proj[1].vals[1])}</b>, а через 5 лет — около <b>${mln(proj[1].vals[5])}</b>.</div>
  <div class="kpis"><div class="kpi"><div class="l">Капитал сейчас</div><div class="v">${mln(now)}</div><div class="n muted">сверка ${last.d.split('-').reverse().join('.')}</div></div>
    <div class="kpi"><div class="l">Растёт за год</div><div class="v">+${mln(G)}</div><div class="n muted">по сверкам за последние 12 месяцев</div></div>
    <div class="kpi accent"><div class="l">Семья откладывает в месяц</div><div class="v">${tg((inc - exp) / 12)}</div><div class="n">заработали ${tg(inc / 12)} · потратили ${tg(exp / 12)} в среднем</div></div></div>
  <div class="card"><h2>Капитал: было и что будет</h2><div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>${lineChart(series, { labels })}</div>
  ${roadCard(H, now, G, dNow)}
  <div class="card"><h2>По годам</h2><div class="tw"><table class="fct"><thead><tr><th>На конец года</th>${proj.map((p) => `<th style="color:${p.color}">${p.name}</th>`).join('')}</tr></thead><tbody>
    ${years.map((y, i) => `<tr><td>${y}</td>${proj.map((p) => `<td>${mln(p.vals[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p style="margin:12px 0 0">1,5 миллиарда — ${when(proj[1], 1.5e9)} (осторожно — ${when(proj[0], 1.5e9)}), 2 миллиарда — ${when(proj[1], 2e9)} (осторожно — ${when(proj[0], 2e9)}).</p></div>
  <p class="note">Как считается: берётся, насколько капитал вырос за последние 12 месяцев по листу «Капитал», и этот рост повторяется каждый год. «Осторожно» — рост на 30% меньше. «Если рост ускорится» — прирост каждый год на 10% больше прошлого. В рост капитала входят не только отложенные деньги, но и подорожание квартир, акций и товара, поэтому он больше, чем «семья откладывает». Это ориентир, а не обещание.</p>`;
}

/* ---------- Таблицы «как раньше» ---------- */
const BIZ_LINE = (k) => ['sunshine', 'moon', 'forever', 'дивиденды'].includes(k) || (k !== 'аренда склад' && (FIXED[k] || [])[0] === 'Бизнес');
const AIR_LINE = (k) => /^аренда \d+$/.test(k) || k === 'уборка' || k === 'аренда квартир';
const T_DD = [
  { g: 'Операционная деятельность', lvl: 0, sub: [
    { g: 'Приход', lvl: 1, aggs: [['Бизнес (Sunshine и Moon), одной строкой', BIZ_LINE], ['Airbnb: аренда минус уборка, одной строкой', AIR_LINE]], rows: ['Астана', 'Аренда склад', 'Зарплата', 'Бонусы'] },
    { g: 'Расход семьи', lvl: 1, rows: ['Продукты', 'Кафе', 'Электроника', 'Красота', 'Машина', 'Здоровье', 'Развлечения', 'няня', 'Луна', 'Дом', 'Транспорт', 'Одежда', 'Подарки'] } ] },
  { g: 'Инвестиционная деятельность', lvl: 0, aggs: [['Ремонт квартир Airbnb, одной строкой', (k) => /^ремонт \d+$/.test(k)]], rows: ['Акции', 'Форекс', 'крипта', 'Адеми инв', 'Deep инв', 'Инвеств Regnote', 'Онкоцентр инв', 'склад', 'Forever инв', 'астана инв', 'покупка квартиры air'], rows2: ['футбол', 'приложение', 'sam linkoln'] },
  { g: 'Финансовая деятельность', lvl: 0, rows: ['Ипотека', 'Лиза долг', 'Машина покупка'] }
];
const T_AIR = [
  { g: 'Доходы: аренда по квартирам', lvl: 0, dyn: /^аренда \d+$/ },
  { g: 'Расходы', lvl: 0, rows: ['Уборка', 'Аренда квартир'] },
  { g: 'Вложения в квартиры', lvl: 0, noNet: true, rows: ['Покупка квартиры air'], dyn: /^ремонт \d+$/ }
];
const T_BIZ = [
  { g: 'Операционная деятельность', lvl: 0, sub: [
    { g: 'Приход', lvl: 1, rows: ['Продажи'] },
    { g: 'Расход', lvl: 1, rows: ['Закуп', 'Упаковка', 'Доставка', 'Реклама', 'Бензин', 'Аренда', 'Хоз товары', 'Комиссия', 'Зп', 'Налоги'] } ] },
  { g: 'Инвестиционная деятельность', lvl: 0, rows: ['Оборудование'] },
  { g: 'Финансовая деятельность', lvl: 0, rows: ['Кредит', 'ЗП У', 'Еда', 'Общие', 'Дивиденды'] }
];
function buildTable(tree, data, cols, netLabel = 'Чистый денежный поток') {
  // data: Map(категория в нижнем регистре → массив по колонкам)
  const used = new Set(); const out = []; const zero = () => new Array(cols).fill(0);
  const add = (a, b) => { for (let i = 0; i < cols; i++) a[i] += b[i]; };
  const leaf = (label, key) => { used.add(key); const v = data.get(key) || zero(); return { label, v, lvl: 9 }; };
  const walk = (node) => {
    const sum = zero(); const mine = []; const head = node.g ? { label: node.g, v: sum, lvl: node.lvl, group: true } : null;
    const pushLeaves = (labels) => { for (const l of labels || []) { const r = leaf(l, l.toLowerCase()); if (r.v.some((x) => Math.abs(x) > 0.5)) mine.push(r); add(sum, r.v); } };
    for (const [label, test] of node.aggs || []) { const v = zero(); for (const [k, arr] of data) if (!used.has(k) && test(k)) { used.add(k); add(v, arr); } if (v.some((x) => Math.abs(x) > 0.5)) mine.push({ label, v, lvl: 9, agg: true }); add(sum, v); }
    pushLeaves(node.rows);
    if (node.dyn) { const ks = [...data.keys()].filter((k) => node.dyn.test(k)).sort((a, b) => a.localeCompare(b, 'ru', { numeric: true })); pushLeaves(ks); }
    pushLeaves(node.rows2);
    const kids = []; for (const ch of node.sub || []) { const r = walk(ch); kids.push(...r.rows); add(sum, r.sum); }
    return { rows: [...(head ? [head] : []), ...mine, ...kids], sum };
  };
  const net = zero();
  let netDone = false; const netRow = { label: netLabel, v: net, lvl: 0, group: true, net: true };
  for (const n of tree) { if (n.noNet && !netDone) { out.push(netRow); netDone = true; } const r = walk(n); out.push(...r.rows); if (!n.noNet) add(net, r.sum); }
  if (netDone) return out;
  const rest = [...data.keys()].filter((k) => !used.has(k) && data.get(k).some((x) => Math.abs(x) > 0.5));
  if (rest.length) { const sum = zero(); const rs = rest.map((k) => { add(sum, data.get(k)); return { label: k, v: data.get(k), lvl: 9 }; }); out.push({ label: 'Прочее (нет в старой таблице)', v: sum, lvl: 0, group: true }, ...rs); add(net, sum); }
  out.push(netRow);
  return out;
}
async function viewTable(kind) {
  const rows = await loadMonthly();
  const isBiz = kind === 'biz', isAir = kind === 'air';
  // бизнес: до 2026 — из архива Sunshine и Moon, с 2026 — бизнес-статьи общего журнала
  const bizNew = (r) => { if (r.y < 2026 || r.category.startsWith('бизнес: ')) return false; const k = r.category.toLowerCase().trim(); return k !== 'аренда склад' && (FIXED[k] || [])[0] === 'Бизнес'; };
  const airKey = (k) => AIR_LINE(k) || /^ремонт \d+$/.test(k) || k === 'покупка квартиры air';
  const src = rows.filter((r) => isBiz ? (r.category.startsWith('бизнес: ') ? r.y < 2026 : bizNew(r)) : isAir ? airKey(r.category.toLowerCase().trim()) : !r.category.startsWith('бизнес: '));
  const years = [...new Set(src.map((r) => r.y))].sort((a, b) => b - a);
  S.ty ||= {}; let y = S.ty[kind] || years[0]; if (!years.includes(y)) y = years[0];
  const data = new Map();
  for (const r of src) { if (r.y !== y) continue; let k = (isBiz && r.category.startsWith('бизнес: ') ? r.category.slice(8) : r.category).toLowerCase().trim(); if (!isBiz && k === 'аренда' && y < 2026) k = 'аренда склад'; if (!data.has(k)) data.set(k, new Array(13).fill(0)); const a = data.get(k); a[r.m - 1] += +r.amount; a[12] += +r.amount; }
  const tbl = isAir ? buildTable(T_AIR, data, 13, 'Чистый доход Airbnb') : buildTable(isBiz ? T_BIZ : T_DD, data, 13);
  const cell = (v) => Math.abs(v) < 0.5 ? '' : fmt(Math.round(v));
  $('#view').innerHTML = `<div class="top"><h1>${isBiz ? 'Бизнес по статьям' : isAir ? 'Airbnb по статьям' : 'Движение денег'}</h1><div class="yrow">${years.map((yy) => `<button data-ty="${yy}" class="${yy === y ? 'on' : ''}">${yy}</button>`).join('')}</div></div>
  <div class="card" style="padding:0"><div class="tw old"><table><thead><tr><th>${isBiz ? 'Sunshine и Moon' : isAir ? 'Airbnb' : 'Кудренко'}, ${y}</th>${MON.map((mm) => `<th>${mm}</th>`).join('')}<th>Итого</th></tr></thead><tbody>
  ${tbl.map((r) => `<tr class="${r.group ? 'g' + r.lvl : ''} ${r.net ? 'net' : ''}"><td style="padding-left:${r.group ? 10 + r.lvl * 12 : 40}px${r.agg ? ';font-weight:600' : ''}">${esc(r.label)}</td>${r.v.map((v, i) => `<td class="${v < -0.5 ? 'neg' : ''} ${i === 12 ? 'tot' : ''}">${cell(v)}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div></div>
  <p class="note">${isBiz ? 'До 2025 года — как лист «Движение денег» в файле «SunShine и Moon Финка АРХИВ ДО 2025». С 2026 года — бизнес-статьи из общего журнала (продажи, закуп, зарплаты, аренда и остальное), в той же раскладке.' : isAir ? 'Доходы — аренда по каждой квартире, расходы — уборка и комиссии. «Чистый доход» — доходы минус расходы. Ремонт и покупка квартир показаны ниже отдельно, как вложения: в чистый доход они не входят.' : 'Семейное движение денег: бизнес и Airbnb — каждый одной строкой (подробно — во вкладках «Бизнес по статьям» и «Airbnb по статьям»), расходы семьи — по статьям. Итог совпадает с листом «Движение денег».'}</p>`;
  document.querySelectorAll('[data-ty]').forEach((b) => b.onclick = () => { S.ty[kind] = +b.dataset.ty; viewTable(kind); });
}
async function viewCapTable() {
  const [{ data: CAP, error: e1 }, { data: HIST, error: e2 }] = await Promise.all([sb.from('fin_capital').select('*').eq('hidden', false).order('sort'), sb.from('fin_capital_hist').select('d,total').order('d', { ascending: false })]);
  if (e1 || e2) throw (e1 || e2);
  await applyGold(CAP);
  const tot = CAP.reduce((a, c) => a + +c.value, 0);
  const asc = [...HIST].reverse(); const first = asc[0], last = asc[asc.length - 1];
  const labels = asc.map((h, i) => { const yy = h.d.slice(0, 4); return i === 0 || asc[i - 1].d.slice(0, 4) !== yy ? yy : ''; });
  const chart = lineChart([{ name: 'Капитал', color: '#5b5bd6', dots: asc.length <= 150, w: 2.5, vals: asc.map((h) => ({ x: new Date(h.d).toLocaleDateString('ru-RU'), v: +h.total })) }], { labels });
  const yearAgo = asc.filter((h) => new Date(h.d) <= new Date(new Date(last.d).setFullYear(new Date(last.d).getFullYear() - 1))).pop();
  $('#view').innerHTML = `<div class="top"><h1>Капитал по сверкам</h1></div>
  <div class="card"><h3>Как рос капитал</h3>
    <div class="capk"><div><small>Сейчас</small><b>${fmt(+last.total)} ₸</b></div>${yearAgo ? `<div><small>За год</small><b style="${+last.total - +yearAgo.total < 0 ? 'color:var(--bad)' : ''}">${+last.total - +yearAgo.total > 0 ? '+' : ''}${fmt(+last.total - +yearAgo.total)} ₸</b></div>` : ''}<div><small>С ${new Date(first.d).toLocaleDateString('ru-RU')}</small><b>${+last.total - +first.total > 0 ? '+' : ''}${fmt(+last.total - +first.total)} ₸</b></div></div>
    ${chart}<p class="note" style="margin:6px 0 0">Каждая точка — одна сверка. Наведите на точку, чтобы увидеть дату и сумму.</p></div>
  <div class="grid2"><div class="card" style="padding:0"><div class="tw old"><table><thead><tr><th>Баланс Кудренко</th><th>на ${new Date(HIST[0].d).toLocaleDateString('ru-RU')}</th></tr></thead><tbody>
    ${CAP.map((c, i) => `${i === 0 || CAP[i - 1].grp !== c.grp ? `<tr class="g1"><td>${esc(c.grp)}</td><td>${fmt(CAP.filter((x) => x.grp === c.grp).reduce((a, x) => a + +x.value, 0))}</td></tr>` : ''}<tr><td style="padding-left:40px">${esc(c.item)}</td><td>${fmt(+c.value)}</td></tr>`).join('')}
    <tr class="g0 net"><td>Итого баланс</td><td>${fmt(tot)}</td></tr></tbody></table></div></div>
  <details class="card" style="padding:0"><summary style="padding:12px 14px;cursor:pointer;font-weight:600">Все сверки таблицей</summary><div class="tw old" style="max-height:60vh;overflow-y:auto"><table><thead><tr><th>Дата сверки</th><th>Итого баланс</th><th>Изменение</th></tr></thead><tbody>
    ${HIST.map((h, i) => { const p = HIST[i + 1]; const d = p ? +h.total - +p.total : null; return `<tr><td>${new Date(h.d).toLocaleDateString('ru-RU')}</td><td>${fmt(+h.total)}</td><td class="${d < 0 ? 'neg' : ''}">${d === null ? '' : (d > 0 ? '+' : '') + fmt(d)}</td></tr>`; }).join('')}</tbody></table></div></details></div>
  <p class="note">Как лист «Капитал»: сверху график по всем сверкам с 2020 года, ниже состав на последнюю сверку; список сверок открывается по нажатию.</p>`;
}

/* ---------- Аналитика ---------- */
let d3Ready = null;
function loadD3() { return d3Ready ||= new Promise((ok, no) => { if (window.d3) return ok(); const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js'; s.onload = ok; s.onerror = () => no(new Error('Не загрузилась библиотека графиков')); document.head.appendChild(s); }); }
function bubbles(items, w, h) {
  if (!items.length) return '<div class="muted center" style="padding:30px">Нет данных</div>';
  const root = d3.pack().size([w, h]).padding(6)(d3.hierarchy({ children: items }).sum((d) => d.v));
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" class="bub">${root.leaves().map((l, i) => { const r = l.r, d = l.data, fs = Math.max(9, Math.min(16, r / 4.2));
    return `<g transform="translate(${l.x},${l.y})"><circle r="${r}" fill="${d.c || PAL[i % PAL.length]}"><title>${esc(d.n)}: ${tg(d.v)}</title></circle>${r > 26 ? `<text text-anchor="middle" y="${-fs * 0.2}" font-size="${fs}" fill="#fff">${esc(d.n.length > r / 4 ? d.n.slice(0, Math.max(3, Math.floor(r / 4))) + '…' : d.n)}</text><text text-anchor="middle" y="${fs * 1.1}" font-size="${fs * 1.05}" font-weight="700" fill="#fff">${fmt(Math.round(d.v / 1000))} тыс</text>` : ''}</g>`; }).join('')}</svg>`;
}
async function viewAnalytics() {
  const [rows] = await Promise.all([loadMonthly(), loadD3()]);
  if (!rows.length) { $('#view').innerHTML = '<div class="center muted">Нет операций</div>'; return; }
  const { A, lastY, lastM } = aggregate(rows);
  S.mode ||= 'fam'; const mode = S.mode; const [mName, , sign] = MODES[mode];
  const y = S.year || lastY, m = S.month || lastM;
  const cats = catsFor(A, y, m, mode);
  const colorOf = new Map(); catsFor(A, y, 1, mode); cats.forEach((c, i) => colorOf.set(c.n, PAL[i % PAL.length]));
  // с начала года
  const ytd = new Map(); for (let mm = 1; mm <= m; mm++) for (const c of catsFor(A, y, mm, mode)) ytd.set(c.n, (ytd.get(c.n) || 0) + c.v);
  const ytdPrev = new Map(); for (let mm = 1; mm <= m; mm++) for (const c of catsFor(A, y - 1, mm, mode)) ytdPrev.set(c.n, (ytdPrev.get(c.n) || 0) + c.v);
  const ytdItems = [...ytd].map(([n, v]) => ({ n, v, c: colorOf.get(n) })).sort((a, b) => b.v - a.v);
  ytdItems.forEach((it, i) => { if (!it.c) it.c = PAL[(cats.length + i) % PAL.length]; });
  // кто вырос, кто упал
  const changes = [...new Set([...ytd.keys(), ...ytdPrev.keys()])].map((n) => ({ n, a: ytd.get(n) || 0, b: ytdPrev.get(n) || 0 })).map((r) => ({ ...r, d: r.a - r.b })).filter((r) => Math.abs(r.d) > 1000).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 8);
  const maxD = Math.max(1, ...changes.map((r) => Math.abs(r.d)));
  // 24 месяца: заработали и семья+проекты
  const series = []; { let yy = y, mm = m; for (let i = 0; i < 24; i++) { series.unshift({ y: yy, m: mm }); mm--; if (!mm) { mm = 12; yy--; } } }
  series.forEach((p) => { p.e = totSum(A, p.y, TOTALS[0][1], p.m, p.m); p.s = -totSum(A, p.y, TOTALS[1][1], p.m, p.m); p.o = p.e - p.s; });
  const W = 640, H = 220, pl = 46, pr = 10, pt = 12, pb = 24;
  const vmax = Math.max(1, ...series.flatMap((p) => [p.e, p.s])), vmin = Math.min(0, ...series.map((p) => p.o));
  const X = (i) => pl + i * (W - pl - pr) / (series.length - 1), Y = (v) => pt + (vmax - v) / (vmax - vmin) * (H - pt - pb);
  const path = (k) => series.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(p[k]).toFixed(1)).join('');
  const ticks = d3.scaleLinear().domain([vmin, vmax]).nice().ticks(4);
  const trend = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="trend">
    ${ticks.map((t) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(t)}" y2="${Y(t)}" stroke="#eceef3"/><text x="${pl - 6}" y="${Y(t) + 4}" text-anchor="end">${fmt(t / 1e6, 0)} млн</text>`).join('')}
    <path d="${path('e')} L${X(series.length - 1)},${Y(0)} L${X(0)},${Y(0)}Z" fill="#2e62d9" opacity=".08"/>
    <path d="${path('e')}" fill="none" stroke="#2e62d9" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="${path('s')}" fill="none" stroke="#f0932b" stroke-width="2.5" stroke-linejoin="round"/>
    ${series.map((p, i) => `<g><circle cx="${X(i)}" cy="${Y(p.o)}" r="3.5" fill="${p.o >= 0 ? '#16a085' : '#eb4d4b'}"/><rect x="${X(i) - 12}" y="${pt}" width="24" height="${H - pt - pb}" fill="transparent"><title>${MONF[p.m - 1]} ${p.y}
Заработали: ${tg(p.e)}
Расходы семьи: ${tg(p.s)}
Осталось: ${tg(p.o)}</title></rect>${p.m === 1 || i === 0 ? `<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${MON[p.m - 1]} ${String(p.y).slice(2)}</text>` : ''}</g>`).join('')}
  </svg>`;
  // доля сбережений
  const rate = series.slice(-12); const sr = rate.reduce((a, p) => a + p.o, 0) / Math.max(1, rate.reduce((a, p) => a + p.e, 0));
  const best = [...rate].sort((a, b) => b.o - a.o)[0], worst = [...rate].sort((a, b) => a.o - b.o)[0];
  $('#view').innerHTML = `<div class="top"><h1>Аналитика</h1><div class="seg sm">${Object.entries(MODES).map(([k, [n]]) => `<button data-mode="${k}" class="${k === mode ? 'on' : ''}">${n}</button>`).join('')}</div></div>
  <div class="grid2">
    <div class="card"><h2>${mName}: ${MONF[m - 1]} ${y}</h2><p class="note" style="margin-top:-6px">Чем больше круг, тем больше сумма</p>${bubbles(cats.slice(0, 14).map((c) => ({ ...c, c: colorOf.get(c.n) })), 420, 420)}</div>
    <div class="card"><h2>${mName}: с начала ${y}</h2><p class="note" style="margin-top:-6px">Январь – ${MONF[m - 1]}, всего ${tg([...ytd.values()].reduce((a, v) => a + v, 0))}</p>${bubbles(ytdItems.slice(0, 14), 420, 420)}</div>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="l">Откладываем от заработанного</div><div class="v ${sr < 0 ? 'bad' : ''}">${Math.round(sr * 100)}%</div><div class="n muted">за последние 12 месяцев</div></div>
    <div class="kpi"><div class="l">Лучший месяц</div><div class="v good">${tg(best.o)}</div><div class="n muted">${MONF[best.m - 1]} ${best.y}</div></div>
    <div class="kpi"><div class="l">Самый тяжёлый месяц</div><div class="v ${worst.o < 0 ? 'bad' : ''}">${tg(worst.o)}</div><div class="n muted">${MONF[worst.m - 1]} ${worst.y}</div></div>
  </div>
  <div class="card"><h2>Два года: сколько пришло и сколько ушло</h2>
    <div class="legend"><span><i style="background:#2e62d9"></i>Заработали</span><span><i style="background:#f0932b"></i>Расходы семьи</span><span><i style="background:#16a085;border-radius:50%"></i>Осталось</span></div>${trend}
    <p class="note">Наведите на месяц — покажет суммы.</p></div>
  <div class="card"><h2>Что изменилось к ${y - 1} году</h2><p class="note" style="margin-top:-6px">${mName}, январь – ${MONF[m - 1]}: разница с тем же периодом прошлого года</p>
    <div class="chg">${changes.map((r) => { const up = r.d > 0; const bad = (up && sign < 0) || (!up && sign > 0); return `<div class="chg-r"><span class="chg-n">${esc(r.n)}</span><span class="chg-b"><span class="chg-l">${!up ? `<i style="width:${Math.abs(r.d) / maxD * 100}%;background:${bad ? '#eb4d4b' : '#16a085'}"></i>` : ''}</span><span class="chg-rr">${up ? `<i style="width:${Math.abs(r.d) / maxD * 100}%;background:${bad ? '#eb4d4b' : '#16a085'}"></i>` : ''}</span></span><span class="chg-v">${up ? '+' : '−'}${tg(Math.abs(r.d))}</span></div>`; }).join('') || '<div class="muted">Нет данных за прошлый год</div>'}</div></div>`;
  document.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => { S.mode = b.dataset.mode; viewAnalytics(); });
}

/* ---------- Обзор ---------- */
function aggregate(rows) {
  // sec[y][section][line][m] = сумма
  const A = {}; let last = 0;
  for (const r of rows) {
    const w = where(r.category, r.y); if (!w) continue;
    const [sec, line] = w; const y = r.y, m = r.m, v = +r.amount;
    ((A[y] ||= {})[sec] ||= {})[line] ||= new Array(13).fill(0);
    A[y][sec][line][m] += v;
    const k = y * 12 + m; if (k > last) last = k;
  }
  return { A, lastY: Math.floor((last - 1) / 12), lastM: ((last - 1) % 12) + 1 };
}
const secSum = (A, y, sec, m1, m2) => { const L = (A[y] || {})[sec] || {}; let s = 0; for (const k in L) for (let m = m1; m <= m2; m++) s += L[k][m]; return s; };
const totSum = (A, y, secs, m1, m2) => secs.reduce((a, s) => a + secSum(A, y, s, m1, m2), 0);

const tg = (v) => (v === null || v === undefined || isNaN(v)) ? '' : fmt(Math.round(v)) + ' ₸';
function monthBars(vals, mEnd, sel, opts = {}) {
  // столбики по месяцам: вверх — плюс, вниз — минус; выбранный месяц ярче
  const w = opts.w || 300, h = opts.h || 56, n = mEnd, bw = w / 12;
  const max = Math.max(1, ...vals.slice(1, n + 1).map((v) => Math.abs(v)));
  const hasNeg = vals.slice(1, n + 1).some((v) => v < 0), hasPos = vals.slice(1, n + 1).some((v) => v > 0);
  const zero = hasNeg && hasPos ? h / 2 : hasNeg ? 2 : h - 2; const sc = (hasNeg && hasPos ? h / 2 - 2 : h - 4) / max;
  let r = '';
  for (let m = 1; m <= n; m++) { const v = vals[m] || 0; const bh = Math.max(v ? 1.5 : 0, Math.abs(v) * sc); const y = v >= 0 ? zero - bh : zero;
    r += `<rect x="${(m - 1) * bw + 2}" y="${y}" width="${bw - 4}" height="${bh}" rx="2" fill="${v >= 0 ? 'var(--good)' : 'var(--bad)'}" opacity="${m === sel ? 1 : 0.35}"><title>${MONF[m - 1]}: ${tg(v)}</title></rect>`; }
  if (opts.labels) for (let m = 1; m <= n; m++) r += `<text x="${(m - 0.5) * bw}" y="${h + 12}" text-anchor="middle" font-size="9" fill="#8e8e93">${MON[m - 1]}</text>`;
  return `<svg viewBox="0 0 ${w} ${h + (opts.labels ? 14 : 0)}" width="100%" preserveAspectRatio="none" style="display:block">${r}</svg>`;
}
const PAL = ['#f0932b', '#4a69bd', '#9b59b6', '#e84393', '#16a085', '#e1b382', '#2e86de', '#eb4d4b', '#6ab04c', '#a4b0be'];
const MODES = { fam: ['Расходы семьи', ['Семья'], -1], biz: ['Расходы бизнеса', ['Бизнес', 'Астана'], -1], inc: ['Доходы', ['Бизнес', 'Астана', 'Квартиры', 'Доходы семьи'], 1] };
function arc(cx, cy, r0, r1, a0, a1) {
  const p = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)]; const big = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = p(r1, a0), [x1, y1] = p(r1, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0);
  return `M${x0},${y0}A${r1},${r1} 0 ${big} 1 ${x1},${y1}L${x2},${y2}A${r0},${r0} 0 ${big} 0 ${x3},${y3}Z`;
}
function catsFor(A, y, m, mode, m0 = m) {
  // статьи выбранного режима за месяц: для расходов берём только минусы, для доходов — плюсы
  let [, secs, sign] = MODES[mode]; if (mode === 'biz' && y < 2026) secs = ['БизнесАрхив', 'Астана']; const out = new Map();
  for (const sec of secs) { const L = (A[y] || {})[sec] || {}; for (const ln in L) { let v = 0; for (let k = m0; k <= m; k++) v += (L[ln][k] || 0); v *= sign; if (v > 0) out.set(ln, (out.get(ln) || 0) + v); } }
  return [...out].map(([n, v]) => ({ n, v })).sort((a, b) => b.v - a.v);
}
function period(y, m, lastY, lastM) {
  const isY = S.per === 'y'; const mEnd = isY ? (y === lastY ? lastM : 12) : m; const m0 = isY ? 1 : m;
  const label = isY ? (mEnd === 12 ? `${y} год` : `${y}: январь – ${MONF[mEnd - 1]}`) : `${MONF[m - 1]} ${y}`;
  const short = isY ? `за ${y}` : `за ${MONF[m - 1]}`;
  return { isY, m0, mEnd, label, short };
}
function yearMonthPicker(A, y, m, lastY, lastM, years, hist, inner) {
  const maxH = Math.max(1, ...hist.map((h) => Math.abs(h.v)));
  const bars = hist.map((h) => `<button class="mb ${S.per !== 'y' && h.m === m ? 'on' : ''}" data-ym="${h.y}-${h.m}" title="${MONF[h.m - 1]} ${h.y}: ${tg(h.v)}"><span class="mb-b"><i style="height:${Math.max(3, Math.abs(h.v) / maxH * 100)}%;${h.v < 0 ? 'background:#f3a5a5' : ''}"></i></span><span class="mb-l">${MON[h.m - 1]}</span></button>`).join('');
  return `<div class="card picker"><div class="yrs">${years.map((yy) => `<button data-y="${yy}" class="${yy === y ? 'on' : ''}">${yy}</button>`).join('')}</div><div class="pk-main">
    <div class="mnav"><button id="mp">←</button><b>${S.per === 'y' ? cap(period(y, m, lastY, lastM).label) : MONF[m - 1][0].toUpperCase() + MONF[m - 1].slice(1) + ' ' + y}</b><button id="mn" ${y === lastY && m === lastM && S.per !== 'y' ? 'disabled' : ''}>→</button></div>
    ${inner}<div class="mbars">${bars}</div><p class="note" style="text-align:center;margin:6px 0 0">${S.per === 'y' ? 'Показан весь год. Нажмите на месяц внизу, чтобы смотреть один месяц.' : 'Нажмите на год слева, чтобы смотреть весь год.'}</p></div></div>`;
}
function bindPicker(y, m, lastY, lastM, redraw) {
  document.querySelectorAll('[data-y]').forEach((b) => b.onclick = () => { const yy = +b.dataset.y; S.year = yy; S.per = 'y'; S.month = yy === lastY ? Math.min(m, lastM) : m; redraw(); });
  document.querySelectorAll('[data-ym]').forEach((b) => b.onclick = () => { const [yy, mm] = b.dataset.ym.split('-').map(Number); S.year = yy; S.month = mm; S.per = 'm'; redraw(); });
  $('#mp').onclick = () => { S.per = 'm'; m--; if (!m) { m = 12; y--; } S.year = y; S.month = m; redraw(); };
  $('#mn').onclick = () => { S.per = 'm'; m++; if (m > 12) { m = 1; y++; } S.year = y; S.month = m; redraw(); };
}
function donutSvg(items, total) {
  let a0 = 0; const gap = items.length > 1 ? 0.025 : 0;
  if (!(total > 0)) return '<svg viewBox="0 0 240 240"><circle cx="120" cy="120" r="93" fill="none" stroke="#e5e5ea" stroke-width="38"/></svg>';
  return `<svg viewBox="0 0 240 240">${items.map((c, i) => { const a1 = a0 + c.v / total * Math.PI * 2; const d = arc(120, 120, 74, 112, a0 + gap / 2, Math.max(a0 + gap / 2 + 0.001, a1 - gap / 2)); const mid = (a0 + a1) / 2; a0 = a1; const pc = c.v / total * 100;
    return `<path d="${d}" fill="${c.c || PAL[i % PAL.length]}"><title>${esc(c.n)}: ${tg(c.v)}</title></path>${pc >= 6 ? `<text x="${120 + 93 * Math.sin(mid)}" y="${120 - 93 * Math.cos(mid) + 4}" text-anchor="middle" font-size="11" font-weight="600" fill="#fff">${Math.round(pc)}%</text>` : ''}`; }).join('')}</svg>`;
}

/* операции по строке обзора: нажали на «Дом» — видим, из чего он состоит */
async function showLineTx(line, secs, y, m0, m1, lines = null) {
  const cats = await loadCats(); const YS = Array.isArray(y) ? y : [y]; const y0 = Math.min(...YS), y1 = Math.max(...YS);
  const list = cats.filter((c) => YS.some((yy) => { const w = where(c, yy); return w && secs.includes(w[0]) && (lines ? lines.includes(w[1]) : w[1] === line); }));
  const from = `${y0}-${String(m0).padStart(2, '0')}-01`, to = new Date(Date.UTC(y1, m1, 0)).toISOString().slice(0, 10);
  const box = document.createElement('div'); box.className = 'modal'; document.body.appendChild(box);
  box.onclick = (e) => { if (e.target === box) box.remove(); };
  box.innerHTML = `<div class="sheet" style="max-width:640px"><div class="sheet-h"><b>${esc(line)}</b><button class="x" data-x>✕</button></div><p class="muted">Загружаю…</p></div>`;
  box.querySelector('[data-x]').onclick = () => box.remove();
  const { data, error } = list.length ? await sb.from('fin_tx').select('d,amount,category,note,account').eq('excluded', false).in('category', list).gte('d', from).lte('d', to).order('d', { ascending: false }).order('id', { ascending: false }).limit(YS.length > 1 ? 5000 : 1000) : { data: [], error: null };
  if (error) { box.remove(); return toast(errText(error)); }
  if (YS.length > 1) { const keep = data.filter((r) => YS.includes(+r.d.slice(0, 4))); data.length = 0; data.push(...keep); }
  const sum = data.reduce((a, r) => a + +r.amount, 0);
  const per = YS.length > 1 ? `${YS.length === y1 - y0 + 1 ? y0 + '–' + y1 : YS.join(', ')}` : m0 === m1 ? `${MONF[m0 - 1]} ${y}` : `${MONF[m0 - 1]} – ${MONF[m1 - 1]} ${y}`;
  const big = [...data].sort((a, b) => a.amount - b.amount);
  box.querySelector('.sheet').innerHTML = `<div class="sheet-h"><b>${esc(line)} · ${per}</b><button class="x" data-x>✕</button></div>
    <div class="jf-s" style="margin-bottom:8px"><span>Операций: <b>${data.length}</b></span><span>Итого: <b>${fmt(sum)} ₸</b></span>${list.length > 1 ? `<span>Категории: ${list.map((c) => esc(c.replace(/^бизнес: /, ''))).join(', ')}</span>` : ''}</div>
    <div class="seg sm" style="margin-bottom:8px;max-width:none"><button data-so="d" class="on">По дате</button><button data-so="a">Самые крупные</button></div>
    <div class="jl" id="ltx"></div>
    ${data.length && data[0].note === '' && data.every((r) => !r.note) ? '<p class="note">У этих записей нет описаний — они внесены в журнал одной суммой.</p>' : ''}
    <button class="btn sec" id="toops" style="width:100%;margin-top:10px">Открыть в журнале</button>`;
  const draw = (arr) => { box.querySelector('#ltx').innerHTML = arr.map((r) => `<div class="jr" style="grid-template-columns:44px 1fr auto"><span class="jd">${r.d.slice(8, 10)}.${r.d.slice(5, 7)}</span><span class="jn" style="white-space:normal">${esc(r.note || '—')}${list.length > 1 ? ` <i>· ${esc(r.category.replace(/^бизнес: /, ''))}</i>` : ''}${r.account && r.account !== 'journal' ? ` <i>· ${esc(r.account)}</i>` : ''}</span><b class="ja ${r.amount < 0 ? 'bad' : 'good'}">${r.amount > 0 ? '+' : ''}${fmt(r.amount)}</b></div>`).join('') || '<p class="muted" style="padding:10px">Нет операций</p>'; };
  draw(data);
  box.querySelectorAll('[data-so]').forEach((b) => b.onclick = () => { box.querySelectorAll('[data-so]').forEach((x) => x.classList.toggle('on', x === b)); draw(b.dataset.so === 'a' ? big : data); });
  box.querySelector('[data-x]').onclick = () => box.remove();
  box.querySelector('#toops').onclick = () => { S.ops = { from, to, cat: list.length === 1 ? list[0] : '', arch: list.some((c) => c.startsWith('бизнес: ')) }; box.remove(); S.tab = 'ops'; render(); };
}

function catRows(items, total, avg, sign) {
  return items.map((c, i) => { const av = avg.get(c.n) || 0; const share = total ? c.v / total : 0; const r = 15, L = 2 * Math.PI * r; const diff = av ? Math.round((c.v / av - 1) * 100) : null;
    return `<div class="ct ${c.n !== 'Остальное' ? 'clk' : ''}" ${c.n !== 'Остальное' ? `data-line="${esc(c.n)}"` : ''}><svg width="38" height="38" viewBox="0 0 38 38"><circle cx="19" cy="19" r="${r}" fill="none" stroke="#eee" stroke-width="4"/><circle cx="19" cy="19" r="${r}" fill="none" stroke="${c.c || PAL[i % PAL.length]}" stroke-width="4" stroke-dasharray="${share * L} ${L}" transform="rotate(-90 19 19)" stroke-linecap="round"/><text x="19" y="23" text-anchor="middle" font-size="10" font-weight="600" fill="#1c1c1e">${Math.round(share * 100)}</text></svg>
      <div class="ct-m"><div class="ct-n">${esc(c.n)}</div><div class="ct-s muted">${av ? `в среднем ${tg(av)}` : ''}${diff !== null && Math.abs(diff) >= 5 ? ` · <span class="${(diff > 0) === (sign < 0) ? 'bad' : 'good'}">${diff > 0 ? '+' : '−'}${Math.abs(diff)}%</span>` : ''}</div></div>
      <div class="ct-v">${tg(c.v)}${c.n !== 'Остальное' ? ' <span class="muted">›</span>' : ''}</div></div>`; }).join('');
}
function avg6(A, y, m, mode) { const avg = new Map(); let yy = y, mm = m; for (let i = 0; i < 6; i++) { mm--; if (!mm) { mm = 12; yy--; } for (const c of catsFor(A, yy, mm, mode)) avg.set(c.n, (avg.get(c.n) || 0) + c.v / 6); } return avg; }
function lineChart(series, opts) {
  // series: [{name,color,vals:[{x label, v}]}] — одна ось
  const W = 640, H = 210, pl = 54, pr = 12, pt = 12, pb = 24; const n = Math.max(...series.map((s) => s.vals.length));
  const all = series.flatMap((s) => s.vals.map((p) => p.v)).filter((v) => v !== null);
  let lo = Math.min(0, ...all), hi = Math.max(1, ...all); const pad = (hi - lo) * 0.08; hi += pad; if (lo < 0) lo -= pad;
  const X = (i) => pl + i * (W - pl - pr) / Math.max(1, (opts.slots || n) - 1), Y = (v) => pt + (hi - v) / (hi - lo) * (H - pt - pb);
  const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / 4))); const st = [1, 2, 5, 10].map((k) => k * step).find((k) => (hi - lo) / k <= 5);
  const ticks = []; for (let t = Math.ceil(lo / st) * st; t <= hi; t += st) ticks.push(t);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" class="trend">${ticks.map((t) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(t)}" y2="${Y(t)}" stroke="${t === 0 ? '#c9cad6' : '#eceef3'}"/><text x="${pl - 6}" y="${Y(t) + 4}" text-anchor="end">${opts.pct ? Math.round(t) + '%' : fmt(t / 1e6, Math.abs(st) < 1e6 ? 1 : 0) + ' млн'}</text>`).join('')}
    ${series.map((s) => { const pts = s.vals.map((p, i) => p.v === null ? null : [X(i), Y(p.v)]).filter(Boolean); return `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('')}" fill="none" stroke="${s.color}" stroke-width="${s.w || 2.5}" ${s.dash ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round"/>${s.dots === false ? '' : pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="${s.color}"><title>${s.name}, ${s.vals[i].x}: ${opts.pct ? Math.round(s.vals[i].v) + '%' : tg(s.vals[i].v)}</title></circle>`).join('')}`; }).join('')}
    ${(opts.labels || []).map((l, i) => `<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${l}</text>`).join('')}</svg>`;
}

async function viewHome() {
  const rows = await loadMonthly(); await loadBalances().catch(() => {});
  if (!rows.length) { $('#view').innerHTML = `<div class="top"><h1>Обзор</h1></div><div class="card center">Пока нет операций.<br><br><button class="btn" id="goimp">Загрузить финку или выписку</button></div>`; $('#goimp').onclick = () => { S.tab = 'import'; render(); }; return; }
  const { A, lastY, lastM } = aggregate(rows);
  const y = S.year || lastY, m = S.month || lastM;
  const years = Object.keys(A).map(Number).sort((a, b) => b - a);
  if (S.tab === 'biz') { homeBusiness(A, y, m, lastY, lastM, years, `<div class="top"><h1>Бизнес</h1></div>`); bindPicker(y, m, lastY, lastM, viewHome); }
  else { const fy = years.filter((yy) => totSum(A, yy, TOTALS[0][1], 1, 12) || totSum(A, yy, TOTALS[1][1], 1, 12)); homeMain(A, fy.includes(y) ? y : fy[0], m, lastY, lastM, fy); }
}


/* ---------- Главное: три ответа — заработали, потратили, капитал ---------- */
function homeMain(A, y, m, lastY, lastM, years) {
  if (S.per === 'multi') return homeMulti(A, lastY, lastM, years);
  S.per ||= 'm'; const P = period(y, m, lastY, lastM), ME = P.mEnd, m0 = P.m0;
  const E = (yy) => totSum(A, yy, TOTALS[0][1], m0, ME), X = (yy) => -totSum(A, yy, TOTALS[1][1], m0, ME);
  const inc = E(y), exp = X(y), net = inc - exp, incP = E(y - 1), expP = X(y - 1), netP = incP - expP;
  const cmp = (a, b, goodUp) => { if (!b) return '<span class="muted">прошлого года нет</span>'; const d = a - b; const good = goodUp ? d >= 0 : d <= 0; return `<span class="${good ? 'good' : 'bad'}">${d >= 0 ? '▲' : '▼'} ${tg(Math.abs(d))}</span> <span class="muted">${P.isY ? `к ${y - 1} году` : `к тому же месяцу ${y - 1}`}</span>`; };
  S.mainOpen ||= 'exp'; const open = S.mainOpen;
  const maxMonth = y === lastY ? lastM : 12;
  const picker = `<div class="card per"><div class="per-r"><button data-pall>Все годы</button>${years.map((yy) => `<button data-py="${yy}" class="${yy === y ? 'on' : ''}">${yy}</button>`).join('')}</div>
    <div class="per-r"><button data-pm="0" class="${P.isY ? 'on' : ''}">Весь год</button>${MON.map((mm, i) => `<button data-pm="${i + 1}" class="${!P.isY && m === i + 1 ? 'on' : ''}" ${i + 1 > maxMonth ? 'disabled' : ''}>${mm}</button>`).join('')}</div></div>`;
  const big = (k, title, v, c, sub) => `<button class="bk ${open === k ? 'on' : ''}" data-mo="${k}"><span class="bk-t">${title}</span><span class="bk-v ${k === 'net' ? (v >= 0 ? 'good' : 'bad') : ''}" data-v="${Math.round(v)}" data-plus="${k === 'net' ? 1 : 0}">${k === 'net' && v > 0 ? '+' : ''}${tg(v)}</span><span class="bk-c">${c}</span>${sub ? `<span class="bk-s">${sub}</span>` : ''}<span class="bk-more">${open === k ? 'скрыть ▲' : 'подробнее ▼'}</span></button>`;
  let detail = '';
  if (open === 'inc') {
    const parts = INC.map(([n, secs], i) => ({ n, secs, v: totSum(A, y, secs, m0, ME), p: totSum(A, y - 1, secs, m0, ME), c: PAL[i] })); const mx = Math.max(1, ...parts.map((x) => Math.abs(x.v)));
    detail = `<div class="card"><h2>Откуда пришло ${P.short}</h2>${parts.map((x) => `<div class="inc-r clk" data-isec="${esc(x.secs.join('|'))}" data-iname="${esc(x.n)}"><div class="inc-h"><span><i style="background:${x.c}"></i>${x.n}</span><b>${tg(x.v)} <span class="muted">›</span></b></div><div class="inc-b"><i style="width:${Math.max(0, x.v) / mx * 100}%;background:${x.c}"></i></div><div class="muted" style="font-size:12px">в ${y - 1}: ${tg(x.p)}</div></div>`).join('')}
      <p class="note">Бизнес здесь — сколько денег осталось от магазинов (выручка минус оплаты). Подробно — во вкладке «Бизнес».</p></div>`;
  } else if (open === 'exp') {
    const cats = catsFor(A, y, ME, 'fam', m0); const total = cats.reduce((a, c) => a + c.v, 0);
    const top = cats.slice(0, 10); const rest = cats.slice(10).reduce((a, c) => a + c.v, 0); if (rest > 0) top.push({ n: 'Остальное', v: rest });
    const cmpMap = new Map(catsFor(A, y - 1, ME, 'fam', m0).map((c) => [c.n, c.v]));
    detail = `<div class="grid2"><div class="card center"><div class="donut">${donutSvg(top, total)}<div class="donut-c"><div class="muted" style="font-size:12px">на семью ${P.short}</div><div class="donut-v">${tg(total)}</div></div></div></div>
      <div class="card"><h2>На что ушло ${P.short}</h2><p class="note" style="margin-top:-6px">Нажмите на статью — покажу операции. Серым — сколько было за тот же период ${y - 1} года.</p>${catRowsCmp(top, total, cmpMap)}</div></div>`;
  } else {
    const cum = (yy) => { let c = 0; const out = []; for (let mm = 1; mm <= 12; mm++) { if (yy === lastY && mm > lastM) { out.push({ x: MON[mm - 1], v: null }); continue; } c += totSum(A, yy, TOTALS[0][1], mm, mm) + totSum(A, yy, TOTALS[1][1], mm, mm); out.push({ x: MON[mm - 1], v: c }); } return out; };
    const B = S.balances; const money = B ? B.filter((r) => r.kind !== 'ip' && !/не в остатках/i.test(r.grp)).reduce((a, r) => a + +r.value, 0) : null;
    detail = `<div class="card"><h2>Как растёт капитал в ${y} году</h2><p class="note" style="margin-top:-6px">Сколько отложили нарастающим итогом с января: заработали минус потратили на семью. Серым — ${y - 1}.</p>
      ${lineChart([{ name: String(y - 1), color: '#c3c5d4', vals: cum(y - 1), w: 2, dots: false }, { name: String(y), color: '#6c5ce7', vals: cum(y) }], { labels: MON, slots: 12 })}
      ${money !== null ? `<p style="margin:8px 0 0">Сейчас на всех счетах и в наличных: <b>${tg(money)}</b>. Всё имущество — во вкладке «Капитал».</p>` : ''}</div>`;
  }
  $('#view').innerHTML = `<div class="top"><h1>Главное</h1></div>${picker}
  ${moodCard(A, y, m, P, inc, net, netP, lastY, lastM)}
  ${riverCard(A, [[y, m0, ME]], P.short)}
  <div class="bks">${big('inc', 'Заработали ' + P.short, inc, cmp(inc, incP, true))}${big('exp', 'Потратили на семью ' + P.short, exp, cmp(exp, expP, false))}${big('net', 'Капитал вырос ' + P.short, net, cmp(net, netP, true), inc > 0 && net > 0 ? `откладываем ${Math.round(net / inc * 100)}% от заработанного` : net < 0 ? 'потратили больше, чем заработали' : '')}</div>
  ${detail}
  ${freedomCard(A, y, m0, ME, inc, exp, net, P)}`;
  const ck = [y, m, S.per].join(); if (S.cuKey !== ck) { S.cuKey = ck; countUp('.bk-v[data-v]'); }
  document.querySelector('[data-pall]').onclick = () => { S.per = 'multi'; S.yset = [...years]; viewHome(); };
  document.querySelectorAll('[data-py]').forEach((b) => b.onclick = () => { const yy = +b.dataset.py; S.year = yy; S.per = 'y'; if (yy === lastY) S.month = Math.min(m, lastM); viewHome(); });
  document.querySelectorAll('[data-pm]').forEach((b) => b.onclick = () => { const mm = +b.dataset.pm; if (!mm) S.per = 'y'; else { S.per = 'm'; S.month = mm; S.year = y; } viewHome(); });
  document.querySelectorAll('[data-mo]').forEach((b) => b.onclick = () => { S.mainOpen = S.mainOpen === b.dataset.mo ? 'none' : b.dataset.mo; viewHome(); });
  document.querySelectorAll('[data-line]').forEach((b) => b.onclick = () => showLineTx(b.dataset.line, ['Семья'], y, m0, ME));
  document.querySelectorAll('[data-isec]').forEach((b) => b.onclick = () => { const secs = b.dataset.isec.split('|'); const lines = secs.flatMap((sc) => Object.keys((A[y] || {})[sc] || {})); showLineTx(b.dataset.iname, secs, y, m0, ME, lines); });
}

/* Главное за несколько лет: «Все годы», нажатие на год добавляет или убирает его */
function homeMulti(A, lastY, lastM, years) {
  S.yset = (S.yset || years).filter((y) => years.includes(y)); if (!S.yset.length) S.yset = [...years];
  const YS = [...S.yset].sort((a, b) => a - b), all = YS.length === years.length;
  const E = (yy) => totSum(A, yy, TOTALS[0][1], 1, 12), X = (yy) => -totSum(A, yy, TOTALS[1][1], 1, 12);
  const inc = YS.reduce((a, y) => a + E(y), 0), exp = YS.reduce((a, y) => a + X(y), 0), net = inc - exp;
  const lbl = all ? `за все годы (${YS[0]}–${YS[YS.length - 1]})` : `за ${YS.join(', ')}`;
  const avg = (v) => `<span class="muted">в среднем ${tg(v / YS.length)} в год</span>`;
  S.mainOpen ||= 'exp'; const open = S.mainOpen;
  const big = (k, title, v, c) => `<button class="bk ${open === k ? 'on' : ''}" data-mo="${k}"><span class="bk-t">${title}</span><span class="bk-v ${k === 'net' ? (v >= 0 ? 'good' : 'bad') : ''}" data-v="${Math.round(v)}" data-plus="${k === 'net' ? 1 : 0}">${k === 'net' && v > 0 ? '+' : ''}${tg(v)}</span><span class="bk-c">${c}</span><span class="bk-more">${open === k ? 'скрыть ▲' : 'подробнее ▼'}</span></button>`;
  let detail = '';
  const perYear = (f, color, name) => lineChart([{ name, color, vals: YS.map((y) => ({ x: String(y), v: f(y) })) }], { labels: YS });
  if (open === 'inc') {
    const parts = INC.map(([n, secs], i) => ({ n, secs, v: YS.reduce((a, y) => a + totSum(A, y, secs, 1, 12), 0), c: PAL[i] })); const mx = Math.max(1, ...parts.map((x) => Math.abs(x.v)));
    detail = `<div class="grid2"><div class="card"><h2>Откуда пришло ${lbl}</h2>${parts.map((x) => `<div class="inc-r clk" data-isec="${esc(x.secs.join('|'))}" data-iname="${esc(x.n)}"><div class="inc-h"><span><i style="background:${x.c}"></i>${x.n}</span><b>${tg(x.v)} <span class="muted">›</span></b></div><div class="inc-b"><i style="width:${Math.max(0, x.v) / mx * 100}%;background:${x.c}"></i></div></div>`).join('')}</div>
      <div class="card"><h2>Заработали по годам</h2>${perYear(E, '#16a085', 'Заработали')}</div></div>`;
  } else if (open === 'exp') {
    const m = new Map(); for (const y of YS) for (const c of catsFor(A, y, 12, 'fam', 1)) m.set(c.n, (m.get(c.n) || 0) + c.v);
    const cats = [...m].map(([n, v]) => ({ n, v })).sort((a, b) => b.v - a.v); const total = cats.reduce((a, c) => a + c.v, 0);
    const top = cats.slice(0, 10); const rest = cats.slice(10).reduce((a, c) => a + c.v, 0); if (rest > 0) top.push({ n: 'Остальное', v: rest });
    detail = `<div class="grid2"><div class="card"><h2>Потратили на семью по годам</h2>${perYear(X, '#eb4d4b', 'Потратили')}</div>
      <div class="card"><h2>На что ушло ${lbl}</h2><p class="note" style="margin-top:-6px">Нажмите на статью — покажу операции.</p>${catRowsCmp(top, total, new Map())}</div></div>`;
  } else {
    detail = `<div class="card"><h2>Насколько вырос капитал за каждый год</h2><p class="note" style="margin-top:-6px">Заработали минус потратили на семью.</p>${perYear((y) => E(y) - X(y), '#6c5ce7', 'Капитал вырос')}</div>`;
  }
  $('#view').innerHTML = `<div class="top"><h1>Главное</h1></div>
  <div class="card per"><div class="per-r"><button data-pall class="${all ? 'on' : ''}">Все годы</button>${years.map((yy) => `<button data-pt="${yy}" class="${YS.includes(yy) ? 'on' : ''}">${yy}</button>`).join('')}</div>
    <div class="per-r" style="align-items:center"><button data-pone>← Один год</button><span class="muted" style="font-size:12.5px">Нажимайте на годы, чтобы добавить или убрать их</span></div></div>
  ${riverCard(A, YS.map((yy) => [yy, 1, 12]), lbl)}
  <div class="bks">${big('inc', 'Заработали ' + lbl, inc, avg(inc))}${big('exp', 'Потратили на семью ' + lbl, exp, avg(exp))}${big('net', 'Капитал вырос ' + lbl, net, avg(net))}</div>
  ${detail}`;
  $('[data-pall]').onclick = () => { S.yset = [...years]; viewHome(); };
  $('[data-pone]').onclick = () => { S.per = 'y'; S.year = YS[YS.length - 1]; viewHome(); };
  document.querySelectorAll('[data-pt]').forEach((b) => b.onclick = () => { const yy = +b.dataset.pt; const set = new Set(all ? [] : S.yset); if (set.has(yy)) set.delete(yy); else set.add(yy); S.yset = set.size ? [...set] : [...years]; viewHome(); });
  document.querySelectorAll('[data-mo]').forEach((b) => b.onclick = () => { S.mainOpen = S.mainOpen === b.dataset.mo ? 'none' : b.dataset.mo; viewHome(); });
  document.querySelectorAll('[data-line]').forEach((b) => b.onclick = () => showLineTx(b.dataset.line, ['Семья'], YS, 1, 12));
  document.querySelectorAll('[data-isec]').forEach((b) => b.onclick = () => { const secs = b.dataset.isec.split('|'); const lines = [...new Set(YS.flatMap((y) => secs.flatMap((sc) => Object.keys((A[y] || {})[sc] || {}))))]; showLineTx(b.dataset.iname, secs, YS, 1, 12, lines); });
}

function catRowsCmp(items, total, prev) {
  return items.map((c, i) => { const share = total ? c.v / total : 0; const pv = prev.get(c.n); const d = pv ? Math.round((c.v / pv - 1) * 100) : null; const clk = c.n !== 'Остальное';
    return `<div class="inc-r ${clk ? 'clk' : ''}" ${clk ? `data-line="${esc(c.n)}"` : ''}><div class="inc-h"><span><i style="background:${PAL[i % PAL.length]}"></i>${emo(c.n)}${esc(c.n)}</span><b>${tg(c.v)}${clk ? ' <span class="muted">›</span>' : ''}</b></div><div class="inc-b"><i style="width:${share * 100}%;background:${PAL[i % PAL.length]}"></i></div><div class="muted" style="font-size:12px">${Math.round(share * 100)}% расходов${pv ? ` · было ${tg(pv)}${d !== null && Math.abs(d) >= 5 ? ` · <span class="${d > 0 ? 'bad' : 'good'}">${d > 0 ? '+' : '−'}${Math.abs(d)}%</span>` : ''}` : ''}</div></div>`; }).join('');
}





/* ---------- эмоции: настроение периода, серии, конфетти, награды ---------- */
const monthNet = (A, y, m) => totSum(A, y, TOTALS[0][1], m, m) + totSum(A, y, TOTALS[1][1], m, m);
const monthInc = (A, y, m) => totSum(A, y, TOTALS[0][1], m, m);
function allMonths(A, lastY, lastM) { const out = []; for (const y of Object.keys(A).map(Number).sort((a, b) => a - b)) for (let m = 1; m <= 12; m++) { if (y === lastY && m > lastM) break; const inc = monthInc(A, y, m), net = monthNet(A, y, m); if (inc || net) out.push({ y, m, inc, net }); } return out; }
function moodCard(A, y, m, P, inc, net, netP, lastY, lastM) {
  const word = P.isY ? 'год' : 'месяц'; let face, title, text;
  const all = allMonths(A, lastY, lastM);
  if (net < 0) { face = '😬'; title = `Трудный ${word}`; text = `Потратили больше, чем заработали, на ${tg(-net)}. Бывает — посмотрите в «Реке денег», что забрало больше всего.`; }
  else if (netP > 0 && net >= netP * 1.15) { face = '🤩'; title = `Отличный ${word}!`; text = `Отложили ${tg(net)} — это больше, чем за тот же период год назад.`; }
  else if (netP > 0 && net < netP * 0.7) { face = '🙂'; title = `Нормальный ${word}`; text = `В плюсе на ${tg(net)}, но год назад было больше.`; }
  else { face = '😊'; title = `Хороший ${word}`; text = `В плюсе на ${tg(net)}.`; }
  const tags = [];
  if (!P.isY) {
    const best = all.reduce((a, x) => x.inc > a.inc ? x : a, { inc: -1 }); if (best.y === y && best.m === m) { face = '🏆'; tags.push('🏆 самый доходный месяц за всё время'); }
    const i = all.findIndex((x) => x.y === y && x.m === m); let st = 0; for (let k = i; k >= 0 && all[k].net > 0; k--) st++; if (st >= 3) tags.push(`🔥 ${st} ${st % 10 === 1 && st !== 11 ? 'месяц' : st % 10 >= 2 && st % 10 <= 4 && (st < 12 || st > 14) ? 'месяца' : 'месяцев'} подряд в плюсе`);
  } else { const ys = Object.keys(A).map(Number); const bestY = ys.reduce((a, yy) => { const v = totSum(A, yy, TOTALS[0][1], 1, 12) + totSum(A, yy, TOTALS[1][1], 1, 12); return v > a.v ? { y: yy, v } : a; }, { v: -Infinity }); if (bestY.y === y) tags.push('🏆 год, когда отложили больше всего'); }
  return `<div class="mood ${net < 0 ? 'low' : ''}"><div class="mood-f">${face}</div><div><b>${title}</b><p>${text}</p>${tags.length ? `<div class="mood-t">${tags.map((t) => `<span>${t}</span>`).join('')}</div>` : ''}</div></div>`;
}
function confetti() {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div'); box.className = 'confetti'; const C = ['#6c5ce7', '#16a085', '#e9b824', '#eb4d4b', '#2e86de', '#e84393'];
  for (let i = 0; i < 70; i++) { const p = document.createElement('i'); p.style.cssText = `left:${Math.random() * 100}%;background:${C[i % C.length]};animation-delay:${Math.random() * 0.6}s;animation-duration:${1.8 + Math.random() * 1.4}s;transform:rotate(${Math.random() * 360}deg);width:${6 + Math.random() * 6}px;height:${8 + Math.random() * 8}px`; box.appendChild(p); }
  document.body.appendChild(box); setTimeout(() => box.remove(), 3800);
}
function countUp(sel) {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll(sel).forEach((el) => { const v = +el.dataset.v; if (!v) return; const plus = el.dataset.plus === '1' && v > 0 ? '+' : ''; const t0 = performance.now(), D = 650;
    const step = (t) => { const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3); el.textContent = plus + tg(v * e); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); });
}
async function viewAwards() {
  const [rows, { data: H, error }] = await Promise.all([loadMonthly(), sb.from('fin_capital_hist').select('d,total').order('d')]); if (error) throw error;
  const { A, lastY, lastM } = aggregate(rows); const all = allMonths(A, lastY, lastM); const now = H.length ? +H[H.length - 1].total : 0;
  const fd = (d) => new Date(d).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }); const mn = (x) => `${MONF[x.m - 1]} ${x.y}`;
  const aw = [];
  for (const [v, e, n] of [[100e6, '🥉', 'Первые 100 миллионов'], [500e6, '🥈', 'Полмиллиарда'], [1e9, '🥇', 'Первый миллиард'], [1.5e9, '💎', 'Полтора миллиарда'], [2e9, '👑', 'Два миллиарда']]) { const h = H.find((x) => +x.total >= v); aw.push({ e, n, t: h ? fd(h.d) : `осталось ${short(v - now)}`, ok: !!h, pr: h ? 1 : now / v }); }
  let best = 0, cur = 0, end = null; all.forEach((x) => { cur = x.net > 0 ? cur + 1 : 0; if (cur > best) { best = cur; end = x; } }); let live = 0; for (let k = all.length - 1; k >= 0 && all[k].net > 0; k--) live++;
  aw.push({ e: '🔥', n: `${best} месяцев подряд в плюсе`, t: end ? `рекордная серия, до ${mn(end)}` : '', ok: best >= 6 });
  aw.push({ e: '⚡', n: `Сейчас серия: ${live}`, t: live ? 'месяцев подряд капитал растёт' : 'последний месяц был в минусе — начнём заново', ok: live >= 3 });
  const bi = all.reduce((a, x) => x.inc > a.inc ? x : a, { inc: -1 }); if (bi.y) aw.push({ e: '🏆', n: 'Самый доходный месяц', t: `${mn(bi)} — ${short(bi.inc)}`, ok: true });
  const bn = all.reduce((a, x) => x.net > a.net ? x : a, { net: -Infinity }); if (bn.y) aw.push({ e: '🐷', n: 'Больше всего отложили', t: `${mn(bn)} — ${short(bn.net)}`, ok: true });
  let br = { v: 0 }; for (const y in A) for (const sec of ['Бизнес', 'БизнесАрхив']) { const arr = ((A[y][sec] || {})['Выручка']) || []; for (let m = 1; m <= 12; m++) if ((arr[m] || 0) > br.v) br = { v: arr[m], y: +y, m }; }
  if (br.y) aw.push({ e: '💍', n: 'Рекорд выручки магазинов', t: `${mn(br)} — ${short(br.v)}`, ok: true });
  let bf = { v: 0 }; for (const y in A) for (let m = 1; m <= 12; m++) { const v = secSum(A, +y, 'Квартиры', m, m); if (v > bf.v) bf = { v, y: +y, m }; } if (bf.y) aw.push({ e: '🔑', n: 'Лучший месяц квартир', t: `${mn(bf)} — ${short(bf.v)}`, ok: true });
  const last12 = all.slice(-12); const fam = (x) => -totSum(A, x.y, TOTALS[1][1], x.m, x.m); if (last12.length) { const eco = last12.reduce((a, x) => fam(x) < fam(a) ? x : a); aw.push({ e: '🧘', n: 'Самый экономный месяц года', t: `${mn(eco)} — на семью ${short(fam(eco))}`, ok: true }); }
  const yrs = Object.keys(A).map(Number); const free = yrs.filter((y) => { const ex = -totSum(A, y, TOTALS[1][1], 1, 12); const pas = Math.max(0, secSum(A, y, 'Квартиры', 1, 12)) + rows.filter((r) => r.y === y && r.category.toLowerCase().trim() === 'бонусы').reduce((a, r) => a + +r.amount, 0); return ex > 0 && pas >= ex; });
  aw.push({ e: '🕊', n: 'Деньги работают сами', t: free.length ? `в ${free.join(', ')} квартиры и проценты покрыли все расходы семьи` : 'когда квартиры и проценты покроют все расходы семьи за год', ok: free.length > 0 });
  const got = aw.filter((a) => a.ok).length;
  $('#view').innerHTML = `<div class="top"><h1>Награды</h1><span class="muted">получено ${got} из ${aw.length}</span></div>
  <div class="awards">${aw.map((a) => `<div class="aw ${a.ok ? 'ok' : ''}"><div class="aw-e">${a.e}</div><b>${a.n}</b><span>${a.t}</span>${!a.ok && a.pr ? `<div class="aw-p"><i style="width:${Math.round(a.pr * 100)}%"></i></div>` : ''}</div>`).join('')}</div>
  <p class="note">Награды считаются сами по журналу и сверкам капитала. Серые — ещё впереди.</p>`;
}

/* свобода: сколько расходов семьи покрывают квартиры и проценты, + живые факты периода */
function freedomCard(A, y, m0, ME, inc, exp, net, P) {
  const inP = (r) => r.y === y && r.m >= m0 && r.m <= ME; const raw = (S.monthly || []).filter(inP);
  const bonus = raw.filter((r) => r.category.toLowerCase().trim() === 'бонусы').reduce((a, r) => a + +r.amount, 0);
  const flats = totSum(A, y, ['Квартиры'], m0, ME); const passive = Math.max(0, flats) + Math.max(0, bonus);
  if (!(exp > 0)) return '';
  const pc = passive / exp * 100, p = Math.min(100, pc); const R = 80, cx = 100, cy = 96, len = Math.PI * R;
  const col = pc >= 100 ? '#16a085' : pc >= 60 ? '#e9b824' : '#f0932b';
  const gauge = `<svg viewBox="0 0 200 112" width="100%" style="max-width:300px;display:block;margin:0 auto"><path d="M${cx - R},${cy}A${R},${R} 0 0 1 ${cx + R},${cy}" fill="none" stroke="var(--line)" stroke-width="16" stroke-linecap="round"/>
    <path d="M${cx - R},${cy}A${R},${R} 0 0 1 ${cx + R},${cy}" fill="none" stroke="${col}" stroke-width="16" stroke-linecap="round" stroke-dasharray="${(len * p / 100).toFixed(1)} ${len.toFixed(1)}"/>
    <text x="${cx}" y="${cy - 14}" text-anchor="middle" font-size="34" font-weight="800" fill="var(--fg)">${Math.round(pc)}%</text><text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="10.5" fill="var(--mut)">расходов семьи</text></svg>`;
  let days = 0; for (let mm = m0; mm <= ME; mm++) days += new Date(y, mm, 0).getDate();
  const cats = catsFor(A, y, ME, 'fam', m0); const top = cats[0];
  const facts = [];
  if (net > 0) facts.push(['📈', `Капитал рос на <b>${tg(net / days)}</b> в день`]); else facts.push(['📉', `Из накоплений уходило <b>${tg(-net / days)}</b> в день`]);
  facts.push(['🏡', `На семью уходило <b>${tg(exp / days)}</b> в день`]);
  if (inc > 0 && net > 0) facts.push(['🪙', `Из каждых 100 заработанных тенге отложили <b>${Math.round(net / inc * 100)}</b>`]);
  if (top) facts.push(['🔎', `Самая большая статья — ${emo(top.n)}<b>${esc(top.n)}</b>: ${tg(top.v)}, это ${Math.round(top.v / exp * 100)}% расходов`]);
  if (flats > 0) { let acc = 0; const cov = []; for (const c of cats) { if (acc + c.v > flats || cov.length >= 4) continue; acc += c.v; cov.push(c.n.toLowerCase()); } if (cov.length) facts.push(['🔑', `Аренда квартир (${tg(flats)}) одна оплатила бы всё это вместе: ${cov.join(', ')}`]); }
  return `<div class="grid2"><div class="card"><div class="rv-h"><h2>Деньги, которые работают сами</h2></div>${gauge}
      <p style="margin:6px 0 0;text-align:center;line-height:1.5">Квартиры и проценты ${P.short} принесли <b>${tg(passive)}</b>.<br><span class="muted">${pc >= 100 ? 'Этого хватает на все расходы семьи — даже без магазинов.' : `До полного покрытия расходов не хватает ${tg(exp - passive)}.`}</span></p></div>
    <div class="card"><div class="rv-h"><h2>Коротко ${P.short}</h2></div><div class="facts">${facts.map(([e, t]) => `<div><span>${e}</span><p>${t}</p></div>`).join('')}</div></div></div>`;
}
/* дорога капитала: пройденные и будущие рубежи */
function roadCard(H, now, G, dNow) {
  const MS = [100e6, 250e6, 500e6, 750e6, 1e9, 1.25e9, 1.5e9, 2e9, 3e9]; const nm = (v) => v >= 1e9 ? fmt(v / 1e9, v % 1e9 ? (v % 5e8 ? 2 : 1) : 0) + ' млрд' : fmt(v / 1e6) + ' млн';
  const fd = (d) => new Date(d).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  const rows = MS.map((v) => { const h = H.find((x) => +x.total >= v); if (h && v <= now) return { v, done: true, t: fd(h.d) }; if (!(G > 0)) return { v, t: '—' }; const d = new Date(dNow.getTime() + (v - now) / G * 365 * 864e5); return { v, t: '≈ ' + fd(d) }; });
  const i = rows.findIndex((r) => !r.done); const out = rows.map((r) => `<div class="rd ${r.done ? 'done' : ''}"><i>${r.done ? '✓' : '⚑'}</i><b>${nm(r.v)}</b><span>${r.t}</span></div>`);
  out.splice(i < 0 ? out.length : i, 0, `<div class="rd here"><i>🚗</i><b>${fmt(Math.round(now / 1e6))} млн</b><span>вы здесь</span></div>`);
  return `<div class="card"><div class="rv-h"><h2>Дорога капитала</h2><span class="muted">галочки — уже пройдено, флажки — когда доедете при нынешнем темпе</span></div><div class="road">${out.join('')}</div></div>`;
}
/* весы сверки */
function scalesSvg(fact, journal, ok) {
  const d = fact - journal; const a = ok ? 0 : (d > 0 ? -1 : 1) * Math.min(13, 5 + Math.abs(d) / Math.max(1, fact) * 600); const col = ok ? '#16a085' : '#eb4d4b';
  const pan = (x, label, v) => `<g transform="translate(${x},40)"><g transform="rotate(${-a})"><path d="M0,0L-26,46M0,0L26,46" stroke="var(--mut)" stroke-width="1.5"/><path d="M-32,46h64a32,14 0 0 1-64,0z" fill="${col}" opacity=".85"/><text y="80" text-anchor="middle" font-size="11" fill="var(--mut)">${label}</text><text y="96" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--fg)">${short(v)}</text></g></g>`;
  return `<svg viewBox="0 0 320 170" width="100%" style="max-width:380px;display:block;margin:0 auto"><path d="M160,26v112M120,146h80" stroke="var(--mut)" stroke-width="5" stroke-linecap="round"/><circle cx="160" cy="24" r="7" fill="${col}"/>
    <g transform="rotate(${a} 160 40)"><path d="M60,40h200" stroke="var(--fg)" stroke-width="5" stroke-linecap="round"/>${pan(60, 'по факту', fact)}${pan(260, 'по журналу', journal)}</g></svg>`;
}

/* 100 тенге выручки: каждая клетка — 1 тенге */
function hundred(expList, rev, left) {
  if (!(rev > 0)) return '';
  const parts = expList.slice(0, 6).map((e, i) => ({ n: e.n, v: e.v, c: PAL[i % PAL.length] })); const rest = expList.slice(6).reduce((a, e) => a + e.v, 0); if (rest > 0) parts.push({ n: 'Остальное', v: rest, c: '#a4b0be' });
  if (left > 0) parts.push({ n: 'Осталось вам', v: left, c: '#e9b824', keep: true });
  const tot = parts.reduce((a, x) => a + x.v, 0); if (!(tot > 0)) return '';
  // наибольшие остатки, чтобы в сумме было ровно 100 клеток
  const raw = parts.map((x) => x.v / tot * 100); const fl = raw.map(Math.floor); let need = 100 - fl.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - fl[i], i]).sort((a, b) => b[0] - a[0]).slice(0, need).forEach(([, i]) => fl[i]++);
  const cells = []; parts.forEach((x, i) => { for (let k = 0; k < fl[i]; k++) cells.push(x); });
  return `<div class="card"><div class="rv-h"><h2>Из каждых 100 тенге выручки</h2><span class="muted">одна клетка — один тенге</span></div>
    <div class="hund-w"><div class="hund">${cells.map((x) => `<i style="background:${x.c}" title="${esc(x.n)}"></i>`).join('')}</div>
    <div class="hund-l">${parts.map((x, i) => fl[i] ? `<div class="${x.keep ? 'keep' : ''}"><i style="background:${x.c}"></i><b>${fl[i]} ₸</b><span>${esc(x.n.toLowerCase() === x.n ? cap(x.n) : x.n)}</span></div>` : '').join('')}</div></div>
    ${left <= 0 ? '<p class="note" style="margin-bottom:0">За этот период оплатили больше, чем выручили, поэтому клетки «Осталось вам» нет.</p>' : ''}</div>`;
}
/* домик: заполнен настолько, насколько квартира выполняет цель */
function houseSvg(n, pc, on) {
  const p = Math.max(0, Math.min(100, pc)); const col = !on ? '#c3c5d4' : pc >= 100 ? '#16a085' : pc >= 70 ? '#f0932b' : '#eb4d4b'; const id = 'hs' + n;
  const shape = 'M32 4 60 28v34a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V28z';
  return `<svg viewBox="0 0 64 68" width="72" height="76" class="house"><defs><clipPath id="${id}"><rect x="0" y="${(66 - p / 100 * 62).toFixed(1)}" width="64" height="68"/></clipPath></defs>
    <path d="${shape}" fill="${col}" opacity=".16"/><path d="${shape}" fill="${col}" clip-path="url(#${id})"/><path d="${shape}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round"/>
    <text x="32" y="48" text-anchor="middle" font-size="19" font-weight="800" fill="#fff" stroke="${col}" stroke-width="3" paint-order="stroke">${n}</text></svg>`;
}

/* ---------- Река денег: откуда пришли и куда ушли ---------- */
const EMO = { 'Продукты': '🛒', 'Кафе': '☕', 'Дом': '🏠', 'Няня': '🧸', 'Дети': '🎒', 'Здоровье': '💊', 'Развлечения': '🎟', 'Машина': '🚗', 'Транспорт': '🚕', 'Одежда': '👗', 'Подарки': '🎁', 'Красота': '💄', 'Электроника': '📱', 'Ипотека': '🏦', 'Бизнес Алматы': '💍', 'Астана, ваша доля': '🏙', 'Квартиры': '🔑', 'Зарплата и бонусы': '💵', 'Отложили': '🌱', 'Из накоплений': '🏺', 'Остальное': '•' };
const emo = (n) => EMO[n] ? EMO[n] + ' ' : '';
const short = (v) => Math.abs(v) >= 1e6 ? fmt(v / 1e6, Math.abs(v) < 1e7 ? 1 : 0) + ' млн' : fmt(Math.round(v / 1e3)) + ' тыс';
function moneyRiver(A, ranges) {
  const SRC_C = ['#7b61ff', '#2e86de', '#16a085', '#f0932b'];
  let left = INC.map(([n, secs], i) => ({ n, v: ranges.reduce((a, [y, a1, b1]) => a + totSum(A, y, secs, a1, b1), 0), c: SRC_C[i] }));
  const m = new Map(); for (const [y, a1, b1] of ranges) for (const c of catsFor(A, y, b1, 'fam', a1)) m.set(c.n, (m.get(c.n) || 0) + c.v);
  const cats = [...m].map(([n, v]) => ({ n, v })).sort((a, b) => b.v - a.v);
  let right = cats.slice(0, 6).map((c, i) => ({ ...c, c: PAL[i % PAL.length], line: c.n })); const rest = cats.slice(6).reduce((a, c) => a + c.v, 0); if (rest > 0) right.push({ n: 'Остальное', v: rest, c: '#a4b0be' });
  for (const l of left.filter((l) => l.v < 0)) right.push({ n: l.n.split(',')[0].replace(' Алматы', '') + ' ушёл в минус', v: -l.v, c: '#eb4d4b' });
  left = left.filter((l) => l.v > 0);
  const L = left.reduce((a, x) => a + x.v, 0), R = right.reduce((a, x) => a + x.v, 0);
  if (L > R) right.push({ n: 'Отложили', v: L - R, c: '#16a085', save: true }); else if (R > L) left.push({ n: 'Из накоплений', v: R - L, c: '#b9a27a' });
  const T = Math.max(L, R); if (!(T > 0)) return '';
  const narrow = window.innerWidth < 700; const W = narrow ? 360 : 720, H = narrow ? 430 : 380, bw = 10, gap = narrow ? 7 : 9;
  const lay = (arr) => { const minH = 16; const free = H - gap * (arr.length - 1); let hs = arr.map((x) => x.v / T * free); const add = hs.reduce((a, h) => a + Math.max(0, minH - h), 0); const big = hs.reduce((a, h) => a + (h > minH ? h - minH : 0), 0); hs = hs.map((h) => h < minH ? minH : h - (big ? (h - minH) / big * add : 0)); let y = 0; arr.forEach((x, i) => { x.y = y; x.h = hs[i]; y += hs[i] + gap; x.o = 0; }); };
  lay(left); lay(right);
  let rib = '';
  for (const l of left) for (const r of right) { const f = l.v * r.v / T; const hl = f / l.v * l.h, hr = f / r.v * r.h; const y0 = l.y + l.o, y1 = r.y + r.o; l.o += hl; r.o += hr; const x0 = bw, x1 = W - bw, mx = W / 2;
    rib += `<path d="M${x0},${y0.toFixed(1)}C${mx},${y0.toFixed(1)} ${mx},${y1.toFixed(1)} ${x1},${y1.toFixed(1)}L${x1},${(y1 + hr).toFixed(1)}C${mx},${(y1 + hr).toFixed(1)} ${mx},${(y0 + hl).toFixed(1)} ${x0},${(y0 + hl).toFixed(1)}Z" fill="${r.save ? r.c : l.c}" opacity="${r.save ? 0.42 : 0.2}"/>`; }
  const lab = (x, side) => { const tx = side ? W - bw - 7 : bw + 7, anc = side ? 'end' : 'start', cy = x.y + x.h / 2; const two = x.h >= 30;
    return `<g ${x.line ? `data-line="${esc(x.line)}" class="rv-clk"` : ''}><rect x="${side ? W - bw : 0}" y="${x.y.toFixed(1)}" width="${bw}" height="${x.h.toFixed(1)}" rx="4" fill="${x.c}"/>${x.line ? `<rect x="${W / 2}" y="${x.y.toFixed(1)}" width="${W / 2}" height="${x.h.toFixed(1)}" fill="transparent"/>` : ''}
      <text x="${tx}" y="${(two ? cy - 3 : cy + 4).toFixed(1)}" text-anchor="${anc}" class="rv-n">${emo(x.n)}${esc(x.n)}${two ? '' : ' · ' + short(x.v)}</text>${two ? `<text x="${tx}" y="${(cy + 13).toFixed(1)}" text-anchor="${anc}" class="rv-v">${short(x.v)} · ${Math.round(x.v / T * 100)}%</text>` : ''}</g>`; };
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" class="river" role="img" aria-label="Откуда пришли деньги и куда ушли">${rib}${left.map((x) => lab(x, 0)).join('')}${right.map((x) => lab(x, 1)).join('')}</svg>`;
}
const riverCard = (A, ranges, lbl) => { const r = moneyRiver(A, ranges); return r ? `<div class="card rivercard"><div class="rv-h"><h2>Река денег ${lbl}</h2><span class="muted">слева — откуда пришли, справа — куда ушли</span></div>${r}</div>` : ''; };

/* карта капитала: площадь плитки = сумма */
function capMap(groups, total) {
  if (!window.d3) return '';
  const W = Math.max(300, Math.min(1000, ($('#view') || document.body).clientWidth - 40)), H = window.innerWidth < 700 ? 340 : 320;
  const root = d3.treemap().size([W, H]).paddingInner(2).paddingOuter(0).paddingTop(0).round(true)(d3.hierarchy({ children: groups.filter((g) => g.sum > 0).map((g) => ({ g, children: g.rows.filter((r) => r.v > 0).map((r) => ({ r, g })) })) }).sum((d) => d.r ? d.r.v : 0).sort((a, b) => b.value - a.value));
  return `<div class="capmap" style="height:${H}px">${root.leaves().map((l) => { const w = l.x1 - l.x0, h = l.y1 - l.y0, d = l.data; const nm = d.r.n.replace(/ \(вкладка.*\)$/, '').replace('Все счета', 'Деньги');
    return `<div class="cm" title="${esc(nm)}: ${tg(d.r.v)}" style="left:${l.x0 / W * 100}%;top:${l.y0}px;width:${w / W * 100}%;height:${h}px;background:${d.g.c}">${w > 62 && h > 30 ? `<span>${esc(nm)}</span>${h > 46 ? `<b>${short(d.r.v)}</b>` : ''}` : ''}</div>`; }).join('')}</div>
    <div class="legend" style="margin:8px 0 12px">${groups.filter((g) => g.sum > 0).map((g) => `<span><i style="background:${g.c}"></i>${esc(g.name)} ${Math.round(g.sum / total * 100)}%</span>`).join('')}</div>`;
}

const INC = [['Бизнес Алматы', ['Бизнес']], ['Астана, ваша доля', ['Астана']], ['Квартиры', ['Квартиры']], ['Зарплата и бонусы', ['Доходы семьи']]];
function homeFamily(A, y, m, lastY, lastM, years, head) {
  const earned = (yy, mm) => totSum(A, yy, TOTALS[0][1], mm, mm), spent = (yy, mm) => -totSum(A, yy, TOTALS[1][1], mm, mm);
  const hist = []; for (let mm = 1; mm <= (y === lastY ? lastM : 12); mm++) hist.push({ y, m: mm, v: earned(y, mm) - spent(y, mm) });
  const P = period(y, m, lastY, lastM); const ME = P.mEnd;
  let inc = 0, exp = 0; for (let mm = P.m0; mm <= ME; mm++) { inc += earned(y, mm); exp += spent(y, mm); } const net = inc - exp;
  let incY = 0, expY = 0, incP = 0, expP = 0; for (let mm = 1; mm <= ME; mm++) { incY += earned(y, mm); expY += spent(y, mm); incP += earned(y - 1, mm); expP += spent(y - 1, mm); }
  const cats = catsFor(A, y, ME, 'fam', P.m0); const total = cats.reduce((a, c) => a + c.v, 0);
  const cmpMap = P.isY ? new Map(catsFor(A, y - 1, ME, 'fam', 1).map((c) => [c.n, c.v])) : avg6(A, y, m, 'fam');
  const top = cats.slice(0, 8); const rest = cats.slice(8).reduce((a, c) => a + c.v, 0); if (rest > 0) top.push({ n: 'Остальное', v: rest });
  const incParts = INC.map(([n, secs]) => ({ n, v: totSum(A, y, secs, m, m), ytd: totSum(A, y, secs, 1, ME) }));
  const maxI = Math.max(1, ...incParts.map((p) => Math.abs(p.ytd)));
  // прирост капитала нарастающим итогом: этот год и прошлый
  const cum = (yy) => { let c = 0; const out = []; for (let mm = 1; mm <= 12; mm++) { if (yy === lastY && mm > lastM) { out.push({ x: MON[mm - 1], v: null }); continue; } c += earned(yy, mm) - spent(yy, mm); out.push({ x: MON[mm - 1], v: c }); } return out; };
  const B = S.balances; const money = B ? B.filter((r) => r.kind !== 'ip' && !/не в остатках/i.test(r.grp)).reduce((a, r) => a + +r.value, 0) : null;
  const dp = (a, b) => { const p = pct(Math.abs(a), Math.abs(b)); return p === null ? '' : `${p > 0 ? '+' : '−'}${Math.abs(p)}% к ${y - 1}`; };
  $('#view').innerHTML = head + `
  <div class="plain ${net >= 0 ? 'up' : 'down'}">${P.isY ? (ME === 12 ? `За ${y} год` : `За ${y} год (январь – ${MONF[ME - 1]})`) : 'В ' + ['январе','феврале','марте','апреле','мае','июне','июле','августе','сентябре','октябре','ноябре','декабре'][m - 1]} пришло <b>${tg(inc)}</b>, на семью потратили <b>${tg(exp)}</b>. ${net >= 0 ? `Осталось <b>${tg(net)}</b> — это плюс к капиталу.` : `Ушли в минус на <b>${tg(-net)}</b>.`}${inc < 0 ? ' Доход отрицательный, потому что в этом месяце бизнес потратил на закуп больше, чем принёс.' : ''}</div>
  <div class="kpis">
    <div class="kpi"><div class="l">Доходы семьи · ${P.isY ? y : MONF[m - 1]}</div><div class="v">${tg(inc)}</div><div class="n muted">${P.isY ? '' : `с начала года ${tg(incY)} · `}<span class="${incY >= incP ? 'good' : 'bad'}">${dp(incY, incP)}</span></div></div>
    <div class="kpi"><div class="l">Расходы семьи · ${P.isY ? y : MONF[m - 1]}</div><div class="v">${tg(exp)}</div><div class="n muted">${P.isY ? '' : `с начала года ${tg(expY)} · `}<span class="${expY <= expP ? 'good' : 'bad'}">${dp(expY, expP)}</span></div></div>
    <div class="kpi accent"><div class="l">Прирост капитала · ${P.isY ? y : MONF[m - 1]}</div><div class="v">${net >= 0 ? '+' : ''}${tg(net)}</div><div class="n">${P.isY ? '' : `с начала года ${incY - expY >= 0 ? '+' : ''}${tg(incY - expY)}`}${incY ? ` · откладываем ${Math.round((incY - expY) / incY * 100)}%` : ''}</div></div>
    ${money !== null ? `<div class="kpi"><div class="l">Деньги сейчас</div><div class="v">${tg(money)}</div><div class="n muted">по всем счетам</div></div>` : ''}
  </div>
  <div class="grid2">
    ${yearMonthPicker(A, y, m, lastY, lastM, years, hist.map((h) => h), `<div class="donut">${donutSvg(top, total)}<div class="donut-c"><div class="muted" style="font-size:12px">расходы ${P.short}</div><div class="donut-v">${tg(total)}</div></div></div><p class="note" style="text-align:center;margin:0">Столбики внизу — сколько осталось в каждом месяце</p>`)}
    <div class="card"><h2>На что ушло ${P.short}</h2><p class="note" style="margin-top:-6px">${P.isY ? `Сравнение — с тем же периодом ${y - 1} года` : 'Сравнение — со средним за 6 месяцев'}</p>${catRows(top, total, cmpMap, -1) || '<div class="muted">Нет данных</div>'}</div>
  </div>
  <div class="grid2">
    <div class="card"><h2>Откуда доходы</h2><p class="note" style="margin-top:-6px">${P.isY ? `За ${y} год` : `С начала ${y} года; за ${MONF[m - 1]} — серым`}</p>
      <div class="inc">${incParts.map((p, i) => `<div class="inc-r"><div class="inc-h"><span><i style="background:${PAL[i]}"></i>${p.n}</span><b>${tg(p.ytd)}</b></div><div class="inc-b"><i style="width:${Math.max(0, p.ytd) / maxI * 100}%;background:${PAL[i]}"></i></div>${P.isY ? '' : `<div class="muted" style="font-size:12px">за ${MON[m - 1]}: ${tg(p.v)}</div>`}</div>`).join('')}</div></div>
    <div class="card"><h2>Как растёт капитал</h2><p class="note" style="margin-top:-6px">Сколько отложили нарастающим итогом с января: доходы минус расходы семьи</p>
      <div class="legend"><span><i style="background:#6c5ce7"></i>${y}</span><span><i style="background:#c3c5d4"></i>${y - 1}</span></div>
      ${lineChart([{ name: String(y - 1), color: '#c3c5d4', vals: cum(y - 1), w: 2, dots: false }, { name: String(y), color: '#6c5ce7', vals: cum(y) }], { labels: MON, slots: 12 })}</div>
  </div>`;
  document.querySelectorAll('[data-line]').forEach((b) => b.onclick = () => showLineTx(b.dataset.line, ['Семья'], y, P.m0, ME));
}

function homeBusiness(A, y, m, lastY, lastM, years, head) {
  const BS = (yy) => yy < 2026 ? 'БизнесАрхив' : 'Бизнес';
  const L = (yy) => (A[yy] || {})[BS(yy)] || {};
  const rev = (yy, mm) => ((L(yy)['Выручка'] || [])[mm] || 0);
  const profit = (yy, mm) => secSum(A, yy, BS(yy), mm, mm) + secSum(A, yy, 'Астана', mm, mm);
  const hist = []; for (let mm = 1; mm <= (y === lastY ? lastM : 12); mm++) hist.push({ y, m: mm, v: profit(y, mm) });
  const P = period(y, m, lastY, lastM); const ME = P.mEnd;
  let rY = 0, pY = 0, rP = 0, pP = 0; for (let mm = 1; mm <= ME; mm++) { rY += rev(y, mm); pY += profit(y, mm); rP += rev(y - 1, mm); pP += profit(y - 1, mm); }
  let r = 0, p = 0; for (let mm = P.m0; mm <= ME; mm++) { r += rev(y, mm); p += profit(y, mm); }
  const _unused = 0, mg = r ? p / r * 100 : null, mgY = rY ? pY / rY * 100 : null, mgP = rP ? pP / rP * 100 : null;
  // расходы бизнеса с начала года по статьям, в % от выручки
  const astY = secSum(A, y, 'Астана', 1, ME);
  const exp = new Map(); for (const [ln, arr] of Object.entries(L(y))) { if (ln === 'Выручка') continue; let t = 0; for (let mm = P.m0; mm <= ME; mm++) t += arr[mm] || 0; if (t < 0) exp.set(ln, -t); }
  const expYtd = new Map(); for (const [ln, arr] of Object.entries(L(y))) { if (ln === 'Выручка') continue; let t = 0; for (let mm = 1; mm <= ME; mm++) t += arr[mm] || 0; if (t < 0) expYtd.set(ln, -t); }
  const expList = [...exp].map(([n, v]) => ({ n, v })).sort((a, b) => b.v - a.v); const expTot = [...expYtd.values()].reduce((a, v) => a + v, 0);
  const revP = r, profP = p - secSum(A, y, 'Астана', P.m0, ME);
  const expMon = catsFor(A, y, ME, 'biz', P.m0).filter((c) => c.n !== 'Выручка'); const expMonTot = expMon.reduce((a, c) => a + c.v, 0);
  const months = []; for (let mm = 1; mm <= 12; mm++) months.push(mm);
  const mgSeries = (yy) => months.map((mm) => ({ x: MON[mm - 1], v: (yy === lastY && mm > lastM) || !rev(yy, mm) ? null : profit(yy, mm) / rev(yy, mm) * 100 }));
  // столбики: выручка и прибыль по месяцам
  const W = 640, H = 220, pl = 54, pt = 10, pb = 24; const ms = months.filter((mm) => !(y === lastY && mm > lastM));
  const vmax = Math.max(1, ...ms.map((mm) => Math.max(rev(y, mm), profit(y, mm)))), vmin = Math.min(0, ...ms.map((mm) => profit(y, mm)));
  const Y = (v) => pt + (vmax - v) / (vmax - vmin) * (H - pt - pb); const bw = (W - pl - 10) / 12;
  const cols = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="trend"><line x1="${pl}" x2="${W - 10}" y1="${Y(0)}" y2="${Y(0)}" stroke="#c9cad6"/>
    ${[vmax, vmax / 2].map((t) => `<line x1="${pl}" x2="${W - 10}" y1="${Y(t)}" y2="${Y(t)}" stroke="#eceef3"/><text x="${pl - 6}" y="${Y(t) + 4}" text-anchor="end">${fmt(t / 1e6, 0)} млн</text>`).join('')}
    ${ms.map((mm) => { const x = pl + (mm - 1) * bw; const rv = rev(y, mm), pv = profit(y, mm); return `<g><rect x="${x + 4}" y="${Y(Math.max(0, rv))}" width="${bw / 2 - 5}" height="${Math.abs(Y(rv) - Y(0))}" rx="4" fill="#b8c7f0"><title>${MONF[mm - 1]}: выручка ${tg(rv)}</title></rect><rect x="${x + bw / 2 + 1}" y="${Y(Math.max(0, pv))}" width="${bw / 2 - 5}" height="${Math.abs(Y(pv) - Y(0))}" rx="4" fill="${pv >= 0 ? '#16a085' : '#eb4d4b'}" opacity="${mm === m ? 1 : 0.75}"><title>${MONF[mm - 1]}: осталось денег ${tg(pv)}${rv ? ' (' + Math.round(pv / rv * 100) + '%)' : ''}</title></rect><text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle" ${mm === m ? 'font-weight="700" fill="#1d1d2b"' : ''}>${MON[mm - 1]}</text></g>`; }).join('')}</svg>`;
  const expColors = new Map([...expYtd].sort((a, b) => b[1] - a[1]).map(([n], i) => [n, PAL[i % PAL.length]]));
  $('#view').innerHTML = head + `
  <div class="kpis">
    <div class="kpi"><div class="l">Выручка · ${P.isY ? y : MONF[m - 1]}</div><div class="v">${tg(r)}</div><div class="n muted">${P.isY ? '' : `с начала года ${tg(rY)}`}${rP ? ` · <span class="${rY >= rP ? 'good' : 'bad'}">${pct(rY, rP) > 0 ? '+' : '−'}${Math.abs(pct(rY, rP))}% к ${y - 1}</span>` : ''}</div></div>
    <div class="kpi"><div class="l">Расходы бизнеса · ${P.isY ? y : MONF[m - 1]}</div><div class="v">${tg(expMonTot)}</div><div class="n muted">${P.isY ? (r ? Math.round(expMonTot / r * 100) + '% от выручки' : '') : `с начала года ${tg(expTot)}`}</div></div>
    <div class="kpi accent"><div class="l">Осталось денег · ${P.isY ? y : MONF[m - 1]}</div><div class="v">${tg(p)}</div><div class="n">${P.isY ? `вкл. Астану ${tg(astY)}` : `с начала года ${tg(pY)} · вкл. Астану ${tg(astY)}`}</div></div>
  </div>
  ${hundred(expList, revP, profP)}
  <div class="grid2">
    ${yearMonthPicker(A, y, m, lastY, lastM, years, hist, `<div class="donut">${donutSvg(expMon.slice(0, 9).map((c) => ({ ...c, c: expColors.get(c.n) })), expMonTot)}<div class="donut-c"><div class="muted" style="font-size:12px">расходы бизнеса ${P.short}</div><div class="donut-v">${tg(expMonTot)}</div>${r ? `<div class="muted" style="font-size:12px">${Math.round(expMonTot / r * 100)}% от выручки</div>` : ''}</div></div><p class="note" style="text-align:center;margin:0">Столбики внизу — сколько денег осталось по месяцам</p>`)}
    <div class="card"><div class="row" style="justify-content:space-between;margin-bottom:6px"><h2 style="margin:0">Куда уходит выручка ${P.short}</h2></div>
      <p class="note" style="margin:0 0 10px">Выручка ${P.short}: <b>${tg(revP)}</b>. Проценты — доля от неё.</p>
      ${expList.map((e) => `<div class="inc-r clk" data-line="${esc(e.n)}"><div class="inc-h"><span><i style="background:${expColors.get(e.n)}"></i>${esc(e.n)}</span><b>${tg(e.v)} · ${revP ? Math.round(e.v / revP * 100) : 0}%</b></div><div class="inc-b"><i style="width:${revP ? Math.min(100, e.v / revP * 100) : 0}%;background:${expColors.get(e.n)}"></i></div></div>`).join('') || '<div class="muted">Расходов нет</div>'}
      <div class="inc-r"><div class="inc-h"><span><i style="background:${profP >= 0 ? '#16a085' : '#eb4d4b'}"></i><b>${profP >= 0 ? 'Остаётся денег' : 'Потратили больше, чем пришло'}</b></span><b class="${profP >= 0 ? 'good' : 'bad'}">${tg(profP)} · ${revP ? Math.round(profP / revP * 100) : 0}%</b></div><div class="inc-b"><i style="width:${revP ? Math.min(100, Math.abs(profP) / revP * 100) : 0}%;background:${profP >= 0 ? '#16a085' : '#eb4d4b'}"></i></div></div></div>
  </div>
  <div class="card"><h2>Выручка и остаток денег по месяцам</h2><div class="legend"><span><i style="background:#b8c7f0"></i>Выручка</span><span><i style="background:#16a085"></i>Осталось денег</span></div>${cols}</div>
  <p class="note">${y < 2026 ? 'До 2026 года — по архиву «SunShine и Moon Финка» (продажи и расходы магазинов). ' : 'С 2026 года — по журналу: выручка — деньги, которые пришли из магазинов на карты. '}«Осталось денег» — выручка минус все оплаты бизнеса плюс ваша доля Астаны. Это движение денег, а не рентабельность: закуп здесь считается в месяц оплаты, а не по себестоимости проданного товара, поэтому по одному месяцу о прибыльности судить нельзя.</p>`;
  document.querySelectorAll('[data-line]').forEach((b) => b.onclick = () => showLineTx(b.dataset.line, [BS(y)], y, P.m0, ME));
}

/* ---------- Остатки ---------- */
function groupBars(B) {
  const by = new Map(); for (const r of B) { if (r.kind === 'ip' || /не в остатках/i.test(r.grp) || +r.value <= 0) continue; by.set(r.grp, (by.get(r.grp) || 0) + +r.value); }
  const rows = [...by].sort((a, b) => b[1] - a[1]); const tot = rows.reduce((a, r) => a + r[1], 0) || 1;
  const col = ['#1c1c1e', '#2a78d6', '#d9822b', '#3f9e5a', '#8a63d2', '#8e8e93'];
  return `<div style="display:flex;height:14px;border-radius:7px;overflow:hidden;gap:2px;margin:10px 0 8px">${rows.map(([g, v], i) => `<div title="${esc(g)}: ${tg(v)}" style="flex:${v};background:${col[i % col.length]}"></div>`).join('')}</div>
  <div style="display:flex;flex-direction:column;gap:4px;font-size:13px">${rows.map(([g, v], i) => `<div style="display:flex;justify-content:space-between;gap:8px"><span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${col[i % col.length]};margin-right:6px"></i>${esc(g)}</span><span>${tg(v)} · ${Math.round(v / tot * 100)}%</span></div>`).join('')}</div>`;
}
async function viewMoney() {
  const [B, { data: CAP, error: e1 }, { data: HIST, error: e2 }, MROWS] = await Promise.all([loadBalances(true), sb.from('fin_capital').select('*').eq('hidden', false).order('sort'), sb.from('fin_capital_hist').select('d,total').order('d'), loadMonthly()]);
  if (e1 || e2) throw (e1 || e2);
  await applyGold(CAP); await loadD3().catch(() => {});
  S.mview ||= 'cap';
  const live = B.filter((r) => r.kind !== 'ip' && !/не в остатках/i.test(r.grp)); const money = live.reduce((a, r) => a + +r.value, 0);
  const dt = (d) => d ? new Date(d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '') : '';
  const head = `<div class="top"><h1>Капитал</h1></div><div class="seg"><button data-mv="cap" class="${S.mview === 'cap' ? 'on' : ''}">Весь капитал</button><button data-mv="cmp" class="${S.mview === 'cmp' ? 'on' : ''}">Было → стало</button><button data-mv="acc" class="${S.mview === 'acc' ? 'on' : ''}">Деньги на счетах</button></div>`;
  if (S.mview === 'cmp') return viewCapCompare(head, CAP, money);
  if (!(S.mopen instanceof Set)) S.mopen = new Set();
  // доходность в год: квартиры — чистая аренда за 12 месяцев, деньги — проценты и бонусы, бизнес — сколько денег осталось за 12 месяцев, вложения — по сверкам
  const { A: MA, lastY: LY, lastM: LM } = aggregate(MROWS || []); const win = []; for (let k = 0; k < 12; k++) { let y = LY, m = LM - k; while (m < 1) { m += 12; y--; } win.push([y, m]); }
  const raw = new Map(); for (const r of MROWS || []) { if (!win.some(([y, m]) => y === r.y && m === r.m)) continue; const k = r.category.toLowerCase().trim(); raw.set(k, (raw.get(k) || 0) + +r.amount); }
  const rentAll = [...raw].filter(([k]) => /^аренда \d+$/.test(k)).reduce((a, [, v]) => a + v, 0); const costR = rentAll > 0 ? -((raw.get('уборка') || 0) + (raw.get('аренда квартир') || 0)) / rentAll : 0;
  const bizCash = win.reduce((a, [y, m]) => a + secSum(MA, y, 'Бизнес', m, m), 0);
  const yieldOf = (c, v) => { const mm = c.item.match(/^Квартира (\d+)$/);
    if (mm) { const rent = raw.get('аренда ' + mm[1]) || 0; if (rent <= 0) return { t: 'не сдаётся' }; const net = rent * (1 - costR); return { p: net / v * 100, t: `аренда за 12 мес. ${fmt(Math.round(rent / 1e3))} тыс. минус уборка ${Math.round(costR * 100)}%`, inc: net }; }
    if (c.item === 'Деньги') { const b = raw.get('бонусы') || 0; return { p: b / v * 100, t: 'проценты по депозитам и бонусы за 12 мес.', inc: b }; }
    if (c.yield_pct !== null && c.yield_pct !== undefined) return { p: +c.yield_pct, t: c.yield_note, inc: v * c.yield_pct / 100 };
    return null; };
  const pctTag = (p) => p === undefined || p === null ? '' : `<span class="yl ${p > 0.05 ? 'good' : p < -0.05 ? 'bad' : 'muted'}">${p > 0 ? '+' : ''}${fmt(p, Math.abs(p) < 10 ? 1 : 0)}% в год</span>`;
  const groupList = (groups, total, kind) => groups.map((g, i) => { const open = S.mopen.has(kind + g.name); const sh = total ? g.sum / total * 100 : 0;
    return `<div class="cg"><div class="cg-h click" data-g="${esc(kind + g.name)}"><i style="background:${g.c || PAL[i % PAL.length]}"></i><span class="cg-n">${esc(g.name)}${g.yp !== undefined ? ' ' + pctTag(g.yp) : ''}</span><span class="cg-p muted">${g.sum > 0 ? Math.round(sh) + '%' : ''}</span><b class="${g.sum < 0 ? 'bad' : ''}">${tg(g.sum)}</b><span class="cg-t">${open ? '▾' : '▸'}</span></div>
      ${open ? `<div class="cg-l">${g.rows.map((r) => `<div><span>${esc(r.n)}${r.note ? ` <span class="muted">· ${esc(r.note)}</span>` : ''}${r.y ? `<br>${r.y.p !== undefined ? pctTag(r.y.p) : '<span class="yl muted">' + esc(r.y.t) + '</span>'}${r.y.p !== undefined && r.y.t ? ` <span class="muted" style="font-size:11.5px">${esc(r.y.t)}</span>` : ''}` : ''}</span><span>${tg(r.v)}${r.d ? ` <span class="muted">${dt(r.d)}</span>` : ''}</span></div>`).join('')}</div>` : ''}</div>`; }).join('');
  let html;
  if (S.mview === 'cap') {
    const by = new Map(); for (const c of CAP) { const g = by.get(c.grp) || { name: c.grp, rows: [], sum: 0 }; const v = c.item === 'Деньги' ? money : +c.value; if (!v) continue; const yy = yieldOf(c, v); g.rows.push({ n: c.item === 'Деньги' ? 'Все счета (вкладка «Деньги на счетах»)' : c.item, v, d: c.item === 'Деньги' ? null : c.as_of, note: /^gold_g:/.test(c.note || '') ? null : c.note, y: yy }); g.sum += v; g.inc = (g.inc || 0) + (yy && yy.inc || 0); by.set(c.grp, g); }
    for (const g of by.values()) { if (g.name === 'Бизнес') { g.inc = bizCash; g.rows.forEach((r) => { if (!r.y) r.y = { t: 'считается вместе с бизнесом' }; }); } if (g.inc || g.name === 'Бизнес') g.yp = g.inc / g.sum * 100; }
    const groups = [...by.values()].sort((a, b) => b.sum - a.sum); const total = groups.reduce((a, g) => a + g.sum, 0);
    const pos = groups.filter((g) => g.sum > 0); pos.forEach((g, i) => { g.c = PAL[i % PAL.length]; });
    const last = HIST[HIST.length - 1], prev = HIST[HIST.length - 2]; const yStart = [...HIST].reverse().find((h) => h.d < new Date().getFullYear() + '-01-01');
    const yearAgo = [...HIST].reverse().find((h) => h.d <= (new Date().getFullYear() - 1) + new Date().toISOString().slice(4, 10));
    // график капитала
    const W = 640, H = 220, pl = 56, pr = 10, pt = 12, pb = 22; const t0 = new Date(HIST[0].d), t1 = new Date(last.d); const vmax = Math.max(...HIST.map((h) => +h.total)) * 1.05;
    const X = (d) => pl + (new Date(d) - t0) / (t1 - t0) * (W - pl - pr), Y = (v) => pt + (vmax - v) / vmax * (H - pt - pb);
    const pth = HIST.map((h, i) => (i ? 'L' : 'M') + X(h.d).toFixed(1) + ',' + Y(+h.total).toFixed(1)).join('');
    const yrs = []; for (let yy = t0.getFullYear() + 1; yy <= t1.getFullYear(); yy++) yrs.push(yy);
    const chart = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="trend">${[0.25, 0.5, 0.75, 1].map((k) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(vmax * k)}" y2="${Y(vmax * k)}" stroke="#eceef3"/><text x="${pl - 6}" y="${Y(vmax * k) + 4}" text-anchor="end">${fmt(vmax * k / 1e6, 0)} млн</text>`).join('')}
      <path d="${pth} L${X(last.d)},${Y(0)} L${pl},${Y(0)}Z" fill="url(#cg)"/><defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6c5ce7" stop-opacity=".25"/><stop offset="1" stop-color="#6c5ce7" stop-opacity="0"/></linearGradient></defs>
      <path d="${pth}" fill="none" stroke="#6c5ce7" stroke-width="2.5"/>${HIST.map((h) => `<circle cx="${X(h.d)}" cy="${Y(+h.total)}" r="6" fill="transparent"><title>${new Date(h.d).toLocaleDateString('ru-RU')}: ${tg(+h.total)}</title></circle>`).join('')}
      <circle cx="${X(last.d)}" cy="${Y(+last.total)}" r="4.5" fill="#6c5ce7"/>${yrs.map((yy) => `<text x="${X(yy + '-01-01')}" y="${H - 5}" text-anchor="middle">${yy}</text>`).join('')}</svg>`;
    const ch = (a, b) => { if (!b) return ''; const d = a - b; return `<span class="${d >= 0 ? 'good' : 'bad'}">${d >= 0 ? '+' : '−'}${tg(Math.abs(d))}</span>`; };
    html = head + `<div class="kpis">
      <div class="kpi accent"><div class="l">Весь капитал</div><div class="v">${tg(total)}</div><div class="n">деньги — сейчас, остальное — на ${dt(last.d)}</div></div>
      <div class="kpi"><div class="l">С прошлой сверки (${dt(prev && prev.d)})</div><div class="v" style="font-size:20px">${ch(+last.total, prev && +prev.total)}</div><div class="n muted">был ${tg(prev && +prev.total)}</div></div>
      <div class="kpi"><div class="l">С начала года</div><div class="v" style="font-size:20px">${ch(+last.total, yStart && +yStart.total)}</div><div class="n muted">на ${dt(yStart && yStart.d)}: ${tg(yStart && +yStart.total)}</div></div>
      <div class="kpi"><div class="l">За год</div><div class="v" style="font-size:20px">${ch(+last.total, yearAgo && +yearAgo.total)}</div><div class="n muted">${yearAgo ? Math.round((+last.total / +yearAgo.total - 1) * 100) + '% роста' : ''}</div></div></div>
    <div class="grid2 wide-r"><div class="card"><h2>Где лежит капитал</h2>
      ${capMap(groups, total) || `<div class="stack">${pos.map((g) => `<i style="flex:${g.sum};background:${g.c}" title="${esc(g.name)}: ${tg(g.sum)}"></i>`).join('')}</div>`}
      ${groupList(groups, total, 'c:')}<p class="note">Процент в год: квартиры — чистая аренда за последние 12 месяцев к цене квартиры; деньги — проценты и бонусы; бизнес — сколько денег осталось от магазинов за 12 месяцев к стоимости бизнеса и товара; акции, форекс, крипта — изменение по сверкам с учётом пополнений. Своя квартира, дача, гараж и машина доход не приносят. Нажмите на строку — откроется состав. Цены квартир, ТМЗ и акций — с листа «Капитал» на ${dt(last.d)}; деньги — по счетам сейчас.</p></div>
      <div class="card"><h2>Капитал с 2020 года</h2>${chart}<p class="note">По сверкам листа «Капитал». Наведите на линию — покажет дату и сумму.</p></div></div>`;
  } else {
    const groups = []; for (const r of B) { let g = groups.find((x) => x.key === r.grp); if (!g) { g = { name: r.grp[0] + r.grp.slice(1).toLowerCase(), key: r.grp, rows: [], sum: 0, off: r.kind === 'ip' || /не в остатках/i.test(r.grp) }; groups.push(g); } if (+r.value) g.rows.push({ n: r.account, v: +r.value, d: r.as_of, note: r.note }); g.sum += +r.value; }
    const shown = groups.filter((g) => !g.off); const pos = shown.filter((g) => g.sum > 0).sort((a, b) => b.sum - a.sum); pos.forEach((g, i) => { g.c = PAL[i % PAL.length]; });
    const byKind = new Map(); for (const r of live) byKind.set(r.kind, (byKind.get(r.kind) || 0) + +r.value);
    const KN = { deposit: ['На депозитах', '#16a085'], card: ['На картах', '#2e62d9'], cash: ['Наличные', '#e1b382'], other: ['Прочее', '#a4b0be'] };
    html = head + `<div class="kpis"><div class="kpi accent"><div class="l">Всего денег</div><div class="v">${tg(money)}</div><div class="n">по всем счетам, кроме ИП</div></div>
      ${['deposit', 'card', 'cash'].filter((k) => byKind.get(k)).map((k) => `<div class="kpi"><div class="l">${KN[k][0]}</div><div class="v" style="font-size:20px">${tg(byKind.get(k))}</div><div class="n muted">${Math.round(byKind.get(k) / money * 100)}% денег</div></div>`).join('')}</div>
      <div class="card"><div class="stack">${pos.map((g) => `<i style="flex:${g.sum};background:${g.c}" title="${esc(g.name)}: ${tg(g.sum)}"></i>`).join('')}</div>
      ${groupList(shown.sort((a, b) => b.sum - a.sum), money, 'a:')}<p class="note">Остатки меняются только из выписок или по вашей просьбе в чате.</p></div>`;
  }
  $('#view').innerHTML = html;
  document.querySelectorAll('[data-mv]').forEach((b) => b.onclick = () => { S.mview = b.dataset.mv; viewMoney(); });
  document.querySelectorAll('[data-g]').forEach((d) => d.onclick = () => { const g = d.dataset.g; S.mopen.has(g) ? S.mopen.delete(g) : S.mopen.add(g); viewMoney(); });
}

/* ---------- Капитал: было → стало по сверкам ---------- */
async function capSnapSave(CAP, money) {
  const d = new Date(Date.now() + 5 * 36e5).toISOString().slice(0, 10);
  const rows = CAP.map((c) => ({ d, item: c.item, grp: c.grp, value: Math.round(c.item === 'Деньги' ? money : +c.value), sort: c.sort }));
  const total = rows.reduce((a, r) => a + r.value, 0);
  const { error: e1 } = await sb.from('fin_capital_snap').upsert(rows, { onConflict: 'd,item' }); if (e1) throw e1;
  const { error: e2 } = await sb.from('fin_capital_hist').upsert({ d, total }, { onConflict: 'd' }); if (e2) throw e2;
  return d;
}
async function viewCapCompare(head, CAP, money) {
  const { data: SN, error } = await sb.from('fin_capital_snap').select('d,item,grp,value,note,sort').order('d'); if (error) throw error;
  const dates = [...new Set((SN || []).map((r) => r.d))].sort();
  const dt = (d) => new Date(d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  const now = new Map(CAP.map((c) => [c.item, { item: c.item, grp: c.grp, value: c.item === 'Деньги' ? money : +c.value, sort: c.sort }]));
  const opts = [...dates.map((d) => [d, dt(d)]), ['now', 'сейчас']];
  if (!S.cmpA || !opts.some((o) => o[0] === S.cmpA)) S.cmpA = dates.length > 1 ? dates[dates.length - 2] : (dates[0] || 'now');
  if (!S.cmpB || !opts.some((o) => o[0] === S.cmpB)) S.cmpB = dates.length ? dates[dates.length - 1] : 'now';
  const pick = (d) => d === 'now' ? now : new Map(SN.filter((r) => r.d === d).map((r) => [r.item, { ...r, value: +r.value }]));
  const A = pick(S.cmpA), B = pick(S.cmpB);
  const items = new Map(); for (const m of [A, B]) for (const [k, r] of m) if (!items.has(k)) items.set(k, r);
  const groups = new Map();
  for (const [k, r] of items) { const a = A.has(k) ? A.get(k).value : 0, b = B.has(k) ? B.get(k).value : 0; if (!a && !b) continue;
    const g = groups.get(r.grp) || { name: r.grp, rows: [], a: 0, b: 0 }; g.rows.push({ n: k, a, b, d: b - a, note: (B.get(k) || A.get(k)).note, sort: r.sort || 0 }); g.a += a; g.b += b; groups.set(r.grp, g); }
  const G = [...groups.values()].map((g) => ({ ...g, d: g.b - g.a })).sort((x, y) => x.d - y.d);
  const ta = G.reduce((s, g) => s + g.a, 0), tb = G.reduce((s, g) => s + g.b, 0);
  const sg = (v) => `<span class="${v > 0.5 ? 'good' : v < -0.5 ? 'bad' : 'muted'}">${v > 0.5 ? '+' : v < -0.5 ? '−' : ''}${tg(Math.abs(v))}</span>`;
  const all = G.flatMap((g) => g.rows).filter((r) => Math.abs(r.d) >= 1).sort((x, y) => x.d - y.d);
  const down = all.filter((r) => r.d < 0).slice(0, 6), up = all.filter((r) => r.d > 0).reverse().slice(0, 6);
  const sel = (id, v) => `<select id="${id}">${opts.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  if (!(S.copen instanceof Set)) S.copen = new Set(G.filter((g) => Math.abs(g.d) >= 1e6).map((g) => g.name));
  const html = head + `<div class="card"><div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><span>Было</span>${sel('cmpA', S.cmpA)}<span>→ стало</span>${sel('cmpB', S.cmpB)}<button class="btn sm" id="snapsave" style="margin-left:auto">Записать сверку на сегодня</button></div>
    <p class="note">Сверка — это снимок всех строк капитала на дату. «Сейчас» — текущие цифры без сохранения.</p></div>
    <div class="kpis"><div class="kpi"><div class="l">Было</div><div class="v" style="font-size:20px">${tg(ta)}</div></div><div class="kpi"><div class="l">Стало</div><div class="v" style="font-size:20px">${tg(tb)}</div></div>
      <div class="kpi accent"><div class="l">Изменение</div><div class="v">${sg(tb - ta)}</div><div class="n">${ta ? fmt((tb / ta - 1) * 100, 1) + '%' : ''}</div></div></div>
    <div class="grid2"><div class="card"><h2>Где просели</h2>${down.length ? down.map((r) => `<div class="cmp-r"><span>${esc(r.n)}</span><b class="bad">−${tg(-r.d)}</b></div>`).join('') : '<p class="muted">Нигде</p>'}</div>
      <div class="card"><h2>Где выросли</h2>${up.length ? up.map((r) => `<div class="cmp-r"><span>${esc(r.n)}</span><b class="good">+${tg(r.d)}</b></div>`).join('') : '<p class="muted">Нигде</p>'}</div></div>
    <div class="card"><h2>По всем строкам</h2><div class="cmp-t"><div class="cmp-h"><span></span><span>Было</span><span>Стало</span><span>Разница</span></div>
    ${G.map((g) => { const o = S.copen.has(g.name); return `<div class="cmp-g click" data-cg="${esc(g.name)}"><span>${o ? '▾' : '▸'} ${esc(g.name)}</span><span>${tg(g.a)}</span><span>${tg(g.b)}</span><b>${sg(g.d)}</b></div>`
      + (o ? g.rows.sort((x, y) => x.sort - y.sort).map((r) => `<div class="cmp-i"><span>${esc(r.n)}${r.note ? ` <span class="muted">· ${esc(r.note)}</span>` : ''}</span><span>${tg(r.a)}</span><span>${tg(r.b)}</span><span>${sg(r.d)}</span></div>`).join('') : ''); }).join('')}
    <div class="cmp-g"><b>Итого</b><b>${tg(ta)}</b><b>${tg(tb)}</b><b>${sg(tb - ta)}</b></div></div>
    <p class="note">Перевод между строками (например, продали акции — деньги пришли на счёт) даёт минус в одной строке и плюс в другой, общий капитал от этого не меняется.</p></div>`;
  $('#view').innerHTML = html;
  document.querySelectorAll('[data-mv]').forEach((b) => b.onclick = () => { S.mview = b.dataset.mv; viewMoney(); });
  $('#cmpA').onchange = (e) => { S.cmpA = e.target.value; viewMoney(); };
  $('#cmpB').onchange = (e) => { S.cmpB = e.target.value; viewMoney(); };
  document.querySelectorAll('[data-cg]').forEach((d) => d.onclick = () => { const g = d.dataset.cg; S.copen.has(g) ? S.copen.delete(g) : S.copen.add(g); viewMoney(); });
  $('#snapsave').onclick = async () => { if (!confirm('Записать сверку капитала на сегодня? Если на сегодня уже есть — перезапишется.')) return; try { const d = await capSnapSave(CAP, money); S.cmpB = d; viewMoney(); } catch (e) { alert('Не получилось: ' + (e.message || e)); } };
}

/* ---------- Выбор категории: раздел → подкатегория ---------- */
const GROUPS = [['Семья', '#e84393'], ['Бизнес', '#2e62d9'], ['Астана', '#4a69bd'], ['Квартиры', '#f0932b'], ['Доходы семьи', '#16a085'], ['Инвестиции', '#6c5ce7'], ['Вложения', '#e1b382'], ['Прочее', '#a4b0be']];
const cap = (x) => x && x.toLowerCase().trim() === 'луна' ? 'Дети' : x ? x[0].toUpperCase() + x.slice(1) : x;
async function catTree() {
  const cats = await loadCats(); const all = new Set([...Object.keys(FIXED), ...cats.map((x) => x.toLowerCase())]);
  const tree = new Map(GROUPS.map(([g]) => [g, []]));
  for (const c of all) { if (!c || SKIP.has(c) || ['sunshine', 'moon', 'forever'].includes(c)) continue; const w = where(c, 2026); if (!w) continue; const g = tree.get(w[0]); if (!g) continue; if (w[0] === 'Прочее' && !cats.includes(c)) continue; g.push({ c, label: cap(c) }); }
  tree.get('Прочее').push({ c: 'перевод', label: 'Перевод между своими (не считать)' });
  for (const g of tree.values()) g.sort((a, b) => a.label.localeCompare(b.label, 'ru', { numeric: true }));
  return tree;
}
function pickCategory(current) {
  return new Promise(async (done) => {
    const tree = await catTree(); let grp = current ? (where(current, 2026) || ['Прочее'])[0] : null; if (current === 'перевод') grp = 'Прочее';
    const box = document.createElement('div'); box.className = 'modal'; document.body.appendChild(box);
    const close = (v) => { box.remove(); done(v); };
    const draw = () => {
      box.innerHTML = `<div class="sheet"><div class="sheet-h"><b>${grp ? `<button class="back" data-back>←</button> ${grp}` : 'Категория'}</b><button class="x" data-x>✕</button></div>
      ${!grp ? `<div class="ggrid">${GROUPS.map(([g, c]) => `<button data-g="${g}" style="--c:${c}"><span class="gdot"></span>${g}<small>${tree.get(g).length}</small></button>`).join('')}</div>`
      : `<div class="sub">${tree.get(grp).map((it) => `<button data-c="${esc(it.c)}" class="${it.c === current ? 'on' : ''}">${esc(it.label)}</button>`).join('')}</div>
        <div class="row" style="margin-top:12px"><input type="text" id="newcat" placeholder="Новая подкатегория" style="flex:1"><button class="btn sm" data-new>Добавить</button></div>`}</div>`;
      box.querySelectorAll('[data-g]').forEach((b) => b.onclick = () => { grp = b.dataset.g; draw(); });
      box.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => close(b.dataset.c));
      const bk = box.querySelector('[data-back]'); if (bk) bk.onclick = () => { grp = null; draw(); };
      box.querySelector('[data-x]').onclick = () => close(null);
      const nw = box.querySelector('[data-new]'); if (nw) nw.onclick = () => { const v = $('#newcat').value.trim().toLowerCase(); if (v) close(v); };
    };
    box.onclick = (e) => { if (e.target === box) close(null); };
    draw();
  });
}
function catBtn(val, attrs) { const w = val ? where(val, 2026) : null; const g = val === 'перевод' ? 'перевод' : w ? w[0] : ''; return `<button type="button" class="catbtn ${val ? '' : 'empty'}" ${attrs}>${val ? `<small>${esc(g)}</small>${esc(cap(val))}` : 'выбрать'}</button>`; }

/* ---------- Журнал ---------- */
function catInput(val, attrs = '') { return `<input type="text" class="cat" list="cats" value="${esc(val)}" ${attrs}>`; }
async function catsList() { const c = await loadCats(); const all = [...new Set([...Object.keys(FIXED), ...c.map((x) => x.toLowerCase()), 'перевод'])].sort(); return `<datalist id="cats">${all.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`; }

const OPS_SEC = [['Бизнес', 'Бизнес'], ['Квартиры', 'Airbnb'], ['Семья', 'Расходы семьи'], ['Доходы семьи', 'Доходы семьи'], ['Астана', 'Астана'], ['Вложения', 'Вложения'], ['Инвестиции', 'Инвестиции и проекты'], ['Прочее', 'Прочее'], ['БизнесАрхив', 'Архив бизнеса до 2025']];
async function viewOps() {
  S.ops ||= {}; const o = S.ops; const LIM = 500;
  const cats = await loadCats();
  const secOf = (c) => { const w = where(c, 2026); return w ? w[0] : (SKIP.has((c || '').toLowerCase().trim()) ? 'Переводы' : null); };
  let q = sb.from('fin_tx').select('id,d,amount,category,note,account,src').eq('excluded', false).order('d', { ascending: false }).order('id', { ascending: false }).limit(LIM);
  if (o.from) q = q.gte('d', o.from);
  if (o.to) q = q.lte('d', o.to);
  if (o.cat && o.cat.startsWith('s:')) { const list = cats.filter((c) => secOf(c) === o.cat.slice(2)); q = q.in('category', list.length ? list : ['—']); }
  else if (o.cat) q = q.eq('category', o.cat);
  else if (!o.arch) q = q.not('category', 'like', 'бизнес: %');
  if (o.q) q = q.ilike('note', '%' + o.q + '%');
  const { data, error } = await q; if (error) throw error;
  const inc = data.filter((r) => r.amount > 0).reduce((a, r) => a + +r.amount, 0), out = data.filter((r) => r.amount < 0).reduce((a, r) => a + +r.amount, 0);
  const visible = cats.filter((c) => !c.startsWith('бизнес: ')).sort((a, b) => a.localeCompare(b, 'ru'));
  const opt = (v, t) => `<option value="${esc(v)}" ${o.cat === v ? 'selected' : ''}>${esc(t)}</option>`;
  const now = new Date(); const iso = (d) => d.toISOString().slice(0, 10);
  const ym = (y, m) => [iso(new Date(Date.UTC(y, m, 1))), iso(new Date(Date.UTC(y, m + 1, 0)))];
  const quick = [['Этот месяц', ym(now.getFullYear(), now.getMonth())], ['Прошлый месяц', ym(now.getFullYear(), now.getMonth() - 1)], ['Этот год', [now.getFullYear() + '-01-01', now.getFullYear() + '-12-31']], ['Всё время', ['', '']]];
  // группировка по месяцам
  const groups = []; for (const r of data) { const k = r.d.slice(0, 7); let g = groups[groups.length - 1]; if (!g || g.k !== k) groups.push(g = { k, rows: [], s: 0 }); g.rows.push(r); g.s += +r.amount; }
  const mname = (k) => { const [y, m] = k.split('-').map(Number); return cap(MONF[m - 1]) + ' ' + y; };
  $('#view').innerHTML = `<div class="top"><h1>Журнал</h1><button class="btn" id="addbtn">+ Записать наличные</button></div>
  <div class="card jf">
    <div class="jf-r"><label>С <input type="date" id="ff" value="${o.from || ''}"></label><label>по <input type="date" id="ft" value="${o.to || ''}"></label>
      <select id="fc"><option value="">Все категории</option><optgroup label="Разделы">${OPS_SEC.map(([k, t]) => opt('s:' + k, t)).join('')}</optgroup><optgroup label="Категории">${visible.map((c) => opt(c, cap(c))).join('')}</optgroup></select>
      <input type="search" id="fq" placeholder="Поиск в описании" value="${esc(o.q || '')}"></div>
    <div class="jf-r">${quick.map(([t, [a, b]]) => `<button class="pill ${(o.from || '') === a && (o.to || '') === b ? 'on' : ''}" data-qf="${a}|${b}">${t}</button>`).join('')}<button class="pill" id="fx">Сбросить</button>
      <label class="muted" style="font-size:12px;margin-left:auto"><input type="checkbox" id="fa" ${o.arch ? 'checked' : ''}> показывать архив бизнеса</label></div>
    <div class="jf-s"><span>Записей: <b>${data.length}${data.length === LIM ? '+' : ''}</b></span><span>Пришло: <b class="good">${fmt(inc)} ₸</b></span><span>Ушло: <b class="bad">${fmt(out)} ₸</b></span><span>Итого: <b>${fmt(inc + out)} ₸</b></span></div>
    ${data.length === LIM ? `<p class="note" style="margin:4px 0 0">Показаны последние ${LIM} записей — сузьте даты или категорию.</p>` : ''}
  </div>
  <div class="card jl">${groups.length ? groups.map((g) => `<div class="jm"><span>${mname(g.k)}</span><span class="${g.s < 0 ? 'bad' : 'good'}">${fmt(g.s)} ₸</span></div>${g.rows.map((r) => `<div class="jr"><span class="jd">${r.d.slice(8, 10)}.${r.d.slice(5, 7)}</span><button class="jc" data-cf="${esc(r.category || '')}" title="Показать только эту категорию">${esc(cap(r.category || '—'))}</button><span class="jn">${esc(r.note || '')}${r.account && r.account !== 'journal' ? ` · <i>${esc(r.account)}</i>` : ''}</span><b class="ja ${r.amount < 0 ? 'bad' : 'good'}">${r.amount > 0 ? '+' : ''}${fmt(r.amount)}</b><button class="jx" data-del="${r.id}" title="Удалить">✕</button></div>`).join('')}`).join('') : '<p class="muted" style="padding:16px">Ничего не найдено.</p>'}</div>`;
  const reload = () => { S.ops = { from: $('#ff').value, to: $('#ft').value, cat: $('#fc').value, q: $('#fq').value.trim(), arch: $('#fa').checked }; viewOps(); };
  ['#ff', '#ft', '#fc', '#fq', '#fa'].forEach((id) => $(id).onchange = reload);
  document.querySelectorAll('[data-qf]').forEach((b) => b.onclick = () => { const [a, c] = b.dataset.qf.split('|'); $('#ff').value = a; $('#ft').value = c; reload(); });
  document.querySelectorAll('[data-cf]').forEach((b) => b.onclick = () => { S.ops.cat = b.dataset.cf; viewOps(); });
  $('#fx').onclick = () => { S.ops = {}; viewOps(); };
  $('#addbtn').onclick = () => addRecord();
  document.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (!confirm('Удалить операцию?')) return;
    const { error } = await sb.from('fin_tx').delete().eq('id', b.dataset.del);
    if (error) return toast(errText(error)); invalidate(); viewOps();
  });
}

const QUICK = { '-1': ['закуп', 'зп', 'ремонт 39', 'приложение', 'футбол', 'уборка', 'продукты', 'дом', 'луна'], '1': ['продажи', 'аренда 3', 'аренда 11', 'аренда 28', 'аренда 47', 'аренда 57', 'аренда 76', 'астана'] };
const QLABEL = { 'зп': 'Зарплата сотрудникам', 'продажи': 'Инкассация с магазинов', 'ремонт 39': 'Ремонт 39', 'уборка': 'Уборка Airbnb' };
const qlabel = (c) => QLABEL[c] || (/^аренда \d+$/.test(c) ? 'Airbnb кв ' + c.slice(7) : cap(c));
function addRecord() {
  let cat = '', sign = -1, cash = true;
  const box = document.createElement('div'); box.className = 'modal'; document.body.appendChild(box);
  const draw = () => {
    box.innerHTML = `<div class="sheet"><div class="sheet-h"><b>Записать наличные</b><button class="x" data-x>✕</button></div>
    <div class="seg" style="margin-bottom:10px;max-width:none"><button data-s="-1" class="${sign < 0 ? 'on' : ''}">Потратили</button><button data-s="1" class="${sign > 0 ? 'on' : ''}">Получили</button></div>
    <input type="text" id="ra" inputmode="decimal" placeholder="Сколько, ₸" class="big" value="${box.dataset.a || ''}">
    <div class="frm-l">На что</div>
    <div class="ac"><input type="text" id="rq" placeholder="Начните писать: аре, прод, зп…" autocomplete="off" value="${esc(box.dataset.q || '')}"><div class="ac-l" id="rql"></div></div>
    <div class="sub">${QUICK[sign].map((c) => `<button data-q="${c}" class="${c === cat ? 'on' : ''}">${qlabel(c)}</button>`).join('')}<button data-other class="${cat && !QUICK[sign].includes(cat) ? 'on' : ''}">${cat && !QUICK[sign].includes(cat) ? cap(cat) : 'Другое…'}</button></div>
    <div class="muted" style="font-size:12px;margin-top:10px">Здесь записываем только наличные — остаток «Наличные» изменится сам. Карты и счета приходят из выписок.</div>
    <div class="frm"><label>Когда</label><input type="date" id="rd" value="${box.dataset.d || new Date().toISOString().slice(0, 10)}"></div>
    <div class="frm"><label>Заметка</label><input type="text" id="rn" placeholder="необязательно" value="${esc(box.dataset.n || '')}"></div>
    <button class="btn" id="rsave" style="width:100%;margin-top:12px">Записать</button></div>`;
    const keep = () => { box.dataset.a = $('#ra').value; box.dataset.d = $('#rd').value; box.dataset.n = $('#rn').value; box.dataset.q = ''; };
    // подсказки: чем больше букв, тем короче список
    const norm = (x) => x.toLowerCase().replace(/ё/g, 'е').trim();
    const showAc = async () => {
      const q = norm($('#rq').value); const L = $('#rql'); if (!q) { L.innerHTML = ''; return; }
      const all = (await loadCats()).filter((c) => !c.startsWith('бизнес: ') && !SKIP.has(norm(c)));
      const uniq = [...new Map(all.map((c) => [norm(c), c])).values()];
      const words = (c) => norm(cap(c) + ' ' + c).split(/\s+/);
      const hit = uniq.filter((c) => norm(cap(c)).includes(q) || norm(c).includes(q) || (c === 'продажи' && 'инкассация'.includes(q)));
      hit.sort((a, b) => (words(b).some((w) => w.startsWith(q)) - words(a).some((w) => w.startsWith(q))) || a.localeCompare(b, 'ru', { numeric: true }));
      const exact = uniq.some((c) => norm(c) === q);
      L.innerHTML = hit.slice(0, 8).map((c) => `<button data-ac="${esc(c)}">${esc(cap(c))}${qlabel(c) !== cap(c) ? ` <span class="muted">· ${esc(qlabel(c))}</span>` : ''}</button>`).join('') + (!exact && !hit.length ? `<button data-ac="${esc(q)}" class="ac-new">+ новая категория «${esc(q)}»</button>` : '');
      L.querySelectorAll('[data-ac]').forEach((b) => b.onmousedown = b.onclick = (e) => { e.preventDefault(); keep(); cat = b.dataset.ac; draw(); });
    };
    $('#rq').oninput = showAc; $('#rq').onkeydown = (e) => { if (e.key === 'Enter') { const f = $('#rql [data-ac]'); if (f) f.click(); } };
    if ($('#rq').value) showAc();
    box.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { keep(); sign = +b.dataset.s; cat = ''; draw(); });
    box.querySelectorAll('[data-q]').forEach((b) => b.onclick = () => { keep(); cat = b.dataset.q; draw(); });
    box.querySelector('[data-other]').onclick = async () => { keep(); const c = await pickCategory(cat); if (c) cat = c; draw(); };
    box.querySelector('[data-x]').onclick = () => box.remove();
    $('#rsave').onclick = async () => {
      const a = F.parseAmount($('#ra').value); if (!a) return toast('Напишите сумму'); if (!cat) return toast('Выберите, на что');
      const amount = sign * Math.abs(a); $('#rsave').disabled = true;
      const { error } = await sb.from('fin_tx').insert({ d: $('#rd').value, amount, category: cat, note: $('#rn').value.trim(), account: cash ? 'Наличные' : '', src: 'manual' });
      if (error) { $('#rsave').disabled = false; return toast(errText(error)); }
      if (cash) { const { data: bal } = await sb.from('fin_balances').select('value').eq('account', 'Наличные').single(); if (bal) await sb.from('fin_balances').update({ value: +bal.value + amount, as_of: new Date().toISOString().slice(0, 10) }).eq('account', 'Наличные'); S.balances = null; }
      invalidate(); box.remove(); toast('Записано'); render();
    };
  };
  box.onclick = (e) => { if (e.target === box) box.remove(); };
  draw(); setTimeout(() => $('#ra') && $('#ra').focus(), 50);
}
async function viewHelp() {
  $('#view').innerHTML = `<div class="top"><h1>Как пользоваться</h1></div>
  <div class="card help"><h2>Три правила</h2>
    <div class="hstep"><b>1</b><div><b>Потратили или получили наличные — сразу запишите.</b><br>Круглая кнопка «+» внизу справа → сумма → на что → «Записать». Остаток наличных пересчитается сам.</div></div>
    <div class="hstep"><b>2</b><div><b>Карты и счета руками не вводим.</b><br>Раз в неделю или месяц скачайте выписку в приложении банка и загрузите её в «Импорт выписок». Операции разложатся по категориям, повторно ничего не запишется.</div></div>
    <div class="hstep"><b>3</b><div><b>Перевод между своими счетами — не расход.</b><br>С карты на депозит, со счёта ИП на карту, друг другу — приложение это понимает само и в траты не считает.</div></div></div>
  <div class="card help"><h2>Где что смотреть</h2>
    <p><b>Обзор → Семья</b> — сколько пришло, сколько потратили и сколько осталось за месяц. Главная цифра — «Прирост капитала»: плюс — богатеем, минус — проедаем.</p>
    <p><b>Обзор → Бизнес</b> — выручка магазинов, на что она уходит и сколько денег остаётся (это не рентабельность: закуп считается по оплате).</p>
    <p><b>Капитал</b> — всё, что у нас есть: деньги на счетах, квартиры, товар, акции.</p>
    <p><b>Airbnb</b> — сколько каждая квартира должна приносить и сколько приносит.</p>
    <p><b>Журнал</b> — все записи подряд. Ошиблись — удалите запись крестиком и запишите заново.</p>
    <p><b>Как раньше</b> — те же таблицы, что были в Google-таблице.</p></div>
  <div class="card help"><h2>Что считается чем</h2>
    <p><b>Расходы семьи</b> — еда, дом, дети, здоровье, машина, одежда, развлечения.</p>
    <p><b>Расходы бизнеса</b> — закуп, зарплаты, аренда магазинов, упаковка, реклама, налоги.</p>
    <p><b>Инвестиции</b> — акции, ремонт квартир, приложение, футбол, Sam Lincoln. Это не траты: деньги переходят в капитал.</p>
    <p>Если непонятно, куда отнести, — выберите «Другое…» → «Прочее» и напишите заметку. Потом поправим.</p></div>`;
}

/* ---------- Загрузка выписки ---------- */
async function sha(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join(''); }
let pdfjsLib = null;
async function pdfLines(buf) {
  if (!pdfjsLib) { pdfjsLib = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs'); pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs'; }
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise; const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const pg = await doc.getPage(p); const tc = await pg.getTextContent();
    const items = tc.items.filter((i) => i.str.trim()).map((i) => { const [a, b, , d, e, f] = i.transform; const rot = Math.abs(b) > Math.abs(a); return rot ? { s: i.str, x: f * Math.sign(b), y: Math.round(e * Math.sign(b)), w: i.width } : { s: i.str, x: e, y: Math.round(f), w: i.width }; });
    const rows = [];
    for (const it of items.sort((a, b) => b.y - a.y)) { let r = rows.find((r) => Math.abs(r.y - it.y) <= 2); if (!r) { r = { y: it.y, c: [] }; rows.push(r); } r.c.push(it); }
    for (const r of rows.sort((a, b) => b.y - a.y)) out.push({ page: p, y: r.y, cells: r.c.sort((a, b) => a.x - b.x).map((i) => ({ s: i.s.trim(), x: i.x, r: i.x + i.w })) });
  }
  return out;
}
let xlsxReady = null;
function loadXlsx() { return xlsxReady ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js'; s.onload = ok; s.onerror = () => no(new Error('Не загрузилась библиотека Excel')); document.head.appendChild(s); }); }

function guessCategory(desc, rules, hist) {
  const d = String(desc || '').toLowerCase();
  let best = null; for (const r of rules) if (d.includes(r.pattern) && (!best || r.pattern.length > best.pattern.length)) best = r;
  if (best) return { category: best.category, how: 'правило «' + best.pattern + '»' };
  const k = merchantKey(desc); if (k && hist.has(k)) return { category: hist.get(k), how: 'как раньше' };
  return { category: '', how: '' };
}
function merchantKey(desc) {
  const w = F.normDesc(desc).split(' ').filter((x) => x.length > 2 && !/^(покупка|перевод|платеж|пополнение|almaty|kz|оплата|за|по|сумма|обработке|ип|тоо|ао)$/.test(x));
  return w.slice(0, 2).join(' ');
}

async function readFile(file) {
  const buf = await file.arrayBuffer(); const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) {
    const L = await pdfLines(buf);
    const info = F.detectAccount(L.slice(0, 80).map((l) => l.cells.map((c) => c.s).join(' ')).join(' | '));
    return { kind: 'bank', tx: F.parseLines(L), info };
  }
  await loadXlsx();
  const wb = XLSX.read(buf, { cellDates: false });
  // финка: берём листы «Журнал» и «до 2025»
  const jsheets = wb.SheetNames.filter((n) => /^(журнал|до 2025)$/i.test(n.trim()));
  if (jsheets.length) {
    let tx = []; for (const n of jsheets) { const r = F.parseRows(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' })); tx = tx.concat(r.tx); }
    return { kind: 'journal', tx, info: { bank: 'Финка' } };
  }
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
  const info = F.detectAccount(rows.slice(0, 20).flat().join(' '));
  const r = F.parseRows(rows); return { kind: r.kind, tx: r.tx, info };
}

async function viewImport() {
  const [B, dl] = await Promise.all([loadBalances(), catsList()]);
  const L = S.imps || [];
  let html = `${dl}<div class="top"><h1>Загрузить выписки</h1></div>
  <div class="card"><div class="drop" id="drop"><b>Перетащите файлы сюда или нажмите</b><div class="note">Можно сразу несколько. PDF или Excel из Kaspi, Freedom, Halyk; CSV; выгрузка финки (xlsx) — для истории</div></div><input type="file" id="fi" accept=".pdf,.xlsx,.xls,.csv" multiple hidden></div>`;
  if (L.length > 1) {
    const ready = L.filter((I) => I.kind === 'journal' || I.account);
    const n = ready.reduce((a, I) => a + I.rows.filter((r) => r.include && !r.dup).length, 0);
    html += `<div class="card row"><button class="btn" id="saveall" ${!n ? 'disabled' : ''}>Сохранить все файлы (${n})</button>${ready.length < L.length ? `<span class="warn">у ${L.length - ready.length} файл(ов) не выбран счёт — они не сохранятся</span>` : ''}<button class="btn sec sm" id="cancelall">Отменить все</button></div>`;
  }
  L.forEach((I, f) => {
    const accOpts = B.map((b) => `<option ${b.account === I.account ? 'selected' : ''}>${esc(b.account)}</option>`).join('');
    const acc = B.find((b) => b.account === I.account);
    const usd = acc && acc.currency !== 'KZT';
    const inc = I.rows.filter((r) => r.include && !r.dup);
    const noCat = inc.filter((r) => !r.category).length;
    const open = I.open !== false;
    html += `<div class="card" data-f="${f}"><h2 class="click" data-tog="${f}" style="cursor:pointer">${open ? '▾' : '▸'} ${esc(I.fileName)}</h2>
    <div class="row">${I.kind === 'journal' ? `<span class="chip ok">${I.biz ? 'архив магазинов — пойдёт во вкладку «Бизнес», только до 2026 года' : 'финка — категории из файла'}</span>` : `<label>Счёт <select data-acc="${f}"><option value="">— выберите —</option>${accOpts}</select></label>`}
    ${usd ? `<label>Курс ${esc(acc.currency)} <input type="text" data-rate="${f}" inputmode="decimal" value="${I.rate || ''}" style="width:90px"></label>` : ''}
    <span class="muted">${I.rows.length} операций · новых ${I.rows.filter((r) => !r.dup).length} · уже загружено ${I.rows.filter((r) => r.dup).length}</span></div>
    ${I.info && I.info.bank ? `<p class="note">Определено: ${esc(I.info.bank)}${I.info.ident ? ' · ' + esc(I.info.ident) : ''}</p>` : ''}
    ${closingNote(I, acc)}
    ${acc && acc.kind === 'ip' ? '<p class="note">Счёт ИП: к каждому расходу автоматически добавится такая же сумма в «продажи» — как вы ведёте финку.</p>' : ''}
    ${I.rows.some((r) => r.old) ? `<p class="note warn">Операции до ${new Date(CUTOFF).toLocaleDateString('ru-RU')} уже учтены в финке — по умолчанию сняты галочки.</p>` : ''}
    <div class="row" style="margin:10px 0"><button class="btn" data-save="${f}" ${!inc.length || (I.kind !== 'journal' && !I.account) ? 'disabled' : ''}>Сохранить ${inc.length}</button>${noCat ? `<span class="warn">без категории: ${noCat}</span>` : ''}<button class="btn sec sm" data-all="${f}">Отметить все новые</button><button class="btn sec sm" data-none="${f}">Снять все</button><button class="btn sec sm" data-cancel="${f}">Убрать файл</button></div>
    ${open ? `<div class="tw"><table><thead><tr><th></th><th>Дата</th><th>Сумма</th><th>Категория</th><th style="text-align:left">Описание</th></tr></thead><tbody>
    ${I.rows.slice(0, 1500).map((r, i) => `<tr class="${r.dup ? 'dup' : r.old ? 'old' : ''}"><td><input type="checkbox" data-i="${f}:${i}" ${r.include && !r.dup ? 'checked' : ''} ${r.dup ? 'disabled' : ''}></td><td>${r.date.split('-').reverse().join('.')}</td><td class="${r.amount < 0 ? 'bad' : 'good'}">${fmt(r.amount, r.amount % 1 ? 2 : 0)}</td><td>${catBtn(r.category, `data-c="${f}:${i}"`)}${r.how ? `<div class="note" style="margin:0;font-size:10px">${esc(r.how)}</div>` : ''}</td><td class="l">${esc(r.desc)}</td></tr>`).join('')}
    </tbody></table></div>${I.rows.length > 1500 ? `<p class="note">Показаны первые 1500 строк из ${I.rows.length}; сохранятся все отмеченные.</p>` : ''}` : ''}</div>`;
  });
  $('#view').innerHTML = html;
  const fi = $('#fi'), drop = $('#drop');
  drop.onclick = () => fi.click();
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files.length) startImport([...e.dataTransfer.files]); };
  fi.onchange = () => { if (fi.files.length) startImport([...fi.files]); };
  const at = (v) => { const [f, i] = String(v).split(':').map(Number); return [L[f], f, i]; };
  document.querySelectorAll('[data-tog]').forEach((h) => h.onclick = () => { const I = L[h.dataset.tog]; I.open = I.open === false; viewImport(); });
  document.querySelectorAll('select[data-acc]').forEach((s) => s.onchange = async () => { const I = L[s.dataset.acc]; I.account = s.value; await markDups(I); viewImport(); });
  document.querySelectorAll('input[data-rate]').forEach((s) => s.onchange = () => { L[s.dataset.rate].rate = F.parseAmount(s.value); });
  document.querySelectorAll('input[data-i]').forEach((c) => c.onchange = () => { const [I, , i] = at(c.dataset.i); I.rows[i].include = c.checked; });
  document.querySelectorAll('button[data-c]').forEach((c) => c.onclick = async () => { const [I, f, i] = at(c.dataset.c); const r = I.rows[i]; const v = await pickCategory(r.category); if (!v) return; r.category = v; r.changed = true; r.how = 'вручную'; propagate(r, f); viewImport(); });
  document.querySelectorAll('[data-all]').forEach((b) => b.onclick = () => { L[b.dataset.all].rows.forEach((r) => { if (!r.dup) r.include = true; }); viewImport(); });
  document.querySelectorAll('[data-none]').forEach((b) => b.onclick = () => { L[b.dataset.none].rows.forEach((r) => { r.include = false; }); viewImport(); });
  document.querySelectorAll('[data-cancel]').forEach((b) => b.onclick = () => { L.splice(+b.dataset.cancel, 1); viewImport(); });
  document.querySelectorAll('[data-save]').forEach((b) => b.onclick = async () => { b.disabled = true; const I = L[+b.dataset.save]; const msg = await saveImport(I, b); if (msg) { S.imps = L.filter((x) => x !== I); toast(msg); } viewImport(); });
  if ($('#cancelall')) $('#cancelall').onclick = () => { S.imps = []; viewImport(); };
  if ($('#saveall')) $('#saveall').onclick = async () => {
    const btn = $('#saveall'); btn.disabled = true; let total = 0, files = 0;
    for (const I of L.filter((I) => I.kind === 'journal' || I.account)) { btn.textContent = 'Сохраняю ' + I.fileName + '…'; const msg = await saveImport(I, btn); if (msg === null) break; total += I.added || 0; files++; S.imps = S.imps.filter((x) => x !== I); }
    toast(`Сохранено файлов: ${files}, операций: ${total}`); viewImport();
  };
}
function propagate(r, f) {
  // такая же категория для таких же продавцов во всех загруженных файлах
  const k = merchantKey(r.desc); if (!k) return;
  let n = 0;
  (S.imps || []).forEach((I, ff) => I.rows.forEach((x, i) => { if (x !== r && !x.changed && merchantKey(x.desc) === k) { x.category = r.category; x.how = 'как строка выше'; n++; const inp = document.querySelector(`input[data-c="${ff}:${i}"]`); if (inp) inp.value = r.category; } }));
  if (n) toast(`Ещё ${n} таких же — тоже «${r.category}»`);
}
async function startImport(files) {
  const drop = $('#view').querySelector('.drop');
  S.imps = S.imps || [];
  const [rules, B] = await Promise.all([loadRules(true), loadBalances()]);
  const hist = new Map();
  { const { data } = await sb.from('fin_tx').select('note,category').eq('src', 'import').order('id', { ascending: false }).limit(5000); for (const h of data || []) { const k = merchantKey(h.note); if (k && !hist.has(k)) hist.set(k, h.category); } }
  const bad = [];
  for (const [n, file] of files.entries()) {
    drop.innerHTML = `<b>Читаю ${n + 1} из ${files.length}: ${esc(file.name)}…</b>`;
    try {
      const parsed = await readFile(file);
      if (!parsed.tx.length) { bad.push(file.name); continue; }
      let account = '';
      if (parsed.kind === 'journal') account = 'Журнал';
      else if (parsed.info && parsed.info.ident) { const b = B.find((b) => (b.ident || '').split(' ').includes(parsed.info.ident)); if (b) account = b.account; }
      const biz = parsed.kind === 'journal' && /sun\s*shine|moon|мун|саншайн/i.test(file.name);
      if (biz) parsed.tx = parsed.tx.filter((t) => t.date < '2026-01-01');
      const I = {
        fileName: file.name, kind: parsed.kind, biz, info: parsed.info, account, rate: null, open: files.length === 1,
        rows: parsed.tx.map((t) => { const g = parsed.kind === 'journal' ? { category: t.category, how: '' } : guessCategory(t.desc, rules, hist); const old = parsed.kind !== 'journal' && t.date < CUTOFF; return { ...t, ...g, include: !old, old }; })
      };
      await markDups(I);
      S.imps.push(I);
    } catch (e) { bad.push(file.name + ' (' + errText(e) + ')'); }
  }
  if (bad.length) toast('Не нашла операций: ' + bad.join(', ') + '. Пришлите в чат — доработаю разбор.');
  viewImport();
}
async function markDups(I) {
  if (!I) return;
  const acc = I.kind === 'journal' ? 'journal' : I.account; if (!acc) { I.rows.forEach((r) => { r.dup = false; }); return; }
  const keys = await Promise.all(F.keys(I.rows.map((r) => ({ ...r, desc: I.kind === 'journal' ? r.category + ' ' + r.desc : r.desc })), acc).map(sha));
  I.rows.forEach((r, i) => { r.hash = keys[i]; });
  const found = new Set();
  for (let i = 0; i < keys.length; i += 150) { const { data, error } = await sb.from('fin_tx').select('hash').in('hash', keys.slice(i, i + 150)); if (error) throw error; data.forEach((d) => found.add(d.hash)); }
  I.rows.forEach((r) => { r.dup = found.has(r.hash); });
  if (I.kind !== 'journal') await matchNotes(I);
}
/* заметки из чата («отправила Айнуре 250 000 на закуп») находят свою операцию в выписке по сумме и дате */
async function matchNotes(I) {
  const { data: notes, error } = await sb.from('fin_notes').select('*').is('matched_hash', null);
  if (error || !notes || !notes.length) return;
  const used = new Set();
  for (const n of notes) {
    const nd = new Date(n.d);
    const tol = /\$/.test(n.note || '') ? Math.abs(+n.amount) * 0.04 : 1; // долларовая заметка: курс банка отличается
    const r = I.rows.find((r) => !r.dup && !r.noteId && Math.abs(Math.abs(r.amount) - Math.abs(+n.amount)) < tol && Math.sign(r.amount) === Math.sign(+n.amount) && Math.abs((new Date(r.date) - nd) / 864e5) <= 10);
    if (r && !used.has(n.id)) { used.add(n.id); r.category = n.category; r.noteId = n.id; r.noteText = n.note; r.how = 'по вашей заметке: ' + n.note; }
  }
}
function closingNote(I, acc) {
  const c = I.info && I.info.closing; if (c === undefined || c === null || !acc) return '';
  if (!acc.auto_update) return `<p class="note">Остаток по выписке ${tg(c)} — у счёта «${esc(acc.account)}» автообновление выключено.</p>`;
  if (acc.as_of && I.info.closingDate && I.info.closingDate < acc.as_of) return `<p class="note">Остаток по выписке ${tg(c)} на ${I.info.closingDate.split('-').reverse().join('.')} старее текущего — не трогаю.</p>`;
  return `<p class="note good">Остаток «${esc(acc.account)}» обновится: ${tg(c)}${I.info.closingDate ? ' на ' + I.info.closingDate.split('-').reverse().join('.') : ''}.</p>`;
}
/* сохраняет один файл; возвращает текст для подсказки или null при ошибке */
async function saveImport(I, btn) {
  const B = S.balances || [];
  const acc = B.find((b) => b.account === I.account);
  const rate = acc && acc.currency !== 'KZT' ? I.rate : 1;
  if (acc && acc.currency !== 'KZT' && !rate) { toast('Укажите курс ' + acc.currency + ' для ' + I.fileName); return null; }
  const sel = I.rows.filter((r) => r.include && !r.dup);
  const out = [];
  const src = I.kind === 'journal' ? 'journal' : 'import';
  for (const r of sel) {
    const amount = Math.round(r.amount * rate * 100) / 100;
    const note = r.desc + (rate !== 1 ? ` (${acc.currency} ${fmt(r.amount, 2)} по ${rate})` : '') + (r.noteText ? ' · ' + r.noteText : '');
    out.push({ d: r.date, amount, category: (I.biz ? 'бизнес: ' : '') + (r.category || ''), note, account: I.kind === 'journal' ? '' : I.account, src: I.biz ? 'biz-journal' : src, hash: r.hash });
    if (acc && acc.kind === 'ip' && amount < 0 && !SKIP.has(r.category)) out.push({ d: r.date, amount: -amount, category: 'продажи', note: 'под расход с ' + I.account + ': ' + r.desc, account: I.account, src, hash: r.hash + '|ip' });
  }
  const { data: batch } = await sb.from('fin_batches').insert({ file_name: I.fileName, account: I.account || 'Журнал', rows_total: I.rows.length, rows_dup: I.rows.filter((r) => r.dup).length }).select('id').single();
  let added = 0;
  for (let i = 0; i < out.length; i += 500) {
    if (btn) btn.textContent = `Сохраняю… ${i}/${out.length}`;
    const chunk = out.slice(i, i + 500).map((r) => ({ ...r, batch_id: batch && batch.id }));
    const { data, error } = await sb.from('fin_tx').upsert(chunk, { onConflict: 'hash', ignoreDuplicates: true }).select('id');
    if (error) { toast('Ошибка в ' + I.fileName + ': ' + errText(error)); return null; }
    added += data.length;
  }
  if (batch) await sb.from('fin_batches').update({ rows_added: added }).eq('id', batch.id);
  for (const r of sel) if (r.noteId) await sb.from('fin_notes').update({ matched_hash: r.hash }).eq('id', r.noteId);
  const newRules = new Map();
  for (const r of sel) if (r.changed && r.category) { const k = merchantKey(r.desc); if (k && k.length >= 4) newRules.set(k, r.category); }
  if (newRules.size) await sb.from('fin_rules').upsert([...newRules].map(([pattern, category]) => ({ pattern, category, updated_at: new Date().toISOString() })), { onConflict: 'pattern' });
  let balMsg = '';
  const c = I.info && I.info.closing;
  if (acc && c !== undefined && c !== null && acc.auto_update && !(acc.as_of && I.info.closingDate && I.info.closingDate < acc.as_of)) {
    const { error } = await sb.from('fin_balances').update({ value: c, as_of: I.info.closingDate || new Date().toISOString().slice(0, 10) }).eq('account', acc.account);
    if (!error) { balMsg = `, остаток «${acc.account}» обновлён`; S.balances = null; }
  }
  invalidate(); I.added = added;
  return `Сохранено ${added} операций${newRules.size ? `, запомнила ${newRules.size} правил` : ''}${balMsg}`;
}

/* ---------- Настройки ---------- */
async function viewSet() {
  const [{ data: M }, R, { data: Bt }] = await Promise.all([sb.from('fin_members').select('*').order('added_at'), loadRules(true), sb.from('fin_batches').select('*').order('id', { ascending: false }).limit(15)]);
  $('#view').innerHTML = `<div class="top"><h1>Настройки</h1><button class="btn sec sm" id="out">Выйти</button></div>
  <div class="card"><h2>Доступ</h2><table><tbody>${M.map((m) => `<tr><td>${esc(m.name || '')}</td><td class="l">${esc(m.email)}</td><td>${m.email === S.me.email ? '<span class="chip">вы</span>' : `<button class="btn sm sec" data-rm="${esc(m.email)}">Убрать</button>`}</td></tr>`).join('')}</tbody></table>
  <div class="row" style="margin-top:8px"><input type="text" id="mn" placeholder="Имя" style="width:120px"><input type="email" id="me" placeholder="Почта, с которой входит в Silver" style="flex:1"><button class="btn sm" id="ma">Дать доступ</button></div>
  <p class="note">Человек входит той же почтой и паролем, что в Silver. Без этого списка данные не видны никому.</p></div>
  <div class="card"><h2>Последние загрузки</h2><div class="tw"><table><thead><tr><th>Файл</th><th>Счёт</th><th>Добавлено</th><th>Дубли</th><th>Когда</th></tr></thead><tbody>${(Bt || []).map((b) => `<tr><td class="l">${esc(b.file_name)}</td><td>${esc(b.account)}</td><td>${b.rows_added ?? ''}</td><td>${b.rows_dup ?? ''}</td><td>${new Date(b.created_at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${esc((b.created_by || '').split('@')[0])}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="card"><h2>Правила категорий</h2><p class="note" style="margin-top:0">Если в описании операции встречается текст слева — ставится категория справа. Новые правила добавляются сами, когда вы меняете категорию при загрузке.</p>
  <div class="tw"><table><tbody>${R.map((r) => `<tr><td class="l">${esc(r.pattern)}</td><td>${catInput(r.category, `data-rule="${esc(r.pattern)}"`)}</td><td><button class="btn sm sec" data-rdel="${esc(r.pattern)}">✕</button></td></tr>`).join('')}</tbody></table></div>
  <div class="row" style="margin-top:8px"><input type="text" id="rp" placeholder="текст в описании" style="flex:1">${catInput('', 'id="rc" placeholder="категория"')}<button class="btn sm" id="ra">Добавить</button></div></div>
  <div class="card"><h2>Резервная копия</h2><p class="note" style="margin-top:0">Раз в неделю копия уходит в Google Диск автоматически. Здесь можно скачать всё сейчас.</p><button class="btn sec" id="exp">Скачать все операции (CSV)</button></div>
  ${await catsList()}`;
  $('#out').onclick = async () => { await sb.auth.signOut(); renderLogin(); };
  $('#ma').onclick = async () => { const email = $('#me').value.trim().toLowerCase(); if (!email) return; const { error } = await sb.from('fin_members').insert({ email, name: $('#mn').value.trim() || null }); if (error) return toast(errText(error)); toast('Доступ выдан'); viewSet(); };
  document.querySelectorAll('[data-rm]').forEach((b) => b.onclick = async () => { if (!confirm('Убрать доступ у ' + b.dataset.rm + '?')) return; const { error } = await sb.from('fin_members').delete().eq('email', b.dataset.rm); if (error) return toast(errText(error)); viewSet(); });
  document.querySelectorAll('input[data-rule]').forEach((i) => i.onchange = async () => { const { error } = await sb.from('fin_rules').update({ category: i.value.trim().toLowerCase(), updated_at: new Date().toISOString() }).eq('pattern', i.dataset.rule); toast(error ? errText(error) : 'Сохранено'); });
  document.querySelectorAll('[data-rdel]').forEach((b) => b.onclick = async () => { const { error } = await sb.from('fin_rules').delete().eq('pattern', b.dataset.rdel); if (error) return toast(errText(error)); viewSet(); });
  $('#ra').onclick = async () => { const p = $('#rp').value.trim().toLowerCase(), c = $('#rc').value.trim().toLowerCase(); if (!p || !c) return; const { error } = await sb.from('fin_rules').upsert({ pattern: p, category: c }); if (error) return toast(errText(error)); viewSet(); };
  $('#exp').onclick = async () => {
    toast('Готовлю файл…');
    const all = await fetchAll(() => sb.from('fin_tx').select('d,amount,category,note,account,src,created_at').order('d').order('id'));
    const csv = '﻿Дата;Сумма;Категория;Описание;Счёт;Источник;Добавлено\n' + all.map((r) => [r.d, String(r.amount).replace('.', ','), r.category, r.note, r.account, r.src, r.created_at].map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(';')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `finansy-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  };
}

sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') renderLogin(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();

/* свайп от левого края открывает меню, свайп влево — закрывает */
(function () {
  if (window.__finSwipe) return; window.__finSwipe = true;
  let x0 = null, y0 = 0, edge = false;
  document.addEventListener('touchstart', (e) => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; edge = x0 < 40; }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (x0 === null) return; const t = e.changedTouches[0]; const dx = t.clientX - x0, dy = Math.abs(t.clientY - y0); const open = document.body.classList.contains('nav-open'); x0 = null;
    if (dy > Math.abs(dx) * 0.7) return;
    if (!open && edge && dx > 50) document.body.classList.add('nav-open');
    else if (open && dx < -50) document.body.classList.remove('nav-open');
  }, { passive: true });
})();
