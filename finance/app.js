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
  'акции': ['Инвестиции', 'Акции и Форекс'], 'deep инв': ['Инвестиции', 'Deep, Адеми, Regnote, крипта'], 'адеми инв': ['Инвестиции', 'Deep, Адеми, Regnote, крипта'], 'инвеств regnote': ['Инвестиции', 'Deep, Адеми, Regnote, крипта'], 'крипта': ['Инвестиции', 'Deep, Адеми, Regnote, крипта'],
  'астана инв': ['Прочее', 'Астана инв'], 'онкоцентр инв': ['Прочее', 'Онкоцентр инв'], 'forever инв': ['Прочее', 'Forever инв'], 'лиза долг': ['Прочее', 'Лиза долг'],
  'приложение': ['Проекты', 'Приложение'], 'футбол': ['Проекты', 'Футбол'], 'sam linkoln': ['Проекты', 'Sam Lincoln'],
  'продукты': ['Семья', 'Продукты'], 'кафе': ['Семья', 'Кафе'], 'здоровье': ['Семья', 'Здоровье'], 'дом': ['Семья', 'Дом'], 'няня': ['Семья', 'Няня'], 'луна': ['Семья', 'Луна'], 'подарки': ['Семья', 'Подарки'], 'одежда': ['Семья', 'Одежда'], 'электроника': ['Семья', 'Электроника'], 'развлечения': ['Семья', 'Развлечения'], 'красота': ['Семья', 'Красота'], 'машина': ['Семья', 'Машина'], 'транспорт': ['Семья', 'Транспорт'], 'ипотека': ['Семья', 'Ипотека'],
  'зарплата': ['Доходы семьи', 'Зарплата и бонусы'], 'бонусы': ['Доходы семьи', 'Зарплата и бонусы']
};
function where(cat, y) {
  cat = (cat || '').toLowerCase().trim();
  if (FIXED[cat]) return FIXED[cat];
  let m = cat.match(/^аренда (\d+)$/); if (m) return ['Квартиры', 'Аренда · кв ' + m[1]];
  m = cat.match(/^ремонт (\d+)$/); if (m) return ['Вложения', 'Ремонт · кв ' + m[1]];
  if (SKIP.has(cat)) return null;
  if (['sunshine', 'moon', 'forever'].includes(cat)) return y < 2026 ? ['Бизнес', 'Прибыль (как записано)'] : null;
  return ['Прочее', cat || '(без категории)'];
}
const SECTIONS = ['Бизнес', 'Астана', 'Квартиры', 'Доходы семьи', 'Семья', 'Проекты', 'Вложения', 'Инвестиции', 'Прочее'];
const TOTALS = [['Заработали', ['Бизнес', 'Астана', 'Квартиры', 'Доходы семьи']], ['Семья и проекты', ['Семья', 'Проекты']], ['Осталось', ['Бизнес', 'Астана', 'Квартиры', 'Доходы семьи', 'Семья', 'Проекты']]];

/* ---------- данные ---------- */
async function fetchAll(make) {
  const out = []; for (let from = 0; ; from += 1000) { const { data, error } = await make().range(from, from + 999); if (error) throw error; out.push(...data); if (data.length < 1000) break; } return out;
}
async function loadMonthly(force) { if (S.monthly && !force) return S.monthly; S.monthly = await fetchAll(() => sb.from('fin_monthly').select('y,m,category,amount')); return S.monthly; }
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
  home: '<path d="M12 3a9 9 0 1 0 9 9h-9z" fill="currentColor"/><path d="M14 1.1V10h8.9A9 9 0 0 0 14 1.1z" fill="currentColor" opacity=".55"/>',
  an: '<circle cx="8" cy="9" r="5" fill="currentColor"/><circle cx="17" cy="7" r="3.3" fill="currentColor" opacity=".6"/><circle cx="16" cy="17" r="4.3" fill="currentColor" opacity=".8"/>',
  money: '<rect x="2" y="6" width="20" height="13" rx="3" fill="currentColor" opacity=".85"/><rect x="2" y="9" width="20" height="3" fill="#fff" opacity=".7"/><circle cx="17" cy="15.5" r="1.6" fill="#fff"/>',
  ops: '<rect x="3" y="4" width="3" height="3" rx="1" fill="currentColor"/><rect x="8" y="4.5" width="13" height="2" rx="1" fill="currentColor"/><rect x="3" y="10.5" width="3" height="3" rx="1" fill="currentColor"/><rect x="8" y="11" width="13" height="2" rx="1" fill="currentColor"/><rect x="3" y="17" width="3" height="3" rx="1" fill="currentColor"/><rect x="8" y="17.5" width="13" height="2" rx="1" fill="currentColor"/>',
  import: '<rect x="4" y="3" width="13" height="18" rx="2.5" fill="currentColor" opacity=".85"/><path d="M14 12h7m-3-3 3 3-3 3" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  set: '<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm9 3.5-2.2-.6a7 7 0 0 0-.7-1.7l1.1-2-1.8-1.8-2 1.1a7 7 0 0 0-1.7-.7L13 3.6h-2l-.6 2.2a7 7 0 0 0-1.7.7l-2-1.1-1.8 1.8 1.1 2a7 7 0 0 0-.7 1.7L3 12v2l2.2.6c.2.6.4 1.2.7 1.7l-1.1 2 1.8 1.8 2-1.1c.5.3 1.1.5 1.7.7l.6 2.2h2l.6-2.2c.6-.2 1.2-.4 1.7-.7l2 1.1 1.8-1.8-1.1-2c.3-.5.5-1.1.7-1.7L21 14z" fill="currentColor"/>'
};
const TABS = [['home', 'Обзор'], ['an', 'Аналитика'], ['money', 'Счета'], ['ops', 'Операции'], null, ['import', 'Импорт выписок'], ['set', 'Настройки']];
const ico = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${ICON[k]}</svg>`;
function render() {
  if (!TABS.some((t) => t && t[0] === S.tab)) S.tab = 'home';
  $('#app').innerHTML = `<div class="shell">
    <aside class="side" id="side"><div class="brand"><span class="logo">₸</span><div><b>Финансы</b><div class="muted" style="font-size:12px">семья Кудренко</div></div></div>
      <nav>${TABS.map((t) => t ? `<button data-t="${t[0]}" class="${S.tab === t[0] ? 'on' : ''}">${ico(t[0])}<span>${t[1]}</span></button>` : '<div class="sep"></div>').join('')}</nav>
      <div class="side-f muted">${esc(S.me.name || S.me.email)}</div></aside>
    <div class="scrim" id="scrim"></div>
    <main class="main"><button class="burger" id="burger" aria-label="Меню"><span></span><span></span><span></span></button><div id="view"><div class="center muted">Загрузка…</div></div></main></div>`;
  document.querySelectorAll('.side nav button').forEach((b) => b.onclick = () => { S.tab = b.dataset.t; history.replaceState(null, '', '#' + S.tab); document.body.classList.remove('nav-open'); render(); window.scrollTo(0, 0); });
  $('#burger').onclick = () => document.body.classList.add('nav-open');
  $('#scrim').onclick = () => document.body.classList.remove('nav-open');
  const fn = { home: viewHome, an: viewAnalytics, money: viewMoney, ops: viewOps, import: viewImport, set: viewSet }[S.tab];
  fn().catch((e) => { $('#view').innerHTML = `<div class="center bad">Ошибка: ${esc(errText(e))}</div>`; });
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
Семья и проекты: ${tg(p.s)}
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
    <div class="legend"><span><i style="background:#2e62d9"></i>Заработали</span><span><i style="background:#f0932b"></i>Семья и проекты</span><span><i style="background:#16a085;border-radius:50%"></i>Осталось</span></div>${trend}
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
const MODES = { fam: ['Расходы семьи', ['Семья', 'Проекты'], -1], biz: ['Расходы бизнеса', ['Бизнес', 'Астана'], -1], inc: ['Доходы', ['Бизнес', 'Астана', 'Квартиры', 'Доходы семьи'], 1] };
function arc(cx, cy, r0, r1, a0, a1) {
  const p = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)]; const big = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = p(r1, a0), [x1, y1] = p(r1, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0);
  return `M${x0},${y0}A${r1},${r1} 0 ${big} 1 ${x1},${y1}L${x2},${y2}A${r0},${r0} 0 ${big} 0 ${x3},${y3}Z`;
}
function catsFor(A, y, m, mode) {
  // статьи выбранного режима за месяц: для расходов берём только минусы, для доходов — плюсы
  const [, secs, sign] = MODES[mode]; const out = new Map();
  for (const sec of secs) { const L = (A[y] || {})[sec] || {}; for (const ln in L) { const v = L[ln][m] * sign; if (v > 0) out.set(ln, (out.get(ln) || 0) + v); } }
  return [...out].map(([n, v]) => ({ n, v })).sort((a, b) => b.v - a.v);
}
async function viewHome() {
  const rows = await loadMonthly();
  if (!rows.length) { $('#view').innerHTML = `<div class="top"><h1>Финансы</h1></div><div class="card center">Пока нет операций.<br><br><button class="btn" id="goimp">Загрузить финку или выписку</button></div>`; $('#goimp').onclick = () => { S.tab = 'import'; render(); }; return; }
  const { A, lastY, lastM } = aggregate(rows);
  S.mode ||= 'fam';
  let y = S.year || lastY, m = S.month || lastM;
  const mode = S.mode, [mName, , sign] = MODES[mode];
  // последние 12 месяцев до выбранного включительно — для столбиков
  const hist = []; for (let mm = 1; mm <= (y === lastY ? lastM : 12); mm++) hist.push({ y, m: mm });
  const years = Object.keys(A).map(Number).sort((a, b) => b - a);
  const totalOf = (yy, mm) => catsFor(A, yy, mm, mode).reduce((a, c) => a + c.v, 0);
  hist.forEach((h) => { h.v = totalOf(h.y, h.m); });
  const cats = catsFor(A, y, m, mode); const total = cats.reduce((a, c) => a + c.v, 0);
  const top = cats.slice(0, 8); const rest = cats.slice(8).reduce((a, c) => a + c.v, 0); if (rest > 0) top.push({ n: 'Остальное', v: rest });
  // среднее за прошлые 6 месяцев по каждой статье
  const avg = new Map(); { let yy = y, mm = m; for (let i = 0; i < 6; i++) { mm--; if (!mm) { mm = 12; yy--; } for (const c of catsFor(A, yy, mm, mode)) avg.set(c.n, (avg.get(c.n) || 0) + c.v / 6); } }
  // бублик
  let a0 = 0; const gap = top.length > 1 ? 0.025 : 0;
  const donut = total > 0 ? top.map((c, i) => { const a1 = a0 + c.v / total * Math.PI * 2; const d = arc(120, 120, 74, 112, a0 + gap / 2, Math.max(a0 + gap / 2 + 0.001, a1 - gap / 2)); const mid = (a0 + a1) / 2; a0 = a1; const pc = c.v / total * 100;
    const lab = pc >= 6 ? `<text x="${120 + 93 * Math.sin(mid)}" y="${120 - 93 * Math.cos(mid) + 4}" text-anchor="middle" font-size="11" font-weight="600" fill="#fff">${Math.round(pc)}%</text>` : '';
    return `<path d="${d}" fill="${PAL[i % PAL.length]}"><title>${esc(c.n)}: ${tg(c.v)}</title></path>${lab}`; }).join('') : '<circle cx="120" cy="120" r="93" fill="none" stroke="#e5e5ea" stroke-width="38"/>';
  const maxH = Math.max(1, ...hist.map((h) => h.v));
  const bars = hist.map((h, i) => `<button class="mb ${h.y === y && h.m === m ? 'on' : ''}" data-ym="${h.y}-${h.m}" title="${MONF[h.m - 1]} ${h.y}: ${tg(h.v)}"><span class="mb-b"><i style="height:${Math.max(3, h.v / maxH * 100)}%"></i></span><span class="mb-l">${MON[h.m - 1]}</span></button>`).join('');
  const prevM = m > 1 ? { y, m: m - 1 } : { y: y - 1, m: 12 }; const pv = totalOf(prevM.y, prevM.m); const dp = pct(total, pv);
  const list = top.map((c, i) => { const av = avg.get(c.n) || 0; const share = total ? c.v / total : 0; const r = 15, L = 2 * Math.PI * r;
    const diff = av ? Math.round((c.v / av - 1) * 100) : null;
    return `<div class="ct"><svg width="38" height="38" viewBox="0 0 38 38"><circle cx="19" cy="19" r="${r}" fill="none" stroke="#eee" stroke-width="4"/><circle cx="19" cy="19" r="${r}" fill="none" stroke="${PAL[i % PAL.length]}" stroke-width="4" stroke-dasharray="${share * L} ${L}" transform="rotate(-90 19 19)" stroke-linecap="round"/><text x="19" y="23" text-anchor="middle" font-size="10" font-weight="600" fill="#1c1c1e">${Math.round(share * 100)}</text></svg>
      <div class="ct-m"><div class="ct-n">${esc(c.n)}</div><div class="ct-s muted">${av ? `в среднем ${tg(av)}` : ''}${diff !== null && Math.abs(diff) >= 5 ? ` · <span class="${(diff > 0) === (sign < 0) ? 'bad' : 'good'}">${diff > 0 ? '+' : '−'}${Math.abs(diff)}%</span>` : ''}</div></div>
      <div class="ct-v">${tg(c.v)}</div></div>`; }).join('');
  // три итога месяца
  const kp = TOTALS.map(([name, secs]) => { const v = totSum(A, y, secs, m, m), ytd = totSum(A, y, secs, 1, m); return `<div class="kpi"><div class="l">${name}</div><div class="v ${v < 0 ? 'bad' : ''}">${tg(v)}</div><div class="n muted">с начала года ${tg(ytd)}</div></div>`; }).join('');
  $('#view').innerHTML = `<div class="top"><h1>Обзор</h1></div>
  <div class="seg">${Object.entries(MODES).map(([k, [n]]) => `<button data-mode="${k}" class="${k === mode ? 'on' : ''}">${n}</button>`).join('')}</div>
  <div class="grid2"><div class="card picker"><div class="yrs">${years.map((yy) => `<button data-y="${yy}" class="${yy === y ? 'on' : ''}">${yy}</button>`).join('')}</div><div class="pk-main">
    <div class="mnav"><button id="mp">←</button><b>${MONF[m - 1][0].toUpperCase() + MONF[m - 1].slice(1)} ${y}</b><button id="mn" ${y === lastY && m === lastM ? 'disabled' : ''}>→</button></div>
    <div class="donut"><svg viewBox="0 0 240 240">${donut}</svg><div class="donut-c"><div class="muted" style="font-size:12px">${mName.toLowerCase()} за ${MONF[m - 1]}</div><div class="donut-v">${tg(total)}</div>${dp !== null ? `<div class="${(dp > 0) === (sign < 0) ? 'bad' : 'good'}" style="font-size:12px">${dp > 0 ? '+' : '−'}${Math.abs(dp)}% к ${MON[prevM.m - 1]}</div>` : ''}</div></div>
    <div class="mbars">${bars}</div>
  </div></div>
  <div class="card"><h2>Категории</h2>${list || '<div class="muted">Нет данных за этот месяц</div>'}</div></div>
  <div class="kpis">${kp}</div>
  <div class="card"><h2>По разделам</h2>${sectionsList(A, y, m)}</div>`;
  document.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => { S.mode = b.dataset.mode; viewHome(); });
  document.querySelectorAll('[data-y]').forEach((b) => b.onclick = () => { const yy = +b.dataset.y; S.year = yy; S.month = yy === lastY ? Math.min(m, lastM) : m; viewHome(); });
  document.querySelectorAll('[data-ym]').forEach((b) => b.onclick = () => { const [yy, mm] = b.dataset.ym.split('-').map(Number); S.year = yy; S.month = mm; viewHome(); });
  $('#mp').onclick = () => { m--; if (!m) { m = 12; y--; } S.year = y; S.month = m; viewHome(); };
  $('#mn').onclick = () => { m++; if (m > 12) { m = 1; y++; } S.year = y; S.month = m; viewHome(); };
  document.querySelectorAll('[data-sec]').forEach((d) => d.onclick = () => { const s = d.dataset.sec; S.open.has(s) ? S.open.delete(s) : S.open.add(s); viewHome(); });
}
function sectionsList(A, y, mEnd) {
  let list = '';
  for (const sec of SECTIONS) {
    const L = (A[y] || {})[sec] || {}, P = (A[y - 1] || {})[sec] || {};
    const mon = secSum(A, y, sec, mEnd, mEnd), ytd = secSum(A, y, sec, 1, mEnd), prev = secSum(A, y - 1, sec, 1, mEnd);
    if (Math.abs(ytd) < 1 && Math.abs(prev) < 1) continue;
    const open = S.open.has(sec); const p = pct(Math.abs(ytd), Math.abs(prev));
    const vals = new Array(13).fill(0); for (let m = 1; m <= 12; m++) vals[m] = secSum(A, y, sec, m, m);
    list += `<div class="sec click" data-sec="${esc(sec)}"><div class="sec-h"><span class="sec-n">${open ? '▾' : '▸'} ${sec}</span>
      <span class="sec-v"><b>${tg(mon)}</b><span class="muted"> за ${MON[mEnd - 1]}</span></span></div>
      <div class="sec-s muted">с начала года ${tg(ytd)}${p === null ? '' : ` · ${y - 1}: ${tg(prev)} (${p > 0 ? '+' : '−'}${Math.abs(p)}%)`}</div>
`;
    if (open) {
      const lines = [...new Set([...Object.keys(L), ...Object.keys(P)])].map((ln) => { const a = L[ln] || new Array(13).fill(0), b = P[ln] || new Array(13).fill(0); let t = 0, pv = 0; for (let m = 1; m <= mEnd; m++) { t += a[m]; pv += b[m]; } return { ln, mon: a[mEnd], t, pv }; })
        .filter((r) => Math.abs(r.t) >= 1 || Math.abs(r.pv) >= 1).sort((a, b) => Math.abs(b.t) - Math.abs(a.t));
      const max = Math.max(1, ...lines.map((r) => Math.abs(r.t)));
      list += `<div class="lines">${lines.map((r) => `<div class="ln"><div class="ln-h"><span>${esc(r.ln)}</span><span>${tg(r.t)}</span></div>
        <div class="ln-s muted">за ${MON[mEnd - 1]}: ${tg(r.mon)} · ${y - 1}: ${tg(r.pv)}</div></div>`).join('')}</div>`;
    }
    list += `</div>`;
  }
  return list;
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
  const B = await loadBalances(true);
  const groups = []; for (const r of B) { let g = groups.find((x) => x.name === r.grp); if (!g) { g = { name: r.grp, rows: [], sum: 0, off: r.kind === 'ip' || /не в остатках/i.test(r.grp) }; groups.push(g); } g.rows.push(r); g.sum += +r.value; }
  const live = groups.filter((g) => !g.off); const total = live.reduce((a, g) => a + g.sum, 0);
  if (!S.mopen) S.mopen = new Set(live.map((g) => g.name));
  const dt = (d) => d ? new Date(d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '') : '';
  const KC = { cash: '#e1b382', card: '#2e62d9', deposit: '#16a085', other: '#a4b0be', ip: '#9b59b6' };
  const KI = { cash: '<rect x="3" y="6" width="18" height="12" rx="2"/>', card: '<rect x="2" y="5" width="20" height="14" rx="3"/>', deposit: '<path d="M12 3 3 8h18zM5 10h2v7H5zm6 0h2v7h-2zm6 0h2v7h-2zM3 19h18v2H3z"/>', other: '<circle cx="12" cy="12" r="8"/>', ip: '<path d="M4 20V8l8-5 8 5v12h-6v-6h-4v6z"/>' };
  const html = groups.filter((g) => g.rows.some((r) => +r.value) || !g.off).map((g) => {
    const open = S.mopen.has(g.name);
    return `<div class="acc-g"><div class="acc-h click" data-g="${esc(g.name)}"><span>${open ? '▾' : '▸'} ${esc(g.name[0] + g.name.slice(1).toLowerCase())}${g.off ? ' <span class="chip">не в итоге</span>' : ''}</span><b class="${g.sum < 0 ? 'bad' : 'good'}">${g.sum >= 0 ? '+ ' : ''}${tg(g.sum)}</b></div>
    ${open ? g.rows.filter((r) => +r.value || !g.off).map((r) => `<div class="acc-r"><svg width="22" height="22" viewBox="0 0 24 24" fill="${KC[r.kind] || KC.other}">${KI[r.kind] || KI.other}</svg><div class="acc-n">${esc(r.account)}${r.note ? `<div class="muted" style="font-size:12px">${esc(r.note)}</div>` : ''}</div><div class="acc-v"><span class="${+r.value < 0 ? 'bad' : 'good'}">${+r.value >= 0 ? '+ ' : ''}${tg(r.value)}</span><div class="muted" style="font-size:11px">на ${dt(r.as_of)}</div></div></div>`).join('') : ''}</div>`;
  }).join('');
  const pos = live.filter((g) => g.sum > 0).sort((a, b) => b.sum - a.sum); const tp = pos.reduce((a, g) => a + g.sum, 0) || 1;
  let a0 = 0; const donut = pos.map((g, i) => { const a1 = a0 + g.sum / tp * Math.PI * 2; const d = arc(120, 120, 74, 112, a0 + 0.012, Math.max(a0 + 0.013, a1 - 0.012)); const mid = (a0 + a1) / 2; a0 = a1; const pc = g.sum / tp * 100;
    return `<path d="${d}" fill="${PAL[i % PAL.length]}"><title>${esc(g.name)}: ${tg(g.sum)}</title></path>${pc >= 6 ? `<text x="${120 + 93 * Math.sin(mid)}" y="${120 - 93 * Math.cos(mid) + 4}" text-anchor="middle" font-size="11" font-weight="600" fill="#fff">${Math.round(pc)}%</text>` : ''}`; }).join('');
  const byKind = new Map(); for (const g of live) for (const r of g.rows) byKind.set(r.kind, (byKind.get(r.kind) || 0) + +r.value);
  const KN = { cash: 'Наличные', card: 'На картах', deposit: 'На депозитах', other: 'Прочее' };
  $('#view').innerHTML = `<div class="top"><h1>Счета</h1></div>
  <div class="grid2 wide-r">
    <div class="card">${html}<p class="note">Остатки меняются только из выписок или по вашей просьбе в чате.</p></div>
    <div class="card"><h2>Всего денег</h2>
      <div class="donut"><svg viewBox="0 0 240 240">${donut}</svg><div class="donut-c"><div class="muted" style="font-size:12px">итого</div><div class="donut-v">${tg(total)}</div></div></div>
      <div class="leg-list">${pos.map((g, i) => `<div><span><i style="background:${PAL[i % PAL.length]}"></i>${esc(g.name[0] + g.name.slice(1).toLowerCase())}</span><b>${tg(g.sum)}</b></div>`).join('')}</div>
      <h2 style="margin-top:18px">Где лежат</h2>
      <div class="leg-list">${['deposit', 'card', 'cash', 'other'].filter((k) => byKind.get(k)).map((k) => `<div><span><svg width="16" height="16" viewBox="0 0 24 24" fill="${KC[k]}" style="vertical-align:-3px;margin-right:6px">${KI[k]}</svg>${KN[k]}</span><b>${tg(byKind.get(k))} · ${Math.round(byKind.get(k) / total * 100)}%</b></div>`).join('')}</div>
    </div>
  </div>`;
  document.querySelectorAll('[data-g]').forEach((d) => d.onclick = () => { const g = d.dataset.g; S.mopen.has(g) ? S.mopen.delete(g) : S.mopen.add(g); viewMoney(); });
}

/* ---------- Операции ---------- */
function catInput(val, attrs = '') { return `<input type="text" class="cat" list="cats" value="${esc(val)}" ${attrs}>`; }
async function catsList() { const c = await loadCats(); const all = [...new Set([...Object.keys(FIXED), ...c.map((x) => x.toLowerCase()), 'перевод'])].sort(); return `<datalist id="cats">${all.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`; }

async function viewOps() {
  const o = S.ops;
  let q = sb.from('fin_tx').select('id,d,amount,category,note,account,src').order('d', { ascending: false }).order('id', { ascending: false }).limit(300);
  if (o.month) { const [y, m] = o.month.split('-').map(Number); const to = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`; q = q.gte('d', o.month + '-01').lt('d', to); }
  if (o.cat) q = q.ilike('category', o.cat);
  if (o.q) q = q.ilike('note', '%' + o.q + '%');
  const [{ data, error }, dl] = await Promise.all([q, catsList()]);
  if (error) throw error;
  const sum = data.reduce((a, r) => a + +r.amount, 0);
  $('#view').innerHTML = `${dl}<div class="top"><h1>Операции</h1></div>
  <div class="card"><div class="row"><input type="month" id="fm" value="${o.month}"><input type="text" id="fc" list="cats" placeholder="Категория" value="${esc(o.cat)}" style="width:150px"><input type="text" id="fq" placeholder="Поиск в описании" value="${esc(o.q)}" style="flex:1;min-width:140px"><button class="btn sm sec" id="fx">Сброс</button></div>
  <p class="note">${data.length === 300 ? 'Показаны последние 300 — уточните фильтр. ' : ''}Сумма показанного: ${fmt(sum)} ₸</p></div>
  <div class="card"><h2>Добавить вручную</h2><div class="row"><input type="date" id="ad" value="${new Date().toISOString().slice(0, 10)}"><input type="text" id="aa" inputmode="decimal" placeholder="Сумма, минус — расход" style="width:170px">${catInput('', 'id="ac" placeholder="категория"')}<input type="text" id="an" placeholder="Описание" style="flex:1;min-width:140px"><button class="btn sm" id="ab">Добавить</button></div></div>
  <div class="card"><div class="tw"><table><thead><tr><th>Дата</th><th>Сумма</th><th>Категория</th><th style="text-align:left">Описание</th><th></th></tr></thead><tbody>
  ${data.map((r) => `<tr><td>${new Date(r.d).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' })}</td><td class="${r.amount < 0 ? 'bad' : 'good'}">${fmt(r.amount)}</td><td><span class="chip">${esc(r.category || '—')}</span></td><td class="l">${esc(r.note)}${r.account ? ` <span class="chip">${esc(r.account)}</span>` : ''}</td><td><button class="btn sm sec" data-del="${r.id}" title="Удалить">✕</button></td></tr>`).join('')}
  </tbody></table></div></div>`;
  const reload = () => { S.ops = { month: $('#fm').value, cat: $('#fc').value.trim(), q: $('#fq').value.trim() }; viewOps(); };
  $('#fm').onchange = reload; $('#fc').onchange = reload; $('#fq').onchange = reload;
  $('#fx').onclick = () => { S.ops = { month: '', cat: '', q: '' }; viewOps(); };
  $('#ab').onclick = async () => {
    const amount = F.parseAmount($('#aa').value), cat = $('#ac').value.trim().toLowerCase();
    if (!amount) return toast('Укажите сумму'); if (!cat) return toast('Укажите категорию');
    const { error } = await sb.from('fin_tx').insert({ d: $('#ad').value, amount, category: cat, note: $('#an').value.trim(), src: 'manual' });
    if (error) return toast(errText(error)); invalidate(); toast('Добавлено'); viewOps();
  };
  document.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (!confirm('Удалить операцию?')) return;
    const { error } = await sb.from('fin_tx').delete().eq('id', b.dataset.del);
    if (error) return toast(errText(error)); invalidate(); viewOps();
  });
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
    <div class="row">${I.kind === 'journal' ? '<span class="chip ok">финка — категории из файла</span>' : `<label>Счёт <select data-acc="${f}"><option value="">— выберите —</option>${accOpts}</select></label>`}
    ${usd ? `<label>Курс ${esc(acc.currency)} <input type="text" data-rate="${f}" inputmode="decimal" value="${I.rate || ''}" style="width:90px"></label>` : ''}
    <span class="muted">${I.rows.length} операций · новых ${I.rows.filter((r) => !r.dup).length} · уже загружено ${I.rows.filter((r) => r.dup).length}</span></div>
    ${I.info && I.info.bank ? `<p class="note">Определено: ${esc(I.info.bank)}${I.info.ident ? ' · ' + esc(I.info.ident) : ''}</p>` : ''}
    ${closingNote(I, acc)}
    ${acc && acc.kind === 'ip' ? '<p class="note">Счёт ИП: к каждому расходу автоматически добавится такая же сумма в «продажи» — как вы ведёте финку.</p>' : ''}
    ${I.rows.some((r) => r.old) ? `<p class="note warn">Операции до ${new Date(CUTOFF).toLocaleDateString('ru-RU')} уже учтены в финке — по умолчанию сняты галочки.</p>` : ''}
    <div class="row" style="margin:10px 0"><button class="btn" data-save="${f}" ${!inc.length || (I.kind !== 'journal' && !I.account) ? 'disabled' : ''}>Сохранить ${inc.length}</button>${noCat ? `<span class="warn">без категории: ${noCat}</span>` : ''}<button class="btn sec sm" data-all="${f}">Отметить все новые</button><button class="btn sec sm" data-none="${f}">Снять все</button><button class="btn sec sm" data-cancel="${f}">Убрать файл</button></div>
    ${open ? `<div class="tw"><table><thead><tr><th></th><th>Дата</th><th>Сумма</th><th>Категория</th><th style="text-align:left">Описание</th></tr></thead><tbody>
    ${I.rows.slice(0, 1500).map((r, i) => `<tr class="${r.dup ? 'dup' : r.old ? 'old' : ''}"><td><input type="checkbox" data-i="${f}:${i}" ${r.include && !r.dup ? 'checked' : ''} ${r.dup ? 'disabled' : ''}></td><td>${r.date.split('-').reverse().join('.')}</td><td class="${r.amount < 0 ? 'bad' : 'good'}">${fmt(r.amount, r.amount % 1 ? 2 : 0)}</td><td>${catInput(r.category, `data-c="${f}:${i}"`)}${r.how ? `<div class="note" style="margin:0;font-size:10px">${esc(r.how)}</div>` : ''}</td><td class="l">${esc(r.desc)}</td></tr>`).join('')}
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
  document.querySelectorAll('input[data-c]').forEach((c) => c.onchange = () => { const [I, f, i] = at(c.dataset.c); const r = I.rows[i]; r.category = c.value.trim().toLowerCase(); r.changed = true; r.how = 'вручную'; propagate(r, f); });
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
      const I = {
        fileName: file.name, kind: parsed.kind, info: parsed.info, account, rate: null, open: files.length === 1,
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
    const note = r.desc + (rate !== 1 ? ` (${acc.currency} ${fmt(r.amount, 2)} по ${rate})` : '');
    out.push({ d: r.date, amount, category: r.category || '', note, account: I.kind === 'journal' ? '' : I.account, src, hash: r.hash });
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
