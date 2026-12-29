/* Silver — касса и учёт MOON и Sunshine. Данные: Supabase. */
'use strict';
// старая ссылка «Закуп → Сопоставление» теперь ведёт в «Цепочку товаров»
if(/^#po\/match/.test(location.hash)) try{ history.replaceState(null,'',location.hash.replace(/^#po\/match\/?/,'#site')); }catch(_){}
const INIT_HASH = location.hash;
const SB_URL = 'https://ottuadjdksxipfjytlyv.supabase.co';
const SB_KEY = 'sb_publishable_OyN1810CuHrR9Ys0VTSExA_XY-nO7zo';
const sb = supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

const POS_PAY = ['cash','card','certificate'];
const PAY = { cash:'Наличные', card:'Карта', kaspi_qr:'Kaspi QR', transfer:'Перевод', invoice:'По счёту', bonus:'Бонусы', certificate:'Сертификат' };
const ROLE = { owner:'Владелец', manager:'Менеджер', consultant:'Консультант', purchaser:'Закуп', viewer:'Управленец Астаны', accountant:'Бухгалтер' };
const BRAND = { moon:'MOON', sunshine:'Sunshine' };
/* короткие названия магазинов везде: S курм, S ТБ, S гаг, S респ, S дост, Мун алм, Мун аст */
const ST_SHORT = { 1:'S курм', 2:'S ТБ', 3:'S гаг', 4:'S респ', 5:'S дост', 6:'Мун алм', 7:'Мун аст' };
const stShort = st => !st ? '' : ST_SHORT[st.id] || ((BRAND[st.brand]||'')+' '+String(st.address||'').replace(/\s*\d[\d\/\-а-яa-z]*\s*$/i,'').trim());

const S = {
  me:null, stores:[], store:null, view:(location.hash.startsWith('#ph=')?'po':(location.hash.slice(1).split('/')[0].replace(/[^a-z]/g,'')||'pos')), catalog:[], catalogAt:null,
  q:'', found:[], stock:{},
  cf:{ st:'active', q:'', store:'' }, cart:[], discType:'pct', disc:0, pays:{}, certCode:'', cert:null, certQ:'', certList:null,
  phone:'', cust:null, custMsg:'', bonusSpend:0,
  sales:[], salesQ:'', stockQ:'', stockRows:[], certs:[], emps:[], busy:false,
  sel:null, period:'30', from:'', to:'', an:null, anMode:'sales', sa:null, saGroup:'category', saFilter:{}, saItems:null, saKey:null, stockSort:'total', stockDir:'desc', wmode:null, nm:{ q:'', cat:'', arch:false, off:0, data:null, cats:null, ed:null, sq:'', sfound:[], busy:false }, st:{ site:'moon', status:'review', q:'', off:0, data:null, open:null, cands:null, cq:'', cfound:[] }, doc:null, dq:'', dfound:[], audit:null, auditRows:[], whList:[], trList:[],
};

/* ---------- утилиты ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const INV = { key:null, data:null, mdOpen:false, mdPage:0, lostOpen:false, lostPage:0, cell:null, cellRows:null, cellPage:0, sup:null, supRows:null };  // кэш «Управления запасами» (inv_dashboard) — по набору магазинов
const fmt = n => Math.round(Number(n)||0).toLocaleString('ru-RU').replace(/ |,/g,' ') + ' ₸';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c=='x'?r:(r&3|8)).toString(16)}));
const isBoss = () => S.me && ['owner','manager','viewer','accountant'].includes(S.me.role);  // видит всё; viewer — без изменений
const isViewer = () => S.me && ['viewer','accountant'].includes(S.me.role);
// может ли текущий пользователь менять данные магазина (менеджер — только свой город)
const canEdit = st => { const m = S.me; if(!m) return false; if(m.role==='owner') return true; if(m.role==='viewer') return false;
  if(m.role==='manager') return !m.store_ids || !m.store_ids.length || m.store_ids.includes(+st); return (m.store_ids||[]).includes(+st); };
const store = () => S.allStores.find(s => s.id === S.store) || {};
// в названиях магазинов — бренд и улица, без номера дома: «Sunshine Гагарина»
const street = a => String(a||'').replace(/\s*\d[\d\/\-а-яa-z]*\s*$/i,'').trim() || String(a||'');
const storeName = id => { const s = S.allStores.find(x=>x.id===id); return s ? stShort(s) : '—'; };
const multiStore = () => isBoss() || (S.me && S.me.role==='purchaser');  // закуп смотрит аналитику по всей сети
function selStores(){
  if(!multiStore()) return [S.store];
  if(!S.sel) S.sel = ls.get('kassa_sel', null) || S.stores.map(s=>s.id);
  return S.sel.filter(id => S.stores.some(s=>s.id===id));
}
function storeFilterHtml(){
  if(!multiStore()) return `<div class="meta">${esc(storeName(S.store))}</div>`;
  // магазины — кнопками во всю ширину: сначала группы, потом каждый магазин (нажатие добавляет/убирает)
  const sel = selStores(), key = a => [...a].sort((x,y)=>x-y).join(','), cur = key(sel);
  const groups = [['all','Все'],['moon','MOON'],['sunshine','Sunshine'],['Алматы','Алматы'],['Астана','Астана']];
  const gIds = g => S.stores.filter(st => g==='all' || st.brand===g || st.city===g).map(st=>st.id);
  const allOn = sel.length===S.stores.length;
  return `<div class="sf-row" role="group" aria-label="Магазины">${groups.filter(([g]) => gIds(g).length).map(([g,t]) => `<button class="sf-g" data-sgroup="${g}" aria-pressed="${key(gIds(g))===cur}">${t}</button>`).join('')}<span class="sf-sep"></span>${S.stores.map(st => `<button class="sf-s" data-sbtn="${st.id}" aria-pressed="${!allOn && sel.includes(st.id)}" title="${esc(BRAND[st.brand]+' · '+st.city+', '+st.address)}">${esc(stShort(st))}</button>`).join('')}</div>`;
}
document.addEventListener('change', e => { const t = e.target; if(!t || !t.id) return;
  const fire = (k, v) => { const b = document.createElement('button'); b.dataset[k] = v; b.hidden = true; document.body.append(b); b.click(); b.remove(); };
  if(t.id==='sg-sel'){ const v = t.value; if(v==='m'){ S.sgMulti = true; render(); return; } S.sgMulti = false; if(v.startsWith('g:')) fire('sgroup', v.slice(2)); else if(v.startsWith('s:')){ S.sel = [+v.slice(2)]; onSelChange(); } }
  else if(t.id==='an-per') fire('period', t.value); });
async function onSelChange(){
  ls.set('kassa_sel', S.sel);
  // выбран один магазин — он же становится «текущим» для экранов одного магазина (дела продавца, фотосессия, табель)
  if(S.sel.length===1 && S.store!==S.sel[0] && S.stores.some(s=>s.id===S.sel[0])) setStore(S.sel[0]);
  if(S.view==='sales') await loadSales();
  if(S.view==='analytics') await loadAnalytics();
  if(S.view==='shifts') await loadShifts();
  if(S.view==='cash') await loadCash();
  if(S.view==='pay') await loadPay();
  if(S.view==='profit') await loadProfit();
  if(S.view==='flow') await loadFlow();
  render();
}
function normPhone(v){ let d=String(v||'').replace(/\D/g,''); if(d.length===11&&(d[0]==='7'||d[0]==='8')) d=d.slice(1); if(d.length===10) return '+7'+d; return null; }
function toast(t){ const el=document.createElement('div'); el.className='toast'; el.textContent=t; document.body.append(el); setTimeout(()=>el.remove(),3200); }
const ls = { get(k,d){ try{ const v=localStorage.getItem(k); return v?JSON.parse(v):d }catch(e){ return d } }, set(k,v){ try{ localStorage.setItem(k,JSON.stringify(v)) }catch(e){} } };
const thumbUrl = u => /\/product-photos\/base\//.test(u) ? u.replace('/product-photos/base/','/product-photos/thumb/base/') : /alicdn\.com/.test(u) ? u.replace(/(_\d+x\d+.*)?$/,'_160x160.jpg') : u.replace('static.tildacdn.pro/','thumb.tildacdn.pro/').replace(/\/([^/]+)$/,'/-/resize/120x/$1');
// увеличенное фото при наведении на миниатюру (на телефоне — по касанию и удержанию)
(() => {
  let box;
  const show = (img, x, y) => {
    if(!box){ box = document.createElement('div'); box.id = 'zoom-pop'; box.style.cssText = 'position:fixed;z-index:50;pointer-events:none;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:4px;box-shadow:0 10px 30px rgba(0,0,0,.25);display:none'; box.innerHTML = '<img referrerpolicy="no-referrer" style="display:block;width:300px;height:300px;object-fit:contain;border-radius:8px">'; document.body.appendChild(box); }
    const im = box.firstChild, src = img.dataset.full || img.src; if(im.getAttribute('src') !== src) im.src = src;
    const W = 312, H = 312, left = x + 20 + W > innerWidth ? Math.max(8, x - W - 20) : x + 20, top = Math.min(Math.max(8, y - H/2), innerHeight - H - 8);
    box.style.left = left + 'px'; box.style.top = top + 'px'; box.style.display = 'block';
  };
  const hide = () => { if(box) box.style.display = 'none'; };
  document.addEventListener('mouseover', e => { const im = e.target.closest && e.target.closest('img.thumb'); if(im) show(im, e.clientX, e.clientY); });
  document.addEventListener('mousemove', e => { const im = e.target.closest && e.target.closest('img.thumb'); if(im) show(im, e.clientX, e.clientY); else hide(); });
  document.addEventListener('touchstart', e => { const im = e.target.closest && e.target.closest('img.thumb'); if(im){ const t = e.touches[0]; show(im, t.clientX, t.clientY); } else hide(); }, { passive:true });
  document.addEventListener('scroll', hide, true);
})();
// выпадающий список магазинов с галочками
const shortStore = id => { const s = S.allStores.find(x=>x.id===id); return s ? stShort(s) : '—'; };
const ddSummary = ids => !ids.length ? 'не выбраны' : ids.length===S.allStores.length ? 'все магазины' : ids.slice(0,2).map(shortStore).join(', ') + (ids.length>2 ? ' +' + (ids.length-2) : '');
function storesDD(ids, attr){
  return `<details class="dd"><summary>${esc(ddSummary(ids))}</summary><div class="dd-panel">${S.allStores.map(st=>`<label><input type="checkbox" ${attr(st.id)} ${ids.includes(st.id)?'checked':''}> ${esc(stShort(st))}</label>`).join('')}</div></details>`;
}
document.addEventListener('click', e => { document.querySelectorAll('details.dd[open]').forEach(d => { if(!d.contains(e.target)) d.removeAttribute('open'); }); });
/* ---------- анимации загрузки: 12 сценок из жизни магазина в мягком рисованном стиле, каждый раз случайная ---------- */
/* MOON & Sunshine loaders — soft hand-painted style. Call ldDefs() once, then insert ldHtml(). */
var LD_DEFS='<svg id="ldg-defs" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden"><defs>'+
'<linearGradient id="ldg-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9d7e3"/><stop offset=".55" stop-color="#d7e9ee"/><stop offset="1" stop-color="#fdf6e6"/></linearGradient>'+
'<linearGradient id="ldg-grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bcd59e"/><stop offset=".6" stop-color="#9fc184"/><stop offset="1" stop-color="#86ab72"/></linearGradient>'+
'<linearGradient id="ldg-hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe0c0"/><stop offset="1" stop-color="#b7cfa6"/></linearGradient>'+
'<linearGradient id="ldg-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7eedd"/><stop offset="1" stop-color="#ead9bb"/></linearGradient>'+
'<linearGradient id="ldg-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3cca6"/><stop offset=".5" stop-color="#d9c09a"/><stop offset="1" stop-color="#c9ab84"/></linearGradient>'+
'<linearGradient id="ldg-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d2a776"/><stop offset=".6" stop-color="#c89b6d"/><stop offset="1" stop-color="#a87a52"/></linearGradient>'+
'<linearGradient id="ldg-dress" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8f2e5"/><stop offset=".7" stop-color="#ece3cf"/><stop offset="1" stop-color="#dccfb4"/></linearGradient>'+
'<linearGradient id="ldg-apr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3c391"/><stop offset=".7" stop-color="#eaab76"/><stop offset="1" stop-color="#d98f5c"/></linearGradient>'+
'<radialGradient id="ldg-skin" cx=".42" cy=".36" r=".72"><stop offset="0" stop-color="#fdeedf"/><stop offset=".65" stop-color="#fbe2cc"/><stop offset="1" stop-color="#efc9ab"/></radialGradient>'+
'<radialGradient id="ldg-hair" cx=".45" cy=".25" r=".8"><stop offset="0" stop-color="#7a5441"/><stop offset=".6" stop-color="#5f4031"/><stop offset="1" stop-color="#4b3128"/></radialGradient>'+
'<radialGradient id="ldg-fur" cx=".4" cy=".3" r=".75"><stop offset="0" stop-color="#fffdf7"/><stop offset=".7" stop-color="#f6efe1"/><stop offset="1" stop-color="#e3d8c3"/></radialGradient>'+
'<linearGradient id="ldg-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8e3a0"/><stop offset=".5" stop-color="#d9a94a"/><stop offset="1" stop-color="#f1cf7c"/></linearGradient>'+
'<linearGradient id="ldg-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1f8fa" stop-opacity=".85"/><stop offset="1" stop-color="#cfe3ea" stop-opacity=".6"/></linearGradient>'+
'<linearGradient id="ldg-bucket" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a3b7c3"/><stop offset=".5" stop-color="#bccbd4"/><stop offset="1" stop-color="#8399a8"/></linearGradient>'+
'<linearGradient id="ldg-pot" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#dba07a"/><stop offset="1" stop-color="#bf7f5c"/></linearGradient>'+
'<linearGradient id="ldg-can" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bcd6cb"/><stop offset="1" stop-color="#8fb3a6"/></linearGradient>'+
'<radialGradient id="ldg-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff8dc" stop-opacity=".9"/><stop offset="1" stop-color="#fff8dc" stop-opacity="0"/></radialGradient>'+
'<clipPath id="ldg-c4"><rect x="57" y="25" width="28" height="36" rx="1.5"/></clipPath>'+
'<filter id="ldg-wc" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="1.6"/></filter>'+
'</defs></svg>';

function ldDefs(){ if(!document.getElementById('ldg-defs')) document.body.insertAdjacentHTML('beforeend', LD_DEFS) }

var LD_SVG=(function(){
  var OL=' stroke="#a8927a" stroke-width=".7"';
  /* arm: outlined cream sleeve + hand */
  function A(d,hx,hy){
    return '<path d="'+d+'" fill="none" stroke="#b9a68c" stroke-width="4.4" stroke-linecap="round"/>'+
      '<path d="'+d+'" fill="none" stroke="#f1e9d8" stroke-width="3" stroke-linecap="round"/>'+
      '<circle cx="'+hx+'" cy="'+hy+'" r="2.2" fill="url(#ldg-skin)" stroke="#d9a98a" stroke-width=".5"/>';
  }
  var AL=A('M38 66Q33 74 34 82',34,83), AR=A('M58 66Q63 74 62 82',62,83);
  var APR='<path d="M38 66q10-4 20 0l2 26H36z" fill="url(#ldg-apr)" stroke="#b9774a" stroke-width=".7"/>'+
    '<path d="M37 88h22" stroke="#c98455" stroke-width="1.4" opacity=".35"/><path d="M42 70h12" stroke="#fff6e8" stroke-width=".9" opacity=".8"/>';
  /* girl: o.b behind body, o.na no apron, o.m between body and head, o.x in front */
  function G(dx,dy,o){
    o=o||{};
    return '<g transform="translate('+dx+' '+dy+')"><g class="ld-bob">'+(o.b||'')+
      '<path d="M30 92q2-30 18-32t18 32z" fill="url(#ldg-dress)"'+OL+'/>'+
      '<path d="M32 90q16 4 32 0" stroke="#d2c3a6" stroke-width="1.6" fill="none" opacity=".6"/>'+
      (o.na?'':APR)+(o.m||'')+
      '<path d="M44 56h8v6h-8z" fill="url(#ldg-skin)"/><path d="M44 60q4 2 8 0" stroke="#e8bf9f" stroke-width="1" fill="none"/>'+
      '<ellipse cx="48" cy="40" rx="15" ry="16" fill="url(#ldg-skin)" stroke="#d9a98a" stroke-width=".6"/>'+
      '<g class="ld-hair"><path d="M32 42q-2-22 16-22t17 22q-3-10-9-12-4 6-14 6-6 0-10 6z" fill="url(#ldg-hair)"/>'+
      '<path d="M33 40q-4 14 2 22M63 40q4 14-2 22" fill="none" stroke="#5a3b2e" stroke-width="3" stroke-linecap="round"/>'+
      '<path d="M38 24q10-6 22 2" fill="none" stroke="#e9c79a" stroke-width="2.2" stroke-linecap="round" opacity=".85"/></g>'+
      '<g class="ld-eye"><ellipse cx="42" cy="43" rx="1.8" ry="2.4" fill="#3b2a24"/><ellipse cx="54" cy="43" rx="1.8" ry="2.4" fill="#3b2a24"/>'+
      '<circle cx="42.6" cy="42.2" r=".6" fill="#fff"/><circle cx="54.6" cy="42.2" r=".6" fill="#fff"/></g>'+
      '<ellipse cx="38.5" cy="48" rx="3" ry="1.6" fill="#f1a7a0" opacity=".55"/><ellipse cx="57.5" cy="48" rx="3" ry="1.6" fill="#f1a7a0" opacity=".55"/>'+
      '<path d="M46 50q2 1.6 4 0" fill="none" stroke="#a5605a" stroke-width="1" stroke-linecap="round"/>'+
      (o.x||'')+'</g></g>';
  }
  /* original companion: tiny fluffy moon-rabbit with golden crescent mark */
  function R(x,y,cls){
    return '<g transform="translate('+x+' '+y+')"><g class="'+(cls||'ld-hop')+'">'+
      '<ellipse cx="0" cy="9.2" rx="6" ry="1.2" fill="#8a7a5c" opacity=".18"/>'+
      '<g class="ld-ear"><path d="M-2.6-4q-2.4-7-.2-9.6 2 1.6 1.6 9.6z" fill="url(#ldg-fur)" stroke="#b5a487" stroke-width=".5"/>'+
      '<path d="M1.2-4q1.4-7.4 4-8.6 1.2 2.4-1.8 9z" fill="url(#ldg-fur)" stroke="#b5a487" stroke-width=".5"/>'+
      '<path d="M-2-5q-1.2-4-.3-6.4M2.4-5q1-4 2.4-5.8" stroke="#f3c6c0" stroke-width=".9" stroke-linecap="round" fill="none"/></g>'+
      '<path d="M-6 6q-1-7 4-8.6 2-3.4 5.4-1.4 4 1.4 3.6 6 1.6 3.4-1 5.2Q2 9 -3 8.4q-3-.2-3-2.4z" fill="url(#ldg-fur)" stroke="#ad9b7c" stroke-width=".6"/>'+
      '<circle cx="5.6" cy="5" r="1.6" fill="#fffdf7" stroke="#d8ccb6" stroke-width=".35"/>'+
      '<path d="M.6-2.2a1.5 1.5 0 1 0 1.4 2.2 1.2 1.2 0 1 1-1.4-2.2z" fill="url(#ldg-gold)"/>'+
      '<circle cx="-1.4" cy="1.2" r=".75" fill="#3b2a24"/><circle cx="-1.2" cy=".9" r=".25" fill="#fff"/>'+
      '<ellipse cx="-3.4" cy="2.8" rx="1.3" ry=".7" fill="#f1a7a0" opacity=".55"/>'+
      '</g></g>';
  }
  function SPK(x,y,s,cls,st){
    return '<path class="'+cls+'"'+(st?' style="'+st+'"':'')+' d="M'+x+' '+(y-s)+'q.5 '+(s*.7)+' '+s+' '+s+'q-'+(s*.5)+' .3-'+s+' '+s+'q-.5-'+(s*.7)+'-'+s+'-'+s+'q'+(s*.5)+'-.3 '+s+'-'+s+'z" fill="#fff6cf"/>';
  }
  var BGS='<rect width="96" height="100" rx="14" fill="url(#ldg-wall)"/>'+
    '<path d="M0 74h96v12a14 14 0 0 1-14 14H14A14 14 0 0 1 0 86z" fill="url(#ldg-floor)"/>'+
    '<path d="M0 74.4h96" stroke="#c2a47c" stroke-width=".8" opacity=".7"/><path d="M6 82h28M48 87h36M16 94h30" stroke="#c4a67e" stroke-width=".5" opacity=".55"/>'+
    '<ellipse cx="20" cy="22" rx="16" ry="10" fill="url(#ldg-glow)" opacity=".7"/>';
  var BGK='<rect width="96" height="100" rx="14" fill="url(#ldg-sky)"/>'+
    '<path d="M0 70q20-12 44-6t52-4v14H0z" fill="url(#ldg-hill)"/>'+
    '<path d="M0 76q24-6 48-2t48-2v14a14 14 0 0 1-14 14H14A14 14 0 0 1 0 86z" fill="url(#ldg-grass)"/>'+
    '<path d="M10 84q1-3 2 0M22 90q1-3 2 0M74 86q1-3 2 0M84 92q1-3 2 0" stroke="#7da068" stroke-width=".6" fill="none" filter="url(#ldg-wc)"/>';
  function S(inner){return '<svg viewBox="0 0 96 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">'+inner+'</svg>'}
  var sc=[];

  /* 1 greeting */
  sc.push(S(BGK+
    '<g class="ld-cloud"><path d="M12 24q0-6 7-6 3-5 9-2 6-1 6 5 4 1 3 5H14q-3 0-2-2z" fill="#fff" opacity=".9"/></g>'+
    '<ellipse class="ld-cloud ld-d1" cx="80" cy="14" rx="8" ry="3" fill="#fff" opacity=".75"/>'+
    '<path class="ld-leaf" d="M78 40q5-4 9 0-5 4-9 0z" fill="#a3c784" stroke="#7a9e62" stroke-width=".4"/>'+
    G(-4,0,{x:AL+'<g class="ld-wave" style="transform-origin:58px 66px">'+A('M58 66Q66 62 68 52',68,51)+'</g>'})+
    R(78,82)));

  /* 2 mopping */
  sc.push(S(BGS+
    '<ellipse class="ld-shine" cx="52" cy="95" rx="15" ry="2.4" fill="#fff"/>'+
    G(-12,0,{x:'<g class="ld-mop" style="transform-origin:60px 66px">'+
      '<path d="M73 44L66 88" stroke="#b5875b" stroke-width="2" stroke-linecap="round"/>'+
      A('M39 67Q52 72 70 62',70,62)+A('M57 67Q63 74 68.3 74',68.3,74)+
      '<path d="M63 89q-4 4-6 7M64.5 89q-2 4-3 7.5M66 89v7.5M67.5 89q2 4 3 7.5M69 89q4 4 6 7" stroke="#b8b0a0" stroke-width="2.8" stroke-linecap="round" fill="none"/>'+
      '<path d="M63 89q-4 4-6 7M64.5 89q-2 4-3 7.5M66 89v7.5M67.5 89q2 4 3 7.5M69 89q4 4 6 7" stroke="#fbfaf6" stroke-width="1.8" stroke-linecap="round" fill="none"/>'+
      '<rect x="62" y="86" width="8" height="3.4" rx="1.2" fill="#d9d4c7" stroke="#a8927a" stroke-width=".5"/></g>'})+
    '<path d="M87 75q-7-11-14 0" fill="none" stroke="#6f8593" stroke-width=".9"/>'+
    '<path d="M70 75h20l-2.4 18h-15.2z" fill="url(#ldg-bucket)" stroke="#71889a" stroke-width=".7"/>'+
    '<path d="M72 81h16" stroke="#dce6ec" stroke-width=".7"/>'+
    '<ellipse cx="80" cy="75" rx="10" ry="2.4" fill="#cfe6ef" stroke="#71889a" stroke-width=".7"/>'+
    '<circle class="ld-bub" cx="77" cy="74" r="1.5" fill="#f4fbff" stroke="#9cc0cf" stroke-width=".4"/>'+
    '<circle class="ld-bub ld-d1" cx="82" cy="74" r="1.1" fill="#f4fbff" stroke="#9cc0cf" stroke-width=".4"/>'+
    '<circle class="ld-bub ld-d2" cx="79.5" cy="74" r="1.3" fill="#f4fbff" stroke="#9cc0cf" stroke-width=".4"/>'));

  /* 3 packing a gift */
  sc.push(S(BGS+
    G(-14,0,{x:AL+A('M57 67Q66 67 72 63',72,63)})+
    '<path d="M63 68h22v4H63z" fill="#d6bb8d"/>'+
    '<g class="ld-drop"><rect x="69" y="64" width="10" height="9" rx="1.4" fill="#b9aee0" stroke="#8f84bf" stroke-width=".6"/>'+
    '<path d="M74 64v9M69 68h10" stroke="#fff6e8" stroke-width="1.1"/>'+
    '<path d="M74 64q-3-3.4-4.4-.4 2 1 4.4.4 3-3.4 4.4-.4-2 1-4.4.4z" fill="#fbe6ee" stroke="#c98fae" stroke-width=".4"/></g>'+
    '<path d="M62 71h24l-2 23H64z" fill="#ecd9b4" stroke="#b39672" stroke-width=".7"/>'+
    '<path d="M64 90h20" stroke="#cdb087" stroke-width="2" opacity=".45"/><path d="M63 74h22" stroke="#d8c09a" stroke-width=".6"/>'+
    '<path d="M68 72q6-12 12 0" fill="none" stroke="#a8875c" stroke-width="1.3"/>'+
    '<path d="M72.4 80.4a2.6 2.6 0 1 0 2.6 3.4 2.1 2.1 0 1 1-2.6-3.4z" fill="url(#ldg-gold)"/>'+
    R(88,86,'ld-hop ld-d2')));

  /* 4 washing a window */
  sc.push(S(BGS+
    '<rect x="54" y="22" width="34" height="42" rx="3" fill="url(#ldg-wood)" stroke="#8d6644" stroke-width=".6"/>'+
    '<rect x="57" y="25" width="28" height="36" rx="1.5" fill="url(#ldg-sky)"/>'+
    '<g clip-path="url(#ldg-c4)"><path d="M58 52q14-8 28-2v12H58z" fill="#b9d39a"/><ellipse cx="78" cy="33" rx="5" ry="2" fill="#fff" opacity=".85"/>'+
    '<path class="ld-glint" d="M50 62L62 22h5L55 62z" fill="#fff" opacity=".6"/></g>'+
    '<path d="M71 25v36M57 43h28" stroke="#b5875b" stroke-width="1.6"/>'+
    '<rect x="52" y="62" width="38" height="3.5" rx="1.2" fill="#b5875b" stroke="#8d6644" stroke-width=".5"/>'+
    G(-16,0,{b:'<g class="ld-wipe" style="transform-origin:56px 68px">'+A('M55 68Q70 62 74 47',74,47)+
      '<rect x="71" y="42" width="8" height="5.4" rx="1.8" fill="#9cc884" stroke="#6f9455" stroke-width=".5"/>'+
      '<path d="M72 43.4h6" stroke="#d6efc4" stroke-width=".7"/>'+
      '<circle cx="80.5" cy="42" r="1" fill="#fff" opacity=".8"/><circle cx="79" cy="40" r=".7" fill="#fff" opacity=".8"/></g>',x:AL})));

  /* 5 engraving a ring */
  sc.push(S(BGS+
    G(-14,0,{x:AL+'<g class="ld-engr">'+'<path d="M70 44q-4-4-2-10" stroke="#8f7a6a" stroke-width=".7" fill="none"/>'+
      '<path d="M70.5 44.6L79.6 59.6" stroke="#5f6b74" stroke-width="3.4" stroke-linecap="round"/>'+
      '<path d="M70.5 44.6L79.6 59.6" stroke="#9aa8b1" stroke-width="2" stroke-linecap="round"/>'+
      '<path d="M76.4 54.4l1.2 2" stroke="url(#ldg-gold)" stroke-width="3.2"/>'+
      '<path d="M79.6 59.6l1.6 2.6" stroke="#3f4347" stroke-width="1.2" stroke-linecap="round"/>'+
      A('M58 66Q70 64 75.4 53',75.4,53)+'</g>'})+
    '<path d="M2 70h92v4H2z" fill="#d6ab79"/><path d="M2 74h92v12a14 14 0 0 1-14 14H16A14 14 0 0 1 2 86z" fill="url(#ldg-wood)"/>'+
    '<path d="M8 80h80" stroke="#a87a52" stroke-width=".6" opacity=".6"/>'+
    '<ellipse cx="73" cy="69" rx="8" ry="2.6" fill="#b9aee0" stroke="#8f84bf" stroke-width=".5"/>'+
    '<circle cx="73" cy="61.6" r="6" fill="none" stroke="#b8893a" stroke-width="3"/>'+
    '<circle cx="73" cy="61.6" r="6" fill="none" stroke="url(#ldg-gold)" stroke-width="2.2"/>'+
    '<path d="M71 56.4q2-1 4 0" stroke="#fff7d8" stroke-width=".8" fill="none"/>'+
    SPK(67.4,62.4,2.2,'ld-spark')+'<circle class="ld-spark ld-d1" cx="65" cy="60" r=".6" fill="#f6dc8e"/>'));

  /* 6 arranging a display case */
  sc.push(S(BGS+
    G(-18,0,{x:AL+'<g class="ld-reach">'+A('M58 66Q66 62 74 56',74,56)+'</g>'})+
    '<rect x="56" y="72" width="36" height="20" rx="2" fill="url(#ldg-wood)" stroke="#8d6644" stroke-width=".6"/>'+
    '<path d="M60 78h28" stroke="#a87a52" stroke-width=".6"/>'+
    '<rect x="57" y="34" width="34" height="38" rx="2" fill="url(#ldg-glass)" stroke="#a8927a" stroke-width=".7"/>'+
    '<rect x="55" y="32" width="38" height="3" rx="1" fill="#b5875b"/>'+
    '<path d="M57 54h34" stroke="#d6c3a2" stroke-width="1.4"/>'+
    '<g class="ld-p1"><path d="M62 43q1-2 2 0M67 43q1-2 2 0" stroke="#c9993f" stroke-width=".6" fill="none"/><path d="M63 44.6q-1.6 3.4 0 5 1.6-1.6 0-5zM68 44.6q-1.6 3.4 0 5 1.6-1.6 0-5z" fill="#b9aee0" stroke="#8f84bf" stroke-width=".35"/></g>'+
    '<g class="ld-p2"><circle cx="76" cy="50.4" r="3" fill="none" stroke="url(#ldg-gold)" stroke-width="1.4"/><circle cx="76" cy="47" r="1.1" fill="#e9f3f7" stroke="#8fb7c6" stroke-width=".35"/></g>'+
    '<g class="ld-p3"><path d="M81 38l4 7 4-7" stroke="#d9a94a" stroke-width=".5" fill="none"/><path d="M84.4 45.4a2 2 0 1 0 2 2.6 1.6 1.6 0 1 1-2-2.6z" fill="url(#ldg-gold)"/></g>'+
    '<g class="ld-p4"><ellipse cx="66" cy="69" rx="5" ry="1.8" fill="none" stroke="url(#ldg-gold)" stroke-width="1.2"/><circle cx="62" cy="69" r=".9" fill="#f6efe0"/><circle cx="70" cy="69" r=".9" fill="#f6efe0"/></g>'+
    '<g class="ld-p5"><circle cx="82" cy="68" r="2.6" fill="none" stroke="#e5e8ea" stroke-width="1.2"/><circle cx="82" cy="65.2" r="1" fill="#f1a7a0"/></g>'+
    '<path d="M60 36l-2.4 9M88 58l-3 10" stroke="#fff" opacity=".75" stroke-width="1"/>'));

  /* 7 sweeping */
  sc.push(S(BGS+
    '<g class="ld-dust"><circle cx="66" cy="93" r="2.2" fill="#e9dcc4"/><circle cx="69" cy="91.6" r="1.6" fill="#efe4cf"/><circle cx="68" cy="94.6" r="1.3" fill="#e2d3b8"/></g>'+
    G(-14,0,{x:'<g class="ld-sweep" style="transform-origin:68px 66px">'+
      '<path d="M74 44L64 85" stroke="#b5875b" stroke-width="2" stroke-linecap="round"/>'+
      A('M39 67Q52 70 70 60',70,60)+A('M57 67Q62 74 67 72',67,72)+
      '<path d="M60 87h9l7 10H53z" fill="#e8cc84" stroke="#b8954f" stroke-width=".6"/>'+
      '<path d="M61.5 88l-5 9M63.5 88l-3 9M65 88v9M66.8 88l3 9M68.4 88l5 9" stroke="#c9a85e" stroke-width=".5"/>'+
      '<rect x="60" y="84.4" width="9" height="3" rx="1" fill="#9f93cf" stroke="#7d72ad" stroke-width=".4"/></g>'})));

  /* 8 putting on an apron */
  sc.push(S(BGS+
    G(0,0,{na:1,m:'<g class="ld-apron"><path d="M40 67Q42 55 48 55Q54 55 56 67" fill="none" stroke="#df9a64" stroke-width="1.3"/>'+APR+'</g>',
      x:AL+A('M58 66Q65 72 62 76',62,76)+
      '<g class="ld-tie"><path d="M60 76q5-4.4 6.4 0-1.4 4.4-6.4 0-5 4.4-6.4 0 1.4-4.4 6.4 0z" fill="#eaa874" stroke="#b9774a" stroke-width=".5"/><path d="M60 76l2.4 6M60 76l-1 6" stroke="#df9a64" stroke-width="1.2"/><circle cx="60" cy="76" r="1" fill="#d98f5c"/></g>'})+
    R(14,84,'ld-hop ld-d1')));

  /* 9 pinning a name badge */
  sc.push(S(BGS+
    G(0,0,{x:AL+AR+
      '<g class="ld-badge"><rect x="49" y="68.4" width="8.4" height="5.4" rx="1.4" fill="#fdf6e6" stroke="url(#ldg-gold)" stroke-width=".9"/>'+
      '<path d="M52.2 69.6a1.6 1.6 0 1 0 1.8 2.2 1.3 1.3 0 1 1-1.8-2.2z" fill="#b9aee0"/><circle cx="55.6" cy="71.4" r=".6" fill="#f0b984"/></g>'+
      SPK(59.6,67,2,'ld-tw')})));

  /* 10 fixing hair */
  sc.push(S(BGK+
    '<ellipse class="ld-cloud" cx="18" cy="16" rx="9" ry="3.2" fill="#fff" opacity=".8"/>'+
    G(0,0,{m:'<ellipse cx="63" cy="45" rx="1.8" ry="2.8" fill="url(#ldg-skin)" stroke="#d9a98a" stroke-width=".5"/>',
      x:AL+'<path class="ld-strand" d="M60 31q6 8 3.4 18" fill="none" stroke="#5a3b2e" stroke-width="2.2" stroke-linecap="round"/>'+
      '<g class="ld-tuck" style="transform-origin:58px 66px">'+A('M58 66Q70 60 64 46',64,46)+'</g>'})+
    '<path class="ld-leaf ld-d1" d="M10 40q4-3 7 0-4 3-7 0z" fill="#a3c784" stroke="#7a9e62" stroke-width=".4"/>'));

  /* 11 stringing beads */
  var cols=['#fbf6ee','#b9aee0','#f0b984','#e9c46a','#a9cfc0'], beads='';
  for(var i=0;i<5;i++){
    var rx=30+i*5;
    beads+='<circle class="ld-bead ld-b'+(i+1)+'" style="--d:'+(84-rx)+'px" cx="'+rx+'" cy="76" r="2.5" fill="'+cols[i]+'" stroke="#9c8a74" stroke-width=".45"/>';
  }
  sc.push(S(BGS+
    G(-6,0,{x:A('M38 67Q28 70 24 76',24,76)+
      '<path d="M24 76H72" stroke="#8f7a6a" stroke-width=".6"/><circle cx="27" cy="76" r="1" fill="#8f7a6a"/>'+
      '<path d="M72 76h13" stroke="#9aa6ad" stroke-width="1.1" stroke-linecap="round"/><path d="M85 76h1.6" stroke="#c7d0d5" stroke-width=".7" stroke-linecap="round"/>'+
      '<ellipse cx="74" cy="76" rx="1.3" ry=".35" fill="#f4f7f8"/>'+
      '<g class="ld-pick">'+A('M58 67Q72 64 86 72',86.6,73)+'</g>'+beads})+
    R(12,88,'ld-hop ld-d1')));

  /* 12 watering a plant */
  sc.push(S(BGS+
    '<path d="M76 84q-1-8 1-15M76 84q3-6 6-9M76 84q-3-5-7-7" stroke="#7fa564" stroke-width="1" fill="none"/>'+
    '<path d="M77 69q-6-6-2-11 5 4 2 11z" fill="#a3c784" stroke="#6f9455" stroke-width=".5"/>'+
    '<path d="M69 77q-6-1-7-5 5-1 7 5z" fill="#93bb76" stroke="#6f9455" stroke-width=".5"/>'+
    '<path class="ld-perk" d="M82 75q7 1 8 6-6 1-8-6z" fill="#a3c784" stroke="#6f9455" stroke-width=".5"/>'+
    '<rect x="66.5" y="83" width="19" height="3.6" rx="1.2" fill="#e3a880" stroke="#b07454" stroke-width=".6"/>'+
    '<path d="M68 86.6h16l-2 8H70z" fill="url(#ldg-pot)" stroke="#b07454" stroke-width=".6"/>'+
    '<ellipse class="ld-drip" cx="74" cy="60" rx=".8" ry="1.2" fill="#a9d3e3"/>'+
    '<ellipse class="ld-drip ld-d1" cx="76" cy="61" rx=".8" ry="1.2" fill="#a9d3e3"/>'+
    '<ellipse class="ld-drip ld-d2" cx="72.4" cy="61" rx=".8" ry="1.2" fill="#a9d3e3"/>'+
    G(-16,0,{x:AL+A('M58 66Q68 60 75 55.4',75,55.4)+
      '<g class="ld-tilt" style="transform-origin:75px 56px">'+
      '<path d="M71 61.4q5-10 10 0" fill="none" stroke="#7fa196" stroke-width="1.3"/>'+
      '<path d="M82 64l7.4-5.6" stroke="#8fb3a6" stroke-width="2" stroke-linecap="round"/><ellipse cx="89.6" cy="58.2" rx="1.6" ry="1" transform="rotate(-36 89.6 58.2)" fill="#9cbfb2"/>'+
      '<rect x="69" y="60" width="14" height="11" rx="3" fill="url(#ldg-can)" stroke="#6f9488" stroke-width=".6"/>'+
      '<path d="M71 62.4h10" stroke="#e3f0ea" stroke-width=".8" opacity=".8"/>'+
      '<circle cx="75" cy="56" r="2.2" fill="url(#ldg-skin)" stroke="#d9a98a" stroke-width=".5"/></g>'})+
    R(58,88,'ld-hop')));

  return sc;
})();

/* «Сильвер» v2 — живые анимации загрузки (ld-*.html на сайте, каждая в своём окошке, чтобы переменные не пересекались) */
const LD_FRAMES = ['magic','polish','search','hourglass','fly','sleep','chest','progress','shop'];
// простая загрузка: три мерцающие звёздочки (вместо рисованных сценок)
(()=>{ const st = document.createElement('style'); st.textContent = `header{padding-top:calc(2px + env(safe-area-inset-top))!important;padding-bottom:2px!important;min-height:0!important}header .brand{display:none!important}@media (min-width:760px){header#hdr{position:absolute!important;top:0;right:0;left:auto!important;width:auto!important;background:transparent!important;box-shadow:none!important;z-index:40;padding:6px 12px!important}}header .who{font-size:11px!important}header .who .btn,header .who button{padding:2px 8px!important;min-height:0!important;font-size:11px!important}.ld-stars{display:flex!important;gap:10px;justify-content:center;align-items:center;height:40px;margin:6px auto;width:auto!important;background:none!important}.ld-stars i{display:block;width:16px;height:16px;background:linear-gradient(135deg,#f6d77a,#c9a0ff);clip-path:polygon(50% 0,61% 39%,100% 50%,61% 61%,50% 100%,39% 61%,0 50%,39% 39%);animation:ldtw 1.2s ease-in-out infinite;opacity:.25;transform:scale(.6)}.ld-stars i:nth-child(2){animation-delay:.2s;width:22px;height:22px}.ld-stars i:nth-child(3){animation-delay:.4s}@keyframes ldtw{50%{opacity:1;transform:scale(1) rotate(45deg)}}.an-top .filters{margin:0!important;flex-wrap:nowrap}nav.tabs{padding:3px!important;bottom:calc(6px + env(safe-area-inset-bottom))!important}nav.tabs button{padding:4px 4px 5px!important;min-height:0!important;font-size:10.5px!important;gap:1px!important}nav.tabs .ico .sf{width:19px!important;height:19px!important}@media (min-width:761px){nav.tabs{left:50%!important;right:auto!important;width:min(440px,calc(100% - 24px))!important;transform:translate3d(-50%,0,0)!important}}`; document.head.appendChild(st); })();
function ldHtml(){ return '<span class="ld-stars" aria-hidden="true"><i></i><i></i><i></i></span>' }
const LD_RE = /(Загруж|загруж|Загруз|загруз|Считаем|Считаю|Собираем|Ищем|Ищу|Проверяю|Проверяем|Готовим|Обновляем)[^.!?]*…\s*$/;
let ldQ = 0;
function ldScan(){ ldQ = 0; if(document.body) ldDefs(); document.querySelectorAll('.empty:not([data-ld]), p.meta:not([data-ld]), div.meta:not([data-ld])').forEach(el => {
  if(el.children.length > 2 || !LD_RE.test(el.textContent.trim())) return; el.dataset.ld = '1'; el.classList.add('ld-box'); el.insertAdjacentHTML('afterbegin', ldHtml()); }); }
new MutationObserver(() => { if(!ldQ) ldQ = requestAnimationFrame(ldScan); }).observe(document.documentElement, { childList:true, subtree:true });
/* Значки в стиле Apple (SF Symbols): эмодзи в интерфейсе заменяются на тонкие линейные иконки, цвет — по тексту */
const SF_P = {
  check:'<path d="M20 6 9 17l-5-5"/>', checkc:'<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>', x:'<path d="M18 6 6 18M6 6l12 12"/>',
  spark:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  warn:'<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  cam:'<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3.5"/>',
  gift:'<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
  pen:'<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>', search:'<circle cx="11" cy="11" r="7.5"/><path d="m21 21-4.3-4.3"/>',
  up:'<path d="M12 19V5M5 12l7-7 7 7"/>', down:'<path d="M12 5v14M19 12l-7 7-7-7"/>',
  box:'<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  truck:'<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.6l-3.7-4.6A1 1 0 0 0 17.5 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  money:'<circle cx="12" cy="12" r="9.5"/><path d="M14.8 9.3c-.5-.9-1.5-1.4-2.8-1.4-1.6 0-2.7.8-2.7 2s1 1.7 2.7 2.1 2.7.9 2.7 2.1-1.1 2-2.7 2c-1.2 0-2.3-.5-2.8-1.5M12 6.3v1.6M12 16.1v1.6"/>',
  book:'<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
  trend:'<path d="M3 3v18h18"/><path d="m7 14 4-4 4 4 5-6"/>', bars:'<path d="M3 3v18h18M8 17v-5M13 17V8M18 17V5"/>',
  receipt:'<path d="M4 2v20l3-2 3 2 3-2 3 2 3-2 1 1V2l-1 1-3-2-3 2-3-2-3 2z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  refresh:'<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M3 21v-5h5"/>',
  bulb:'<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>',
  cal:'<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon:'<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>', eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  plane:'<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>', plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>',
  tag:'<path d="M12 2H2v10l9.3 9.3a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7" cy="7" r="1.5"/>',
  star:'<path fill="currentColor" d="m12 2 3.1 6.3 6.9 1-5 4.8 1.2 6.9-6.2-3.2L5.8 21 7 14.1 2 9.3l6.9-1z"/>',
  link:'<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  dotg:'<circle cx="12" cy="12" r="6" fill="#34C759" stroke="none"/>', dotw:'<circle cx="12" cy="12" r="6" fill="#C7C7CC" stroke="none"/>',
  buoy:'<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><path d="m4.9 4.9 4.2 4.2M14.8 14.8l4.2 4.2M14.8 9.2l4.2-4.2M4.9 19.1l4.2-4.2"/>',
  cloud:'<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z"/>', key:'<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  globe:'<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20"/>',
  flame:'<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4.1 2-6 .5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.2.4 1.3 1.3 2.2 2.5 2.7z"/>',
  trophy:'<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.7V17c0 .6-.5 1-1 1.2-1.2.5-2 2-2 3.8M14 14.7V17c0 .6.5 1 1 1.2 1.2.5 2 2 2 3.8M18 2H6v7a6 6 0 0 0 12 0z"/>',
  net:'<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M12 7.5v4M12 11.5l-5.3 5.6M12 11.5l5.3 5.6"/>',
  people:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  card:'<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M2 10h20"/>', menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  store:'<path d="M3 9l1.5-5h15L21 9M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M5 12v9h14v-9M10 21v-5h4v5"/>',
  cart:'<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2 2h2l2.6 12.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L22 6H5.1"/>',
  bag:'<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0"/>',
  mail:'<rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="m22 7-10 6L2 7"/>',
  trash:'<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  clip:'<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
  scale:'<path d="M12 3v18M5 21h14M3 7h18M6 7l-3 7a3 3 0 0 0 6 0zM18 7l-3 7a3 3 0 0 0 6 0z"/>',
  monitor:'<rect x="2" y="3" width="20" height="14" rx="2.5"/><path d="M8 21h8M12 17v4"/>',
  archive:'<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>',
  ruler:'<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.4 2.4 0 0 1 0-3.4l2.6-2.6a2.4 2.4 0 0 1 3.4 0zM14.5 12.5l2-2M11.5 9.5l2-2M8.5 6.5l2-2M17.5 15.5l2-2"/>',
  chev:'<path d="m9 18 6-6-6-6"/>', bolt:'<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>', ban:'<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  phone:'<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
  clock:'<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>', pause:'<circle cx="12" cy="12" r="10"/><path d="M10 9v6M14 9v6"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  heart:'<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/>',
  chat:'<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>', lock:'<rect x="3" y="11" width="18" height="11" rx="2.5"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  mega:'<path d="m3 11 18-5v12L3 14zM11.6 16.8a3 3 0 1 1-5.8-1.6"/>'
};
const SF_E = { '✓':'check','✔':'check','✅':'checkc','✕':'x','✗':'x','❌':'x','✖':'x','✨':'spark','🎉':'spark','⚠':'warn','📷':'cam','📸':'cam','🎁':'gift','✎':'pen','✍':'pen','✏':'pen','📝':'pen',
  '🔍':'search','🔎':'search','⬆':'up','📤':'up','⬇':'down','📥':'down','📦':'box','🚚':'truck','🚛':'truck','💰':'money','💵':'money','📖':'book','📚':'book','📜':'book','📈':'trend','📊':'bars',
  '🧾':'receipt','🔁':'refresh','🔄':'refresh','💡':'bulb','📅':'cal','🗓':'cal','☀':'sun','🌙':'moon','☾':'moon','👁':'eye','✈':'plane','🛎':'bell','🔔':'bell','➕':'plus','➖':'minus','🏷':'tag',
  '★':'star','⭐':'star','🔗':'link','🟢':'dotg','⚪':'dotw','🛟':'buoy','☁':'cloud','🔑':'key','🌐':'globe','🔥':'flame','🏆':'trophy','🕸':'net','👥':'people','👤':'people','💳':'card','☰':'menu',
  '🏬':'store','🏪':'store','🛒':'cart','🛍':'bag','📨':'mail','✉':'mail','📧':'mail','🗑':'trash','📋':'clip','⚖':'scale','📟':'monitor','🖥':'monitor','🗄':'archive','📏':'ruler','👉':'chev','⚡':'bolt',
  '🚫':'ban','🧩':'grid','📞':'phone','🕐':'clock','⏰':'clock','⏳':'clock','✋':'pause','⚙':'gear','💛':'heart','❤':'heart','🤖':'chat','💬':'chat','🔒':'lock','📣':'mega','📢':'mega' };
const SF_RE = new RegExp('(' + Object.keys(SF_E).map(k => k.replace(/[*+?^${}()|[\]\\]/g,'\\$&')).join('|') + ')\\uFE0F?', 'g');
const SF_TONE = { checkc:'ok', dotg:'', warn:'warn', x:'', ban:'bad', flame:'warn', star:'warn', heart:'bad' };
const sfSvg = n => `<svg class="sf${SF_TONE[n]?' sf-'+SF_TONE[n]:''}" viewBox="0 0 24 24" aria-hidden="true">${SF_P[n]}</svg>`;
function sfScan(root){ if(!root || root.nodeType!==1) return; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: t => { const p = t.parentElement; if(!p || p.closest('textarea,input,select,option,script,style,svg,[contenteditable],.no-sf,title')) return NodeFilter.FILTER_REJECT; SF_RE.lastIndex = 0; return SF_RE.test(t.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP; } });
  const list = []; while(w.nextNode()) list.push(w.currentNode);
  for(const t of list){ const span = document.createElement('span'); span.className = 'sf-t'; span.innerHTML = esc(t.data).replace(SF_RE, (m, e) => sfSvg(SF_E[e])); t.replaceWith(span); } }
let sfQ = 0; const sfPend = new Set();
new MutationObserver(ms => { for(const m of ms) for(const n of m.addedNodes) if(n.nodeType===1) sfPend.add(n); else if(n.nodeType===3 && n.parentElement) sfPend.add(n.parentElement);
  if(!sfQ) sfQ = requestAnimationFrame(() => { sfQ = 0; const a = [...sfPend]; sfPend.clear(); for(const n of a) if(n.isConnected) sfScan(n); }); }).observe(document.documentElement, { childList:true, subtree:true });
document.addEventListener('DOMContentLoaded', () => sfScan(document.body));
const brCls = p => p && p.brand==='moon' ? ' br-moon' : p && p.brand==='sunshine' ? ' br-sun' : p && p.brand==='both' ? ' br-both' : '';
const thumb = p => p.photo_url ? `<img class="thumb${brCls(p)}" referrerpolicy="no-referrer" src="${esc(thumbUrl(p.photo_url))}" data-full="${esc(p.photo_url)}" alt="" loading="lazy" decoding="async" onerror="if(this.dataset.full&&this.src!==this.dataset.full)this.src=this.dataset.full">` : `<span class="thumb${brCls(p)}"></span>`;
function errText(e){ return (e && (e.message || e.error_description)) || String(e); }
const isNetErr = e => !navigator.onLine || /Failed to fetch|NetworkError|Load failed|network/i.test(errText(e));

/* ---------- офлайн-очередь ---------- */
function queue(){ return ls.get('kassa_queue', []); }
function setQueue(q){ ls.set('kassa_queue', q); renderHeader(); }
async function flushQueue(){
  const q = queue(); if(!q.length || !navigator.onLine) return;
  const left = [];
  for(const job of q){
    const { error } = await sb.rpc(job.fn, job.args);
    if(error){ if(isNetErr(error)) { left.push(job); } else { left.push({...job, error: errText(error)}); } }
  }
  setQueue(left);
  if(left.length < q.length) toast(`Отправлено чеков из очереди: ${q.length-left.length}`);
}
window.addEventListener('online', ()=>{ renderHeader(); flushQueue(); });
window.addEventListener('offline', renderHeader);
setInterval(flushQueue, 60000);

/* ---------- каталог (кэш на устройстве для быстрого поиска и офлайна) ---------- */
async function loadCatalog(force){
  try{ for(let i=1;i<7;i++) localStorage.removeItem('kassa_catalog'+i); }catch(_){}   // старые версии кэша занимали всё место — новый кэш не сохранялся и каталог грузился заново при каждом открытии
  const cached = ls.get('kassa_catalog7', null);
  if(cached && !force){ S.catalog = cached.items; S.catalogAt = cached.at; S.alias = cached.alias || {}; }
  if(!navigator.onLine) return;
  if(cached && !force && Date.now() - cached.at < 6*3600e3) return;
  const items = []; let from = 0;
  while(true){
    const { data, error } = await sb.from('products').select('id,barcode,sku,name,price,archived,photo_url,category_id,is_service,brand').eq('archived', false).order('name').range(from, from+999);
    if(error) { toast('Каталог не загрузился: '+errText(error)); return; }
    data.forEach(p => items.push([p.id, p.barcode, p.sku||'', p.name, Number(p.price), p.photo_url||'', p.category_id||null, p.is_service?1:0, p.brand||'']));
    if(data.length < 1000) break; from += 1000;
  }
  // штрихкоды объединённых дублей (вторая база): пробиваются как основной товар
  const alias = {}; { let f2 = 0; while(true){ const { data } = await sb.from('products').select('barcode,merged_into').not('merged_into','is',null).range(f2, f2+999); (data||[]).forEach(r => { alias[r.barcode] = r.merged_into; }); if(!data || data.length < 1000) break; f2 += 1000; } }
  S.catalog = items; S.alias = alias; S.catalogAt = Date.now(); ls.set('kassa_catalog7', {at:S.catalogAt, items, alias});
}
const prodObj = a => ({ id:a[0], barcode:a[1], sku:a[2], name:a[3], price:a[4], photo_url:a[5]||null, category_id:a[6]||null, svc:!!a[7], brand:a[8]||'' });
function searchCatalog(q){
  q = q.trim().toLowerCase(); if(!q) return [];
  let exact = S.catalog.filter(p => p[1] === q || p[2].toLowerCase() === q);
  if(!exact.length && S.alias && S.alias[q]) exact = S.catalog.filter(p => p[0] === S.alias[q]);
  if(exact.length) return exact.map(prodObj);
  const words = q.split(/\s+/);
  return S.catalog.filter(p => { const n = p[3].toLowerCase(); return words.every(w => n.includes(w)) || p[1].includes(q); }).slice(0,30).map(prodObj);
}
async function loadStock(ids){
  if(!ids.length || !navigator.onLine) return;
  const { data } = await sb.from('stock_balances').select('product_id,store_id,qty').in('product_id', ids);
  (data||[]).forEach(r => { (S.stock[r.product_id] ||= {})[r.store_id] = r.qty; });
}

/* ---------- вход ---------- */
const FN_URL = 'https://ottuadjdksxipfjytlyv.supabase.co/functions/v1/tg';
async function fnCall(body, auth){
  const headers = { 'Content-Type':'application/json', apikey:'sb_publishable_OyN1810CuHrR9Ys0VTSExA_XY-nO7zo' };
  if(auth){ const { data:{ session } } = await sb.auth.getSession(); if(session) headers.Authorization = 'Bearer '+session.access_token; }
  const r = await fetch(FN_URL, { method:'POST', headers, body: JSON.stringify(body) });
  return r.json();
}
async function tgLogin(mode){
  const st = await fnCall({ action:'login_start', mode }, mode==='link');
  if(st.error) return toast(st.error);
  window.open(st.url, '_blank');
  modal(`<h2>${mode==='link'?'Привязка Telegram':'Вход через Telegram'}</h2>
    <p>Откроется бот. Нажмите в нём <b>«Start»</b>${mode==='login'?', а если попросит — <b>«Поделиться номером»</b>':''}. Потом вернитесь сюда.</p>
    <p><a href="${esc(st.url)}" target="_blank" rel="noopener">Если бот не открылся — нажмите здесь</a></p>
    <p class="meta" id="tg-wait">Ждём подтверждения…</p><div class="row"><button class="btn" data-close>Отмена</button></div>`);
  const t0 = Date.now();
  while(Date.now()-t0 < 15*60e3 && document.getElementById('tg-wait')){
    await new Promise(r=>setTimeout(r, 2500));
    const p = await fnCall({ action:'login_poll', nonce: st.nonce });
    if(p.pending) continue;
    closeModal();
    if(p.error) return toast(p.error);
    if(p.linked){ toast('Telegram привязан — уведомления будут приходить в бот'); return; }
    if(p.token_hash){ const { error } = await sb.auth.verifyOtp({ token_hash:p.token_hash, type:'magiclink' }); if(error) return toast('Не удалось войти: '+errText(error)); return boot(); }
    return;
  }
}
function renderLogin(mode='in', msg=''){
  $('#app').innerHTML = `<div class="login card">
    <div class="brand-login" style="font-weight:800;font-size:26px;letter-spacing:.04em">Silver</div>
    <h2>${mode==='in'?'Вход':'Регистрация сотрудника'}</h2>
    ${mode==='in'?`<button class="btn primary" id="lg-tg">✈️ Войти через Telegram</button><p class="meta">Для сотрудников, которых менеджер добавил по номеру телефона.</p><div class="label">или по логину и паролю</div>`:''}
    ${mode==='up'?'<input id="lg-name" placeholder="Имя и фамилия" autocomplete="name"><input id="lg-phone" placeholder="Телефон, который указал менеджер" inputmode="tel" autocomplete="tel">':''}
    <input id="lg-email" placeholder="${mode==='in'?'Логин или почта':'Почта'}" autocomplete="username" autocapitalize="off" spellcheck="false">
    <input id="lg-pass" type="password" placeholder="Пароль (не меньше 6 символов)" autocomplete="${mode==='in'?'current-password':'new-password'}">
    ${msg?`<div class="${/ошиб|не /i.test(msg)?'warn':'okmsg'}">${esc(msg)}</div>`:''}
    <button class="btn primary" id="lg-go">${mode==='in'?'Войти':'Зарегистрироваться'}</button>
    <button class="btn" id="lg-switch">${mode==='in'?'Я новый сотрудник':'У меня уже есть вход'}</button>
    <p class="meta">Зарегистрироваться можно только с номером телефона, который менеджер заранее добавил во вкладке «Сотрудники».</p>
  </div>`;
  $('#lg-switch').onclick = () => renderLogin(mode==='in'?'up':'in');
  if($('#lg-tg')) $('#lg-tg').onclick = () => tgLogin('login');
  $('#lg-go').onclick = async () => {
    let email = $('#lg-email').value.trim().toLowerCase(), password = $('#lg-pass').value;
    if(mode==='in'){ if(email && !email.includes('@')) email += '@silver.kz';
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if(error) return renderLogin('in', 'Не удалось войти: '+errText(error));
      boot();
    } else {
      const full_name = $('#lg-name').value.trim();
      if(!full_name) return renderLogin('up','Укажите имя');
      const phone = ($('#lg-phone')||{}).value||''; if(phone.replace(/\D/g,'').length<10) return renderLogin('up','Укажите телефон, который добавил менеджер');
      const { error } = await sb.auth.signUp({ email, password, options:{ data:{ full_name, phone }, emailRedirectTo: location.href.split('#')[0] } });
      if(error) return renderLogin('up', 'Ошибка регистрации: '+errText(error));
      renderLogin('in', 'Готово. Подтвердите почту по ссылке из письма, потом войдите. Доступ включит менеджер.');
    }
  };
}

async function boot(){
  const { data:{ session } } = await sb.auth.getSession();
  if(!session) return renderLogin();
  const { data: me, error } = await sb.rpc('me');
  if(error || !me) return renderLogin('in', 'Не удалось получить профиль: '+errText(error));
  S.me = me;
  if(!me.active){
    $('#app').innerHTML = `<div class="login card"><h2>Доступ ещё не включён</h2><p>${esc(me.full_name)}, менеджер должен подтвердить вашу учётную запись и назначить магазин.</p><button class="btn" id="out">Выйти</button></div>`;
    $('#out').onclick = async()=>{ await sb.auth.signOut(); renderLogin(); }; return;
  }
  const st = await sb.from('stores').select('*').eq('active', true).order('id');
  S.allStores = st.data || [];
  S.stores = ['owner','manager','viewer','purchaser'].includes(me.role) ? S.allStores : S.allStores.filter(s => (me.store_ids||[]).includes(s.id));
  if(!S.stores.length){
    $('#app').innerHTML = `<div class="login card"><h2>Магазин не назначен</h2><p>${esc(me.full_name)}, менеджер должен открыть вам доступ к магазину.</p><button class="btn" id="out">Выйти</button></div>`;
    $('#out').onclick = async()=>{ await sb.auth.signOut(); renderLogin(); }; return;
  }
  S.store = ls.get('kassa_store', null) || (me.store_ids||[])[0] || (S.stores[0]||{}).id;
  if(!S.stores.some(s=>s.id===S.store)) S.store = (S.stores[0]||{}).id;
  { const [a, e, pe, py] = await Promise.all([sb.rpc('get_tab_access'), sb.rpc('get_tab_edit'), sb.from('settings').select('value').eq('key','pos_enabled').maybeSingle(), sb.from('settings').select('value').eq('key','pay_enabled').maybeSingle()]); S.tabAccess = a.data || {}; S.tabEdit = e.data || {}; S.posOn = !!(pe && pe.data && pe.data.value==='true'); S.payOn = !!(py && py.data && py.data.value==='true');
    const ft = await sb.from('settings').select('key,value').in('key',['bot_enabled','cons_enabled']); const fv = k => ((ft.data||[]).find(x=>x.key===k)||{}).value; S.botOn = fv('bot_enabled')!=='false'; S.consOn = fv('cons_enabled')==='true'; }
  const ph1688 = location.hash.startsWith('#ph=') ? location.hash.slice(4) : null; if(ph1688) try{ history.replaceState(null,'','#po'); }catch(_){}
  const sup1688 = location.hash.startsWith('#sup=') ? location.hash.slice(5) : null; if(sup1688) try{ history.replaceState(null,'','#po'); }catch(_){}
  renderShell(); await loadPosShift(); if(S.view!=='pos') render(); if(ph1688) importPhotos1688(ph1688); if(sup1688) importSuppliers(sup1688); const catP = loadCatalog(); if(S.view!=='pos') loadView(); await catP; loadPromos().then(()=>{ if(S.view==='pos') render(); }); render(); flushQueue(); subscribeReqs();
}

/* ---------- каркас ---------- */
function renderShell(){
  const tabs = [['pos','Продажа'],['shifts','Смены'],['cash','Расходы'],['sales','Чеки и возвраты'],['stock','Остатки'],['wh','Склад'],['certs','Сертификаты']];
  if(isBoss()) { tabs.splice(1,0,['analytics','Аналитика']); tabs.push(['bonus','Бонусные карты']); tabs.push(['nom','Номенклатура']); tabs.push(['site','Цепочка товаров']); tabs.push(['emps','Сотрудники']); }
  if(S.me.role==='purchaser'){ tabs.splice(1,0,['analytics','Аналитика']); tabs.push(['nom','Номенклатура']); tabs.push(['site','Цепочка товаров']); }  // базу товаров и сайт ведёт закуп
  // настройка владельца: какие вкладки видит каждая роль
  const acc = (S.tabAccess||{})[S.me.role];
  if(S.me.role !== 'owner' && Array.isArray(acc)){ const keep = tabs.filter(([v]) => acc.includes(v)); tabs.splice(0, tabs.length, ...keep); }
  // остальные вкладки: владельцу все, остальным — по настройке «Какие вкладки видит каждая роль» (или по умолчанию)
  for(const [v,t] of EXTRA_TABS){ if(S.me.role==='owner' || v==='day' || (Array.isArray(acc) ? acc.includes(v) : (EXTRA_DEF[v]||[]).includes(S.me.role))) tabs.push([v, v==='pay' && !isBoss() ? 'Моя зарплата' : t]); }
  if(S.me.role==='owner') tabs.push(['adm','Административный штат'], ['audit','Журнал'], ['feat','Функции']);
  else if(['manager','purchaser'].includes(S.me.role) && Array.isArray(acc) && acc.includes('audit')) tabs.push(['audit','Журнал']);  // только просмотр, в пределах своего доступа
  // расчёт зарплаты в Silver пока выключен (зарплата считается в Google-таблицах); включается настройкой pay_enabled
  if(!S.payOn){ tabs.splice(0, tabs.length, ...tabs.filter(([v]) => v!=='pay')); if(S.view==='pay') S.view = 'day'; }
  // владелец включает и выключает разделы во вкладке «Функции» (bot_enabled, cons_enabled)
  { const off = [...(S.botOn===false ? ['bot'] : []), ...(S.consOn ? [] : ['cons'])]; if(off.length){ tabs.splice(0, tabs.length, ...tabs.filter(([v]) => !off.includes(v))); if(off.includes(S.view)) S.view = 'day'; } }
  // касса Silver (продажа, смены, расходы) пока не используется — чеки пробиваются в Wipon; включается настройкой pos_enabled
  if(!S.posOn){ const off = ['pos','shifts', ...(isBoss() ? [] : ['cash'])]; tabs.splice(0, tabs.length, ...tabs.filter(([v]) => !off.includes(v)));
    // без кассы Silver «Расходы» — это журнал расходов магазинов (из тетрадей), он живёт в «Аналитике» рядом с «Рентабельностью»
    const ga = GROUPS.find(g => g[0]==='analytics'), gk = GROUPS.find(g => g[0]==='kassa'); if(!ga[3].includes('cash')){ gk[3] = gk[3].filter(v => v!=='cash'); ga[3].push('cash'); } }
  // «Требует внимания» теперь внутри «Моего дня», «Остатки» — режим «Склада»
  S.canAttn = tabs.some(([v]) => v==='attn'); S.canStock = tabs.some(([v]) => v==='stock');
  S.whStockOnly = S.canStock && !tabs.some(([v]) => v==='wh');
  tabs.splice(0, tabs.length, ...tabs.filter(([v]) => v!=='attn' && v!=='stock'));
  if(S.whStockOnly){ const i = tabs.findIndex(([v]) => v==='certs'); tabs.splice(i<0 ? tabs.length : i, 0, ['wh','Склад']); }
  viewAlias();
  if(isViewer()){ tabs.splice(0, tabs.length, ...tabs.filter(([v]) => v!=='pos' && (v!=='emps' || S.me.role==='accountant'))); if(!S.view || S.view==='pos' || (S.view==='emps' && S.me.role!=='accountant')) S.view = 'analytics'; }
  if(!S._land){ S._land = 1; if(!INIT_HASH && ['owner','manager','purchaser'].includes(S.me.role)) S.view = 'day'; }
  if(tabs.length && !tabs.some(([v]) => v===S.view)) S.view = (tabs.find(t => t[0]==='day') || tabs[0])[0];

  // «Как консультант»: владелец, менеджер и закуп смотрят Silver глазами консультанта (только его вкладки)
  if(S.asCons==null) S.asCons = ['owner','manager','purchaser'].includes(S.me.role) && ls.get('silver_ascons', false) === true;
  if(S.asCons){ const A = (S.tabAccess||{}).consultant, allow = new Set([...(Array.isArray(A) ? A : defaultTabs('consultant')), 'day']); tabs.splice(0, tabs.length, ...tabs.filter(([v]) => allow.has(v))); if(!tabs.some(([v]) => v===S.view)) S.view = (tabs.find(t => t[0]==='pos') || tabs.find(t => t[0]==='day') || tabs[0] || ['day'])[0]; }
  S.tabs = tabs;
  $('#app').innerHTML = `<header id="hdr"></header><nav class="subtabs" id="subnav" role="tablist"></nav><div id="storebar" class="storebar" hidden></div><main id="main"></main>
    <nav class="tabs" id="mainnav" role="tablist"></nav>`;
  renderHeader();
}
// вкладки сгруппированы в разделы: внизу — разделы, сверху — вкладки выбранного раздела
const GROUPS = [['home','✅','Мой день',['day']],['goods','📦','Склад',['wh']],['nomen','🏷','Номенклатура',['nom','photo']],['purchase','🛒','Закуп',['po','site']],['analytics','📈','Аналитика',['analytics','flow','profit']],
  ['team','👥','Команда',['me','emps','cons','bot','pay','adm','audit','feat']],['kassa','🧾','Чеки',['pos','shifts','cash','sales']],['clients','💳','Клиенты',['promo','content','bonus','certs']]];
const groupOf = v => GROUPS.find(g => g[3].includes(v)) || GROUPS[0];
const TAB_PARENT = { site:'po', photo:'nom' };
const tabHas = v => (S.tabs||[]).some(t => t[0]===v);
const tabChild = v => !!(TAB_PARENT[v] && tabHas(TAB_PARENT[v]));   // вкладка спрятана внутрь родительской
document.addEventListener('click', async e => { const b = e.target.closest && e.target.closest('[data-goview]'); if(!b) return; e.preventDefault();
  if(!tabHas(b.dataset.goview)) return; if(b.dataset.an) S.anMode = b.dataset.an; S.view = b.dataset.goview; render(); scrollTo(0,0); await loadView(); });
// старые адреса вкладок: #attn → «Мой день», #stock → «Склад» в режиме «Остатки»
function viewAlias(){ try{ if(S.view==='po' && PO.mode==='match') PO.mode = 'orders'; }catch(_){} if(S.view==='attn') S.view = 'day'; else if(S.view==='stock'){ S.view = 'wh'; S.wmode = 'stock'; } }
/* меняем DOM, только если разметка изменилась — меньше перерисовок и не сбивается фокус */
function setHtml(el, h){ if(el._h !== h){ el.innerHTML = h; el._h = h; } }
function renderNav(){
  const tabs = S.tabs || [], has = v => tabs.some(t => t[0]===v), title = v => (tabs.find(t=>t[0]===v)||[])[1];
  const cur = groupOf(S.view); (S.lastView ||= {})[cur[0]] = S.view;
  const rq = S.reqCount ? ` (${S.reqCount})` : '';
  // внизу показываем все разделы
  const GA = GROUPS.filter(g => g[3].some(has)), main = GA, more = [];   // все разделы сразу внизу, без «Ещё»
  const gbtn = g => `<button role="tab" data-group="${g[0]}" aria-selected="${g===cur}"><span class="ico">${g[1]}</span>${g[2]}${g[0]==='goods'?rq:''}</button>`;
  const mn = $('#mainnav'); if(mn) setHtml(mn, `<div class="nav-logo" aria-hidden="true"><span class="nl-mark">S</span><span class="nl-name">Silver</span></div>` + main.map(gbtn).join('')
    + (more.length ? `<button role="tab" data-more="1" aria-selected="${more.includes(cur)}"><span class="ico">☰</span>${more.includes(cur)?esc(cur[2]):'Ещё'}</button>` : '')
    + (more.length && S.moreOpen ? `<div class="more-bg" data-moreclose="1"></div><div class="more-sheet" id="more-sheet">${more.map(gbtn).join('')}</div>` : ''));
  const av = cur[3].filter(has).filter(v => !tabChild(v)).filter(v => !simpleOn() || v===S.view || !SIMPLE_HIDE.includes(v)), sn = $('#subnav');
  // магазин выбирают только в разделе «Касса»: чек, смена и расходы относятся к конкретной кассе
  const kassa = cur[0]==='kassa' && ['pos','shifts','cash'].includes(S.view) && (S.view==='pos' || S.posOn);
  if(sn){ sn.hidden = av.length < 2 && !kassa; setHtml(sn, av.map(v => `<button role="tab" data-view="${v}" aria-selected="${v===S.view || (tabChild(S.view) && TAB_PARENT[S.view]===v)}">${title(v)}${v==='wh'?rq:''}</button>`).join('')
    + (kassa && S.stores && S.stores.length ? `<label class="store-pick"><span class="meta">Магазин</span><select id="store-sel" aria-label="Магазин">${S.stores.map(s=>`<option value="${s.id}" ${s.id===S.store?'selected':''}>${esc(stShort(s))}</option>`).join('')}</select></label>` : ''));
    const ss = $('#store-sel'); if(ss) ss.onchange = e => { S.store = +e.target.value; ls.set('kassa_store', S.store); S.cust = null; S.bonusSpend = 0; if(S.phone) lookupCustomer(); renderHeader(); render(); loadPosShift().then(render); if(S.view==='shifts') loadShifts().then(render); if(S.view==='cash') loadCash().then(render); };
  }
  renderStoreBar(kassa);
}
/* один выбор магазинов на всё приложение: руководителю — несколько магазинов сразу, остальным — свой магазин */
const STORE_MULTI = ['sales','analytics','shifts','cash','profit','pay','flow'], STORE_ONE = ['sales','day','wh','photo','pay'];
function renderStoreBar(kassa){
  const el = $('#storebar'); if(!el) return; let h = '';
  if(!kassa && S.stores && S.stores.length > 1){
    if(multiStore() && STORE_MULTI.includes(S.view) && S.view!=='analytics'){ const sel = selStores(), all = sel.length===S.stores.length;
      h = storeFilterHtml(); }   // один выбор магазинов: сразу чипы, без отдельной кнопки-списка
    else if(!multiStore() && STORE_ONE.includes(S.view))  // у закупа «Мой день» по всей сети — выбор магазина не нужен
      h = `<label class="store-pick"><span class="meta">Магазин</span><select id="gstore-sel" aria-label="Магазин">${S.stores.map(s=>`<option value="${s.id}" ${s.id===S.store?'selected':''}>${esc(stShort(s))}</option>`).join('')}</select></label>`;
  }
  setHtml(el, h); el.hidden = !h;
}
function setStore(id){ S.store = +id; ls.set('kassa_store', S.store); S.cust = null; S.bonusSpend = 0;
  if(typeof DAY!=='undefined'){ DAY.store = null; DAY.data = null; } if(typeof PH!=='undefined') PH.store = null; if(typeof PY!=='undefined') PY.store = null;
  renderHeader(); }
document.addEventListener('click', e => { if(e.target.closest('#sp-toggle')){ S.spOpen = !S.spOpen; renderNav(); } });
document.addEventListener('change', async e => { if(e.target.id!=='gstore-sel') return; setStore(e.target.value); render(); await loadView(); });
function renderHeader(){
  const h = $('#hdr'); if(!h) return;
  const q = queue();
  h.innerHTML = `<button id="nav-burger" class="burger" aria-label="Меню" title="Меню"><i></i><i></i><i></i></button><span class="brand">Silver</span>
    <span class="who"><span class="net ${navigator.onLine?'':'off'}">${navigator.onLine?'онлайн':'нет интернета'}</span>
    ${q.length?`<span class="chip warn">в очереди: ${q.length}</span>`:''}
    <span>${esc(S.me.full_name)} · ${ROLE[S.me.role]}</span>${!canEdit(S.store)?`<span class="chip warn" title="${isViewer()?'Можно смотреть всё, изменения недоступны':'Этот магазин в другом городе: можно смотреть, менять нельзя'}">только просмотр</span>`:''}${S.me.telegram?'':'<button id="tg-link" title="Получать уведомления и входить через Telegram">Привязать Telegram</button>'}${['owner','manager','purchaser'].includes(S.me.role)?`<button id="as-cons" title="Посмотреть Silver так, как его видит консультант в магазине" ${S.asCons?'style="background:var(--warn,#d90);color:#fff"':''}>${S.asCons?'✕ Выйти из режима консультанта':'👁 Как консультант'}</button>`:''}<button id="logout">Выйти</button></span>`;
  if(false) $('#store-sel').onchange = e => { S.store = +e.target.value; ls.set('kassa_store', S.store); S.cust = null; S.bonusSpend = 0; if(S.phone) lookupCustomer(); renderHeader(); render(); loadPosShift().then(render); if(S.view==='shifts') loadShifts().then(render); if(S.view==='cash') loadCash().then(render); };
  $('#logout').onclick = async () => { await sb.auth.signOut(); location.reload(); };
  if($('#as-cons')) $('#as-cons').onclick = () => { S.asCons = !S.asCons; ls.set('silver_ascons', S.asCons); DAY.role = null; S.view = S.asCons ? 'pos' : 'day'; renderShell(); loadView(); render(); };
  if($('#tg-link')) $('#tg-link').onclick = () => tgLogin('link');
}
/* ---------- простой режим: меньше информации, подсказка «что здесь делают» на каждом экране; полный вид — по кнопке ---------- */
const SIMPLE_HIDE = ['profit','bot','feat','photo'];
const HINTS = { day:'Здесь дела на сегодня. Нажмите «Открыть» — попадёте туда, где это делается.', wh:'Склад: принять товар, списать, переместить между магазинами, провести ревизию.', po:'Закуп: заказы из Китая, приёмка посылок и список, что дозаказать.',
  nom:'Номенклатура: все товары — цены, фото, остатки. Найдите товар по названию или штрихкоду.', site:'Связи: какой товар в базе соответствует закупу и карточке на сайте.', analytics:'Аналитика: выручка и продажи за выбранный период. Сначала выберите период сверху.',
  flow:'Оборот: что продаётся быстро и что залежалось — отсюда дозаказ и уценка.', profit:'Рентабельность: сколько зарабатывает каждый магазин после расходов.', pos:'Продажа: отсканируйте товар, выберите оплату и пробейте чек.', shifts:'Смены: откройте смену утром и закройте вечером, сверив кассу.',
  cash:'Расходы: записывайте сюда траты магазина.', sales:'Чеки и возвраты: найдите чек и оформите возврат.', certs:'Сертификаты: продать сертификат или проверить его по номеру.', bonus:'Бонусные карты: клиенты и их бонусы.',
  promo:'Акции: скидки и подарки, которые сейчас действуют на кассе.', content:'Контент: идеи и план постов для Instagram.', emps:'Сотрудники: кто работает и какие разделы кому видны.', pay:'Зарплата: часы, продажи и выплаты.', cons:'Консультанты: продажи и часы продавцов.', photo:'Фотосессия: товары без фото — снимайте по очереди.', me:'Ваш профиль и пароль.' };
function simpleOn(){ return false; }  // простой вид убран: всегда полный
function simpleBar(){ return ''; const on = simpleOn(), h = on ? HINTS[S.view] : '';
  return `<div class="sbar">${h?`<span class="sbar-h">${esc(h)}</span>`:'<span style="flex:1"></span>'}<button class="btn small" data-simple="1" title="${on?'Показать все разделы и все цифры':'Оставить только главное'}">${on?'Полный вид':'Простой вид'}</button></div>`; }
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-simple]'); if(!b) return; S.simple = !simpleOn(); ls.set('silver_simple', S.simple); render(); toast(S.simple ? 'Простой вид: только главное' : 'Полный вид: все разделы и цифры'); });
function render(){
  viewAlias(); document.body.classList.toggle('simple', simpleOn());
  if(S.view!=='nom' && document.getElementById('nm-modal')){ $('#modal').innerHTML = ''; if(S.nm) S.nm.ed = null; }
  { let hv = S.view; try{ if(S.view==='site') hv = 'site'+(CH.tab&&CH.tab!=='prod'?'/'+CH.tab:''); else if(S.view==='po' && PO.mode && PO.mode!=='orders') hv = 'po/'+PO.mode+(PO.mode==='match'&&PO.mscope&&PO.mscope!=='prod'?'/'+PO.mscope:''); }catch(_){}
    if(location.hash.slice(1)!==hv) try{ history.replaceState(null,'','#'+hv); }catch(_){} }
  document.body.classList.toggle('readonly', !canEdit(S.store) || !canEditTab(S.view));
  renderNav();
  const a = document.activeElement, id = a && a.id, pos = a && a.selectionStart, y0 = scrollY;
  if(lazyPending(S.view)){ $('#main').innerHTML = `<div class="card" style="text-align:center;padding:28px 16px"><div style="font-size:32px">📊</div><p style="margin:8px 0 14px">На телефоне аналитика загружается только по запросу — так приложение работает быстрее.</p><button class="btn primary" data-lazyload="${S.view}">Загрузить</button></div>`; return; }
  ({ pos:renderPos, sales:renderSales, certs:renderCerts, emps:renderEmps, shifts:renderShifts, analytics:renderAnalytics, wh:renderWh, site:renderChain, nom:renderNom, bonus:renderBonus, cash:renderCash, pay:renderPay, profit:renderProfit, po:renderPo, promo:renderPromo, me:renderMe, adm:renderAdm, flow:renderFlow, content:renderContent, cons:renderCons, photo:renderPhoto, day:renderDay, audit:renderAudit, bot:renderBot, feat:renderFeat })[S.view]();
  try{ const mm = $('#main'); if(mm && !mm.querySelector('.sbar')) mm.insertAdjacentHTML('afterbegin', simpleBar()); }catch(_){}
  if(id){ const el = document.getElementById(id); if(el){ el.focus({ preventScroll:true }); try{ if(pos!=null) el.setSelectionRange(pos,pos) }catch(e){} } }
  if(y0 && Math.abs(scrollY - y0) > 2) scrollTo(0, y0);  // перерисовка не должна сбрасывать прокрутку
}

/* ---------- где товар: заказан в Китае → карго → Алматы → едет в магазин / между городами ---------- */
const PIPE = { html:'' };
async function pipeShow(pid){
  PIPE.html = '<span class="meta">Смотрю, где товар…</span>'; render();
  const { data:d, error } = await sb.rpc('product_pipeline', { p_product:pid });
  if(error || !d){ PIPE.html = esc(error ? errText(error) : 'Нет данных'); return render(); }
  const ln = [], ds = x => x ? dshort(x) : '';
  (d.orders||[]).forEach(o => ln.push(o.stage==='almaty' ? `📦 ${o.qty} шт. — посылка уже в Алматы (${ds(o.arrived)}), ждёт приёмки и раскладки по магазинам`
    : o.stage==='cargo' ? `🚚 ${o.qty} шт. — едет карго из Китая в Алматы, отправлено ${ds(o.sent)}${o.sent?` (${Math.round((Date.now()-new Date(o.sent))/864e5)} дн. в пути)`:''}`
    : o.stage==='china' ? `🇨🇳 ${o.qty} шт. — продавец отправил, едет до склада карго в Китае` : `🛒 ${o.qty} шт. — заказано ${ds(o.created)}, продавец ещё не отправил`));
  (d.receipts||[]).forEach(r => ln.push(`🏬 ${r.qty} шт. — едет в ${esc(r.city)}, ${esc(r.store)}: ждёт пересчёта и подтверждения магазина (с ${ds(r.created)})`));
  (d.transfers||[]).forEach(t => ln.push(`↔ ${t.qty} шт. — перемещение ${esc(t.from_city)} → ${esc(t.to_city)}, ${esc(t.to)} (отправлено ${ds(t.sent)})`));
  const st = (d.stock||[]).filter(x=>x.qty>0).map(x=>`${esc(x.store)}: ${x.qty}`).join(' · ');
  PIPE.html = `<b>${esc(d.name)}</b><span class="meta">${st?'Сейчас в магазинах: '+st:'Сейчас в магазинах нет'}</span>${ln.length?ln.map(x=>`<span>${x}</span>`).join(''):'<span class="meta">В пути ничего нет и в заказах не значится</span>'}`;
  render();
}
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-pipe],[data-pipeclose]'); if(!b) return; e.preventDefault();
  if(b.dataset.pipeclose){ PIPE.html = ''; render(); } else pipeShow(b.dataset.pipe); });

/* ---------- продажа ---------- */
function lineDisc(l){ const base=l.price*l.qty, v=+l.dv||0; return Math.round(l.dt==='pct' ? base*Math.min(v,100)/100 : Math.min(v, base)); }
function totals(){
  S.cart.forEach(l => { l.disc = lineDisc(l); });
  const sub = S.cart.reduce((a,l)=>a+l.price*l.qty,0);
  const lineDisc_ = S.cart.reduce((a,l)=>a+l.disc,0), lineDiscV = lineDisc_;
  const after = sub - lineDiscV;
  const chk = Math.round(S.discType==='pct' ? after*Math.min(S.disc||0,100)/100 : Math.min(S.disc||0, after));
  return { sub, lineDisc: lineDiscV, chk, total: after - chk };
}
const paid = () => Object.values(S.pays).reduce((a,v)=>a+(+v||0),0);
function syncPays(){
  const t = totals().total, keys = Object.keys(S.pays);
  if('bonus' in S.pays) S.pays.bonus = Math.min(+S.pays.bonus||0, maxBonus());
  const fixed = keys.filter(k=>k==='bonus'||k==='certificate').reduce((a,k)=>a+(+S.pays[k]||0),0);
  const free = keys.filter(k=>k!=='bonus'&&k!=='certificate');
  if(free.length===1) S.pays[free[0]] = Math.max(0, t - fixed);
}
function maxBonus(){
  if(!S.cust) return 0;
  return Math.max(0, Math.min(Number(S.cust.available)||0, Math.floor(totals().total * (Number(S.cust.max_spend_percent)||50) / 100)));
}
async function lookupCustomer(){
  const p = normPhone(S.phone); S.cust = null; S.custMsg = '';
  if(!p){ S.custMsg = S.phone ? 'Телефон: 10 цифр после +7' : ''; return render(); }
  if(!navigator.onLine){ S.custMsg = 'Нет интернета: бонусы покажутся позже, начисление пройдёт при отправке чека'; return render(); }
  const { data, error } = await sb.rpc('customer_lookup', { p_phone:p, p_store:S.store });
  if(error) S.custMsg = errText(error); else if(!data) S.custMsg = 'Клиент не найден — можно создать';
  else S.cust = data;
  render();
}
function renderPos(){
  const t = totals(), keys = Object.keys(S.pays), diff = t.total - paid();
  const brand = store().brand;
  const needCode = 'certificate' in S.pays && !S.certCode.trim();
  const shOpen = S.posShift && S.posShift[S.store];
  const canPay = S.cart.length && keys.length && Math.abs(diff) < 1 && !needCode && !S.busy && shOpen !== false;
  const c = S.cust;
  $('#main').innerHTML = `${shOpen===false?`<div class="card row" style="margin-bottom:12px;border-color:var(--bad);flex-wrap:wrap"><span><b>Смена не открыта.</b> Чтобы пробивать чеки, откройте смену и пересчитайте наличные в кассе.</span><button class="btn primary" id="go-shift">Открыть смену</button></div>`:''}<div class="grid2">
   <div>
     <div class="row" style="flex-wrap:wrap;gap:8px"><h2>Товары</h2><span class="meta">${S.catalog.length.toLocaleString('ru-RU')} в каталоге</span><span style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap">${S.catalog.filter(a=>a[7]).map(a=>`<button class="btn small" data-svc="${a[0]}">${/доставк/i.test(a[3])?'🚚':'🛎'} ${esc(a[3])}</button>`).join('')}<button class="btn small" id="c-open">🎁 Продать сертификат</button></span></div>
     <div class="row"><input id="q" style="flex:1" placeholder="Штрихкод, артикул или название" value="${esc(S.q)}" autocomplete="off"><button class="btn" id="q-add">Добавить</button></div>
     ${S.found.length?`<div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start;margin:4px 0"><span class="meta">🚚 Где товар, едет ли:</span>${S.found.slice(0,3).map(p=>`<button class="btn small" data-pipe="${p.id}">${esc(String(p.name).slice(0,28))}</button>`).join('')}</div>`:''}
     ${PIPE.html?`<div class="card stack" style="margin:6px 0;gap:4px">${PIPE.html}<button class="btn small" data-pipeclose="1" style="align-self:flex-start">Закрыть</button></div>`:''}
     <div class="list">${S.found.length ? S.found.map(p=>{ const s = S.stock[p.id]||{}; const here = s[S.store] ?? null;
        return `<button class="prod" data-add="${p.id}">${thumb(p)}<span><b>${esc(p.name)}</b><br><span class="meta num">${esc(p.barcode)}${p.sku?' · '+esc(p.sku):''}</span><br>
          ${here===null?'<span class="chip">остаток…</span>':`<span class="chip ${here>0?'ok':'zero'}">здесь: ${here}</span>`}
          ${Object.entries(s).filter(([k,v])=>+k!==S.store&&v>0).slice(0,4).map(([k,v])=>`<span class="chip">${esc(stShort(S.allStores.find(x=>x.id==k))||k)}: ${v}</span>`).join('')}</span>
          <span class="price num">${fmt(p.price)}</span></button>`}).join('') : `<div class="empty">${S.q?'Ничего не найдено':'Отсканируйте штрихкод или введите название'}</div>`}</div>
   </div>
   <div class="card stack">
     <div class="row"><h2 style="margin:0">Чек</h2><span class="meta">${esc(storeName(S.store))}</span></div>
     ${S.cart.length ? S.cart.map((l,i)=>`<div class="line">
        <span>${esc(l.name)}</span><span class="price num">${fmt(l.price*l.qty-(l.disc||0))}</span>
        <div class="ctrl"><span class="qty"><button data-dec="${i}" aria-label="Меньше">−</button><span class="num">${l.qty}</span><button data-inc="${i}" aria-label="Больше">+</button></span>
        <span class="meta num">× ${fmt(l.price)}</span>
        <span class="meta">скидка</span><div class="seg"><button data-ldt="${i}:pct" aria-pressed="${l.dt==='pct'}">%</button><button data-ldt="${i}:kzt" aria-pressed="${l.dt!=='pct'}">₸</button></div>
        <input class="small" type="number" min="0" id="ld-${i}" data-ldisc="${i}" value="${l.dv||''}" inputmode="numeric" aria-label="Скидка на товар">${l.disc?`<span class="meta num">−${fmt(l.disc)}</span>`:''}
        <button class="btn small" data-del="${i}">Убрать</button></div>
        ${(()=>{ if(l.svc) return ''; const here=(S.stock[l.pid]||{})[S.store]; if(here==null || here>=l.qty) return ''; const need=l.qty-Math.max(0,here);
          return `<div class="ctrl"><span class="chip zero">по системе ${here>0?'есть только '+here:'нет в наличии'}</span>${(S.reqSent||{})[l.pid+':'+S.store]?'<span class="chip ok">запрос отправлен менеджеру</span>':`<button class="btn small" data-reqcap="${i}" data-need="${need}">Запросить оприходование ${need} шт.</button>`}</div>`; })()}</div>`).join('') : '<div class="empty">Чек пуст</div>'}
     <div class="row" style="justify-content:flex-start;flex-wrap:wrap"><span class="label">Скидка на чек</span>
       <div class="seg"><button data-dt="pct" aria-pressed="${S.discType==='pct'}">%</button><button data-dt="kzt" aria-pressed="${S.discType==='kzt'}">₸</button></div>
       <input class="small" type="number" min="0" id="disc" value="${S.disc||''}" inputmode="numeric"></div>

     <div class="cust stack">
       <div class="row"><span class="label">Клиент · бонусы ${BRAND[brand]||''}</span>${c?'<button class="btn small" id="cust-clear">Убрать</button>':''}</div>
       <div class="row"><input id="phone" style="flex:1" placeholder="Телефон или скан QR с карты" value="${esc(S.phone)}" inputmode="tel" autocomplete="off"><button class="btn small" id="cust-find">Найти</button></div>
       ${S.custMsg?`<div class="meta">${esc(S.custMsg)}</div>`:''}
       ${!c && /не найден/.test(S.custMsg) ? `<div class="row" style="flex-wrap:wrap"><input id="new-name" placeholder="Имя" style="flex:1"><input id="new-bd" type="date" title="День рождения"><button class="btn small primary" id="cust-create">Создать клиента</button></div>`:''}
       ${c?`<div><b>${esc(c.name||'Без имени')}</b> <span class="chip">${{new:'новый',regular:'постоянный',imported:'из Sagi'}[c.status]||c.status}</span>${c.first_purchase?'<span class="chip ok">первая покупка: 7%</span>':''}
         <div class="meta num">Доступно: <b>${fmt(c.available).replace(' ₸','')}</b> бонусов${+c.pending?` · ждут активации: ${fmt(c.pending).replace(' ₸','')}`:''}${c.next_burn&&c.next_burn.amount?` · сгорят ${fmt(c.next_burn.amount).replace(' ₸','')} до ${new Date(c.next_burn.at).toLocaleDateString('ru-RU')}`:''}</div>
         <div class="meta">Покупок в ${BRAND[brand]}: ${c.purchases} на ${fmt(c.total)}</div>
         ${S.cart.length?`<div class="seg" style="margin-top:8px;display:inline-flex"><button data-bmode="save" aria-pressed="${!('bonus' in S.pays)}">Копить бонусы</button><button data-bmode="spend" aria-pressed="${'bonus' in S.pays}" ${maxBonus()>0?'':'disabled'}>Списать до ${fmt(maxBonus()).replace(' ₸','')}</button></div>
           <div class="meta">${'bonus' in S.pays?'Бонусы списываются, на остаток суммы бонусы тоже начислятся.':'Бонусы начислятся после покупки (активируются через 3 дня).'}</div>`:''}</div>`:''}
     </div>

     ${promoHintHtml(t)}
     <div class="num">
       <div class="row"><span>Без скидок</span><span>${fmt(t.sub)}</span></div>
       ${t.lineDisc+t.chk?`<div class="row"><span>Скидки</span><span>−${fmt(t.lineDisc+t.chk)}</span></div>`:''}
       <div class="row total"><span>Итого</span><span>${fmt(t.total)}</span></div>
     </div>
     <div><div class="label" style="margin-bottom:6px">Способ оплаты — обязательно</div>
       <div class="pays">${[...POS_PAY, ...(c?['bonus']:[])].map(k=>[k,PAY[k]]).map(([k,v])=>`<div class="pay ${k in S.pays?'on':''}">
         <label><input type="checkbox" data-pay="${k}" ${k in S.pays?'checked':''}>${v}${k==='bonus'?` <span class="meta">до ${fmt(maxBonus()).replace(' ₸','')}</span>`:''}</label>
         ${k in S.pays?`<input type="number" min="0" id="pa-${k}" data-pamt="${k}" value="${S.pays[k]}" inputmode="numeric" aria-label="Сумма ${v}">`:''}

       </div>`).join('')}</div>
       ${'certificate' in S.pays ? certPickerHtml() : ''}</div>
     ${S.cart.length&&!keys.length?'<div class="warn">Выберите способ оплаты</div>':''}
     ${keys.length&&Math.abs(diff)>=1?`<div class="warn num">${diff>0?'Не хватает '+fmt(diff):'Лишние '+fmt(-diff)}</div>`:''}
     ${needCode?'<div class="warn">Выберите сертификат из списка</div>':''}
     <div class="row"><button class="btn" id="clear" ${S.cart.length?'':'disabled'}>Очистить</button>
       <button class="btn primary" id="checkout" ${canPay?'':'disabled'} ${shOpen===false?'title="Сначала откройте смену"':''}>${S.busy?'Проводим…':'Провести чек'}</button></div>
   </div></div>`;
}
async function loadCertList(){
  const { data, error } = await sb.from('certificates').select('code,kind,nominal,balance,expires_at,buyer_name,buyer_phone,recipient_name,recipient_phone,sold_store_id')
    .eq('status','active').gt('balance',0).order('created_at',{ascending:false}).limit(1000);
  S.certList = error ? [] : (data||[]).filter(c => !c.expires_at || new Date(c.expires_at) > new Date());
  if(error) toast(errText(error));
}
function certPickerHtml(){
  if(S.cert) return `<div class="cust" style="margin-top:8px"><div class="row"><span><b>Сертификат ${esc(S.cert.code)}</b><br><span class="meta">остаток ${fmt(S.cert.balance)}${S.cert.recipient_name?' · для '+esc(S.cert.recipient_name):''}</span></span><button class="btn small" id="cert-change">Другой</button></div></div>`;
  if(!S.certList) return '<div class="meta" style="margin-top:8px">Загружаем сертификаты…</div>';
  const q = S.certQ.trim().toLowerCase(), qd = q.replace(/\D/g,'');
  const list = S.certList.filter(c => !q || c.code.toLowerCase().includes(q) || [c.buyer_name,c.recipient_name].some(n=>n&&n.toLowerCase().includes(q)) || (qd.length>=4 && [c.buyer_phone,c.recipient_phone].some(p=>p&&p.replace(/\D/g,'').includes(qd)))).slice(0,8);
  return `<div class="cust stack" style="margin-top:8px"><span class="label">Сертификат из базы</span>
    <input id="cert-q" placeholder="Номер, имя или телефон" value="${esc(S.certQ)}" autocomplete="off">
    ${list.length?`<div class="list" style="margin-top:0">${list.map(c=>`<button class="prod" style="grid-template-columns:minmax(0,1fr) auto" data-certpick="${esc(c.code)}"><span><b class="num">${esc(c.code)}</b><br><span class="meta">${c.kind==='electronic'?'электронный':'физический'}${c.recipient_name?' · для '+esc(c.recipient_name):''}${c.buyer_name?' · купил(а) '+esc(c.buyer_name):''}</span></span><span class="price num">${fmt(c.balance)}</span></button>`).join('')}</div>`
      :`<div class="meta">${S.certList.length?'Не найдено':'Активных сертификатов пока нет'}</div>`}</div>`;
}
function addToCart(p){
  if(p.svc) return svcModal(p.id);
  if(!(+p.price>0)) return toast('У товара «'+p.name+'» ещё нет розничной цены — попросите менеджера поставить её в «Номенклатуре»');
  const l = S.cart.find(x=>x.pid===p.id);
  if(l) l.qty++; else S.cart.push({ pid:p.id, name:p.name, barcode:p.barcode, price:p.price, cat:p.category_id||null, qty:1, disc:0, dt:'pct', dv:0 });
  syncPays(); render();
  if(!S.stock[p.id] || S.stock[p.id][S.store]==null) loadStock([p.id]).then(()=>{ (S.stock[p.id] ||= {}); if(S.stock[p.id][S.store]==null) S.stock[p.id][S.store]=0; if(S.view==='pos') render(); });
}
/* услуги (доставка и т.п.): сумму вводят при продаже, остатки не двигаются */
function svcModal(id){ const a = S.catalog.find(x=>x[0]===id); if(!a) return;
  modal(`<div class="row"><h3 style="margin:0">${/доставк/i.test(a[3])?'🚚':'🛎'} ${esc(a[3])}</h3><button class="btn small" data-close>✕</button></div>
    <div class="stack" style="gap:8px;margin-top:10px"><span class="meta">${/доставк/i.test(a[3])?'Клиент оплачивает доставку — на эту сумму вы вызываете курьера, с получателя ничего не берут. ':''}Это услуга: остатки не меняются.</span>
    <label class="stack" style="gap:2px"><span class="label">Сумма, ₸</span><input id="svc-amt" type="number" min="1" inputmode="numeric" value="${+a[4]>0?+a[4]:''}"></label>
    <div class="row"><span></span><button class="btn primary" id="svc-add" data-id="${a[0]}">Добавить в чек</button></div></div>`);
  setTimeout(()=>{ const i = $('#svc-amt'); if(i) i.focus(); }, 50); }
document.addEventListener('click', e => { const t = e.target.closest('button'); if(!t) return;
  if(t.dataset.svc){ svcModal(t.dataset.svc); }
  else if(t.id==='svc-add'){ const a = S.catalog.find(x=>x[0]===t.dataset.id), amt = Math.round(+$('#svc-amt').value); if(!a) return; if(!(amt>0)) return toast('Введите сумму');
    S.cart.push({ pid:a[0], name:a[3], barcode:a[1], price:amt, cat:a[6]||null, qty:1, disc:0, dt:'pct', dv:0, svc:true }); closeModal(); syncPays(); render(); }
});
async function doSearch(){
  S.found = searchCatalog(S.q); render();
  await loadStock(S.found.map(p=>p.id)); if(S.view==='pos') render();
}
async function checkout(){
  const t = totals(); S.busy = true; render();
  const phone = normPhone(S.phone);
  const args = { p: {
    client_uuid: uuid(), kind:'sale', store_id:S.store, created_at:new Date().toISOString(),
    customer_phone: phone || null, discount_total: t.chk, bonus_spent: +S.pays.bonus || 0,
    items: S.cart.map(l=>({ product_id:l.pid, qty:l.qty, price:l.price, discount:l.disc||0 })),
    payments: Object.entries(S.pays).filter(([k,v])=>+v>0).map(([k,v])=>({ method:k, amount:+v, ...(k==='certificate'?{code:S.certCode.trim()}:{}) })),
  }};
  const snapshot = { lines:S.cart.map(l=>({...l})), t, pays:{...S.pays}, cust:S.cust, phone, at:new Date(), store:S.store, by:S.me.full_name };
  let number = null, offline = false;
  const { data, error } = await sb.rpc('post_sale', args);
  S.busy = false;
  if(error){
    if(isNetErr(error)){ setQueue([...queue(), { fn:'post_sale', args, at:Date.now() }]); offline = true; }
    else { render(); return toast('Чек не проведён: '+errText(error)); }
  } else {
    const r = await sb.from('sales').select('number,bonus_earned').eq('id', data).single(); number = r.data && r.data.number; snapshot.bonus = r.data && r.data.bonus_earned;
    celebrate(data);
  }
  S.cart=[]; S.disc=0; S.pays={}; S.certCode=''; S.cert=null; S.certQ=''; S.phone=''; S.cust=null; S.custMsg=''; S.q=''; S.found=[];
  render(); showReceipt(snapshot, number, offline);
}
function receiptText(s, number){
  const w=32, pad=(a,b)=>{ a=String(a); b=String(b); return a+' '.repeat(Math.max(1,w-a.length-b.length))+b; };
  const L=[storeName(s.store), `Товарный чек ${number?'№'+number:'(в очереди)'}`, s.at.toLocaleString('ru-RU'), 'Продавец: '+s.by, '-'.repeat(w)];
  s.lines.forEach(l=>{ L.push(l.name); L.push(pad(`  ${l.qty} × ${fmt(l.price)}`, fmt(l.price*l.qty))); if(l.disc) L.push(pad('  скидка','−'+fmt(l.disc))); });
  L.push('-'.repeat(w)); if(s.t.chk) L.push(pad('Скидка на чек','−'+fmt(s.t.chk)));
  L.push(pad('ИТОГО', fmt(s.t.total)));
  Object.entries(s.pays).filter(([k,v])=>+v>0).forEach(([k,v])=>L.push(pad(PAY[k], fmt(v))));
  if(s.phone) L.push('Клиент: '+s.phone);
  if(s.bonus) L.push(pad('Начислено бонусов', String(Math.round(s.bonus))));
  L.push('', 'Не является фискальным чеком.', 'Фискальный чек выдаёт Kaspi.');
  return L.join('\n');
}
function showReceipt(s, number, offline){
  const txt = receiptText(s, number);
  modal(`<h2>${offline?'Нет интернета — чек сохранён':'Чек проведён'}</h2>
    ${offline?'<p class="warn">Чек отправится в базу автоматически, когда появится интернет.</p>':''}
    <div class="receipt">${esc(txt)}</div>
    <p class="meta">Отчёт уже отправлен в Telegram. Если нужно — сфотографируйте этот экран вместе с отчётом терминала.</p>
    <div class="row"><button class="btn" data-close>Закрыть</button><button class="btn primary" id="print">Печать</button></div>`);
  $('#print').onclick = () => { $('#paper').textContent = txt; window.print(); };
}

/* ---------- чеки и возвраты ---------- */
async function loadSales(){
  if(!navigator.onLine) return;
  { const F = (S.sf ||= { from:'', to:'', kind:'', lim:100 });
    const { data, error } = await sb.rpc('sales_list2', { p_stores: selStores(), p_from: F.from||null, p_to: F.to||null, p_kind: F.kind||null, p_q: S.salesQ.trim()||null, p_offset: 0, p_limit: F.lim });
    if(error) return toast(errText(error)); S.sales = (data && data.rows) || []; S.salesTotal = data ? data.total : 0; S.salesSum = data ? data.sum : 0;
    if(wiponOk()) wuLoadLast();
    return; }
  let q = sb.from('sales').select('id,number,kind,created_at,total,store_id,original_sale_id,is_certificate_sale,note,customers(phone,name),employees(full_name),sale_items(product_id,qty,price,discount,total,products(name,barcode)),sale_payments(method,amount,certificate_code)')
    .in('store_id', selStores()).order('created_at',{ascending:false}).limit(200);
  const qq = S.salesQ.trim();
  if(/^\d+$/.test(qq) && qq.length < 8) q = q.eq('number', +qq);
  const { data, error } = await q;
  if(error) return toast(errText(error));
  S.sales = data || [];
  if(qq && !/^\d+$/.test(qq)){ const p = normPhone(qq); S.sales = S.sales.filter(s => (p && s.customers && s.customers.phone===p) || s.sale_items.some(i=>i.products&&i.products.name.toLowerCase().includes(qq.toLowerCase()))); }
}
function returnedQty(saleId){
  const m = {}; S.sales.filter(s=>s.original_sale_id===saleId).forEach(s=>s.sale_items.forEach(i=>m[i.product_id]=(m[i.product_id]||0)+i.qty)); return m;
}
function renderSales(){
  $('#main').innerHTML = `<h2>Чеки и возвраты</h2>${wiponUpHtml('sales')}
    ${(()=>{ const F = S.sf || { from:'', to:'', kind:'' }; return `<div class="filters"><label class="meta">с <input type="date" id="sf-from" value="${F.from}"></label><label class="meta">по <input type="date" id="sf-to" value="${F.to}"></label>
      <select id="sf-kind">${[['','Все чеки'],['sale','Только продажи'],['return','Только возвраты'],['with_return','Продажи, по которым был возврат'],['no_return','Продажи без возврата']].map(([k,v])=>`<option value="${k}" ${F.kind===k?'selected':''}>${v}</option>`).join('')}</select>
      ${F.from||F.to||F.kind||S.salesQ?'<button class="btn small" id="sf-reset">Сбросить</button>':''}</div>`; })()}
    <div class="filters"><input id="sq" style="flex:1" placeholder="Товар (название или штрихкод), номер чека или телефон клиента" value="${esc(S.salesQ)}"><button class="btn" id="sq-go">Найти</button></div>
    ${S.salesTotal!=null?`<p class="meta">Найдено чеков: <b>${(S.salesTotal||0).toLocaleString('ru-RU')}</b> · сумма продаж минус возвраты: <b>${fmt(S.salesSum||0)}</b>${S.salesTotal>S.sales.length?` · показаны последние ${S.sales.length}`:''}</p>`:''}
    ${S.sales.length?`<div class="scroll"><table class="mc"><thead><tr><th>№</th><th>Когда</th>${isBoss()?'<th>Магазин</th>':''}<th>Товары</th><th>Сумма</th><th>Оплата</th><th>Клиент</th><th></th></tr></thead><tbody>
    ${S.sales.map(s=>`<tr><td class="num mc-t">${s.number}${s.kind==='return'?' <span class="chip zero">возврат</span>':''}${s.has_return?' <span class="chip warn">был возврат</span>':''}${s.wipon_id?'<br><span class="meta">Wipon '+esc(String(s.wipon_id).replace('-R',''))+'</span>':''}</td>
      <td class="num" data-l="Когда">${new Date(s.created_at).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'})}<br><span class="meta">${esc(s.employees&&s.employees.full_name||'')}</span></td>${isBoss()?`<td data-l="Магазин">${esc(storeName(s.store_id))}</td>`:''}
      <td data-l="Товары">${s.is_certificate_sale?esc(s.note):s.sale_items.map(i=>pcl(i.product_id, esc(i.products?i.products.name:''))+' × '+i.qty).join('<br>')}</td>
      <td class="num" data-l="Сумма">${fmt(s.total)}</td><td data-l="Оплата">${s.sale_payments.map(p=>PAY[p.method]+(p.certificate_code?' '+esc(p.certificate_code):'')).join(', ')}</td>
      <td data-l="Клиент">${s.customers?esc(s.customers.phone):'—'}</td>
      <td class="mc-a">${s.kind==='sale'&&!s.is_certificate_sale?`<button class="btn small" data-ret="${s.id}">Возврат</button>`:''}</td></tr>`).join('')}</tbody></table></div>${S.salesTotal>S.sales.length?`<button class="btn" id="sf-more" style="width:100%;margin-top:8px">Показать ещё</button>`:''}`
    : '<div class="empty">Чеков по этим условиям нет</div>'}`;
}
function openReturn(id){
  const s = S.sales.find(x=>x.id===id); const back = returnedQty(id);
  const rows = s.sale_items.map(i=>({ i, left: i.qty - (back[i.product_id]||0) })).filter(r=>r.left>0);
  if(!rows.length) return toast('По этому чеку всё уже возвращено');
  const methods = [...new Set(s.sale_payments.map(p=>p.method).filter(m=>m!=='bonus'))].concat(POS_PAY.filter(k=>!s.sale_payments.some(p=>p.method===k)));
  modal(`<h2>Возврат по чеку №${s.number}</h2><p class="meta">Отметьте количество. Сумма считается из цены в чеке с учётом скидок.</p>
    ${rows.map(({i,left})=>`<label class="row"><span>${esc(i.products?i.products.name:'')}<br><span class="meta">можно вернуть: ${left} · ${fmt(i.total/i.qty)} за шт.</span></span>
      <input class="small" type="number" min="0" max="${left}" value="0" data-rq="${i.product_id}" data-unit="${i.total/i.qty}" data-price="${i.price}"></label>`).join('')}
    <label class="label">Как вернули деньги</label>
    <select id="rmethod">${methods.map(k=>`<option value="${k}">${PAY[k]}</option>`).join('')}</select>
    <input id="rcode" placeholder="Номер сертификата (если возврат на сертификат)" value="${esc((s.sale_payments.find(p=>p.certificate_code)||{}).certificate_code||'')}">
    <div class="row"><button class="btn" data-close>Отмена</button><button class="btn primary" id="doret">Оформить возврат</button></div>`);
  $('#doret').onclick = async () => {
    const items = []; let amount = 0;
    document.querySelectorAll('[data-rq]').forEach(el=>{ const q = Math.min(+el.value||0, +el.max); if(q>0){ const unit=+el.dataset.unit; items.push({ product_id:el.dataset.rq, qty:q, price:unit, discount:0 }); amount += unit*q; } });
    if(!items.length) return toast('Укажите количество');
    const method = $('#rmethod').value;
    const args = { p:{ client_uuid:uuid(), kind:'return', store_id:S.store, original_sale_id:s.id, customer_phone:s.customers?s.customers.phone:null,
      items, payments:[{ method, amount:Math.round(amount*100)/100, ...(method==='certificate'?{code:$('#rcode').value.trim()}:{}) }] } };
    const { error } = await sb.rpc('post_sale', args);
    if(error) return toast('Возврат не проведён: '+errText(error));
    closeModal(); toast('Возврат оформлен: '+fmt(amount)); await loadSales(); render();
  };
}

/* ---------- остатки ---------- */
async function loadStockView(){
  const byName = S.stockSort === 'name', sortCol = (S.stockSort === 'total' || byName) ? null : +S.stockSort;
  if(!S.fopts){ const { data } = await sb.rpc('filter_options'); S.fopts = data || { categories:[], materials:[], colors:[] }; }
  const f = S.stockF || (S.stockF = {}), flt = {};
  ['category','material','color'].forEach(k => { if(f[k]) flt[k] = f[k]; });
  const { data, error } = await sb.rpc('stock_top3', { p_sort_store: sortCol, p_order: byName ? (S.stockDir==='asc'?'name_desc':'name_asc') : S.stockDir, p_filter: flt, p_q: S.stockQ.trim(), p_limit: 300, p_offset: 0 });
  if(error) return toast(errText(error));
  const byId = new Map(S.catalog.map(a=>[a[0],a]));
  S.stockLim = 80;
  S.stockRows = (data||[]).map(r => { S.stock[r.product_id] = Object.fromEntries(Object.entries(r.per_store).map(([k,v])=>[+k,v]));
    const a = byId.get(r.product_id); return a ? prodObj(a) : { id:r.product_id, name:'(нет в кэше — обновите страницу)', barcode:'', price:0 }; });
}
function renderStock(head){
  const sortCol = (S.stockSort === 'total' || S.stockSort === 'name') ? null : +S.stockSort;
  const act = key => String(S.stockSort)===String(key);
  const arrow = key => !act(key) ? '↕' : key==='name' ? (S.stockDir==='asc'?'Я→А':'А→Я') : (S.stockDir==='asc'?'↑':'↓');
  const th = (key, label) => `<th><button class="btn small" data-ssort="${key}" style="${act(key)?'background:var(--ink);color:var(--surface)':''}">${label} ${arrow(key)}</button></th>`;
  $('#main').innerHTML = `${head||'<h2>Остатки по магазинам</h2>'}${wiponUpHtml('stock')}${stkVisHtml()}
    <div class="filters"><input id="stq" style="flex:1;min-width:200px" placeholder="Название, штрихкод или артикул" value="${esc(S.stockQ)}">
      ${(()=>{ const o=S.fopts||{categories:[],materials:[],colors:[]}, f=S.stockF||{}; const sel=(k,ph,items)=>`<select data-stf="${k}" aria-label="${ph}"><option value="">${ph}</option>${items.map(([v,t])=>`<option value="${esc(v)}" ${String(f[k]||'')===String(v)?'selected':''}>${esc(t)}</option>`).join('')}</select>`;
        return sel('category','Все категории',(o.categories||[]).map(c=>[c.id,c.name])) + sel('material','Все материалы',(o.materials||[]).map(m=>[m,m])) + sel('color','Все цвета',(o.colors||[]).map(m=>[m,m]))
          + (Object.values(f).some(Boolean)?'<button class="btn small" id="stf-clear">Сбросить фильтры</button>':''); })()}</div>
    <p class="meta">${S.stockQ.trim()||Object.values(S.stockF||{}).some(Boolean)?'Найдено '+S.stockRows.length+(S.stockRows.length===300?' (показаны первые 300)':''):'300 товаров'}: ${S.stockSort==='name'?'по названию':(S.stockDir==='asc'?'от меньшего остатка к большему':'от большего остатка к меньшему')+' '+(sortCol?'в магазине '+esc(storeName(sortCol)):'по всей сети')}. Повторное нажатие на заголовок — сортировка в обратную сторону.${S.stockDir==='asc'&&S.stockSort!=='name'?' Товары с нулевым остатком не показываются.':''}</p>
    ${S.stockRows.length?`<div class="scroll"><table class="mc"><thead><tr>${th('name','Товар')}${S.allStores.map(st=>th(st.id, esc(stShort(st)))).join('')}${th('total','Всего')}<th></th></tr></thead><tbody>
    ${S.stockRows.slice(0, S.stockLim||80).map(p=>{ const st=S.stock[p.id]||{}; const qs=S.allStores.map(x=>st[x.id]||0);
      return `<tr><td class="mc-t"><b>${pcl(p.id, esc(p.name))}</b><br><span class="meta num">${esc(p.barcode)} · ${fmt(p.price)}</span></td>${qs.map((n,i)=>`<td class="num" data-l="${esc(stShort(S.allStores[i]))}" style="${n?'':'color:var(--muted)'};${S.allStores[i].id===sortCol?'background:var(--soft)':''}">${n}</td>`).join('')}
      <td class="num" data-l="Всего" style="${sortCol?'':'background:var(--soft)'}"><b>${qs.reduce((a,b)=>a+b,0)}</b></td><td class="mc-a"><button class="btn small" data-hist="${p.id}">История</button></td></tr>`}).join('')}</tbody></table></div>${S.stockRows.length>(S.stockLim||80)?`<button class="btn" data-stockmore="1" style="width:100%;margin-top:8px">Показать ещё (${S.stockRows.length-(S.stockLim||80)})</button>`:''}`
    : '<div class="empty">Загружаем остатки…</div>'}`;
}
/* остатки: длинный список показываем частями */
document.addEventListener('click', e => { if(!e.target.closest('[data-stockmore]')) return; S.stockLim = (S.stockLim||80) + 150; render(); });
const MOVE_T = { opening:'Начальный остаток', receipt:'Приёмка', sale:'Продажа', return:'Возврат', transfer_out:'Перемещение (отправлено)', transfer_in:'Перемещение (получено)', writeoff:'Списание', audit:'Ревизия' };
async function loadMoves(id){ const f = S.nm || (S.nm = {}); if(!id || (f.mv ||= {})[id]) return; f.mv[id] = 'wait';
  const { data, error } = await sb.rpc('product_moves', { p_id:id }); f.mv[id] = error ? { err:errText(error) } : (data || []); if(S.view==='nom') render(); }
document.addEventListener('toggle', e => { const d = e.target; if(d && d.dataset && d.dataset.nmdet==='cmov' && d.open && d.dataset.mvid) loadMoves(d.dataset.mvid); }, true);
async function openHistory(pid){
  const p = prodObj(S.catalog.find(x=>x[0]===pid));
  const { data, error } = await sb.from('stock_movements').select('created_at,type,qty,store_id,note,employees(full_name)').eq('product_id', pid).order('created_at',{ascending:false}).limit(100);
  if(error) return toast(errText(error));
  const T = MOVE_T;
  modal(`<h2>${esc(p.name)}</h2><p class="meta num">${esc(p.barcode)}</p>
    <div class="scroll"><table><thead><tr><th>Когда</th><th>Что</th><th>Магазин</th><th>Шт.</th><th>Кто</th></tr></thead><tbody>
    ${data.map(m=>`<tr><td class="num">${new Date(m.created_at).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'})}</td><td>${T[m.type]||m.type}</td>
      <td>${esc(stShort(S.allStores.find(s=>s.id===m.store_id)))}</td><td class="num" style="color:${m.qty>0?'var(--ok)':'var(--bad)'}">${m.qty>0?'+':''}${m.qty}</td><td>${esc(m.employees?m.employees.full_name:'')}</td></tr>`).join('')}</tbody></table></div>
    <button class="btn" data-close>Закрыть</button>`);
}

/* ---------- склад: приёмка, оприходование, списание, перемещение, ревизия ---------- */
const WH = {
  stock:     { t:'Остатки', boss:false, hint:'Остатки по всем магазинам. Нажмите на заголовок столбца, чтобы отсортировать.' },
  transfer:  { t:'Перемещение', boss:false, hint:'Создаёт перемещение менеджер. Товар списывается в магазине-отправителе сразу, а в магазине-получателе — когда там нажмут «Принять».' },
  receipt:   { t:'Приёмка', boss:true, hint:'Товар от поставщика. Закупочная цена обновится, после проведения можно напечатать этикетки.' },
  writeoff:  { t:'Списание', boss:false, hint:'Брак, потеря, подарок. Причина обязательна. Списание сначала уходит на подтверждение директору (Астана — Ирине Николаевне) и проводится только после «Списать».' },
  capitalize:{ t:'Оприходование', boss:true, hint:'Излишки и найденный товар без поставщика.' },
  audit:     { t:'Ревизия', boss:false, hint:'Сканируйте товар на полке — каждое сканирование +1. Продажи во время ревизии учитываются. Закрывает менеджер.' },
  requests:  { t:'Запросы', boss:false, hint:'Консультант на кассе просит оприходовать товар, которого нет по системе. Менеджер подтверждает — товар сразу приходуется в этот магазин.' },
  tracks:    { t:'Трекинг', boss:false, hint:'Посылки из Китая: загрузите файлы отправки из группы «Карго», а при приходе в Алматы сканируйте треки — статус обновится сразу.' },
};
function whModes(){ return Object.entries(WH).filter(([k,v]) => k==='tracks' ? false : k==='stock' ? (S.canStock && (S.whStockOnly || !tabHas('nom'))) : !S.whStockOnly && (!v.boss || isBoss() || (k==='receipt' && S.me && S.me.role==='purchaser'))); }  // закуп принимает товар от поставщика
function newDoc(mode){ return { mode, store:S.store, to:(S.stores.find(x=>x.id!==S.store)||{}).id, supplier:'', note:'', reason:'', items:[] }; }
async function loadReqs(){ const { data, error } = await sb.rpc('requests_list', { p_status: S.reqSt||'pending' }); if(error) toast(errText(error)); S.reqs = data||[]; if((S.reqSt||'pending')==='pending') setReqBadge(S.reqs.length); }
function setReqBadge(n){ S.reqCount=n; renderNav(); }
function renderReqs(head){
  const st = S.reqSt||'pending';
  $('#main').innerHTML = `${head}
    <div class="filters">${[['pending','Ждут решения'],['approved','Оприходованы'],['rejected','Отклонены']].map(([k,v])=>`<button class="btn small ${st===k?'primary':''}" data-reqst="${k}">${v}</button>`).join('')}</div>
    ${!(S.reqs||[]).length?'<div class="empty">Запросов нет</div>':S.reqs.map(r=>`<div class="card" style="margin-bottom:8px"><div class="row" style="justify-content:flex-start;align-items:flex-start">${thumb(r)}
      <div style="flex:1"><b>${esc(r.name)}</b><br><span class="meta num">${esc(r.barcode)} · ${fmt(r.price)}</span><br>
      <span>${esc(storeName(r.store))}: просят <b>${r.qty} шт.</b> · сейчас по системе ${r.stock}</span><br>
      <span class="meta">${esc(r.by||'')} · ${new Date(r.created_at).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}${r.note?' · «'+esc(r.note)+'»':''}${r.decided_by?' · решение: '+esc(r.decided_by):''}</span></div></div>
      ${st==='pending'&&isBoss()?`<div class="row" style="justify-content:flex-end;margin-top:8px"><label class="meta">шт. <input class="small" type="number" min="1" id="rq-${r.id}" value="${r.qty}"></label>
        <button class="btn small" data-reqno="${r.id}">Отклонить</button><button class="btn small primary" data-reqok="${r.id}">Оприходовать</button></div>`:''}
    </div>`).join('')}`;
}
let reqChan = null;
function subscribeReqs(){
  if(reqChan || !isBoss()) return;
  try{ if('Notification' in window && Notification.permission==='default') Notification.requestPermission(); }catch(_){}
  reqChan = sb.channel('stock_requests').on('postgres_changes', { event:'INSERT', schema:'public', table:'stock_requests' }, async payload => {
    const r = payload.new || {}; const p = S.catalog.find(a=>a[0]===r.product_id);
    const text = `${storeName(r.store_id)}: запрос на оприходование ${p?p[3]:''} — ${r.qty} шт.`;
    toast(text);
    try{ if('Notification' in window && Notification.permission==='granted') new Notification('Запрос на оприходование', { body:text }); }catch(_){}
    const { data } = await sb.rpc('requests_list', { p_status:'pending' }); setReqBadge((data||[]).length);
    if(S.view==='wh' && S.wmode==='requests'){ await loadReqs(); render(); }
  }).subscribe();
  sb.rpc('requests_list', { p_status:'pending' }).then(({data}) => setReqBadge((data||[]).length));
}
async function loadWhSide(){
  { const { data } = await sb.rpc('receipts_transit', { p_store:null }); S.trIn = data || []; }
  if(S.wmode==='stock'){ if(!S.stockRows.length) await loadStockView(); return; }
  if(S.wmode==='requests'){ await loadReqs(); return; }
  if(S.wmode==='tracks'){ await trkLoad(); return; }
  if(S.wmode==='transfer'){ const { data } = await sb.rpc('transfers_list', { p_store: isBoss()?null:S.store }); S.trList = data||[]; if(S.me.role==='purchaser') TC.on = true; if(TC.on && !TC.data) await tcLoad(); }
  else if(S.wmode==='audit'){ await loadAudit(); }
  else { const { data } = await sb.rpc('writeoffs_list', { p_store: isBoss()?null:S.store }); S.whList = (data||[]).filter(x => x.kind === S.wmode);
    if(S.wmode==='writeoff'){ const r = await sb.rpc('writeoff_requests_list', { p_status:null }); S.woReqs = r.data||[]; } }
}
setInterval(async () => {
  if(document.hidden || S.view!=='wh' || S.wmode!=='audit' || !S.audit) return;
  const ae = document.activeElement; if(ae && ae.tagName==='INPUT' && ae.id!=='dq') return;
  if((ae && ae.id==='dq' && ae.value) || AU_Q.length || auBusy) return;
  const had = ae && ae.id==='dq'; await loadAudit(); if(S.view==='wh' && S.wmode==='audit'){ render(); if(had && $('#dq')) $('#dq').focus(); }
}, 10000);
async function loadAudit(){
  if(!S.auStore || !S.stores.some(x=>x.id===S.auStore)) S.auStore = S.store;
  const { data: open } = await sb.from('audits').select('id,store_id,status,started_at').eq('store_id', S.auStore).eq('status','counting').limit(1);
  S.audit = open && open[0] || null; S.auditRows = []; const A = (S.au ||= { tab:'sheet', flt:'all', unc:false });
  if(S.audit){
    const sh = await sb.rpc('audit_sheets_list', { p_audit:S.audit.id }); A.sheets = sh.data || [];
    let sid = A.sheet; try{ sid = sid || localStorage.getItem('au_sheet_'+S.audit.id); }catch(_){}
    A.sheet = A.sheets.some(x=>x.id===sid) ? sid : null;
    const [it, rv] = await Promise.all([ A.sheet ? sb.rpc('audit_sheet_items', { p_sheet:A.sheet }) : Promise.resolve({ data:[] }), sb.rpc('audit_review', { p_audit:S.audit.id, p_include_uncounted:A.tab==='review'&&A.unc }) ]);
    A.items = it.data || []; S.auditRows = rv.data || [];
  }
}
function docSearchHtml(ph){
  return `<div class="row"><input id="dq" style="flex:1" placeholder="${ph||'Скан штрихкода или название'}" value="${esc(S.dq)}" autocomplete="off" ${S.view==='wh'&&S.wmode==='audit'&&auScanMode()?'inputmode="none"':''}><button class="btn" id="dq-add">Добавить</button></div>
    ${S.dfound.length?`<div class="list">${S.dfound.slice(0,10).map(p=>`<button class="prod" data-dadd="${p.id}">${thumb(p)}<span><b>${esc(p.name)}</b><br><span class="meta num">${esc(p.barcode)}</span></span><span class="price num">${fmt(p.price)}</span></button>`).join('')}</div>`:''}`;
}
const WH_ICO = { tracks:'🚚', stock:'📦', requests:'📨', receipt:'📥', capitalize:'➕', writeoff:'🗑', transfer:'🔁', audit:'📋' };
function whCss(){ if(document.getElementById('wh-css')) return; const st = document.createElement('style'); st.id = 'wh-css'; st.textContent = `
  .wh-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 4px}.wh-tabs button{border:1px solid var(--line);background:var(--card,transparent);border-radius:999px;padding:6px 14px;cursor:pointer;font:inherit;color:inherit}
  .wh-tabs button[aria-pressed="true"]{background:var(--accent,#222);color:var(--accent-fg,#fff);border-color:transparent}
  .wh-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px;align-items:start}@media(max-width:900px){.wh-grid{grid-template-columns:1fr}}
  .wh-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px}.wh-fields label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted,#888)}
  .wh-fields select,.wh-fields input{width:100%}
  .wh-items td{padding:5px 6px;vertical-align:middle}.wh-items input{width:72px;padding:4px 6px}
  .wh-foot{position:sticky;bottom:0;background:var(--card,var(--bg,#fff));border-top:1px solid var(--line);padding:10px 0 2px;display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
  .wh-hist{border:1px solid var(--line);border-radius:12px;margin-bottom:8px;overflow:hidden}.wh-hist>summary{list-style:none;cursor:pointer;padding:9px 12px;display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:4px 10px;align-items:center}
  .wh-hist>summary::-webkit-details-marker{display:none}.wh-hist[open]>summary{border-bottom:1px solid var(--line)}.wh-hist .wh-body{padding:8px 12px}
  .wh-hist .wh-body table td{padding:3px 6px;font-size:13px}`; document.head.append(st); }
function whItemsTable(items){ return `<table class="wh-items"><tbody>${items.map(i=>`<tr><td>${esc(i.name)}<br><span class="meta num">${esc(i.barcode||'')}</span></td><td class="num">× ${i.qty}</td></tr>`).join('')}</tbody></table>`; }
function whHead(m){ return `<h2 style="margin:0">Склад</h2><div class="wh-tabs" role="tablist">${whModes().map(([k,v])=>`<button data-wmode="${k}" aria-pressed="${k===m}">${WH_ICO[k]||''} ${v.t}</button>`).join('')}</div>
    <p class="meta" style="margin:2px 0 10px">${WH[m].hint}</p>${transitHtml()}`; }
function renderWh(){
  whCss();
  if(!S.wmode || !whModes().some(([k]) => k===S.wmode)) S.wmode = whModes()[0][0];
  if(S.wmode==='stock') return renderStock(whHead('stock'));
  const m = S.wmode, d = S.doc && S.doc.mode===m ? S.doc : (S.doc = newDoc(m));
  const head = whHead(m);
  if(m==='requests') return renderReqs(head);
  if(m==='audit') return renderAudit(head);
  if(m==='tracks'){ $('#main').innerHTML = head + trkHtml(); return; }
  if(m==='transfer' && S.me.role==='purchaser'){ TC.on = true; $('#main').innerHTML = `${head}${tcHtml()}`; return; }  // закуп смотрит сравнение остатков, перемещения создаёт менеджер
  if(m==='transfer' && !isBoss()){ $('#main').innerHTML = `${head}${renderTransfers()}`; return; }
  if(m==='transfer' && TC.on){ $('#main').innerHTML = `${head}${tcToggle()}${tcHtml()}`; return; }
  const storeSel = (id, val) => `<select id="${id}">${S.stores.map(st=>`<option value="${st.id}" ${st.id===val?'selected':''}>${esc(stShort(st))}</option>`).join('')}</select>`;
  const total = d.items.reduce((a,i)=>a+i.qty,0), retail = d.items.reduce((a,i)=>a+(+i.price||0)*i.qty,0), cost = d.items.reduce((a,i)=>a+(+i.cost||0)*i.qty,0);
  const title = { receipt:'Новая приёмка', capitalize:'Новое оприходование', writeoff:'Новое списание', transfer:'Новое перемещение' }[m];
  $('#main').innerHTML = `${head}${m==='transfer'?tcToggle():''}<div class="wh-grid"><div class="card stack" style="gap:10px">
    <b style="font-size:16px">${title}</b>
    <div class="wh-fields">
      <label>${m==='transfer'?'Откуда':'Магазин'}${storeSel('d-store', d.store)}</label>
      ${m==='transfer'?`<label>Куда${storeSel('d-to', d.to)}</label>`:''}
      ${m==='receipt'?`<label>Поставщик<input id="d-supplier" placeholder="Китай, Иу, рынок, наша студия…" value="${esc(d.supplier)}"></label>`:''}
      ${m==='writeoff'?`<label>Причина списания *<input id="d-reason" placeholder="брак, потеря, подарок…" value="${esc(d.reason)}"></label>`:''}
      ${m==='capitalize'||m==='receipt'?`<label>Комментарий<input id="d-note" placeholder="необязательно" value="${esc(d.note)}"></label>`:''}
    </div>
    ${docSearchHtml()}
    ${(m==='receipt'||m==='capitalize')&&(isBoss()&&!isViewer()||S.me.role==='purchaser')?(S.dnew?dnewHtml():`<button class="btn small" id="dn-open" style="align-self:flex-start">+ Новый товар (нет в базе)</button>`):''}
    ${d.items.length?`<div class="scroll"><table class="wh-items"><thead><tr><th></th><th>Товар</th><th>Кол-во</th>${m==='receipt'?'<th>Закуп, ₸</th>':''}<th>Розница</th><th></th></tr></thead><tbody>
      ${d.items.map((i,n)=>`<tr><td>${thumb(i)}</td><td>${esc(i.name)}<br><span class="meta num">${esc(i.barcode)}</span></td>
        <td><input type="number" min="1" id="dqty-${n}" data-dqty="${n}" value="${i.qty}" inputmode="numeric"></td>
        ${m==='receipt'?`<td><input type="number" min="0" id="dcost-${n}" data-dcost="${n}" value="${i.cost??''}" inputmode="numeric" placeholder="0"></td>`:''}
        <td class="num">${+i.price>0?fmt(i.price):'<span style="color:var(--bad)">нет цены</span>'}</td>
        <td><button class="btn small" data-ddel="${n}" title="Убрать">✕</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty" style="padding:18px">Сканируйте штрихкоды или найдите товар по названию — он появится здесь</div>'}
    <div class="wh-foot"><span class="meta">Позиций <b>${d.items.length}</b> · штук <b>${total}</b>${retail?` · в рознице <b>${fmt(retail)}</b>`:''}${m==='receipt'&&cost?` · закуп <b>${fmt(cost)}</b>`:''}</span>
      <button class="btn primary" id="d-post" ${d.items.length?'':'disabled'}>${{receipt:'Провести приёмку',capitalize:'Оприходовать',writeoff:'Отправить на подтверждение',transfer:'Отправить'}[m]}</button></div>
  </div><div>${m==='transfer'?renderTransfers():m==='writeoff'?renderWoReqs()+renderWhList():renderWhList()}</div></div>`;
}
/* ---------- перемещения: сравнить остатки магазинов одного города и разложить товар правильно ---------- */
const TC = { on:false, city:'', days:30, target:30, brand:'', q:'', data:null, sel:{}, qty:{}, busy:false, open:{} };
const tcCities = () => [...new Set((['owner','purchaser'].includes(S.me.role) ? S.allStores : S.stores).map(x => x.city))].filter(Boolean);
function tcToggle(){ return `<div class="seg" style="margin:0 0 10px"><button data-tcon="0" aria-pressed="${!TC.on}">✍ Новое перемещение</button><button data-tcon="1" aria-pressed="${TC.on}">⚖ Сравнить остатки магазинов</button></div>`; }
async function tcLoad(){
  if(!TC.city || !tcCities().includes(TC.city)) TC.city = (S.allStores.find(x=>x.id===S.store)||{}).city || tcCities()[0] || 'Алматы';
  TC.busy = true; const k = [TC.city, TC.days, TC.target, TC.brand, TC.q].join('|');
  const { data, error } = await sb.rpc('transfer_suggest', { p_city:TC.city, p_days:TC.days, p_target:TC.target, p_brand:TC.brand||null, p_q:TC.q.trim()||null });
  if(k !== [TC.city, TC.days, TC.target, TC.brand, TC.q].join('|')) return;
  TC.busy = false; if(error){ toast(errText(error)); TC.data = { products:[], stores:[], mine:[] }; return; }
  TC.data = data; TC.sel = {}; TC.qty = {};
}
const tcKey = (p, m) => p.id+'|'+m.from+'|'+m.to;
const tcShort = id => { const st = S.allStores.find(x=>x.id===+id); return st ? stShort(st) : '№'+id; };
function tcSelected(){ const out = []; for(const p of (TC.data&&TC.data.products)||[]) for(const m of p.moves||[]){ const k = tcKey(p, m); if(TC.sel[k]===false) continue; const q = TC.qty[k]!=null ? +TC.qty[k] : m.qty; if(q>0) out.push({ p, m, k, q }); } return out; }
function tcHtml(){
  const D = TC.data, seg = (k, cur, arr) => `<div class="seg">${arr.map(([v,t])=>`<button data-${k}="${v}" aria-pressed="${String(cur)===String(v)}">${t}</button>`).join('')}</div>`;
  const ctl = `<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:8px 14px;margin-bottom:8px">
      ${tcCities().length>1?`<span class="row" style="gap:6px"><span class="meta">Город:</span>${seg('tccity', TC.city, tcCities().map(c=>[c,c]))}</span>`:''}
      <span class="row" style="gap:6px"><span class="meta">Бренд:</span>${seg('tcbrand', TC.brand, [['','Все'],['sunshine','Sunshine'],['moon','MOON']])}</span>
      <span class="row" style="gap:6px"><span class="meta">Продажи за:</span>${seg('tcdays', TC.days, [[30,'30 дн.'],[60,'60 дн.'],[90,'90 дн.']])}</span>
      <span class="row" style="gap:6px"><span class="meta">Запас на:</span>${seg('tctarget', TC.target, [[14,'14 дн.'],[30,'30 дн.'],[45,'45 дн.']])}</span></div>
    <div class="row" style="gap:6px;margin-bottom:8px"><input id="tc-q" type="search" placeholder="🔍 Найти товар и сравнить остатки по магазинам" value="${esc(TC.q)}" style="flex:1;min-width:200px" autocomplete="off"></div>
    <p class="meta" style="margin:0 0 10px">Silver сравнивает остатки и продажи магазинов города ${esc(TC.city)}: где товара не хватит на ${TC.target} дн. (по продажам за ${TC.days} дн.), туда предлагает перенести из магазина, где он лежит сверх нужного (1 шт. остаётся на витрине). Товар MOON — только между магазинами MOON, Sunshine — между Sunshine. Снимите галочку или поменяйте количество — и нажмите «Создать перемещения»: на каждое направление создастся отдельное перемещение, как обычно, с приёмкой в магазине-получателе.</p>`;
  if(!D || TC.busy) return ctl + '<div class="empty">Сравниваем остатки…</div>';
  const stores = (D.stores||[]).filter(id => (D.products||[]).some(p => p.per && p.per[id]));
  const cell = (p, id) => { const c = (p.per||{})[id]; if(!c) return '<span class="meta">—</span>'; const low = c.sold>0 && c.stock < c.need, extra = c.stock > Math.max(c.need,1);
    return `<span style="${low?'color:var(--bad);font-weight:600':extra?'color:var(--ok)':''}">${c.stock}</span> <span class="meta">/ прод. ${c.sold}</span>`; };
  const groups = new Map(); const none = [];
  for(const p of D.products||[]){ if(!(p.moves||[]).length){ none.push(p); continue; } for(const m of p.moves){ const g = m.from+'>'+m.to; (groups.get(g) || groups.set(g, []).get(g)).push({ p, m }); } }
  const sel = tcSelected(), docs = new Set(sel.map(x=>x.m.from+'>'+x.m.to)).size, pcs = sel.reduce((a,x)=>a+x.q,0);
  const head = `<thead><tr><th></th><th></th><th>Товар</th>${stores.map(id=>`<th>${esc(tcShort(id))}<br><span class="meta" style="font-weight:400">остаток / продано</span></th>`).join('')}<th>Переместить</th></tr></thead>`;
  const row = (p, m) => { const k = m ? tcKey(p, m) : ''; const on = m && TC.sel[k]!==false;
    return `<tr style="${m&&!on?'opacity:.5':''}"><td class="mc-x">${m?`<input type="checkbox" data-tcsel="${esc(k)}" ${on?'checked':''}>`:''}</td><td data-l="">${thumb(p)}</td>
      <td class="mc-t">${pcl(p.id, esc(p.name))}<br><span class="meta num">${esc(p.barcode||'')} · ${esc(p.cat||'')}</span>${m?`<br><span class="meta">${esc(m.reason||'')}</span>`:''}</td>
      ${stores.map(id=>`<td class="num" data-l="${esc(tcShort(id))}">${cell(p, id)}</td>`).join('')}
      <td class="num" data-l="Переместить">${m?`<input type="number" min="0" style="width:70px" data-tcqty="${esc(k)}" value="${TC.qty[k]!=null?TC.qty[k]:m.qty}" inputmode="numeric"> шт.`:'<span class="meta">не нужно</span>'}</td></tr>`; };
  const gs = [...groups].sort((a,b)=>b[1].length-a[1].length);
  return ctl + `<div class="card row" style="flex-wrap:wrap;gap:8px;margin-bottom:10px;position:sticky;top:0;z-index:3"><span style="flex:1;min-width:200px">${gs.length?`Предложено: <b>${D.moves}</b> перемещений товара, <b>${D.qty}</b> шт. · выбрано <b>${pcs}</b> шт. в <b>${docs}</b> документ(ах)`:'Перемещать нечего — остатки распределены ровно'}</span>
      ${S.me.role==='purchaser' ? '<span class="meta">Только просмотр — перемещения создаёт менеджер</span>' : `<button class="btn primary" id="tc-go" ${pcs?'':'disabled'}>${TC.creating?'Создаём…':'Создать перемещения'}</button>`}</div>
    ${gs.map(([g, L])=>{ const [f, t] = g.split('>'), n = L.reduce((a,x)=>a+(TC.sel[tcKey(x.p,x.m)]===false?0:(TC.qty[tcKey(x.p,x.m)]!=null?+TC.qty[tcKey(x.p,x.m)]:x.m.qty)),0);
      return `<details class="card" style="margin-bottom:8px;padding:8px 12px" ${TC.open[g]||gs.length===1?'open':''} data-tcgrp="${g}"><summary style="cursor:pointer;font-weight:600">${esc(tcShort(f))} → ${esc(tcShort(t))} <span class="meta">· ${L.length} поз. · ${n} шт.</span></summary>
        <div class="row" style="justify-content:flex-start;gap:6px;margin:6px 0"><button class="btn small" data-tcall="${g}" data-v="1">Отметить все</button><button class="btn small" data-tcall="${g}" data-v="0">Снять все</button></div>
        <div class="scroll"><table class="mc">${head}<tbody>${L.map(x=>row(x.p, x.m)).join('')}</tbody></table></div></details>`; }).join('')}
    ${none.length?`<details class="card" style="margin-bottom:8px;padding:8px 12px" open><summary style="cursor:pointer;font-weight:600">Найдено, перемещать не нужно <span class="meta">· ${none.length} поз.</span></summary>
      <div class="scroll"><table class="mc">${head}<tbody>${none.slice(0,200).map(p=>row(p, null)).join('')}</tbody></table></div></details>`:''}`;
}
async function tcCreate(){
  const sel = tcSelected(); if(!sel.length) return; const by = new Map();
  for(const x of sel){ const g = x.m.from+'>'+x.m.to; (by.get(g) || by.set(g, []).get(g)).push({ product_id:x.p.id, qty:x.q }); }
  TC.creating = true; render(); let ok = 0, pcs = 0; const errs = [];
  for(const [g, items] of by){ const [f, t] = g.split('>').map(Number);
    const { error } = await sb.rpc('create_transfer', { p:{ from_store_id:f, to_store_id:t, items } });
    if(error) errs.push(tcShort(f)+' → '+tcShort(t)+': '+errText(error)); else { ok++; pcs += items.reduce((a,i)=>a+i.qty,0); } }
  TC.creating = false; TC.on = false; TC.data = null;
  toast(ok ? `Создано перемещений: ${ok} (${pcs} шт.). Товар уже списан в магазинах-отправителях, в получателях его примут через «Принять».` + (errs.length?' Не создано: '+errs.join('; '):'') : 'Не создано: '+errs.join('; '));
  await loadWhSide(); render(); scrollTo(0,0);
}
let tcTimer;
document.addEventListener('click', async e => { if(S.view!=='wh' || S.wmode!=='transfer') return; const t = e.target.closest('button'); if(!t) return; const d = t.dataset;
  if(d.tcon!==undefined){ TC.on = d.tcon==='1'; render(); if(TC.on && !TC.data){ await tcLoad(); render(); } return; }
  const re = async () => { TC.data = null; render(); await tcLoad(); render(); };
  if(d.tccity!==undefined){ TC.city = d.tccity; await re(); }
  else if(d.tcbrand!==undefined){ TC.brand = d.tcbrand; await re(); }
  else if(d.tcdays!==undefined){ TC.days = +d.tcdays; await re(); }
  else if(d.tctarget!==undefined){ TC.target = +d.tctarget; await re(); }
  else if(d.tcall!==undefined){ const on = d.v==='1'; for(const p of (TC.data&&TC.data.products)||[]) for(const m of p.moves||[]) if(m.from+'>'+m.to===d.tcall) TC.sel[tcKey(p,m)] = on; TC.open[d.tcall] = true; render(); }
  else if(t.id==='tc-go'){ await tcCreate(); }
});
document.addEventListener('change', e => { if(S.view!=='wh' || S.wmode!=='transfer') return; const t = e.target;
  if(t.dataset.tcsel){ TC.sel[t.dataset.tcsel] = t.checked; render(); }
  else if(t.dataset.tcqty){ TC.qty[t.dataset.tcqty] = Math.max(0, Math.floor(+t.value||0)); render(); } });
document.addEventListener('input', e => { if(S.view!=='wh' || S.wmode!=='transfer' || e.target.id!=='tc-q') return; TC.q = e.target.value; clearTimeout(tcTimer);
  tcTimer = setTimeout(async () => { TC.data = null; render(); await tcLoad(); render(); }, 450); });
document.addEventListener('toggle', e => { const d = e.target; if(d.dataset && d.dataset.tcgrp) TC.open[d.dataset.tcgrp] = d.open; }, true);
function renderWoReqs(){
  const L = S.woReqs||[]; if(!L.length) return '';
  const ST = { pending:['warn','ждёт решения'], approved:['ok','списано'], rejected:['zero','отклонено'] };
  return `<h3 style="margin:0 0 8px">Запросы на списание</h3>${L.slice(0,30).map(r=>{ const sum = (r.items||[]).reduce((a,i)=>a+(+i.price||0)*i.qty,0), q = (r.items||[]).reduce((a,i)=>a+i.qty,0);
    return `<details class="wh-hist" ${r.status==='pending'?'open':''}><summary><span class="chip ${ST[r.status][0]}">${ST[r.status][1]}</span><span><b>${esc(storeName(r.store))}</b> · ${q} шт. · ${fmt(sum)}<br><span class="meta">${esc(r.reason)}</span></span><span class="meta">${tm(r.created_at)}</span></summary>
    <div class="wh-body"><div class="meta">Запросил(а) ${esc(r.by||'—')}${r.decided_by?' · решение: '+esc(r.decided_by):''}${r.note?' («'+esc(r.note)+'»)':''}</div>${whItemsTable(r.items||[])}
    ${r.status==='pending'&&r.can_decide?`<div class="row" style="justify-content:flex-start;gap:6px;margin-top:6px"><button class="btn small primary" data-wook="${r.id}">Списать</button><button class="btn small" data-wono="${r.id}">Отклонить</button></div>`:''}</div></details>`; }).join('')}<div style="height:10px"></div>`;
}
function renderWhList(){
  const L = S.whList || [];
  return `<h3 style="margin:0 0 8px">Последние документы</h3>${L.length?L.map(x=>{ const q = (x.items||[]).reduce((a,i)=>a+i.qty,0);
    return `<details class="wh-hist"><summary><span>${WH_ICO[x.kind]||''}</span><span><b>${esc(WH[x.kind]?WH[x.kind].t:x.kind)}${x.number?' №'+x.number:''}</b> · ${esc(storeName(x.store))}<br><span class="meta">${(x.items||[]).length} поз. · ${q} шт.${x.supplier?' · '+esc(x.supplier):''}${x.reason?' · '+esc(x.reason):''}</span></span>
      <span class="meta" style="text-align:right">${new Date(x.created_at).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}<br>${esc(x.by||'')}</span></summary>
    <div class="wh-body">${whItemsTable(x.items||[])}
      ${x.kind!=='writeoff'&&x.items?`<button class="btn small" style="margin-top:6px" data-labels='${esc(JSON.stringify(x.items.map(i=>({n:i.name,b:i.barcode,p:i.price,q:i.qty}))))}'>🏷 Этикетки</button>`:''}</div></details>`; }).join(''):'<div class="empty">Документов пока нет</div>'}`;
}
function renderTransfers(){
  const ST = { received:['ok','принято'], sent:['warn','в пути'], awaiting:['warn','ждёт подтверждения'], rejected:['zero','отклонено'] };
  return `<h3 style="margin:0 0 8px">Перемещения</h3>${S.trList.length?S.trList.map(t=>{ const st = ST[t.status]||['',t.status], q = (t.items||[]).reduce((a,i)=>a+i.qty,0), act = (t.can_decide&&!isViewer()) || (t.status==='sent'&&!isViewer()&&(isBoss()||t.to===S.store));
    return `<details class="wh-hist" ${act?'open':''}><summary><span class="chip ${st[0]}">${st[1]}</span><span><b>№${t.number}</b> ${esc(storeName(t.from))} → ${esc(storeName(t.to))}<br><span class="meta">${(t.items||[]).length} поз. · ${q} шт.</span></span>
      <span class="meta" style="text-align:right">${new Date(t.created_at).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</span></summary>
    <div class="wh-body"><div class="meta">Отправил(а) ${esc(t.sent_by||'—')}${t.received_by?' · принял(а) '+esc(t.received_by):''}${t.approved_by?(t.status==='rejected'?' · отклонил(а) ':' · подтвердил(а) ')+esc(t.approved_by):''}${t.decision_note?' · «'+esc(t.decision_note)+'»':''}</div>
      ${whItemsTable(t.items||[])}
      <div class="row" style="justify-content:flex-start;gap:6px;margin-top:6px;flex-wrap:wrap">
      ${t.can_decide&&!isViewer()?`<button class="btn small primary" data-trok="${t.id}">Подтвердить</button><button class="btn small" data-trno="${t.id}">Отклонить</button>`:''}
      ${t.status==='sent'&&!isViewer()&&(isBoss()||t.to===S.store)?`<button class="btn small primary" data-trrecv="${t.id}">Принять в ${esc(storeName(t.to))}</button>`:''}</div></div></details>`; }).join(''):'<div class="empty">Перемещений пока нет</div>'}`;
}
function renderAudit(head){
  const a = S.audit, A = S.au || {}, boss = S.me && ['owner','manager'].includes(S.me.role);
  const rows = S.auditRows || [], rec = rows.filter(r=>r.recount);
  const sheetName = (A.sheets||[]).find(x=>x.id===A.sheet)?.name;
  const R = A.flt==='diff' ? rows.filter(r=>r.diff!==0) : A.flt==='rec' ? rec : rows;
  $('#main').innerHTML = `${head}
    <div class="card stack"><div class="row" style="flex-wrap:wrap"><b>Ревизия</b><select id="au-store" aria-label="Магазин ревизии">${S.stores.map(st=>`<option value="${st.id}" ${st.id===S.auStore?'selected':''}>${esc(stShort(st))}</option>`).join('')}</select>${a?`<span class="meta">начата ${new Date(a.started_at).toLocaleString('ru-RU')} · листов ${(A.sheets||[]).length}</span>`:''}</div>
    ${!a?`<button class="btn primary" id="au-start">Начать ревизию в этом магазине</button>`:`
      <div class="seg" style="display:inline-flex;align-self:flex-start">${[['sheet','Мой лист'+(sheetName?' · '+sheetName:'')],['review','Сверка всех листов']].map(([k,v])=>`<button data-autab="${k}" aria-pressed="${A.tab===k}">${esc(v)}</button>`).join('')}</div>
      ${rec.length?`<div class="cust"><b>🔁 На пересчёт (${rec.length}):</b> ${rec.map(r=>esc(r.name)+' <span class="meta num">'+esc(r.barcode)+'</span>').join(' · ')}</div>`:''}
      ${A.tab==='sheet'?auSheetHtml(A):auReviewHtml(A, R, boss)}`}
    </div>`;
}
function auSheetHtml(A){
  const S_ = A.sheets||[], items = A.items||[], units = items.reduce((t,i)=>t+i.qty,0);
  const pick = `<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px">
    ${S_.length?`<select id="au-sheet"><option value="">— выберите свой лист —</option>${S_.map(x=>`<option value="${x.id}" ${x.id===A.sheet?'selected':''}>${esc(x.name)} · ${x.units} шт.</option>`).join('')}</select><span class="meta">или</span>`:''}
    <input id="au-sheet-name" placeholder="Новый лист: имя или «ноутбук 3»" style="min-width:200px"><button class="btn small" id="au-sheet-new">＋ Создать лист</button></div>`;
  if(!A.sheet) return `<p class="meta" style="margin:0">У каждого, кто сканирует, свой лист: видно, что именно он посчитал, и он сам может быстро исправить ошибку. Все листы складываются в общую сверку. На этом компьютере лист запомнится.</p>${pick}`;
  return `${pick}
    ${docSearchHtml('Сканируйте товар — каждый скан +1 в ваш лист')}
    <label class="meta" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="au-scanmode" ${auScanMode()?'checked':''}> 📟 Сканер подключён к телефону — не показывать экранную клавиатуру</label>
    <div id="au-last">${auLastHtml()}</div>
    <div class="meta">В вашем листе: ${items.length} поз. · ${units} шт.</div>
    <div class="scroll"><table><thead><tr><th>Товар</th><th>Посчитано в листе</th><th></th></tr></thead><tbody>
    ${items.map(i=>`<tr><td>${esc(i.name)}<br><span class="meta num">${esc(i.barcode)}</span></td>
      <td><input class="small" type="number" min="0" data-asq="${i.product_id}" value="${i.qty}" inputmode="numeric" style="width:80px"></td>
      <td><button class="btn small" data-asdel="${i.product_id}" title="Убрать из листа">✕</button></td></tr>`).join('') || '<tr><td colspan="3" class="meta">Пока пусто — начинайте сканировать</td></tr>'}</tbody></table></div>`;
}
function auReviewHtml(A, R, boss){
  return `<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px">${(A.sheets||[]).map(x=>`<span class="chip">${esc(x.name)} · ${x.positions} поз. · ${x.units} шт.</span>`).join('') || '<span class="meta">Листов пока нет</span>'}</div>
    <div class="filters">${[['all','Все'],['diff','Расхождения'],['rec','На пересчёт']].map(([k,v])=>`<button class="btn small ${A.flt===k?'primary':''}" data-auflt="${k}">${v}</button>`).join('')}
      <label class="meta" style="align-self:center"><input type="checkbox" id="au-unc" ${A.unc?'checked':''}> показать и непосчитанные</label></div>
    <p class="meta" style="margin:0">«Сканы» — сумма всех листов. ${boss?'В колонке «Итог» менеджер может поставить правильное число после пересчёта — оно заменит сумму сканов. «На пересчёт» — товар появится у всех сверху списка.':''}</p>
    <div class="scroll"><table><thead><tr><th>Товар</th><th>По листам</th><th>Сканы</th><th>Итог</th><th>По базе</th><th>Разница</th>${boss?'<th></th>':''}</tr></thead><tbody>
    ${R.map(r=>`<tr style="${r.recount?'background:var(--soft)':''}"><td>${esc(r.name)}<br><span class="meta num">${esc(r.barcode)}</span></td>
      <td class="meta">${(r.sheets||[]).map(x=>esc(x.name)+': '+x.qty).join('<br>')||'—'}</td>
      <td class="num">${r.scanned}</td>
      <td>${boss?`<input class="small" type="number" min="0" data-afin="${r.product_id}" value="${r.manual??''}" placeholder="${r.counted??0}" style="width:70px">${r.manual!=null?`<br><button class="btn small" data-aclr="${r.product_id}" title="Вернуть сумму сканов">↺ сканы</button>`:''}`:`<b class="num">${r.counted??0}</b>`}</td>
      <td class="num">${r.expected}</td><td class="num" style="color:${r.diff<0?'var(--bad)':r.diff>0?'var(--ok)':'inherit'}"><b>${r.diff>0?'+':''}${r.diff}</b></td>
      ${boss?`<td><button class="btn small ${r.recount?'primary':''}" data-arec="${r.product_id}" data-on="${r.recount?1:0}">${r.recount?'✓ на пересчёте':'🔁 На пересчёт'}</button></td>`:''}</tr>`).join('') || `<tr><td colspan="${boss?7:6}" class="meta">Ничего нет</td></tr>`}</tbody></table></div>
    ${isBoss()?`<div class="row" style="flex-wrap:wrap;justify-content:flex-start">
      <button class="btn primary" id="au-close">Закрыть: поправить только посчитанные</button>
      <button class="btn" id="au-close-full">Закрыть полностью (непосчитанные = 0)</button></div>
      <span class="meta">После закрытия остатки в магазине станут равны колонке «Итог»: недостача спишется, излишек оприходуется.</span>`:'<p class="meta">Закрыть ревизию может менеджер.</p>'}`;
}
document.addEventListener('click', async e => {
  if(S.view!=='wh' || S.wmode!=='audit') return; const t = e.target.closest('button'); if(!t) return; const d = t.dataset, A = S.au || {};
  const done = async (r, msg) => { if(r && r.error) return toast(errText(r.error)); if(msg) toast(msg); await loadAudit(); render(); };
  if(d.autab){ A.tab = d.autab; render(); await loadAudit(); render(); }
  else if(d.auflt){ A.flt = d.auflt; render(); }
  else if(t.id==='au-sheet-new'){ const name = $('#au-sheet-name').value.trim(); const r = await sb.rpc('audit_sheet_open', { p_audit:S.audit.id, p_name:name });
    if(r.error) return toast(errText(r.error)); A.sheet = r.data; A.tab = 'sheet'; try{ localStorage.setItem('au_sheet_'+S.audit.id, r.data); }catch(_){} await done(null); $('#dq') && $('#dq').focus(); }
  else if(d.asdel){ await done(await sb.rpc('audit_sheet_count', { p_sheet:A.sheet, p_product:d.asdel, p_delta:0, p_set:0 })); }
  else if(d.arec){ await done(await sb.rpc('audit_final', { p_audit:S.audit.id, p_product:d.arec, p_recount: d.on!=='1' })); }
  else if(d.aclr){ await done(await sb.rpc('audit_final', { p_audit:S.audit.id, p_product:d.aclr, p_clear:true })); }
});
document.addEventListener('change', async e => {
  if(S.view!=='wh' || S.wmode!=='audit' || !S.audit) return; const t = e.target, d = t.dataset, A = S.au || {};
  if(t.id==='au-sheet'){ A.sheet = t.value || null; try{ if(A.sheet) localStorage.setItem('au_sheet_'+S.audit.id, A.sheet); }catch(_){} await loadAudit(); render(); }
  else if(t.id==='au-unc'){ A.unc = t.checked; await loadAudit(); render(); }
  else if(d.asq){ const r = await sb.rpc('audit_sheet_count', { p_sheet:A.sheet, p_product:d.asq, p_delta:0, p_set:Math.max(0,+t.value||0) }); if(r.error) toast(errText(r.error)); await loadAudit(); render(); }
  else if(d.afin){ const r = await sb.rpc('audit_final', t.value==='' ? { p_audit:S.audit.id, p_product:d.afin, p_clear:true } : { p_audit:S.audit.id, p_product:d.afin, p_manual:Math.max(0,+t.value||0) }); if(r.error) toast(errText(r.error)); await loadAudit(); render(); }
});
function dnewHtml(){
  const n = S.dnew, cats = S.dnewCats || [];
  return `<div class="cust stack" style="gap:6px"><b>Новый товар в базу</b><span class="meta">Например, изделие из нашей студии. После сохранения товар сразу встанет в эту приёмку.</span>
    <input id="dn-name" value="${esc(n.name)}" placeholder="Название *">
    <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px">
      <select id="dn-brand">${[['','Бренд *'],['moon','MOON'],['sunshine','Sunshine'],['both','MOON и Sunshine']].map(([k,v])=>`<option value="${k}" ${n.brand===k?'selected':''}>${v}</option>`).join('')}</select>
      <select id="dn-cat"><option value="">Категория…</option>${cats.map(c=>`<option value="${c.id}" ${String(n.cat)===String(c.id)?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
      <input id="dn-color" value="${esc(n.color)}" placeholder="цвет" list="dn-colors" style="width:120px"><datalist id="dn-colors">${COLORS_RU.map(c=>`<option value="${c}">`).join('')}</datalist>
      <input id="dn-mat" value="${esc(n.mat)}" placeholder="материал" list="dn-mats" style="width:130px"><datalist id="dn-mats">${['Серебро 925','Нержавейка','Мед сплав','Пластик','мельхиор','Жемчуг','Кожа','другой'].map(x=>`<option value="${x}">`).join('')}</datalist></div>
    <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px">
      <label class="meta">Розничная, ₸ <input id="dn-price" type="number" min="0" inputmode="numeric" value="${esc(n.price)}" placeholder="можно позже" style="width:110px"></label>
      <label class="meta">Себестоимость, ₸ <input id="dn-cost" type="number" min="0" inputmode="numeric" value="${esc(n.cost)}" style="width:100px"></label>
      <label class="meta">Штрихкод <input id="dn-bc" value="${esc(n.bc)}" placeholder="пусто — создать" style="width:140px"></label></div>
    <div class="row" style="justify-content:flex-start"><button class="btn small" id="dn-cancel">Отмена</button><button class="btn small primary" id="dn-save">Создать и добавить в приёмку</button></div></div>`;
}
document.addEventListener('click', async e => {
  if(S.view!=='wh') return; const t = e.target.closest('button'); if(!t) return;
  if(t.id==='dn-open'){ const q = (S.dq||'').trim(); S.dnew = { name: /^\d{6,}$/.test(q)?'':q, bc: /^\d{6,}$/.test(q)?q:'', brand:'', cat:'', color:'', mat:'', price:'', cost:'' }; render();
    if(!S.dnewCats){ const { data } = await sb.from('categories').select('id,name').eq('hidden',false).order('name'); S.dnewCats = data||[]; render(); } $('#dn-name') && $('#dn-name').focus(); }
  else if(t.id==='dn-cancel'){ S.dnew = null; render(); }
  else if(t.id==='dn-save'){ const n = S.dnew; for(const [k,id] of [['name','dn-name'],['brand','dn-brand'],['cat','dn-cat'],['color','dn-color'],['mat','dn-mat'],['price','dn-price'],['cost','dn-cost'],['bc','dn-bc']]) n[k] = $('#'+id).value.trim();
    if(!n.name) return toast('Укажите название'); if(!n.brand) return toast('Отметьте бренд: MOON, Sunshine или оба'); t.disabled = true;
    const { data, error } = await sb.rpc('product_save', { p:{ name:n.name, price:+n.price||0, brand:n.brand, category_id:n.cat||null, color:n.color||null, material:n.mat||null, barcode:n.bc||null, cost:n.cost||null } });
    if(error){ t.disabled = false; return toast(errText(error)); }
    S.catalog.push([data.id, data.barcode, '', n.name, +n.price||0, '', n.cat?+n.cat:null]);
    S.dnew = null; docAdd({ id:data.id, name:n.name, barcode:data.barcode, price:+n.price||0 });
    const it = S.doc.items.find(i=>i.pid===data.id); if(it && n.cost) it.cost = +n.cost;
    toast('Товар создан, штрихкод '+data.barcode); render(); }
});
function docAdd(p){
  if(S.wmode==='audit') return auditAdd(p);
  const d = S.doc, it = d.items.find(i=>i.pid===p.id);
  if(it) it.qty++; else d.items.push({ pid:p.id, name:p.name, barcode:p.barcode, price:p.price, photo_url:p.photo_url, brand:p.brand, qty:1, cost:null });
  S.dq=''; S.dfound=[]; render(); $('#dq') && $('#dq').focus();
}
/* ревизия сканером: каждый скан сразу +1, звук и вибрация; очередь, чтобы быстрые сканы не терялись */
const AU_Q = []; let auBusy = false, auReload = null;
const auScanMode = () => { try{ return localStorage.getItem('au_scanmode')==='1'; }catch(_){ return false; } };
function auBeep(ok){ try{ const c = auBeep.c || (auBeep.c = new (window.AudioContext||window.webkitAudioContext)()); const o = c.createOscillator(), g = c.createGain();
  o.frequency.value = ok ? 1400 : 300; g.gain.value = 0.15; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + (ok ? 0.08 : 0.35)); }catch(_){}
  try{ navigator.vibrate && navigator.vibrate(ok ? 40 : [120,60,120]); }catch(_){} }
function auLastHtml(){ const L = (S.au||{}).last; if(!L) return ''; return `<div class="card" style="margin:6px 0;padding:12px 14px;border-left:6px solid ${L.ok?'var(--ok,#2a8a4a)':'var(--bad)'};font-size:17px">
  ${L.ok?`✓ <b>${esc(L.name)}</b> +1 <span class="meta">· в листе ${L.n} шт.</span>`:`✕ Штрихкод <b class="num">${esc(L.bc)}</b> не найден в базе — отложите товар отдельно`}</div>`; }
function auScan(inp){
  const v = (inp.value||'').trim(); if(!/^\d{6,14}$/.test(v)) return false;
  const A = S.au || {}; if(!A.sheet){ toast('Сначала выберите или создайте свой лист'); return true; }
  inp.value = ''; S.dq = ''; S.dfound = [];
  const a = S.catalog.find(x => x[1]===v) || (S.alias && S.alias[v] && S.catalog.find(x => x[0]===S.alias[v]));
  if(!a){ A.last = { ok:false, bc:v }; auBeep(false); } else {
    const it = (A.items||[]).find(i => i.product_id===a[0]); if(it) it.qty++; else (A.items ||= []).unshift({ product_id:a[0], name:a[3], barcode:a[1], qty:1 });
    A.last = { ok:true, name:a[3], n: it ? it.qty : 1 }; auBeep(true); AU_Q.push({ sheet:A.sheet, pid:a[0] }); auFlush(); }
  const el = $('#au-last'); if(el) el.innerHTML = auLastHtml();
  return true;
}
async function auFlush(){ if(auBusy) return; auBusy = true;
  while(AU_Q.length){ const q = AU_Q[0]; const { error } = await sb.rpc('audit_sheet_count', { p_sheet:q.sheet, p_product:q.pid, p_delta:1, p_set:null });
    if(error){ toast('Скан не сохранён: '+errText(error)+' — повторим'); await new Promise(r=>setTimeout(r,3000)); continue; } AU_Q.shift(); }
  auBusy = false; clearTimeout(auReload);
  auReload = setTimeout(async () => { const ae = document.activeElement; if(AU_Q.length || (ae && ae.id==='dq' && ae.value)) return; await loadAudit(); if(S.view==='wh' && S.wmode==='audit'){ render(); $('#dq') && $('#dq').focus(); } }, 1500); }
document.addEventListener('change', e => { if(e.target.id==='au-scanmode'){ try{ localStorage.setItem('au_scanmode', e.target.checked?'1':'0'); }catch(_){} render(); $('#dq') && $('#dq').focus(); } });
async function auditAdd(p){
  const A = S.au || {}; if(!A.sheet){ S.dq=''; S.dfound=[]; render(); return toast('Сначала выберите или создайте свой лист'); }
  const { error } = await sb.rpc('audit_sheet_count', { p_sheet:A.sheet, p_product:p.id, p_delta:1, p_set:null });
  if(error) return toast(errText(error));
  S.dq=''; S.dfound=[]; await loadAudit(); render(); $('#dq') && $('#dq').focus();
}
async function postDoc(){
  const d = S.doc, m = d.mode; let res;
  if(m==='receipt' || m==='capitalize')
    res = await sb.rpc('post_receipt', { p:{ kind:m, store_id:d.store, supplier:d.supplier, note:d.note, items:d.items.map(i=>({ product_id:i.pid, qty:i.qty, unit_cost:i.cost })) } });
  else if(m==='writeoff'){
    if(!d.reason.trim()) return toast('Укажите причину списания');
    res = await sb.rpc('request_writeoff', { p_store:+d.store, p_reason:d.reason, p_items:d.items.map(i=>({ product_id:i.pid, qty:i.qty })) });
    if(res.error) return toast('Не отправлено: '+errText(res.error));
    toast('Запрос на списание отправлен директору'); S.doc = newDoc(m); await loadWhSide(); render(); return;
  } else if(m==='transfer')
    res = await sb.rpc('create_transfer', { p:{ from_store_id:d.store, to_store_id:d.to, items:d.items.map(i=>({ product_id:i.pid, qty:i.qty })) } });
  if(res.error) return toast('Не проведено: '+errText(res.error));
  const labels = (m==='receipt'||m==='capitalize') ? d.items.map(i=>({ n:i.name, b:i.barcode, p:i.price, q:i.qty })) : null;
  const inter = m==='transfer' && (S.allStores.find(x=>x.id===+d.store)||{}).city !== (S.allStores.find(x=>x.id===+d.to)||{}).city;
  toast(inter ? 'Перемещение между городами создано — ждёт подтверждения менеджера города-получателя' : WH[m].t+' проведено'); S.doc = newDoc(m); await loadWhSide(); render();
  if(labels) modal(`<h2>${WH[m].t} проведена</h2><p>Напечатать этикетки? Будет ${labels.reduce((a,l)=>a+l.q,0)} шт. — по одной на каждую единицу.</p>
    <div class="row"><button class="btn" data-close>Не сейчас</button><button class="btn primary" data-labels='${esc(JSON.stringify(labels))}'>Печать этикеток</button></div>`);
}
function printLabels(list){
  const box = document.getElementById('labels') || Object.assign(document.body.appendChild(document.createElement('div')), { id:'labels' });
  box.innerHTML = '';
  list.forEach(l => { for(let k=0;k<l.q;k++){
    const el = document.createElement('div'); el.className='label47';
    el.innerHTML = `<div class="ln">${esc(l.n)}</div><svg></svg><div class="lp">${fmt(l.p)}</div>`;
    box.appendChild(el);
    try{ JsBarcode(el.querySelector('svg'), l.b, { format:/^\d{13}$/.test(l.b)?'EAN13':'CODE128', height:28, width:1.4, fontSize:10, margin:0, displayValue:true }); }catch(e){ JsBarcode(el.querySelector('svg'), l.b, { format:'CODE128', height:28, width:1.2, fontSize:10, margin:0 }); }
  }});
  document.body.classList.add('print-labels'); closeModal();
  setTimeout(()=>{ window.print(); document.body.classList.remove('print-labels'); }, 300);
}

/* ---------- сертификаты ---------- */
async function loadCerts(){
  const f = S.cf || (S.cf = { st:'active', q:'', store:'' });
  let q = sb.from('certificate_report').select('*').order('sold_at',{ascending:false, nullsFirst:false}).limit(300);
  const today = new Date().toISOString();
  if(f.st==='active') q = q.eq('status','active');
  else if(f.st==='expired') q = q.eq('status','expired');
  else if(f.st==='used') q = q.eq('status','used');
  else if(f.st==='review') q = q.eq('needs_review', true);
  if(f.q.trim()) q = q.or(`code.ilike.%${f.q.trim().replace(/[,()]/g,'')}%,buyer_phone.ilike.%${f.q.trim().replace(/[,()]/g,'')}%,recipient_name.ilike.%${f.q.trim().replace(/[,()]/g,'')}%`);
  if(f.store) q = q.eq('sold_store', (S.allStores.find(x=>x.id===+f.store)||{}).address);
  const { data, error } = await q;
  if(error) toast(errText(error)); S.certs = data || [];
}
function renderCerts(){
  const ST = { active:'активен', used:'использован', expired:'истёк', cancelled:'отменён' };
  $('#main').innerHTML = `<div class="grid2"><div>
    <h2>Сертификаты</h2>
    <div class="filters"><input id="cc" style="flex:1" placeholder="Проверить номер сертификата"><button class="btn" id="cc-go">Проверить</button></div>
    <div class="filters">${[['active','Действующие'],['expired','Истёкшие'],['used','Использованные'],['review','⚠ Сомнительные'],['all','Все']].map(([k,v])=>`<button class="btn small ${S.cf.st===k?'primary':''}" data-cfst="${k}">${v}</button>`).join('')}
      <select id="cf-store"><option value="">Все магазины</option>${S.allStores.map(st=>`<option value="${st.id}" ${String(S.cf.store)===String(st.id)?'selected':''}>${esc(stShort(st))}</option>`).join('')}</select>
      <input id="cf-q" placeholder="Номер, телефон, имя" value="${esc(S.cf.q)}" style="flex:1;min-width:140px"></div>
    <p class="meta">Показано: ${S.certs.length}${S.certs.length===300?' (первые 300 — уточните поиск)':''}. Старые сертификаты перенесены из Google-таблицы; срок действия — 6 месяцев от даты покупки.</p>
    ${S.certs.length?`<div class="scroll"><table><thead><tr><th>Номер</th><th>Номинал / остаток</th><th>Статус</th><th>Продан</th><th>Кто купил → кому</th><th>Где использован</th></tr></thead><tbody>
    ${S.certs.map(c=>`<tr style="${c.needs_review?'background:#fff6e5':''}"><td><b>${esc(c.code)}</b><br><span class="meta">${c.kind==='electronic'?'электронный':'физический'}</span>
        ${c.needs_review?`<br><span class="chip warn" title="${esc(c.source||'')}">⚠ ${esc(c.review_note||'проверить')}</span>`:''}${c.note?`<br><span class="meta">${esc(c.note)}</span>`:''}</td>
      <td class="num">${fmt(c.nominal)}<br><span class="meta">осталось ${fmt(c.balance)}</span></td>
      <td><span class="chip ${c.status==='active'?'ok':c.status==='used'?'':'zero'}">${ST[c.status]||c.status}</span><br><span class="meta">${c.expires_at?'до '+new Date(c.expires_at).toLocaleDateString('ru-RU'):'срок не известен'}</span></td>
      <td>${esc(c.sold_city)}, ${esc(c.sold_store)}<br><span class="meta">${c.sold_at?new Date(c.sold_at).toLocaleDateString('ru-RU'):'дата не указана'}${c.sold_by_name?' · '+esc(c.sold_by_name):''}</span></td>
      <td>${esc(c.buyer_name||'')} ${esc(c.buyer_phone||'')}<br>→ ${esc(c.recipient_name||'')} ${esc(c.recipient_phone||'')}</td>
      <td>${esc(c.used_in||'—')}${c.last_used_at?`<br><span class="meta">${new Date(c.last_used_at).toLocaleDateString('ru-RU')}</span>`:''}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Сертификатов пока нет</div>'}
  </div>
  <div class="card stack"><h2 style="margin:0">Продать сертификат</h2><p class="meta" style="margin:0">Сертификаты продаются в кассе: вкладка «Продажа» → кнопка «🎁 Продать сертификат». Так продажа попадает в смену и выручку магазина.</p>
  </div></div>`;
}
function certSellHtml(){
  return `<div class="row"><h3 style="margin:0">🎁 Продать сертификат</h3><button class="btn small" data-close>✕</button></div>
  <div class="stack" style="gap:10px;margin-top:10px">
    <span class="meta">${esc(storeName(S.store))}</span>
    <div><span class="label">Вид сертификата</span><div class="seg" id="ck-kind" style="margin-top:4px"><button data-ck="physical" aria-pressed="true">Физический</button><button data-ck="electronic" aria-pressed="false">Электронный</button></div></div>
    <label class="stack" style="gap:2px"><span class="label">Номер сертификата *</span><input id="c-code" placeholder="Номер с карточки" autocomplete="off"></label>
    <label class="stack" style="gap:2px"><span class="label">Номинал, ₸ *</span><input id="c-amount" type="number" min="1" inputmode="numeric" placeholder="например, 10000"></label>
    <div><span class="label">Оплата</span><div class="seg" id="c-pay" style="margin-top:4px;flex-wrap:wrap">${['cash','card','kaspi_qr','transfer'].map((k,i)=>`<button data-cpay="${k}" aria-pressed="${i===0}">${PAY[k]}</button>`).join('')}</div></div>
    <button class="btn primary" id="c-sell">Продать сертификат</button>
    <span class="meta">Срок действия — 6 месяцев. Бонусы за покупку сертификата не начисляются — они начислятся, когда им оплатят товар.</span></div>`;
}
async function sellCert(btn){
  const code = $('#c-code').value.trim(), amount = +$('#c-amount').value;
  if(!code) return toast('Укажите номер сертификата'); if(!(amount>0)) return toast('Укажите номинал');
  const kind = document.querySelector('#ck-kind [aria-pressed="true"]').dataset.ck, method = document.querySelector('#c-pay [aria-pressed="true"]').dataset.cpay;
  if(btn) btn.disabled = true;
  const { error } = await sb.rpc('sell_certificate', { p:{ client_uuid:uuid(), store_id:S.store, code, kind, amount, payments:[{ method, amount }] } });
  if(btn) btn.disabled = false;
  if(error) return toast('Не продан: '+errText(error));
  closeModal(); toast(`Сертификат №${code} на ${fmt(amount)} продан`); if(S.view==='certs'){ await loadCerts(); render(); }
}
async function checkCert(code){
  const { data, error } = await sb.rpc('certificate_check', { p_code: code });
  if(error) return toast(errText(error)); if(!data) return toast('Сертификат не найден');
  const ST = { active:'активен', used:'использован', expired:'истёк', cancelled:'отменён' };
  modal(`<h2>Сертификат ${esc(data.code)}</h2>
    <div>Номинал ${fmt(data.nominal)} · <b>осталось ${fmt(data.balance)}</b> · ${ST[data.status]||data.status}</div>
    <div class="meta">Продан ${new Date(data.sold_at).toLocaleDateString('ru-RU')} в ${esc(data.sold_store)} · действует до ${new Date(data.expires_at).toLocaleDateString('ru-RU')}</div>
    <div class="meta">Купил: ${esc(data.buyer_name||'')} ${esc(data.buyer_phone||'')} → кому: ${esc(data.recipient_name||'')} ${esc(data.recipient_phone||'')}</div>
    <div class="scroll"><table><tbody>${(data.moves||[]).map(m=>`<tr><td class="num">${new Date(m.at).toLocaleDateString('ru-RU')}</td><td>${{sold:'продажа',redeem:'оплата',refund:'возврат на сертификат'}[m.kind]||m.kind}</td><td class="num">${fmt(m.amount)}</td><td>${esc(m.store)}</td></tr>`).join('')}</tbody></table></div>
    <button class="btn" data-close>Закрыть</button>`);
}

/* ---------- аналитика (владелец и менеджер) ---------- */
function periodRange(){
  const now = new Date(), d0 = new Date(now); d0.setHours(0,0,0,0);
  if(S.period==='custom' && S.from) return [new Date(S.from+'T00:00:00'), S.to ? new Date(S.to+'T23:59:59') : now];
  const days = { today:0, '7':6, '30':29, '90':89, '365':364 }[S.period] ?? 29;
  const from = new Date(d0); from.setDate(from.getDate()-days); return [from, now];
}
async function loadSupAn(){ PO.sups = null; render(); const [a, b] = await Promise.all([sb.rpc('suppliers_list'), sb.rpc('supplier_profit')]); if(a.error) toast(errText(a.error)); PO.sups = a.data||[]; PO.sprof = b.error ? {} : (b.data||{}); }
function renderSupAn(){ $('#main').innerHTML = `${anModeHtml()}${supHtml()}`; }
async function loadAnalytics(){ return S.anMode==='sup' ? loadSupAn() : S.anMode==='stock' ? loadStockAn() : S.anMode==='inv' ? loadInvAn() : loadSalesAn(); }
async function loadSalesAn(){
  const [from, to] = periodRange(), ids = selStores();
  const len = to - from, pFrom = new Date(from - len - 1000), pTo = new Date(from - 1000);
  const [cur, prev] = await Promise.all([
    sb.rpc('sales_analytics', { p_stores: ids, p_from: from.toISOString(), p_to: to.toISOString() }),
    sb.rpc('sales_analytics', { p_stores: ids, p_from: pFrom.toISOString(), p_to: pTo.toISOString() })
  ]);
  if(cur.error){ toast(errText(cur.error)); S.an = null; return; }
  S.trend = null; loadTrends(from, to, pFrom, pTo);
  S.an = normAn(cur.data);
  S.anPrev = prev.error ? null : normAn(prev.data);
  S.anPrevRange = [pFrom, pTo];
}
async function loadTrends(from, to, pFrom, pTo){
  if(from){ S.trRange = [from, to, pFrom, pTo]; } else [from, to, pFrom, pTo] = S.trRange || [];
  if(!from) return;
  const { data, error } = await sb.rpc('sales_trends', { p_stores: selStores(), p_from: from.toISOString(), p_to: to.toISOString(), p_pfrom: pFrom.toISOString(), p_pto: pTo.toISOString(), p_group: S.trG||'category' });
  S.trend = error ? [] : (data||[]); if(error) toast(errText(error));
  if(S.view==='analytics' && S.anMode!=='stock') render();
}
const TR_GROUPS = [['category','Категории'],['material','Материалы'],['color','Цвета'],['price','Цены'],['store','Магазины'],['supplier','Поставщики']];
function trendsHtml(){
  const T = S.trend, g = S.trG||'category';
  const pct = r => r.prev ? Math.round((r.cur - r.prev) / Math.abs(r.prev) * 100) : null;
  const rows = (T||[]).filter(r => r.cur || r.prev);
  const tot = rows.reduce((a,r)=>a+r.cur,0) || 1, totP = rows.reduce((a,r)=>a+r.prev,0);
  const sig = rows.filter(r => Math.max(r.cur, r.prev) >= Math.max(tot*0.02, 1)); // заметные группы (≥2% выручки)
  const up = sig.filter(r=>r.cur>r.prev).sort((a,b)=>(b.cur-b.prev)-(a.cur-a.prev)).slice(0,3);
  const down = sig.filter(r=>r.cur<r.prev).sort((a,b)=>(a.cur-a.prev)-(b.cur-b.prev)).slice(0,3);
  const share = (v,t) => t ? Math.round(v/t*1000)/10 : 0;
  const line = (r, sign) => `<li><b>${esc(r.g)}</b>: ${sign>0?'+':'−'}${fmt(Math.abs(r.cur-r.prev))}${pct(r)!==null?` (${pct(r)>0?'+':''}${pct(r)}%)`:' (новое)'}, доля ${share(r.prev,totP)}% → ${share(r.cur,tot)}%</li>`;
  return `<h2 style="margin-top:18px">Тренды</h2>
    <div class="filters">${TR_GROUPS.map(([k,t])=>`<button class="btn small ${g===k?'primary':''}" data-trg="${k}">${t}</button>`).join('')}</div>
    ${!T?'<div class="empty">Считаем тренды…</div>':!rows.length?'<div class="empty">Нет продаж с товарами за период</div>':`
    <div class="grid2" style="gap:12px;margin-bottom:10px">
      <div class="card"><div class="label" style="color:var(--ok)">▲ Растут сильнее всего</div>${up.length?`<ul style="margin:6px 0 0;padding-left:18px">${up.map(r=>line(r,1)).join('')}</ul>`:'<div class="meta">Нет заметного роста</div>'}</div>
      <div class="card"><div class="label" style="color:var(--bad)">▼ Падают сильнее всего</div>${down.length?`<ul style="margin:6px 0 0;padding-left:18px">${down.map(r=>line(r,-1)).join('')}</ul>`:'<div class="meta">Нет заметного падения</div>'}</div>
    </div>
    <div class="scroll"><table><thead><tr><th>${TR_GROUPS.find(x=>x[0]===g)[1]}</th><th>Сейчас</th><th>Было</th><th>Изменение</th><th>Штук сейчас / было</th><th>Доля</th></tr></thead><tbody>
      ${rows.map(r=>{ const p = pct(r); return `<tr><td>${esc(r.g)}</td><td class="num">${fmt(r.cur)}</td><td class="num meta">${fmt(r.prev)}</td>
        <td class="num" style="font-weight:600;color:${p===null?'var(--muted)':p>0?'var(--ok)':p<0?'var(--bad)':'var(--muted)'}">${p===null?'новое':(p>0?'▲ +':p<0?'▼ ':'')+p+'%'}</td>
        <td class="num">${r.cur_q} / <span class="meta">${r.prev_q}</span></td><td class="num">${share(r.cur,tot)}%</td></tr>`; }).join('')}
    </tbody></table></div>
    <p class="meta">Сравнение с предыдущим периодом такой же длины по выбранным магазинам. «Растут/падают» — группы, у которых больше 2% выручки.</p>`}`;
}
function normAn(data){
  const A = { ...data, clients: { size: +data.clients }, byProd: Object.fromEntries((data.byProd||[]).map((p,i)=>[i,p])) };
  for(const v of Object.values(A.byStore)) for(const k of ['revenue','checks','returns']) v[k] = +v[k];
  for(const k of Object.keys(A.byPay)) A.byPay[k] = +A.byPay[k];
  for(const k of Object.keys(A.byDay)) A.byDay[k] = +A.byDay[k];
  for(const k of ['revenue','checks','returns','returnsSum','discounts','certSold','items','bonusEarned','bonusSpent']) A[k] = +(A[k]||0);
  return A;
}
/* изменение к предыдущему периоду: dir 1 — рост хорошо, -1 — рост плохо, 0 — нейтрально */
function deltaHtml(cur, prev, dir, prevText){
  if(!prev) return `<span class="meta" title="В предыдущем периоде данных нет" style="font-size:12px;white-space:nowrap">нет сравнения</span>`;
  const r = Math.round((cur - prev) / Math.abs(prev) * 100);
  const col = r===0 || dir===0 ? 'var(--muted)' : ((r>0) === (dir>0) ? 'var(--ok)' : 'var(--bad)');
  return `<span title="Предыдущий период: ${esc(prevText)}" style="font-size:13px;font-weight:600;color:${col};white-space:nowrap">${r>0?'▲ +':r<0?'▼ ':''}${r}%</span>`;
}
function renderAnalytics(){ return S.anMode==='sup' ? renderSupAn() : S.anMode==='stock' ? renderStockAn() : S.anMode==='inv' ? renderInvAn() : renderSalesAn(); }
const anModeHtml = (extra) => `<div class="row an-top" style="flex-wrap:wrap;gap:8px;align-items:center;justify-content:flex-start;margin-bottom:10px">${multiStore()?storeFilterHtml():''}<div class="seg" style="display:inline-flex"><button data-anmode="sales" aria-pressed="${S.anMode==='sales'}">Продажи</button><button data-anmode="stock" aria-pressed="${S.anMode==='stock'}">Остатки</button>${tabHas('flow')?'':`<button data-anmode="inv" aria-pressed="${S.anMode==='inv'}">Управление</button>`}${['owner','manager','purchaser'].includes(S.me.role)?`<button data-anmode="sup" aria-pressed="${S.anMode==='sup'}">Поставщики</button>`:''}</div>${extra||''}</div>${S.anMode==='inv'&&tabHas('flow')?'<div><button class="btn small" data-goview="flow" style="margin-bottom:10px">← Оборот</button> <b>Запасы подробно</b></div>':''}`;
/* праздники и выходные Казахстана (2026 — по производственному календарю с изменениями от 29.06.2026) */
const KZ_EXACT = {
  2026: { '01-01':'Новый год','01-02':'Новый год','01-07':'Православное Рождество','03-08':'Международный женский день','03-09':'Выходной за 8 Марта',
    '03-15':'День Конституции','03-21':'Наурыз мейрамы','03-22':'Наурыз мейрамы','03-23':'Наурыз мейрамы','03-24':'Выходной за Наурыз','03-25':'Выходной за Наурыз',
    '05-01':'День единства народа Казахстана','05-07':'День защитника Отечества','05-09':'День Победы','05-11':'Выходной за 9 Мая','05-27':'Курбан айт',
    '07-06':'День столицы','10-25':'День Республики','10-26':'Выходной за День Республики','12-16':'День Независимости' } };
const KZ_KURBAN = { 2024:'06-16', 2025:'06-06', 2027:'05-16', 2028:'05-05' };
const KZ_NOTABLE = { '02-14':'День влюблённых','09-01':'1 сентября — День знаний','12-31':'Канун Нового года' };
const kzCache = {};
function kzYear(y){
  if(kzCache[y]) return kzCache[y];
  if(KZ_EXACT[y]) return kzCache[y] = KZ_EXACT[y];
  // другие годы: основные праздники + перенос с выходного на ближайший будний (кроме Рождества и Курбан айта)
  const base = { '01-01':'Новый год','01-02':'Новый год','03-08':'Международный женский день','03-21':'Наурыз мейрамы','03-22':'Наурыз мейрамы','03-23':'Наурыз мейрамы',
    '05-01':'День единства народа Казахстана','05-07':'День защитника Отечества','05-09':'День Победы','07-06':'День столицы','10-25':'День Республики','12-16':'День Независимости' };
  base[y < 2026 ? '08-30' : '03-15'] = 'День Конституции';
  const m = { ...base, '01-07':'Православное Рождество' }; if(KZ_KURBAN[y]) m[KZ_KURBAN[y]] = 'Курбан айт';
  const key = d => String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  for(const k of Object.keys(base).sort()){
    const d = new Date(y, +k.slice(0,2)-1, +k.slice(3)); if(d.getDay()!==0 && d.getDay()!==6) continue;
    const n = new Date(d); do { n.setDate(n.getDate()+1); } while(n.getDay()===0 || n.getDay()===6 || m[key(n)]);
    m[key(n)] = 'Выходной за: ' + base[k];
  }
  return kzCache[y] = m;
}
function kzDay(iso){ // 'YYYY-MM-DD' → { kind: 'holiday'|'weekend'|'notable'|'', name }
  const y = +iso.slice(0,4), md = iso.slice(5,10), dow = new Date(iso+'T00:00:00').getDay();
  const h = kzYear(y)[md]; if(h) return { kind:'holiday', name:h };
  if(KZ_NOTABLE[md]) return { kind: dow===0||dow===6 ? 'weekend' : 'notable', name:KZ_NOTABLE[md] };
  return { kind: dow===0||dow===6 ? 'weekend' : '', name:'' };
}
/* график выручки: группировка по дням / неделям / месяцам, подписи дат */
const MON = ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'];
const shortNum = v => v>=1e6 ? (v/1e6).toFixed(v>=1e7?0:1).replace('.',',')+' млн' : v>=1e3 ? Math.round(v/1e3)+' тыс' : String(Math.round(v));
function revenueChart(days){
  const span = days.length;
  const mode = span <= 62 ? 'day' : span <= 190 ? 'week' : 'month';
  const b = new Map();
  for(const [d,v] of days){
    const dt = new Date(d+'T00:00:00'); let k, lab, tip;
    if(mode==='day'){ k=d; lab=dt.getDate()+' '+MON[dt.getMonth()]; tip=dt.toLocaleDateString('ru-RU',{day:'numeric',month:'long',weekday:'short'}); }
    else if(mode==='week'){ const m=new Date(dt); m.setDate(dt.getDate()-((dt.getDay()+6)%7)); const e=new Date(m); e.setDate(m.getDate()+6);
      k=m.toISOString().slice(0,10); lab=m.getDate()+' '+MON[m.getMonth()]; tip=`${m.getDate()} ${MON[m.getMonth()]} – ${e.getDate()} ${MON[e.getMonth()]}`; }
    else { k=d.slice(0,7); lab=MON[dt.getMonth()]+(dt.getMonth()===0?' '+String(dt.getFullYear()).slice(2):''); tip=dt.toLocaleDateString('ru-RU',{month:'long',year:'numeric'}); }
    const o = b.get(k) || { lab, tip, v:0, n:0, kind:'', names:[] }; o.v += v; o.n++;
    const kd = kzDay(d); if(mode==='day') o.kind = kd.kind; if(kd.name && kd.kind!=='' ) { const nm = (mode==='day'?'':dt.getDate()+' '+MON[dt.getMonth()]+' — ')+kd.name; if(!o.names.includes(nm)) o.names.push(nm); }
    b.set(k,o);
  }
  const bars = [...b.values()], max = Math.max(1, ...bars.map(x=>x.v)), avg = bars.reduce((a,x)=>a+x.v,0)/bars.length;
  const every = Math.max(1, Math.ceil(bars.length/12));
  const title = {day:'Выручка по дням', week:'Выручка по неделям', month:'Выручка по месяцам'}[mode];
  return `<h2 style="margin-top:16px">${title}</h2>
  <div class="card" style="padding:12px 12px 6px">
    <div style="display:flex;gap:8px">
      <div class="meta" style="display:flex;flex-direction:column;justify-content:space-between;height:150px;text-align:right;min-width:52px;font-size:11px"><span>${shortNum(max)}</span><span>${shortNum(max/2)}</span><span>0</span></div>
      <div style="flex:1;min-width:0">
        <div style="position:relative;display:flex;align-items:flex-end;gap:${bars.length>40?2:4}px;height:150px;border-bottom:1px solid var(--line,#ddd)">
          <div title="Среднее: ${fmt(avg)}" style="position:absolute;left:0;right:0;bottom:${Math.round(avg/max*150)}px;border-top:1px dashed currentColor;opacity:.25"></div>
          ${bars.map((x,i)=>`<div class="rcol ${i<bars.length/3?'l':i>=bars.length*2/3?'r':''}"><div class="rbar ${x.kind?'k-'+x.kind:''}" style="height:${Math.max(2,Math.round(x.v/max*150))}px"><span class="rtip">${esc(x.tip)}${x.names.length?`<i>${x.names.map(esc).join('<br>')}</i>`:''}<b>${fmt(x.v)}</b></span></div></div>`).join('')}
        </div>
        <div style="display:flex;gap:${bars.length>40?2:4}px;margin-top:4px">
          ${bars.map((x,i)=>`<div class="meta" style="flex:1 1 0;min-width:0;font-size:10px;text-align:center;white-space:nowrap;overflow:visible">${i%every===0?esc(x.lab):''}</div>`).join('')}
        </div>
      </div>
    </div>
    ${mode==='day'?`<div class="rleg meta"><span><i class="k-"></i>будни</span><span><i class="k-weekend"></i>суббота и воскресенье</span><span><i class="k-holiday"></i>праздник / выходной по календарю РК</span><span><i class="k-notable"></i>особый день (14 февраля, 1 сентября, 31 декабря)</span></div>`:''}
    <div class="meta" style="font-size:11px;margin-top:6px">Пунктир — среднее: ${fmt(avg)}${mode!=='day'?` за ${mode==='week'?'неделю':'месяц'}`:' в день'}. Наведите на столбик, чтобы увидеть сумму.</div>
  </div>`;
}
function renderSalesAn(){
  const A = S.an;
  const periods = [['today','Сегодня'],['7','7 дней'],['30','30 дней'],['90','3 месяца'],['365','Год'],['custom','Свой период']];
  const days = A ? Object.entries(A.byDay).sort() : [];
  $('#main').innerHTML = `${anModeHtml(`<select id="an-per" style="width:auto;height:30px;min-height:0;padding:2px 8px;font-size:13px" aria-label="Период">${periods.map(([k,t])=>`<option value="${k}" ${S.period===k?'selected':''}>${t}</option>`).join('')}</select>${S.period==='custom'?`<input type="date" id="an-from" value="${S.from}" style="width:auto;height:30px"><input type="date" id="an-to" value="${S.to}" style="width:auto;height:30px"><button class="btn small" id="an-go">Показать</button>`:''}`)}
    ${!A?'<div class="empty">Загружаем…</div>':`
    ${S.anPrevRange?`<div class="meta" style="font-size:12px;margin:-4px 0 8px">Сравнение с периодом ${S.anPrevRange.map(d=>d.toLocaleString('ru-RU',S.period==='today'?{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}:{day:'numeric',month:'short',year:'numeric'})).join(' — ')}</div>`:''}
    <div class="pays" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))">
      ${(() => { const P = S.anPrev, avg = x => x && x.checks ? x.revenue/x.checks : 0;
        return [['Выручка',fmt(A.revenue),A.revenue,P&&P.revenue,1,P&&fmt(P.revenue)],
          ['Чеков',A.checks,A.checks,P&&P.checks,1,P&&P.checks],
          ['Средний чек',fmt(avg(A)),avg(A),avg(P),1,P&&fmt(avg(P))],
          ['Продано штук',A.items,A.items,P&&P.items,1,P&&P.items],
          ['Возвраты',A.returns+' · '+fmt(A.returnsSum),A.returnsSum,P&&P.returnsSum,-1,P&&(P.returns+' · '+fmt(P.returnsSum))],
          ['Скидки (от розничной цены)',fmt(A.discounts)+(A.revenue?` <span class="meta" style="font-size:13px">${Math.round(A.discounts/(A.revenue+A.discounts)*100)}%</span>`:''),A.discounts,P&&P.discounts,-1,P&&fmt(P.discounts)],
          ]
        .map(([k,v,c,p,dir,pt])=>`<div class="card"><div class="label">${k}</div><div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap"><div class="total num" style="font-size:20px">${v}</div>${deltaHtml(c,p,dir,String(pt??''))}</div></div>`).join(''); })()}
    </div>
    ${days.length?revenueChart(days):''}
    <div class="grid2" style="margin-top:16px"><div>
      <h2>По магазинам</h2>${(()=>{ const E = Object.entries(A.byStore).sort((a,b)=>b[1].revenue-a[1].revenue), mx = Math.max(1, ...E.map(([,v])=>v.revenue)), tot = E.reduce((a,[,v])=>a+v.revenue,0)||1;
        return E.length ? `<div class="stack" style="gap:8px">${E.map(([id,v])=>`<div title="${esc(storeName(+id))}: выручка ${fmt(v.revenue)}, чеков ${v.checks}, средний чек ${fmt(v.checks?v.revenue/v.checks:0)}, возвратов ${v.returns}" style="cursor:help"><div class="row" style="justify-content:space-between;gap:6px"><b>${esc(storeName(+id))}</b><span class="num"><b>${shortNum(v.revenue)} ₸</b> <span class="meta">${Math.round(v.revenue/tot*100)}% · ${v.checks} чек. · ср. ${shortNum(v.checks?v.revenue/v.checks:0)}</span></span></div><div style="height:12px;border-radius:6px;background:var(--soft,rgba(127,127,127,.12));overflow:hidden;margin-top:3px"><div style="width:${Math.max(2,Math.round(v.revenue/mx*100))}%;height:100%;background:var(--accent,#6b5bd6)"></div></div></div>`).join('')}</div>` : '<p class="meta">Продаж за период нет</p>'; })()}
      <h2 style="margin-top:16px">Способы оплаты</h2>${(()=>{ const E = Object.entries(A.byPay).sort((a,b)=>b[1]-a[1]), tot = E.reduce((a,[,v])=>a+v,0)||1, C = ['#6b5bd6','#2a8','#e0a020','#d44','#38c','#999'];
        return E.length ? `<div style="display:flex;height:22px;border-radius:11px;overflow:hidden">${E.map(([k,v],i)=>`<div title="${esc(PAY[k]||k)}: ${fmt(v)} (${Math.round(v/tot*100)}%)" style="width:${v/tot*100}%;background:${C[i%C.length]}"></div>`).join('')}</div><div class="row" style="gap:10px;flex-wrap:wrap;justify-content:flex-start;margin-top:6px">${E.map(([k,v],i)=>`<span class="meta"><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${C[i%C.length]}"></span> ${esc(PAY[k]||k)} <b>${Math.round(v/tot*100)}%</b> · ${shortNum(v)}</span>`).join('')}</div>` : '<p class="meta">—</p>'; })()}
    </div><div>
      <h2>Топ-10 товаров</h2>${(()=>{ const T = Object.values(A.byProd).sort((a,b)=>b.sum-a.sum).slice(0,10), mx = Math.max(1, ...T.map(p=>p.sum));
        return T.length ? `<div class="stack" style="gap:6px">${T.map((p,i)=>`<div title="${esc(p.name)}: ${p.qty} шт. на ${fmt(p.sum)}"><div class="row" style="justify-content:space-between;gap:6px"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>${i+1}.</b> ${esc(p.name)}</span><span class="num meta" style="white-space:nowrap">${p.qty} шт. · <b>${shortNum(p.sum)}</b></span></div><div style="height:8px;border-radius:4px;background:var(--soft,rgba(127,127,127,.12));overflow:hidden;margin-top:2px"><div style="width:${Math.max(2,Math.round(p.sum/mx*100))}%;height:100%;background:#e0a020"></div></div></div>`).join('')}</div>` : '<p class="meta">—</p>'; })()}
    </div></div>
    <p class="meta">Тренды по категориям — в «Закуп → ✨ Тренды». Считается по всем чекам: новой кассы и истории из Wipon с 1 января 2026.</p>`}`;
}

/* ---------- смены ---------- */
async function loadPosShift(){
  if(!navigator.onLine || !S.store) return;
  const { data, error } = await sb.rpc('shift_current', { p_store:S.store });
  if(!error){ (S.posShift ||= {})[S.store] = !!data; }
}
async function loadShifts(){
  if(!navigator.onLine) return;
  const days = S.shDays || 7, to = new Date(), from = new Date(); from.setHours(0,0,0,0); from.setDate(from.getDate()-(days-1));
  const [cur, list] = await Promise.all([
    sb.rpc('shift_current', { p_store: S.store }),
    sb.rpc('shifts_list', { p_stores: isBoss() ? selStores() : [S.store], p_from: from.toISOString(), p_to: to.toISOString() })
  ]);
  if(cur.error) toast(errText(cur.error));
  S.shift = cur.data || null; S.shifts = list.data || []; S.shLoaded = true; (S.posShift ||= {})[S.store] = !!S.shift;
  if(!S.shift){ const { data } = await sb.rpc('shift_prev_closing', { p_store:S.store }); S.prevClosing = data; }
}
const tm = d => d ? new Date(d).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : '—';
function diffHtml(v){ v=+v||0; const c = Math.abs(v)<1 ? 'var(--ok)' : 'var(--bad)'; return `<b style="color:${c}">${v>0?'+':''}${fmt(v)}</b>${Math.abs(v)<1?'':v>0?' <span class="meta">излишек</span>':' <span class="meta">недостача</span>'}`; }
function shiftReportHtml(r, opening, closing){
  const row = (k,v) => `<tr><td>${k}</td><td class="num">${v}</td></tr>`;
  const avg = r.checks ? r.revenue/r.checks : 0;
  return `<div class="grid2"><div><table><tbody>
    ${row('Выручка', '<b>'+fmt(r.revenue)+'</b>')}${row('Чеков', r.checks)}${row('Средний чек', fmt(avg))}${row('Продано штук', r.items)}
    ${row('Возвраты', r.returns+' · '+fmt(r.returnsSum))}${row('Скидки', fmt(r.discounts))}
    ${row('Бонусов начислено', fmt(r.bonusEarned))}${row('Бонусов использовано', fmt(r.bonusSpent))}${row('Продано сертификатов', fmt(r.certSold))}
  </tbody></table></div><div><table><tbody>
    ${Object.entries(r.byPay||{}).sort((a,b)=>b[1]-a[1]).map(([k,v])=>row(PAY[k]||k, fmt(v))).join('') || row('Оплат нет','—')}
    <tr><td colspan="2" class="meta" style="padding-top:10px">Наличные в кассе</td></tr>
    ${row('На начало смены', fmt(opening))}${row('Наличными за смену', fmt(r.cashNet))}${row('Должно быть', '<b>'+fmt(r.cashExpected)+'</b>')}
    ${(r.cashIn||r.cashOut)?row('Внесено в кассу', '+'+fmt(r.cashIn||0))+row('Расходы из кассы', '−'+fmt(r.cashOut||0)):''}
    ${closing!=null ? row('Фактически', fmt(closing)) + row('Расхождение', diffHtml(closing - r.cashExpected)) : ''}
    <tr><td colspan="2" class="meta" style="padding-top:10px">Карта / Kaspi QR (терминал)</td></tr>
    ${row('По системе', fmt(r.cardNet||0))}${r.closingCard!=null ? row('По терминалу', fmt(r.closingCard)) + row('Расхождение', diffHtml(r.closingCard - (r.cardNet||0))) : ''}
    ${r.fiscal!=null ? `<tr><td colspan="2" class="meta" style="padding-top:10px">Сверка с фискальной кассой (ОФД)</td></tr>${row('Продажи в Silver (с сертификатами)', fmt((+r.revenue||0)+(+r.certSold||0)))}${row('По фискальной кассе', fmt(r.fiscal))}${row('Расхождение', diffHtml(r.fiscal - ((+r.revenue||0)+(+r.certSold||0))))}` : ''}
  </tbody></table>
  ${(r.moves||[]).length?`<table style="margin-top:8px"><tbody><tr><td colspan="2" class="meta">Расходы и внесения</td></tr>${r.moves.map(m=>row(esc(m.cat)+(m.collector?' <span class="meta">· '+esc(m.collector)+'</span>':'')+(m.comment?'<br><span class="meta">'+esc(m.comment)+'</span>':'')+(m.status==='pending'?' <span class="chip warn">ждёт подтверждения</span>':m.status==='rejected'?' <span class="chip zero">не подтверждено</span>':''), (m.dir==='in'?'+':'−')+fmt(m.amount))).join('')}</tbody></table>`:''}
  ${(r.byEmployee||[]).length>1 || ((r.byEmployee||[])[0]||{}).name!=='—' ? `<table style="margin-top:8px"><tbody><tr><td colspan="2" class="meta">По продавцам</td></tr>${r.byEmployee.map(e=>row(esc(e.name)+' <span class="meta">· '+e.checks+' чек.</span>', fmt(e.revenue))).join('')}</tbody></table>` : ''}
  </div></div>`;
}
function shiftText(sh, r){
  const w = 32, pad = (a,b) => a + ' '.repeat(Math.max(1, w - a.length - b.length)) + b, L = [];
  L.push('ОТЧЁТ О ЗАКРЫТИИ СМЕНЫ', storeName(sh.store_id), 'Смена №'+sh.number, 'Открыта: '+tm(sh.opened_at)+(sh.opened_by_name?' · '+sh.opened_by_name:''), 'Закрыта: '+tm(sh.closed_at)+(sh.closed_by_name?' · '+sh.closed_by_name:''), '-'.repeat(w));
  L.push(pad('Выручка', fmt(r.revenue)), pad('Чеков', String(r.checks)), pad('Средний чек', fmt(r.checks?r.revenue/r.checks:0)), pad('Продано штук', String(r.items)), pad('Возвраты', r.returns+' / '+fmt(r.returnsSum)), pad('Скидки', fmt(r.discounts)), pad('Бонусов начислено', fmt(r.bonusEarned)), pad('Бонусов использовано', fmt(r.bonusSpent)), pad('Сертификатов продано', fmt(r.certSold)), '-'.repeat(w));
  Object.entries(r.byPay||{}).forEach(([k,v]) => L.push(pad(PAY[k]||k, fmt(v))));
  L.push('-'.repeat(w), pad('Наличные на начало', fmt(sh.opening_cash)), pad('Наличными за смену', fmt(r.cashNet)), pad('Должно быть', fmt(r.cashExpected)));
  if(r.cashIn||r.cashOut) L.push(pad('Внесено', fmt(r.cashIn||0)), pad('Расходы', fmt(r.cashOut||0)));
  if(sh.closing_cash!=null) L.push(pad('Фактически', fmt(sh.closing_cash)), pad('Расхождение', fmt(sh.closing_cash - r.cashExpected)));
  L.push('-'.repeat(w), pad('Карта/QR по системе', fmt(r.cardNet||0)));
  if(r.closingCard!=null) L.push(pad('По терминалу', fmt(r.closingCard)), pad('Расхождение', fmt(r.closingCard - (r.cardNet||0))));
  if(r.fiscal!=null) L.push('-'.repeat(w), pad('Фискальная касса', fmt(r.fiscal)), pad('Расхождение с Silver', fmt(r.fiscal - ((+r.revenue||0)+(+r.certSold||0)))));
  (r.moves||[]).forEach(m => L.push(pad((m.dir==='in'?'+ ':'- ')+m.cat, fmt(m.amount))));
  if(sh.note) L.push('', 'Комментарий: '+sh.note);
  return L.join('\n');
}
function renderShifts(){
  const sh = S.shift, ro = isViewer(), st = esc(storeName(S.store));
  let cur;
  if(!S.shLoaded) cur = '<div class="empty">Загружаем…</div>';
  else if(!sh) cur = `<div class="card stack"><div><b>${st}</b> · <span class="chip zero">смена закрыта</span></div>
      ${ro ? '<p class="meta">Открыть смену может сотрудник магазина.</p>' : `<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:8px">
        <label class="meta">Наличные в кассе на начало, ₸ <input id="sh-open-cash" type="number" min="0" inputmode="numeric" placeholder="${S.prevClosing!=null?Math.round(S.prevClosing):'0'}" style="width:140px"></label>
        <input id="sh-open-note" placeholder="Причина, если сумма не сходится" style="flex:1;min-width:180px">
        <button class="btn primary" id="sh-open">Открыть смену</button></div>
        ${S.prevClosing!=null?`<p class="meta" style="margin:0">На закрытии прошлой смены в кассе было <b>${fmt(S.prevClosing)}</b>. Пересчитайте наличные — сумма должна совпасть.</p>`:''}`}</div>`;
  else cur = `<div class="card stack"><div class="row" style="flex-wrap:wrap;gap:8px"><div><b>${st}</b> · <span class="chip ok">смена №${sh.number} открыта</span>
        <div class="meta">с ${tm(sh.opened_at)}${sh.opened_by_name?' · открыл(а) '+esc(sh.opened_by_name):''}</div>
        ${(()=>{ const end=new Date(new Date(sh.opened_at).getTime()+864e5), left=(end-Date.now())/36e5; return `<div class="meta" ${left<4?'style="color:var(--bad)"':''}>Смена не может длиться больше 24 часов — закройте её до ${tm(end)}, иначе она закроется автоматически без пересчёта наличных.</div>`; })()}</div><button class="btn small" id="sh-refresh">Обновить цифры</button></div>
      ${shiftReportHtml(sh.summary, sh.opening_cash, null)}
      ${ro ? '' : `<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:8px;border-top:1px solid var(--line);padding-top:10px">
        <label class="meta">Наличные в кассе фактически, ₸ <input id="sh-close-cash" type="number" min="0" inputmode="numeric" placeholder="${Math.round(sh.summary.cashExpected)}" style="width:150px"></label>
        <label class="meta">По терминалу (карта + Kaspi QR), ₸ <input id="sh-close-card" type="number" min="0" inputmode="numeric" placeholder="${Math.round(sh.summary.cardNet||0)}" style="width:150px"></label>
        <label class="meta">Продажи по фискальной кассе за смену, ₸ <input id="sh-close-fiscal" type="number" min="0" inputmode="numeric" placeholder="общая сумма" style="width:150px"></label>
        <input id="sh-note" placeholder="Комментарий (необязательно)" style="flex:1;min-width:180px">
        <button class="btn" id="sh-handover" title="Закрыть смену с отчётом и передать кассу следующему сотруднику">Пересменка</button>
        <button class="btn primary" id="sh-close">Закрыть смену</button></div>
        <p class="meta" style="margin:0">Пересменка в течение дня: пересчитайте кассу, нажмите «Пересменка» — смена закроется с отчётом, и следующий сотрудник сразу откроет свою с этой же суммой.</p>`}</div>`;
  const days = [[1,'Сегодня'],[7,'7 дней'],[30,'30 дней']];
  $('#main').innerHTML = `<h2>Смены</h2>${cur}
    <h2 style="margin-top:18px">Закрытые и открытые смены</h2>
    <div class="filters">${days.map(([k,t])=>`<button class="btn small ${ (S.shDays||7)===k?'primary':''}" data-shdays="${k}">${t}</button>`).join('')}</div>
    ${(S.shifts||[]).length ? `<div class="scroll"><table><thead><tr><th>№</th>${isBoss()?'<th>Магазин</th>':''}<th>Открыта</th><th>Закрыта</th><th>Выручка</th><th>Чеков</th><th>Наличные: должно / факт</th><th>Расхождение</th><th></th></tr></thead><tbody>
      ${S.shifts.map(x=>{ const r = x.report; return `<tr><td class="num">${x.number}</td>${isBoss()?`<td>${esc(storeName(x.store_id))}</td>`:''}
        <td class="num">${tm(x.opened_at)}<br><span class="meta">${esc(x.opened_by_name||'')}</span></td>
        <td class="num">${x.closed_at?tm(x.closed_at)+'<br><span class="meta">'+esc(x.closed_by_name||'')+'</span>':'<span class="chip ok">открыта</span>'}</td>
        <td class="num">${r?fmt(r.revenue):'—'}</td><td class="num">${r?r.checks:'—'}</td>
        <td class="num">${r?fmt(r.cashExpected)+' / '+fmt(x.closing_cash):'—'}</td><td class="num">${r?diffHtml(x.closing_cash - r.cashExpected):'—'}</td>
        <td>${r?`<button class="btn small" data-shrep="${x.id}">Отчёт</button>`:''}</td></tr>`; }).join('')}</tbody></table></div>`
      : '<div class="empty">За период смен нет</div>'}`;
}
function showShiftReport(x){
  const txt = shiftText(x, x.report);
  modal(`<h2>Смена №${x.number} · ${esc(storeName(x.store_id))}</h2>
    <p class="meta">${tm(x.opened_at)} — ${tm(x.closed_at)}${x.note?' · '+esc(x.note):''}</p>
    ${shiftReportHtml(x.report, x.opening_cash, x.closing_cash)}
    <div class="row"><button class="btn" data-close>Закрыть</button><button class="btn primary" id="print">Печать</button></div>`);
  $('#print').onclick = () => { $('#paper').textContent = txt; window.print(); };
}
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if(!t || S.view!=='shifts') return;
  const d = t.dataset;
  if(t.id==='sh-open'){ t.disabled = true; if(false){} const v0 = $('#sh-open-cash').value; if(v0===''){ toast('Пересчитайте наличные и введите сумму'); t.disabled=false; $('#sh-open-cash').focus(); return; }
    const { error } = await sb.rpc('shift_open', { p_store:S.store, p_cash: +v0, p_note: ($('#sh-open-note')||{}).value||null });
    if(error) toast(errText(error)); else toast('Смена открыта'); await loadShifts(); render(); }
  else if(t.id==='sh-refresh'){ await loadShifts(); render(); }
  else if(t.id==='sh-close' || t.id==='sh-handover'){ const hand = t.id==='sh-handover';
    const v = $('#sh-close-cash').value; if(v===''){ toast('Пересчитайте наличные в кассе и введите сумму'); $('#sh-close-cash').focus(); return; }
    const vc = $('#sh-close-card').value; if(vc===''){ toast('Введите сумму по терминалу из отчёта терминала'); $('#sh-close-card').focus(); return; }
    const vf = $('#sh-close-fiscal').value; if(vf===''){ toast('Введите общую сумму продаж из фискальной кассы'); $('#sh-close-fiscal').focus(); return; }
    t.disabled = true; const { error } = await sb.rpc('shift_close', { p_shift:S.shift.id, p_cash:+v, p_note:$('#sh-note').value, p_card:+vc, p_fiscal:+vf });
    if(error){ toast(errText(error)); t.disabled = false; return; }
    const id = S.shift.id; await loadShifts(); render(); const x = S.shifts.find(z=>z.id===id);
    if(hand){
      modal(`<h2>Пересменка</h2><p>Смена закрыта, отчёт отправлен в Telegram. В кассе: <b>${fmt(+v)}</b>.</p>
        <p>Следующий сотрудник пересчитывает кассу и открывает свою смену — сумма на открытии должна совпасть.</p><div class="row" style="flex-wrap:wrap;gap:8px">
        <button class="btn" data-shrep="${id}">Посмотреть отчёт</button>
        <button class="btn" id="sh-ho-logout">Выйти — войдёт следующий сотрудник</button>
        <button class="btn primary" data-close>Открыть смену с этого аккаунта</button></div>`);
    } else if(x) showShiftReport(x); }
  else if(t.id==='sh-ho-logout'){ await sb.auth.signOut(); location.reload(); }
  else if(d.shrep){ const x = S.shifts.find(z=>z.id===d.shrep); if(x) showShiftReport(x); }
  else if(d.shdays){ S.shDays = +d.shdays; await loadShifts(); render(); }
});

/* ---------- аналитика остатков ---------- */
const SA_GROUPS = [['category','Категория'],['material','Материал'],['color','Цвет'],['price','Цена'],['store','Магазин'],['brand','Бренд'],['supplier','Поставщик'],['site','Связь с сайтом']];
const SA_FILTERABLE = { category:'Категория', material:'Материал', color:'Цвет' };
async function loadStockAn(){
  S.sa = null; S.saItems = null; S.saKey = null;
  const { data, error } = await sb.rpc('stock_analytics', { p_stores: selStores(), p_group: S.saGroup, p_filter: S.saFilter });
  if(error){ toast(errText(error)); S.sa = { rows:[], total:{} }; return; }
  S.sa = data; S.turn = null; loadTurnover();
}
async function loadTurnover(){
  const g = ['store','brand'].includes(S.saGroup) ? 'category' : S.saGroup;
  const { data, error } = await sb.rpc('stock_turnover', { p_stores: selStores(), p_group: g });
  S.turn = error ? { rows:[], total:{}, stale:[] } : data; S.turnG = g; if(error) toast(errText(error));
  if(S.view==='analytics' && S.anMode==='stock') render();
}
function turnoverHtml(){
  const U = S.turn; if(!U) return '<div class="empty">Считаем оборачиваемость…</div>';
  const T = U.total||{}, n = v => (+v||0).toLocaleString('ru-RU'), all = +T.units||1;
  const cover = d => d==null ? '<span class="meta">не продаётся</span>' : d>365 ? `<span style="color:var(--bad)">${(d/30).toFixed(0)} мес.</span>` : d>180 ? `<span style="color:var(--bad)">${d} дн.</span>` : d>90 ? `<span style="color:#b7791f">${d} дн.</span>` : `${d} дн.`;
  const gname = (SA_GROUPS.find(x=>x[0]===S.turnG)||[])[1];
  return `<h2 style="margin-top:18px">Оборачиваемость и залежи</h2>
  <div class="pays" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))">
    ${[['Хватит остатков при текущих продажах', T.cover_days!=null?(T.cover_days>60?Math.round(T.cover_days/30)+' мес.':T.cover_days+' дн.'):'—'],['Продано за 90 дней', n(T.sold90)+' шт.'],
       ['Лежит без продаж больше 90 дней', n((+T.b180||0)+(+T.b999||0))+' шт.'],['Залежи в рознице', fmt(T.stale_retail||0)],['Залежи по себестоимости', fmt(T.stale_cost||0)]]
      .map(([k,v])=>`<div class="card"><div class="label">${k}</div><div class="total num" style="font-size:20px">${v}</div></div>`).join('')}
  </div>
  <div class="card" style="margin:10px 0"><div class="label">Сколько дней товар лежит без продаж (штук)</div>
    <div style="display:flex;height:22px;border-radius:6px;overflow:hidden;margin:8px 0">${[['b30','#2f855a','до 30 дн.'],['b90','#68d391','31–90'],['b180','#ecc94b','91–180'],['b999','#e53e3e','больше 180 / не продавался']].map(([k,c,t])=>`<div title="${t}: ${n(T[k])} шт." style="background:${c};width:${(+T[k]||0)/all*100}%"></div>`).join('')}</div>
    <div class="meta">${[['b30','до 30 дней'],['b90','31–90 дней'],['b180','91–180 дней'],['b999','больше 180 дней или ни разу не продавался']].map(([k,t])=>`${t}: <b>${n(T[k])}</b> (${Math.round((+T[k]||0)/all*100)}%)`).join(' · ')}</div></div>
  <div class="scroll"><table><thead><tr><th>${gname}</th><th>Штук</th><th>Продано за 90 дн.</th><th>Хватит на</th><th>Без продаж 90+ дн.</th><th>Залежи, розница</th></tr></thead><tbody>
    ${(U.rows||[]).map(r=>`<tr><td>${esc(r.g)}</td><td class="num">${n(r.units)}</td><td class="num">${n(r.sold90)}</td><td class="num">${cover(r.cover_days)}</td>
      <td class="num">${n((+r.b180||0)+(+r.b999||0))} <span class="meta">(${Math.round(((+r.b180||0)+(+r.b999||0))/(+r.units||1)*100)}%)</span></td><td class="num">${fmt(r.stale_retail||0)}</td></tr>`).join('')}
  </tbody></table></div>
  <h2 style="margin-top:16px">Залежавшиеся товары — больше 90 дней без продаж</h2>
  <div class="scroll"><table><thead><tr><th></th><th>Товар</th><th>Остаток</th><th>На сумму</th><th>Последняя продажа</th></tr></thead><tbody>
    ${(U.stale||[]).map(p=>`<tr><td>${thumb(p)}</td><td>${esc(p.name)}<br><span class="meta num">${esc(p.barcode)} · ${esc(p.g||'')}</span></td><td class="num">${p.qty}</td><td class="num">${fmt(p.qty*p.price)}</td>
      <td class="num">${p.last_sale?dshort(p.last_sale)+'<br><span class="meta">'+p.idle+' дн. назад</span>':'<span class="meta">не продавался с января 2026</span>'}</td></tr>`).join('') || '<tr><td colspan="5" class="meta">Нет залежавшихся товаров</td></tr>'}
  </tbody></table></div>
  <p class="meta">«Хватит на» = остаток ÷ средние продажи в день за последние 90 дней. История продаж — с 1 января 2026 (Wipon + новая касса). Показаны первые 60 товаров по сумме.</p>`;
}
function renderStockAn(){
  const A = S.sa, ids = selStores(), T = (A && A.total) || {}, units = +T.units || 0;
  const filt = Object.entries(S.saFilter);
  $('#main').innerHTML = `${anModeHtml()}
    <div class="filters"><span class="label" style="align-self:center">Разрез</span>${SA_GROUPS.map(([k,t])=>`<button class="btn small ${S.saGroup===k?'primary':''}" data-sagroup="${k}">${t}</button>`).join('')}</div>
    ${filt.length?`<div class="filters"><span class="label" style="align-self:center">Фильтр</span>${filt.map(([k,v])=>`<span class="chip ok">${SA_FILTERABLE[k]}: ${esc(v)} <button class="btn small" style="padding:0 6px;border:0" data-saunf="${k}" aria-label="Убрать фильтр">✕</button></span>`).join('')}</div>`:''}
    ${!A?'<div class="empty">Считаем остатки…</div>':`
    <div class="pays" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))">
      ${[['Штук на остатке',units.toLocaleString('ru-RU')],['Артикулов в наличии',(+T.skus||0).toLocaleString('ru-RU')],['В розничных ценах',fmt(T.retail||0)],['По себестоимости',fmt(T.cost||0)],['Средняя цена штуки',fmt(units?T.retail/units:0)],['Минусовые остатки',(T.negatives||0)+' поз.']]
        .map(([k,v])=>`<div class="card"><div class="label">${k}</div><div class="total num" style="font-size:20px">${v}</div></div>`).join('')}
    </div>
    <p class="meta">Нажмите на строку, чтобы увидеть товары внутри. ${SA_FILTERABLE[S.saGroup]?'Кнопка «Внутри ▸» раскроет группу по другому разрезу: например, Серьги → по материалу, цвету или цене.':''}</p>
    <div class="scroll"><table><thead><tr><th>${SA_GROUPS.find(g=>g[0]===S.saGroup)[1]}</th><th>Штук</th><th>Доля</th><th>Артикулов</th><th>Розница</th><th>Себест.</th>
      ${S.saGroup!=='store'?ids.map(id=>`<th>${esc(storeName(id))}</th>`).join(''):''}<th></th></tr></thead><tbody>
    ${A.rows.map(r=>`<tr data-sakey="${esc(r.g)}" style="cursor:pointer"><td><b>${esc(r.g)}</b>${r.negatives?`<br><span class="chip zero">минус: ${r.negatives}</span>`:''}</td>
      <td class="num">${(r.units||0).toLocaleString('ru-RU')}</td><td class="num"><div style="display:flex;align-items:center;gap:6px"><span style="display:inline-block;height:8px;border-radius:4px;background:var(--accent);width:${Math.round((r.units||0)/Math.max(1,units)*60)}px"></span>${units?((r.units||0)/units*100).toFixed(1):0}%</div></td>
      <td class="num">${r.skus||0}</td><td class="num">${fmt(r.retail||0)}</td><td class="num">${fmt(r.cost||0)}</td>
      ${S.saGroup!=='store'?ids.map(id=>`<td class="num">${(r.per_store&&r.per_store[id])||'—'}</td>`).join(''):''}
      <td>${SA_FILTERABLE[S.saGroup]?`<button class="btn small" data-safilter="${esc(r.g)}">Внутри ▸</button>`:''}</td></tr>`).join('') || '<tr><td colspan="7" class="meta">Нет остатков</td></tr>'}
    </tbody></table></div>
    ${S.saKey?`<h2 style="margin-top:16px">${esc(S.saKey)}: товары по убыванию остатка</h2>${!S.saItems?'<div class="empty">Загружаем…</div>':`<div class="scroll"><table><thead><tr><th></th><th>Товар</th><th>Цена</th><th>Всего</th>${ids.map(id=>`<th>${esc(storeName(id))}</th>`).join('')}</tr></thead><tbody>
      ${S.saItems.map(p=>`<tr><td>${thumb(p)}</td><td>${esc(p.name)}<br><span class="meta num">${esc(p.barcode)}</span></td><td class="num">${fmt(p.price)}</td><td class="num"><b>${p.total}</b></td>${ids.map(id=>`<td class="num">${p.per_store[id]??'—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="meta">Показаны первые 100.</p>`}`:''}
    ${turnoverHtml()}
    <p class="meta">Материал и цвет взяты из Google-таблицы товаров, а где их там нет — из названия. Товары без материала стоят в строке «Не указан».</p>`}`;
}

/* ---------- управление запасами (Аналитика → «Управление») ---------- */
async function loadInvAn(){
  const key = JSON.stringify(selStores());
  if(INV.data && INV.key===key) return;  // тот же набор магазинов — берём из кэша
  INV.data = null; INV.key = key; INV.cell = null; INV.sup = null;
  const { data, error } = await sb.rpc('inv_dashboard', { p_stores: selStores() });
  if(INV.key!==key) return;  // пока грузили, выбор магазинов сменился
  if(error){ toast(errText(error)); INV.data = { err:errText(error) }; return; }
  INV.data = data || {};
}
const invN = v => (+v||0).toLocaleString('ru-RU');
const invDm = d => d ? new Date(d).toLocaleDateString('ru-RU', { day:'2-digit', month:'2-digit' }) : '—';
const invTbl = (head, rows, empty) => `<div class="scroll"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${head.length}" class="meta">${empty||'Нет данных'}</td></tr>`}</tbody></table></div>`;
// процент продаваемости партии: зелёный — хорошо, оранжевый — средне, красный — плохо (норма растёт со сроком)
const invSt = (v, goal) => v==null ? '<span class="meta">—</span>' : `<span style="font-weight:600;color:${v>=goal?'var(--ok)':v>=goal/2?'var(--warn)':'var(--bad)'}">${Math.round(v)}%</span>`;
const invGm = v => v==null ? '—' : `<span style="font-weight:600;color:${v>=3?'var(--ok)':v<1?'var(--bad)':'inherit'}">${(+v).toFixed(1)}×</span>`;
function invTilesHtml(T){
  const tile = (k, v, m) => `<div class="card"><div class="label">${k}</div><div class="total num" style="font-size:20px">${v}</div>${m?`<div class="meta">${m}</div>`:''}</div>`;
  return `<div class="pays" style="grid-template-columns:repeat(auto-fill,minmax(160px,1fr))">
    ${tile('Деньги в залежах', fmt(T.frozen_cost), `по себест. · в рознице ${fmt(T.frozen_retail)} · ${invN(T.frozen_units)} шт.`)}
    ${tile('Упущено за 30 дней', fmt(T.lost30), 'товар был в нуле, а спрос был')}
    ${tile('Ходовые', invN(T.n_hot), 'артикулов')}${tile('Норма', invN(T.n_norm), 'артикулов')}
    ${tile('Залежь', invN(T.n_stale), 'артикулов')}${tile('Мёртвые', invN(T.n_dead), 'артикулов')}${tile('Новые', invN(T.n_new), 'пришли < 60 дн., не уцениваем')}
  </div>`;
}
function invMatrixHtml(M){
  const cell = (a, x) => { const r = (M||[]).find(m=>m.abc===a && m.xyz===x) || {}, k = a+x;
    const bg = ['AX','AY','BX'].includes(k) ? 'rgba(52,199,89,.12)' : ['CZ','CY','BZ'].includes(k) ? 'rgba(255,59,48,.08)' : 'transparent';
    return `<td data-invcell="${k}" style="background:${bg};text-align:center;cursor:pointer;${INV.cell===k?'outline:2px solid var(--accent,#5b7cfa);outline-offset:-2px':''}"><b>${k}</b><br><span class="num">${invN(r.skus)} арт.</span><br><span class="meta num">${fmt(r.stock_retail)}</span></td>`; };
  return `<div class="card" style="margin-top:12px"><div class="label">ABC × XYZ</div>
    <div class="scroll" style="margin-top:8px"><table><thead><tr><th></th><th>X</th><th>Y</th><th>Z</th></tr></thead><tbody>
      ${['A','B','C'].map(a=>`<tr><th>${a}</th>${['X','Y','Z'].map(x=>cell(a,x)).join('')}</tr>`).join('')}
    </tbody></table></div>
    <div class="meta" style="margin-top:6px">A — 80% выручки, X — стабильный спрос. AX/AY держать всегда, CZ — не заказывать. Нажмите на клетку, чтобы увидеть товары.</div>${INV.cell?invCellHtml():''}</div>`;
}
function invCellHtml(){
  const R = INV.cellRows, k = INV.cell;
  const head = `<div class="row" style="margin-top:10px"><b>${k}: товары</b><button class="btn small" data-invcell="${k}">Скрыть</button></div>`;
  if(!R) return head+'<div class="meta">Загружаем товары…</div>';
  if(R.err) return head+`<div class="meta">${esc(R.err)}</div>`;
  if(!R.length) return head+'<div class="meta">Нет товаров</div>';
  const pg = Math.min(INV.cellPage, Math.ceil(R.length/15)-1);
  return head+`<div class="meta" style="margin:2px 0 6px">${k[0]==='C'?'Сначала — где больше денег в остатке.':'Сначала — самые продаваемые за 90 дней.'}</div><div class="stack" style="gap:4px">${R.slice(pg*15, pg*15+15).map(p=>`<div class="row" style="justify-content:flex-start;gap:8px">${p.photo_url?thumb(p):''}<div style="min-width:0;flex:1">${pcl(p.id, esc(p.name))}<br>
    <span class="meta num">${invN(p.bal)} шт · на ${fmt(p.stock_retail)} · продано 30 дн.: ${invN(p.sold30)} · выручка 90 дн.: ${fmt(p.rev90)}</span></div>
    <span class="chip ${INV_ST[p.status]??''}">${esc(p.status||'—')}</span></div>`).join('')}</div>${invPages(R.length, pg, 'data-invcellpg')}`;
}
// вкладки по 15 позиций для длинных списков
const invPages = (n, pg, attr) => { const per = 15, pages = Math.ceil(n/per); if(pages <= 1) return '';
  if(pages <= 10) return `<div class="seg" style="display:inline-flex;flex-wrap:wrap;margin-top:8px">${Array.from({length:pages},(_,i)=>`<button ${attr}="${i}" aria-pressed="${i===pg}">${i*per+1}–${Math.min((i+1)*per, n)}</button>`).join('')}</div>`;
  return `<div class="row" style="justify-content:flex-start;gap:8px;margin-top:8px"><button class="btn small" ${attr}="0" ${pg?'':'disabled'}>«</button><button class="btn small" ${attr}="${Math.max(pg-1,0)}" ${pg?'':'disabled'}>‹</button>
    <span class="meta num">${pg*per+1}–${Math.min((pg+1)*per, n)} из ${invN(n)}</span><button class="btn small" ${attr}="${Math.min(pg+1,pages-1)}" ${pg<pages-1?'':'disabled'}>›</button><button class="btn small" ${attr}="${pages-1}" ${pg<pages-1?'':'disabled'}>»</button></div>`; };
function invLostHtml(L){
  L = L || []; const pg = Math.min(INV.lostPage, Math.max(0, Math.ceil(L.length/15)-1)), rows = L.slice(pg*15, pg*15+15);
  const sum = L.reduce((a,p)=>a+(+p.lost30||0),0);
  return `<div class="card" style="margin-top:12px"><div class="row" style="cursor:pointer" data-invlosttog="1"><div class="label">${INV.lostOpen?'▾':'▸'} Упущенные продажи · ${invN(L.length)} поз. · −${fmt(sum)}</div></div>
    ${!INV.lostOpen ? '' : L.length ? `<div class="stack" style="gap:6px;margin-top:8px">${rows.map(p=>`<div class="row" style="justify-content:flex-start;gap:10px">${p.photo_url?thumb(p):''}
      <div style="min-width:0;flex:1">${pcl(p.id, esc(p.name))}<br><span class="meta num">${esc(p.barcode||'')} · ${(+p.speed||0).toFixed(1)} шт./день · в нуле ${invN(p.zero30)} дн.</span></div>
      <b class="num" style="color:var(--bad);white-space:nowrap">−${fmt(p.lost30)}</b></div>`).join('')}</div>${invPages(L.length, pg, 'data-invlostpg')}` : '<div class="meta">Упущенных продаж нет</div>'}</div>`;
}
function invMarkHtml(K, R){
  const rules = (R||[]).map(r=>`${r.d} дн. → −${r.p}%`).join(', ');
  K = K || []; const per = 15, pages = Math.max(1, Math.ceil(K.length/per)), pg = Math.min(INV.mdPage, pages-1);
  const rows = K.slice(pg*per, pg*per+per);
  const tabs = invPages(K.length, pg, 'data-invmdpg');
  return `<div class="card" style="margin-top:12px"><div class="row" style="cursor:pointer" data-invmdtog="1"><div class="label">${INV.mdOpen?'▾':'▸'} Уценить · ${invN(K.length)} поз.</div>${INV.mdOpen&&K.length?'<button class="btn small" id="inv-copy">Скопировать список</button>':''}</div>
    ${!INV.mdOpen ? '' : `<div class="meta" style="margin:4px 0 8px">${rules?esc(rules)+', ':''}ниже себестоимости не опускаем. Новые товары (пришли меньше 60 дней назад) не уцениваем. Цены меняются вручную в Wipon.</div>
    ${invTbl(['Товар','Дней без продаж','Шт','Цена → новая',''], rows.map(p=>`<tr><td>${pcl(p.id, esc(p.name))}<br><span class="meta num">${esc(p.barcode||'')}</span></td>
      <td class="num">${invN(p.idle)}</td><td class="num">${invN(p.qty)}</td><td class="num" style="white-space:nowrap">${fmt(p.price)} → <b>${fmt(p.new_price)}</b></td>
      <td class="num" style="color:var(--warn);font-weight:600">−${Math.round(+p.pct||0)}%</td></tr>`).join(''), 'Уценять нечего')}${tabs}`}</div>`;
}
function invBatchHtml(B){
  return `<div class="card" style="margin-top:12px"><div class="label">Продаваемость партий из Китая</div>
    <div style="margin-top:8px">${invTbl(['Партия','Получена','Шт','2 нед','4 нед','8 нед'], (B||[]).map(b=>`<tr><td>${esc(b.note||'Заказ')}${b.supplier?`<br><span class="meta">${esc(b.supplier)}</span>`:''}</td>
      <td class="num">${invDm(b.received_at)}</td><td class="num">${invN(b.units)}</td><td class="num">${invSt(b.st14,25)}</td><td class="num">${invSt(b.st28,45)}</td><td class="num">${invSt(b.st56,65)}</td></tr>`).join(''), 'Нет полученных партий')}</div>
    <div class="meta" style="margin-top:6px">Какая доля партии продана через 2, 4 и 8 недель после приёмки. «—» — прошло ещё мало дней.</div></div>`;
}
function invOtbHtml(O){
  return `<div class="card" style="margin-top:12px"><div class="label">Бюджет закупки на месяц</div>
    <div style="margin-top:8px">${invTbl(['Категория','Продажи 30 дн.','Остаток','В пути','Можно закупить'], (O||[]).map(r=>`<tr><td>${esc(r.cat||'Без категории')}</td>
      <td class="num">${fmt(r.sales_cost30)}</td><td class="num">${fmt(r.stock_cost)}</td><td class="num">${fmt(r.onorder_cost)}</td>
      <td class="num">${+r.otb<0?`<span style="color:var(--warn);font-weight:600">перебор ${fmt(-r.otb)}</span>`:`<b>${fmt(r.otb)}</b>`}</td></tr>`).join(''))}</div>
    <div class="meta" style="margin-top:6px">Всё по себестоимости. «Можно закупить» = целевой запас − остаток − в пути.</div></div>`;
}
function invGmroiHtml(C, P){
  const t = (title, rows, sup) => `<div><div class="meta" style="margin-bottom:4px">${title}</div>${invTbl(['','Маржа за год','Запас','GMROI'], (rows||[]).slice(0,15).map(r=>{
      const click = sup && r.id!=null, open = click && INV.sup===r.id;
      return `<tr ${click?`data-invsup="${r.id}" style="cursor:pointer"`:''}><td>${click?(open?'▾ ':'▸ '):''}${esc(r.name||'—')}</td><td class="num">${fmt(r.margin_year)}</td><td class="num">${fmt(r.stock_cost)}</td><td class="num">${invGm(r.gmroi)}</td></tr>${open?`<tr><td colspan="4">${invSupHtml()}</td></tr>`:''}`;
    }).join(''))}</div>`;
  return `<div class="card" style="margin-top:12px"><div class="label">Отдача на вложенный тенге (GMROI)</div>
    <div class="grid2" style="gap:12px;margin-top:8px">${t('По категориям', C)}${t('По поставщикам (топ-15) — нажмите, чтобы увидеть товары', P, true)}</div>
    <div class="meta" style="margin-top:6px">Сколько тенге валовой прибыли за год приносит каждый тенге в запасе (по себестоимости).</div></div>`;
}
function invSupHtml(){
  const R = INV.supRows;
  if(!R) return '<div class="meta">Загружаем товары…</div>';
  if(R.err) return `<div class="meta">${esc(R.err)}</div>`;
  if(!R.length) return '<div class="meta">Нет товаров</div>';
  return `<div class="stack" style="gap:4px;max-height:420px;overflow:auto">${R.map(p=>`<div class="row" style="justify-content:flex-start;gap:8px">${p.photo_url?thumb(p):''}<div style="min-width:0;flex:1">${pcl(p.id, esc(p.name))}<br>
    <span class="meta num">${invN(p.bal)} шт · продано 30 дн.: ${invN(p.sold30)} · выручка 90 дн.: ${fmt(p.rev90)}${p.last_order?' · заказ '+invDm(p.last_order):''}</span></div>
    <span class="chip ${INV_ST[p.status]??''}">${esc(p.status||'—')}</span></div>`).join('')}</div>`;
}
function renderInvAn(){
  const D = INV.data;
  $('#main').innerHTML = `${anModeHtml()}
    ${!D ? `<div class="empty">Считаем запасы…</div>`  /* лоадер ldHtml() добавит ldScan */ : D.err ? `<div class="empty">Не удалось загрузить: ${esc(D.err)}</div>` : `
    ${invTilesHtml(D.tiles||{})}${invMatrixHtml(D.matrix)}${invLostHtml(D.lost)}${invMarkHtml(D.markdown, D.rules)}
    ${invBatchHtml(D.batches)}${invOtbHtml(D.otb)}${invGmroiHtml(D.gmroi_cat, D.gmroi_sup)}`}`;
}
document.addEventListener('click', async e => {
  const c = e.target.closest && e.target.closest('[data-invmdtog],[data-invmdpg],[data-invlosttog],[data-invlostpg],[data-invcellpg],[data-invcell],[data-invsup]'); if(!c || e.target.closest('#inv-copy,a,[data-pcl]')) return;
  if(c.dataset.invmdtog){ INV.mdOpen = !INV.mdOpen; renderInvAn(); return; }
  if(c.dataset.invlosttog){ INV.lostOpen = !INV.lostOpen; renderInvAn(); return; }
  if(c.dataset.invlostpg){ INV.lostPage = +c.dataset.invlostpg; renderInvAn(); return; }
  if(c.dataset.invcellpg){ INV.cellPage = +c.dataset.invcellpg; renderInvAn(); return; }
  if(c.dataset.invcell){ const k = c.dataset.invcell; if(INV.cell===k){ INV.cell = null; renderInvAn(); return; }
    INV.cell = k; INV.cellRows = null; INV.cellPage = 0; renderInvAn();
    const { data, error } = await sb.rpc('inv_cell', { p_abc:k[0], p_xyz:k[1], p_stores: selStores() });
    if(INV.cell!==k) return; INV.cellRows = error ? { err:errText(error) } : (data||[]); renderInvAn(); return; }
  if(c.dataset.invmdpg){ INV.mdPage = +c.dataset.invmdpg; renderInvAn(); return; }
  const id = +c.dataset.invsup; if(INV.sup===id){ INV.sup = null; renderInvAn(); return; }
  INV.sup = id; INV.supRows = null; renderInvAn();
  const { data, error } = await sb.rpc('inv_supplier', { p_sup:id, p_stores: selStores() });
  if(INV.sup!==id) return; INV.supRows = error ? { err:errText(error) } : (data||[]); renderInvAn();
});
// «Скопировать список» уценки: название, штрихкод, новая цена — для ручной смены цен в Wipon
document.addEventListener('click', async e => { const t = e.target.closest && e.target.closest('#inv-copy'); if(!t) return;
  const txt = ((INV.data||{}).markdown||[]).map(p=>`${p.name}\t${p.barcode||''}\t${Math.round(+p.new_price||0)}`).join('\n');
  try{ await navigator.clipboard.writeText(txt); toast('Список скопирован: '+((INV.data||{}).markdown||[]).length+' поз.'); }
  catch(_){ toast('Не удалось скопировать — браузер не дал доступ к буферу'); } });

/* статус запаса в карточке товара (inv_product): сеть + по магазинам */
const invCan = () => S.me && ['owner','manager','purchaser','viewer','accountant'].includes(S.me.role);
const INV_ST = { 'новый':'ok', 'ходовой':'ok', 'норма':'', 'залежь':'warn', 'мёртвый':'zero', 'нет':'zero' };
function invProdLoad(id, f){
  if(!id || !invCan() || (f.inv ||= {})[id]) return;
  f.inv[id] = 'wait';
  sb.rpc('inv_product', { p_id:id }).then(({ data, error }) => { f.inv[id] = error ? { err:errText(error) } : (data || []);
    if(S.view==='nom' && f.ed && f.ed.id===id) render(); });
}
function invProdHtml(e, f){
  if(!e.id || !invCan()) return '';
  const R = (f.inv||{})[e.id];
  if(!R || R==='wait') return '<div class="meta">Считаем статус запаса…</div>';
  if(R.err) return `<div class="meta">Статус запаса: ${esc(R.err)}</div>`;
  const net = R.find(r=>+r.store_id===0), st = R.filter(r=>+r.store_id!==0);
  if(!net && !st.length) return '';
  const chip = s => `<span class="chip ${INV_ST[s]??''}" ${s==='мёртвый'?'style="font-weight:700"':''}>${esc(s||'—')}</span>`;
  const line = r => `${invN(r.bal)} шт · ${r.cover==null?'не продаётся':'хватит на '+invN(r.cover)+' дн.'}${r.idle!=null?' · без продаж '+invN(r.idle)+' дн.':''}`;
  return `<div class="cust stack" style="gap:4px"><div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap"><b>Запас</b>
      ${net?chip(net.status):''}${net&&(net.abc||net.xyz)?`<span class="meta">ABC/XYZ: <b>${esc(net.abc||'—')}·${esc(net.xyz||'—')}</b></span>`:''}${net?`<span class="meta">${line(net)}</span>`:''}</div>
    ${st.map(r=>`<div class="meta num">${esc(storeName(+r.store_id))}: ${line(r)} ${r.status&&r.status!==(net&&net.status)?chip(r.status):''}</div>`).join('')}
    ${net&&net.first_in?`<div class="meta">Первая приёмка: <b>${new Date(net.first_in).toLocaleDateString('ru-RU')}</b>${+net.n_in>1?' · последняя: '+new Date(net.last_in).toLocaleDateString('ru-RU')+' · всего приёмок: '+invN(net.n_in):''} <span class="chip" title="История приёмок загружена из Wipon только для аналитики. Остатки в Silver от неё не меняются.">импортировано из Wipon, для истории</span></div>`:''}</div>`;
}

/* ---------- номенклатура ---------- */
const NM_EMPTY = () => ({ id:null, is_group:false, barcode:'', sku:'', name:'', price:'', cost:'', brand:'', category_id:'', material:'', color:'', supplier:'', purchase_url:'', photo_url:'', is_basic:false, archived:false, sites:[] });
// фильтры номенклатуры: статус запаса, наличие, фото, бренд, сайт, чего не хватает, архив
const NM_FX = [['status','Статус',[['ходовой','Ходовой'],['норма','Норма'],['залежь','Залежь'],['мёртвый','Мёртвый'],['новый','Новый']]],
  ['stock','Наличие',[['in','В наличии'],['out','Нет в наличии']]], ['photo','Фото',[['y','С фото'],['n','Без фото']]],
  ['brand','Бренд',[['moon','MOON'],['sunshine','Sunshine'],['both','MOON и Sunshine']]], ['site','Сайт',[['y','На сайте'],['n','Не на сайте']]],
  ['miss','Не хватает',[['price','Без цены'],['cost','Без себестоимости'],['url','Без ссылки на закуп'],['supplier','Без поставщика']]],
  ['path','Путь товара',[['full','Полный путь: закуп и сайт'],['nosite','Нет на сайте'],['nobuy','Нет закупа'],['none','Нет ни сайта, ни закупа']]],
  ['arch','Архив',[['all','С архивными'],['only','Только архив']]]];
// путь товара: закуп (1688) → база → сайт. Считаем по товарам, которые продавались за 60 дней
function nmPathHtml(f){ const C = S.nmPath, cur = (f.fx||{}).path || '';
  const b = (k, t) => `<button class="btn small ${cur===k?'primary':''}" data-nmpath="${k}">${t}${C&&C[k]!=null?` (${C[k]})`:''}</button>`;
  return `<div class="card" style="margin:8px 0;padding:10px 12px"><div class="row" style="justify-content:flex-start;gap:6px;flex-wrap:wrap"><b style="margin-right:4px">Путь товара</b><span class="meta" style="margin-right:4px">продавались за 60 дней${C?': '+C.sell:''}</span>
    ${b('full','✅ Полный путь')}${b('nosite','🌐 Нет на сайте')}${b('nobuy','🇨🇳 Нет закупа')}${b('none','Нет ни сайта, ни закупа')}${cur?'<button class="btn small" data-nmpath="">✕</button>':''}
    <span style="flex:1"></span><button class="btn small" data-nmmatch="1">🔗 Сопоставление с сайтом и 1688</button></div></div>`; }
function nmFx(f){ const x = { ...(f.fx||{}) }; if(x.arch!=='only') delete x.arch; Object.keys(x).forEach(k => { if(!x[k]) delete x[k]; }); return Object.keys(x).length ? x : null; }
function nmFxHtml(f){ const x = f.fx || {}, on = Object.keys(x).filter(k => x[k]).length;
  return `<div class="filters nm-fx" style="margin-top:4px;gap:4px">${NM_FX.map(([k,t,o])=>`<select data-nmfx="${k}" style="font-size:12px;padding:3px 6px;min-height:0;height:28px;width:auto${x[k]?';border-color:var(--accent);font-weight:600':''}"><option value="">${t}: ${k==='arch'?'без архива':'все'}</option>${o.map(([v,l])=>`<option value="${v}" ${x[k]===v?'selected':''}>${l}</option>`).join('')}</select>`).join('')}${on?'<button class="btn small" id="nm-fx-x">✕ Сбросить фильтры</button>':''}</div>`; }
document.addEventListener('change', async e => { const t = e.target; if(S.view!=='nom' || !t.dataset || !t.dataset.nmfx) return; const f = S.nm; (f.fx ||= {})[t.dataset.nmfx] = t.value;
  if(t.dataset.nmfx==='arch') f.arch = !!t.value; f.off = 0; f.data = null; render(); await loadNom(); render(); });
document.addEventListener('click', async e => { if(S.view!=='nom') return; const pb = e.target.closest('[data-nmpath]'), mb = e.target.closest('[data-nmmatch]');
  if(mb){ e.preventDefault(); S.view = 'site'; CH.tab = 'prod'; PO.mscope = 'prod'; PO.plist = null; (S.lastView ||= {})[groupOf('site')[0]] = 'site'; render(); loadView(); return; }
  if(!pb) return; const f = S.nm; (f.fx ||= {}).path = pb.dataset.nmpath; if(f.fx.path){ f.sort = 'sold'; f.desc = true; } f.off = 0; f.data = null; render(); await loadNom(); render(); });
document.addEventListener('click', async e => { if(S.view!=='nom' || !e.target.closest('#nm-sort-new')) return; const f = S.nm; f.sort = null; f.desc = false; f.off = 0; f.data = null; render(); await loadNom(); render(); });
document.addEventListener('click', async e => { if(S.view!=='nom' || !e.target.closest('#nm-fx-x')) return; const f = S.nm; f.fx = {}; f.arch = false; f.off = 0; f.data = null; render(); await loadNom(); render(); });
async function loadNom(){
  const f = S.nm; f.data = null;
  if(!f.cats){ const { data } = await sb.from('categories').select('id,name').eq('hidden',false).order('name'); f.cats = data || []; }
  sb.rpc('po_incoming').then(({data}) => { S.inc = data || {}; if(S.view==='nom' && !f.ed && f.data) render(); });
  sb.rpc('product_path_counts').then(({data}) => { if(data){ S.nmPath = data; if(S.view==='nom' && !f.ed) render(); } });
  const { data, error } = await sb.rpc('product_list3', { p_f:nmFx(f), p_q:f.q.trim(), p_category:f.cat?+f.cat:null, p_archived:f.arch||(f.fx||{}).arch==='only', p_offset:f.off, p_limit:f.lim||50, p_sort:f.sort||'new', p_desc:f.sort?!!f.desc:true, p_flag:f.flag||null });  // по умолчанию — самые новые сверху
  if(error){ toast(errText(error)); f.data = { rows:[], total:0 }; } else { f.data = data; S.nmNoPrice = data.noprice; }
  // статус запаса (ходовой / норма / залежь / мёртвый / новый) для строк списка — догружаем отдельно
  const ids = ((f.data||{}).rows||[]).map(p=>p.id); if(ids.length && invCan()) sb.rpc('inv_status_for', { p_ids: ids }).then(({ data:m }) => { if(m){ f.st = Object.assign(f.st||{}, m); if(S.view==='nom' && !f.ed) render(); } });
}
function renderNom(){
  const f = S.nm, D = f.data, e = f.ed, cats = f.cats || [];
  const inp = (k, label, extra='') => `<label class="stack" style="gap:4px"><span class="label">${label}</span><input data-nf="${k}" value="${esc(e[k]??'')}" ${extra}></label>`;
  $('#main').innerHTML = `<div class="row"><h2>Номенклатура</h2>${f.sort?'<span style="flex:1"></span><button class="btn small" id="nm-sort-new">↺ Сначала новые</button>':'<span style="flex:1"></span>'}${tabHas('photo')?'<button class="btn" data-goview="photo">📷 Снять товары без фото</button>':''}<button class="btn primary" id="nm-new">+ Новый товар</button></div>
    <div class="filters"><input id="nm-q" placeholder="Штрихкод или название" value="${esc(f.q)}" style="flex:1;min-width:180px">
      <select id="nm-cat"><option value="">Все категории</option><option value="-1" ${String(f.cat)==='-1'?'selected':''}>⚠ Без категории</option>${cats.map(c=>`<option value="${c.id}" ${String(f.cat)===String(c.id)?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
</div>
    ${nmFxHtml(f)}
    ${f.flag&&f.flag!=='photo'?`<div class="row" style="justify-content:flex-start;gap:8px;margin:8px 0"><span class="chip warn">Показаны только товары в наличии: ${NM_FLAG[f.flag]||f.flag}</span><button class="btn small" id="nm-flag-x">✕ Снять фильтр</button></div>`:''}
    ${!D?'<div class="empty">Загружаем…</div>':`
    ${nmCanEdit()&&Object.keys(f.sel||{}).length?`<div class="cust row" style="flex-wrap:wrap;justify-content:flex-start;gap:8px;margin-bottom:8px"><b>Выбрано: ${Object.keys(f.sel).length}</b>
      <select id="nm-bulkcat"><option value="">Назначить категорию…</option>${cats.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
      <button class="btn small primary" id="nm-bulk-go">Применить</button><button class="btn small" id="nm-bulk-grp" title="Под каждым из этих штрихкодов много разных изделий одной цены">Отметить как общий штрихкод</button><button class="btn small" id="nm-bulk-arch" data-arch="1">🗄 В архив</button>${(f.data&&f.data.rows||[]).some(p=>f.sel[p.id]&&p.archived)?'<button class="btn small" id="nm-bulk-unarch" data-arch="0">Вернуть из архива</button>':''}<button class="btn small" id="nm-bulk-clear">Снять выбор</button></div>`:''}
    <div class="scroll"><table class="nm-table mc"><thead><tr>${nmCanEdit()?`<th style="width:28px;padding-right:0"><input type="checkbox" id="nm-selall" title="Выбрать все на странице" ${D.rows.length&&D.rows.every(p=>(f.sel||{})[p.id])?'checked':''}></th>`:''}<th style="white-space:nowrap"><label class="meta" style="display:inline-flex;gap:4px;align-items:center;cursor:pointer;font-weight:400" title="Показать только товары с фото"><input type="checkbox" id="nm-withphoto" ${f.flag==='photo'?'checked':''}>с фото</label></th>${(sb2 => [[['name','Название']],[['brand','Бренд'],['category','категория']],[[null,'Цвет · материал']],[['barcode','Штрихкод']],[['price','Розница'],['cost','себест.']],[['stock','Остаток']],[['sold','Продано 60 дн']],[['site','Путь: сайт · закуп']]].map(G=>`<th>${G.map(sb2).join('<br>')}</th>`).join(''))(([k,v]) => k ? `<button data-nmsort="${k}" style="border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer;white-space:nowrap" title="Сортировать">${v} ${f.sort===k?(f.desc?'▼':'▲'):'<span class="meta">↕</span>'}</button>` : v)}</tr></thead><tbody>
    ${D.rows.map(p=>{ const inc = (S.inc||{})[p.id], L = (p.sites||[]).filter(x=>x.url);
      const br = p.brand, bg = br==='sunshine' ? 'rgba(255,140,30,.16)' : br==='moon' ? 'rgba(160,110,235,.17)' : br==='both' ? 'linear-gradient(90deg,rgba(160,110,235,.15),rgba(255,140,30,.15))' : '', bc = br==='sunshine' ? '#ff8c1e' : br==='moon' ? '#a06eeb' : br==='both' ? '#d08cb0' : 'transparent';
      const tag = (kind, v, ph) => v ? `<span class="nm-tag" style="${afBgCss(kind, v)}${kind==='col'&&/черн/i.test(v)?'color:#fff;':''}">${esc(v)}</span>` : `<span class="nm-tag nm-tag-x">${ph}</span>`;
      return `<tr style="${e&&e.id===p.id?'background:var(--soft)':p.archived?'background:rgba(128,128,128,.18);color:var(--muted,#888)':bg?'background:'+bg:''}">${nmCanEdit()?`<td class="mc-x" style="width:28px;padding-right:0;vertical-align:middle;box-shadow:inset 4px 0 0 ${bc}"><input type="checkbox" data-nmsel="${p.id}" ${(f.sel||{})[p.id]?'checked':''}></td>`:''}<td data-l="" style="padding:4px;${nmCanEdit()?'':'box-shadow:inset 4px 0 0 '+bc}">${p.photo_url?`<img src="${esc(p.photo_url)}" loading="lazy" onerror="this.style.visibility='hidden'" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:8px;display:block">`:'<div style="width:64px;height:64px;border-radius:8px;background:rgba(127,127,127,.12);display:flex;align-items:center;justify-content:center;font-size:11px" class="meta">нет фото</div>'}</td>
      <td class="mc-t" style="min-width:200px"><button class="linkbtn" data-nmopen="${p.id}" style="border:0;background:none;padding:0;text-align:left;cursor:pointer;color:inherit;font:inherit"><b class="nm-nm" title="${esc(p.name)}">${esc(p.name)}</b></button><div class="nm-l2">${p.archived?' <span class="chip zero">архив</span>':''}${p.is_group?' <span class="chip">общий штрихкод</span>':''}${p.is_service?' <span class="chip">услуга</span>':''}${(()=>{ const z = (f.st||{})[p.id]; return z && z!=='нет' ? ` <span class="chip ${INV_ST[z]??''}">${esc(z)}</span>` : ''; })()}</div></td>
      <td data-l="Бренд · категория"><div class="nm-2"><span class="nm-tag" style="${br?'':'outline:1px solid #e0a020'}">${{moon:'MOON',sunshine:'Sunshine',both:'MOON и Sunshine'}[br]||'бренд?'}</span>${p.category_id?tag('c', p.category||'—'):'<span class="chip warn">без категории</span>'}</div></td>
      <td data-l="Цвет · материал"><div class="nm-2">${tag('col', p.color, 'цвет?')}${tag('mat', p.material, 'материал?')}</div></td>
      <td class="num" data-l="Штрихкод">${esc(p.barcode)}</td>
      <td class="num" data-l="Розница · себест."><div class="nm-2"><b>${+p.price>0?fmt(p.price):p.is_service?'<span class="meta">сумма при продаже</span>':'<span class="chip warn">нет цены</span>'}</b><span class="meta">${p.cost!=null&&p.cost!==''?fmt(p.cost):'—'}</span></div></td>
      <td class="num" data-l="Остаток"><span class="nm-st" tabindex="0">${p.stock>0?'<span class="chip ok">есть '+p.stock+'</span>':'<span class="chip zero">нет</span>'}<span class="nm-st-pop">${S.allStores.map(st=>{ const q = +((p.by_store||{})[st.id]||0); return `<span class="row" style="gap:12px;${q?'':'opacity:.5'}"><span>${esc(stShort(st))}</span><b class="num">${q}</b></span>`; }).join('')}</span></span>${inc&&inc.transit?`<br><span class="chip">🚚 в пути ${inc.transit}</span>`:''}${inc&&inc.ordered?`<br><span class="meta">заказано ${inc.ordered}</span>`:''}</td>
      <td class="num" data-l="Продано 60 дн">${+p.sold60>0?p.sold60:'<span class="meta">—</span>'}</td>
      <td data-l="Путь" style="white-space:nowrap">${p.is_group?'<span class="meta">не для сайта</span>':L.length?['moon','sunshine'].map(sk=>{ const X = L.filter(x=>x.site===sk); return X.length ? `<a href="${esc(X[0].url)}" target="_blank" rel="noopener">${sk==='moon'?'MOON':'Sunshine'}</a>${X.length>1?` <span class="meta">· ${X.length} карточек</span>`:''}${X.some(x=>x.status==='review')?' <span class="meta">(не проверено)</span>':''}` : ''; }).filter(Boolean).join('<br>'):'<span class="chip warn">🌐 нет на сайте</span>'}${p.is_group||p.is_service?'':`<br>${p.has_buy?(p.purchase_url?`<a href="${esc(p.purchase_url)}" target="_blank" rel="noopener">🇨🇳 закуп</a>`:'<span class="meta">🇨🇳 закуп ✓</span>'):'<span class="chip warn">🇨🇳 нет закупа</span>'}`}${+p.sug>0?`<br><a href="#po/match" class="meta" data-nmmatch="1">💡 подсказок: ${p.sug}</a>`:''}</td></tr>`; }).join('') || `<tr><td colspan="${nmCanEdit()?10:9}" class="empty">Ничего не найдено</td></tr>`}</tbody></table></div>
    ${nmPagerHtml(f, D)}`}`;
  nmModalSync(e, f, cats, inp);
}
(()=>{ const st = document.createElement('style'); st.textContent = `.nm-2{display:flex;flex-direction:column;gap:4px;align-items:flex-start}.nm-tag{display:inline-block;padding:2px 8px;border-radius:7px;font-size:12px;line-height:1.4;white-space:nowrap;background:rgba(127,127,127,.12)}.nm-tag-x{opacity:.55;outline:1px dashed #e0a020}.nm-table td{vertical-align:middle}.nm-st{position:relative;display:inline-block;cursor:default}.nm-st-pop{display:none;position:fixed;z-index:20;min-width:240px;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:8px 10px;box-shadow:0 6px 24px rgba(0,0,0,.15);text-align:left;font-size:13px;flex-direction:column;gap:4px;white-space:nowrap}.nm-st .nm-st-pop{display:none!important}`; document.head.appendChild(st);
  // окно рисуем прямо в <body>: внутри «стеклянной» таблицы position:fixed обрезается
  let fl = null, cur = null; const hide = () => { if(fl){ fl.remove(); fl = null; } cur = null; };
  const place = el => { if(cur===el) return; hide(); const pop = el.querySelector('.nm-st-pop'); if(!pop) return; cur = el;
    fl = document.createElement('div'); fl.className = 'nm-st-pop'; fl.innerHTML = pop.innerHTML; fl.style.display = 'flex'; document.body.appendChild(fl);
    const r = el.getBoundingClientRect(), w = fl.offsetWidth, h = fl.offsetHeight;
    fl.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px'; fl.style.top = Math.max(8, r.bottom + h + 100 > innerHeight ? r.top - h - 4 : r.bottom + 4) + 'px'; fl.style.zIndex = 9999; };
  document.addEventListener('mouseover', e => { const el = e.target.closest && e.target.closest('.nm-st'); if(el) place(el); else if(cur) hide(); });
  document.addEventListener('focusin', e => { const el = e.target.closest && e.target.closest('.nm-st'); if(el) place(el); });
  document.addEventListener('click', e => { const el = e.target.closest && e.target.closest('.nm-st'); if(el){ if(cur===el) hide(); else place(el); } else if(cur) hide(); });
  addEventListener('scroll', hide, true); })();
document.addEventListener('mousedown', e => { if(e.target && e.target.id==='nm-modal' && S.nm) nmClose(); });
/* закрыть карточку: если её открыли из другого раздела (data-pcard) — вернуться туда */
function nmClose(){ S.nm.ed = null; const b = S.nm.back; S.nm.back = null;
  if(b && b!=='nom' && (S.tabs||[]).some(x=>x[0]===b)){ S.view = b; (S.lastView ||= {})[groupOf(b)[0]] = b; render(); loadView(); } else render(); }
/* имя товара → карточка товара (хаб) из любого списка */
const pcl = (id, html) => id ? `<a href="#" class="pcl" data-pcard="${esc(id)}">${html}</a>` : html;
async function pcardOpen(pid){
  if(!(S.tabs||[]).some(x=>x[0]==='nom')) return toast('Карточка товара открывается в «Номенклатуре» — у вас нет доступа к этой вкладке');
  let row = (S.nm.data&&S.nm.data.rows||[]).find(r=>r.id===pid), keep = false;
  if(!row){ const { data, error } = await sb.rpc('product_card', { p_id:pid }); if(error) return toast(errText(error)); if(!data || !data.row) return toast('Товар не найден');
    row = data.row; (S.nm.card ||= {})[pid] = data; keep = true; }
  const from = S.view;
  if(from!=='nom'){ S.nm.back = from; S.view = 'nom'; (S.lastView ||= {})[groupOf('nom')[0]] = 'nom'; }
  nmOpen(row, keep); if(!S.nm.data) loadView();
}
document.addEventListener('click', e => { const el = e.target.closest && e.target.closest('[data-pcard]'); if(!el) return; e.preventDefault(); e.stopPropagation(); pcardOpen(el.dataset.pcard); }, true);
const nmCanEdit = () => S.me && ['owner','manager','purchaser'].includes(S.me.role);
document.addEventListener('change', async e => { if(S.view!=='nom') return; const t = e.target, f = S.nm;
  if(t.dataset.nmcat){ const r = await sb.rpc('products_set_category', { p_ids:[t.dataset.nmcat], p_cat: t.value ? +t.value : null }); if(r.error) return toast(errText(r.error));
    const row = (f.data&&f.data.rows||[]).find(x=>x.id===t.dataset.nmcat); if(row){ row.category_id = t.value ? +t.value : null; row.category = t.value ? t.options[t.selectedIndex].text : null; } toast('Категория сохранена'); render(); }
  else if(t.dataset.nmsel){ f.sel = f.sel || {}; if(t.checked) f.sel[t.dataset.nmsel] = 1; else delete f.sel[t.dataset.nmsel]; render(); }
  else if(t.id==='nm-selall'){ f.sel = f.sel || {}; (f.data&&f.data.rows||[]).forEach(p=>{ if(t.checked) f.sel[p.id] = 1; else delete f.sel[p.id]; }); render(); }
});
document.addEventListener('click', async e => { if(S.view!=='nom') return; const t = e.target.closest('button'); if(!t) return; const f = S.nm;
  if(t.id==='nm-flag-x'){ f.flag = null; f.off = 0; f.data = null; render(); await loadNom(); render(); return; }
  if(t.dataset.nmai){ (f.open ||= {}).ai = true; render(); const b = document.getElementById('ai-box'); if(b){ b.open = true; b.scrollIntoView({ behavior:'smooth', block:'start' }); } return; }
  if(t.dataset.nmpo){ const e = f.ed; if(!e) return; const dd = PO.d || (PO.d = poNew()); if(!dd.items.some(i=>i.pid===e.id)) dd.items.push({ pid:e.id, name:e.name, barcode:e.barcode, qty:1, cost:'' });
    toast('Добавлено в новый заказ ('+dd.items.length+' поз.)'); render(); return; }
  if(t.dataset.nmpogo){ if(!(S.tabs||[]).some(x=>x[0]==='po')) return toast('Нет доступа к закупу'); f.ed = null; f.back = null; PO.mode = 'new'; S.view = 'po'; (S.lastView ||= {})[groupOf('po')[0]] = 'po'; render(); scrollTo(0,0); await loadView(); return; }
  if(t.id==='nm-bulk-clear'){ f.sel = {}; render(); }
  else if(t.id==='nm-bulk-arch' || t.id==='nm-bulk-unarch'){ const ids = Object.keys(f.sel||{}), on = t.dataset.arch==='1'; t.disabled = true;
    const r = await sb.rpc('products_set_archived', { p_ids:ids, p_arch:on }); t.disabled = false; if(r.error) return toast(errText(r.error));
    const d = r.data||{}; toast(on ? `В архив: ${d.changed}${d.with_stock?` (у ${d.with_stock} ещё есть остаток в магазинах)`:''}` : `Возвращено из архива: ${d.changed}`); f.sel = {}; await loadNom(); render(); }
  else if(t.id==='nm-bulk-grp'){ const ids = Object.keys(f.sel||{}); t.disabled = true; let linked = 0;
    for(const id of ids){ const r = await sb.rpc('product_mark_group', { p_id:id, p_on:true }); if(r.error){ t.disabled = false; return toast(errText(r.error)); } linked += +(r.data||{}).linked||0; }
    toast(`Отмечено как общий штрихкод: ${ids.length}. Такие товары на сайт не выводятся.`); f.sel = {}; await loadNom(); render(); }
  else if(t.id==='nm-bulk-go'){ const c = $('#nm-bulkcat').value; if(!c) return toast('Выберите категорию'); t.disabled = true;
    const r = await sb.rpc('products_set_category', { p_ids:Object.keys(f.sel), p_cat:+c }); if(r.error){ t.disabled = false; return toast(errText(r.error)); }
    toast('Категория назначена: '+r.data+' товарам'); f.sel = {}; await loadNom(); render(); }
});
function nmModalSync(e, f, cats, inp){
  const M = $('#modal'), has = !!M.querySelector('#nm-modal');
  if(!e){ if(has) M.innerHTML = ''; return; }
  if(e.id && !(f.gal ||= {})[e.id]) nmGalLoad(e.id);
  invProdLoad(e.id, f);  // статус запаса — лениво, один раз на товар
  if(e.id && !(f.card ||= {})[e.id]){ f.card[e.id] = 'wait'; sb.rpc('product_card', { p_id:e.id }).then(({ data, error }) => { f.card[e.id] = error ? { err:errText(error) } : (data || { err:'нет данных' }); if(S.view==='nom' && f.ed && f.ed.id===e.id) render(); }); }
  if(e.id && !(f.hist ||= {})[e.id] && nmCanEdit()){ f.hist[e.id] = 'wait'; sb.rpc('product_price_history', { p_id:e.id }).then(({ data }) => { f.hist[e.id] = data || []; if(S.view==='nom' && f.ed && f.ed.id===e.id) render(); }); }
  const ae = document.activeElement, keep = ae && M.contains(ae) && ae.id ? { id:ae.id, s:ae.selectionStart, e:ae.selectionEnd } : null;
  const sc = has ? M.querySelector('.dialog').scrollTop : 0;
  M.innerHTML = `<div class="overlay" id="nm-modal"><div class="dialog" role="dialog" aria-modal="true" style="max-width:820px">${nmEditorHtml(e, f, cats, inp)}</div></div>`;
  M.querySelector('.dialog').scrollTop = sc;
  aiPaint();
  if(keep){ const el = document.getElementById(keep.id); if(el){ el.focus(); try{ el.setSelectionRange(keep.s, keep.e); }catch(_){} } }
}
/* карточка-хаб: остатки по магазинам, продажи 30/90 дней, движение, открытые заказы */
function nmCardHtml(e, f, op){
  const C = (f.card||{})[e.id];
  if(!C || C==='wait') return '<div class="meta">Остатки, продажи и движение товара: загружаем…</div>';
  if(C.err) return `<div class="meta">Не удалось загрузить остатки и продажи: ${esc(C.err)}</div>`;
  const R = C.row || {}, by = R.by_store || {}, inc = C.incoming || {}, Sa = C.sales || {}, M = C.moves || [], P = C.po;
  const tot = Object.values(by).reduce((a,v)=>a+(+v||0),0), way = (+inc.ordered||0) + (+inc.transit||0);
  const dt = v => v ? new Date(v).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'}) : '—';
  const stN = id => { const st = S.allStores.find(x=>x.id===+id); return st ? stShort(st) : 'магазин '+id; };
  const PST = { draft:'черновик', ordered:'заказан', transit:'в пути' };
  return `<details class="cust" data-nmdet="cstk" ${(op.cstk ?? true)?'open':''}><summary style="cursor:pointer"><b>📦 Остатки по магазинам</b> <span class="meta">— всего ${tot}${way?` · едет ${way} (заказано ${+inc.ordered||0}, в пути ${+inc.transit||0})`:''}</span></summary>
      <div class="row" style="gap:4px;flex-wrap:wrap;justify-content:flex-start;margin-top:6px">${S.allStores.filter(st=>+(by[st.id]||0)!==0).map(st=>{ const q = +by[st.id]; return `<span class="chip ${q<0?'zero':''}" style="font-size:12px">${esc(stShort(st))} <b class="num">${q}</b></span>`; }).join('') || '<span class="meta">нигде нет</span>'}</div></details>
    <details class="cust" data-nmdet="csal" ${(op.csal ?? !!+Sa.q90)?'open':''}><summary style="cursor:pointer"><b>💰 Продажи</b> <span class="meta">— 30 дн.: ${+Sa.q30||0} шт. на ${fmt(Sa.s30||0)} · 90 дн.: ${+Sa.q90||0} шт. на ${fmt(Sa.s90||0)} · последняя: ${Sa.last?dt(Sa.last):'не продавался'}</span></summary>
      ${(Sa.by_store||[]).length?`<div class="scroll" style="margin-top:6px"><table class="mc"><thead><tr><th>Магазин</th><th>30 дн.</th><th>90 дн.</th></tr></thead><tbody>
        ${Sa.by_store.map(b=>`<tr><td class="mc-t">${esc(stN(b.store))}</td><td class="num" data-l="30 дн.">${+b.q30} шт. · ${fmt(b.s30)}</td><td class="num" data-l="90 дн.">${+b.q90} шт. · ${fmt(b.s90)}</td></tr>`).join('')}</tbody></table></div>`:'<div class="meta" style="margin-top:6px">За 90 дней продаж не было.</div>'}</details>
    ${(()=>{ const MV = ((f||S.nm||{}).mv||{})[e.id], dd = v => v ? new Date(v).toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit',year:'2-digit'}) : '—';
      const qn = v => { const n = +v||0; return (n>0?'+':'')+n.toLocaleString('ru-RU',{maximumFractionDigits:0}); };
      const body = !MV ? '<div class="meta" style="margin-top:6px">Откройте, чтобы загрузить.</div>' : MV==='wait' ? '<div class="meta" style="margin-top:6px">Загружаем…</div>' : MV.err ? `<div class="meta" style="margin-top:6px">${esc(MV.err)}</div>`
        : !MV.length ? '<div class="meta" style="margin-top:6px">Движений нет.</div>'
        : `<div class="scroll" style="margin-top:6px;max-height:420px;overflow:auto"><table class="mc"><thead><tr><th>Когда</th><th>Что</th><th>Где</th><th>Шт.</th></tr></thead><tbody>
          ${MV.map(m=>`<tr><td class="num mc-t">${dd(m.at)}</td><td data-l="Что">${esc(m.t)}${m.note?`<br><span class="meta">${esc(m.note)}</span>`:''}</td><td data-l="Где">${esc(m.w||'')}</td><td class="num" data-l="Шт." style="color:${+m.q>0?'var(--ok)':'var(--bad)'}">${qn(m.q)}</td></tr>`).join('')}</tbody></table></div>
          <div class="meta" style="margin-top:4px">Приёмки, перемещения и списания — из Wipon за всё время; продажи — по дням за год. Последние ${MV.length} записей.</div>`;
      return `<details class="cust" data-nmdet="cmov" data-mvid="${e.id}" ${op.cmov?'open':''}><summary style="cursor:pointer"><b>🔄 История движения</b> <span class="meta">— приёмки, перемещения, списания, продажи</span></summary>${body}</details>`; })()}
    ${Array.isArray(P)?`<details class="cust" data-nmdet="cpo" ${(op.cpo ?? !!P.length)?'open':''}><summary style="cursor:pointer"><b>🛒 Закуп</b> <span class="meta">— ${R.supplier?esc(R.supplier)+' · ':''}${R.cost!=null?'закуп '+fmt(R.cost)+' · ':''}${P.length?'открытых заказов: '+P.length:'открытых заказов нет'}</span></summary>
      <div class="stack" style="gap:6px;margin-top:6px">
      ${e.purchase_url?`<div><a href="${esc(e.purchase_url)}" target="_blank" rel="noopener">Ссылка на поставщика ↗</a></div>`:''}
      ${P.length?`<div class="scroll"><table class="mc"><thead><tr><th>Заказ</th><th>Статус</th><th>Шт.</th><th>Себест.</th><th>Ждём</th></tr></thead><tbody>
        ${P.map(o=>`<tr><td class="mc-t">№${o.number} · ${esc(noZh(o.supplier)||'поставщик')}${o.url?` <a href="${esc(o.url)}" target="_blank" rel="noopener">↗</a>`:''}</td><td data-l="Статус">${esc(PST[o.status]||o.status)}</td><td class="num" data-l="Шт.">${o.qty}${o.received!=null?' · получено '+o.received:''}</td><td class="num" data-l="Себест.">${o.cost!=null?fmt(o.cost):'—'}</td><td class="num" data-l="Ждём">${o.eta?dshort(o.eta):'—'}</td></tr>`).join('')}</tbody></table></div>`:''}
      ${poEdit()?`<div class="row" style="justify-content:flex-start;gap:6px;flex-wrap:wrap"><button class="btn small" data-nmpo="${e.id}" ${(PO.d&&PO.d.items||[]).some(i=>i.pid===e.id)?'disabled':''}>${(PO.d&&PO.d.items||[]).some(i=>i.pid===e.id)?'Уже в новом заказе':'В заказ'}</button>${PO.d&&(PO.d.items||[]).length?`<button class="btn small" data-nmpogo="1">Открыть новый заказ (${PO.d.items.length} поз.)</button>`:''}</div>`:''}
      </div></details>`:''}`;
}
/* история закупочных цен товара: где, у кого и почём брали */
function nmHistHtml(H, op){
  if(!H) return ''; if(H==='wait') return '<div class="meta">История закупок: загружаем…</div>';
  if(!H.length) return '<div class="cust meta">📈 История закупок: этот товар ещё не связан ни с одним заказом. Связь появляется при приёмке заказа из Китая или Alibaba.</div>';
  const CUR = { CNY:'¥', USD:'$', KZT:'₸' }, pr = h => h.price_cur!=null ? (CUR[h.currency]||'')+(+h.price_cur).toLocaleString('ru-RU',{maximumFractionDigits:2}) : '—';
  const same = H.filter(h => h.price_cur!=null && h.currency===H[0].currency), last = same[0], best = same.reduce((a,h)=> !a || +h.price_cur < +a.price_cur ? h : a, null);
  const diff = last && best && +best.price_cur < +last.price_cur ? Math.round((+last.price_cur - +best.price_cur) / +best.price_cur * 100) : 0;
  const src = { '1688':'1688', alibaba:'Alibaba', receipt:'приёмка' };
  return `<details class="cust" data-nmdet="hist" ${(op ?? diff)?'open':''}><summary style="cursor:pointer"><b>📈 История закупок (${H.length})</b>${last?` · последняя ${pr(last)} у ${esc(noZh(last.supplier)||'поставщика')}`:''}${diff?` · <span style="color:var(--bad)">дороже лучшей цены на ${diff}%: ${pr(best)} у ${esc(noZh(best.supplier)||'другого поставщика')}, ${dshort(best.at)}</span>`:''}</summary>
    <div class="scroll" style="margin-top:6px"><table><thead><tr><th>Дата</th><th>Где</th><th>Поставщик</th><th>Вариант</th><th>Цена</th><th>Себест.</th><th>Шт.</th><th></th></tr></thead><tbody>
    ${H.map(h=>`<tr style="${best&&h===best?'background:var(--soft)':''}"><td class="num">${dshort(h.at)}</td><td>${src[h.source]||esc(h.source||'')}</td><td>${esc(noZh(h.supplier)||'—')}</td><td class="meta">${esc(poSpec({ spec:h.spec })||'')}</td>
      <td class="num">${pr(h)}${best&&h===best?' <span class="chip ok">лучшая</span>':''}</td><td class="num">${h.kzt!=null?fmt(h.kzt):'—'}</td><td class="num">${h.qty}</td><td>${h.url?`<a href="${esc(h.url)}" target="_blank" rel="noopener">↗</a>`:''}</td></tr>`).join('')}</tbody></table></div></details>`;
}
/* ---------- AI-фото товара (Grok): стили из «Стили генерации фото украшений», распознавание изделия, несколько вариантов с автопроверкой ---------- */
const AI = { pid:null, cv:null, mode:null, pts:[], ppm:null, len:null, wid:null, busy:false, list:null, st:null, wb:false, srcs:[], srcBusy:false,
  an:null, anBusy:false, srcUrl:null, style:null, n:2, refs:[], showRej:false, run:null, styles:null, t0:0 };
function aiReset(pid){ Object.assign(AI, { pid, cv:null, mode:null, pts:[], ppm:null, len:null, wid:null, busy:false, list:null, wb:false, srcs:[], srcBusy:false,
  an:null, anBusy:false, srcUrl:null, style:null, n:2, refs:[], showRej:false, run:null }); }
async function aiInvoke(body){ const { data, error } = await sb.functions.invoke('photo_ai', { body });
  if(error){ let msg = error.message; try{ msg = (await error.context.json()).error || msg; }catch(_){} throw Error(msg); } return data; }
async function aiLoad(pid){
  const [{ data:l }, st, { data:sp }, { data:su }, sty] = await Promise.all([ sb.from('product_ai_photos').select('id,url,mode,style,status,source,check_result,attempts,cost_usd,wish,created_at').eq('product_id', pid).order('created_at', { ascending:false }).limit(40),
    AI.st ? Promise.resolve({ data:AI.st }) : sb.functions.invoke('photo_ai', { body:{ action:'status' } }),
    sb.from('site_products').select('photo,gallery').eq('product_id', pid).limit(5),
    sb.from('product_suppliers').select('photo').eq('product_id', pid).not('photo', 'is', null).limit(5),
    AI.styles ? Promise.resolve({ data:{ styles:AI.styles } }) : sb.functions.invoke('photo_ai', { body:{ action:'styles' } }) ]);
  if(AI.pid !== pid) return; AI.list = l || []; AI.st = st.data || AI.st || {}; AI.styles = (sty.data && sty.data.styles) || AI.styles || [];
  const src = []; (sp||[]).forEach(x => { if(x.photo) src.push([x.photo,'сайт']); (Array.isArray(x.gallery)?x.gallery:[]).forEach(u => typeof u==='string' && src.push([u,'сайт'])); });
  (su||[]).forEach(x => src.push([x.photo,'поставщик'])); AI.srcs = src; if(S.view==='nom') render(); }
/* готовые фото товара, которые можно взять как исходник: главное, сгенерированные, с сайта, от поставщика */
function aiSrcList(e){
  const out = [], seen = new Set(), add = (u, t) => { if(u && !seen.has(u)){ seen.add(u); out.push([u, t]); } };
  add(e.photo_url, 'главное'); const G = (S.nm.gal||{})[e.id]; if(Array.isArray(G)) G.forEach(x => add(x.url, 'галерея')); (AI.list||[]).filter(x=>x.status!=='rejected').forEach(x => add(x.url, 'AI')); (AI.srcs||[]).forEach(([u,t]) => add(u, t));
  return out.slice(0, 20);
}
/* распознать изделие и подобрать стили — сразу после загрузки исходного фото */
async function aiAnalyze(){
  if(!AI.cv || AI.anBusy || !(AI.st && AI.st.has_key)) return; const pid = AI.pid; AI.anBusy = true; AI.an = null; AI.srcUrl = null; render();
  try{ const d = await aiInvoke({ action:'analyze', product_id:pid, image:AI.cv.toDataURL('image/jpeg', 0.9) }); if(AI.pid !== pid) return;
    AI.an = d; AI.srcUrl = d.source_url || null; if(Array.isArray(d.styles) && d.styles.length) AI.styles = d.styles;
    const sg = (d.suggested && d.suggested.styles) || []; if(!AI.style || !(AI.styles||[]).some(s=>s.code===AI.style)) AI.style = (sg[0] && sg[0].code) || 'catalog';
    const sz = d.analysis && d.analysis.size_estimate; if(sz && !AI.len && !$('#ai-size')?.value) AI.sizeGuess = String(sz); }
  catch(err){ toast('Распознать не удалось: ' + err.message); }
  AI.anBusy = false; if(S.view==='nom') render(); }
function aiAnHtml(){
  if(AI.anBusy) return '<div class="meta">🔎 Silver распознаёт изделие и подбирает стили…</div>';
  const A = AI.an && AI.an.analysis; if(!A) return AI.cv && AI.st && AI.st.has_key ? '<button class="btn small" data-aian="1">🔎 Распознать изделие и подобрать стиль</button>' : '';
  const stones = (A.stones||[]).map(s => [s.count, s.color, s.kind, s.shape].filter(Boolean).join(' ')).filter(Boolean).join('; ');
  return `<div class="cust meta" style="line-height:1.45"><b>Silver распознал:</b> ${esc(AI.an.type_ru || A.type_ru || '')}${A.metal_color?' · металл: '+esc(A.metal_color):''}${stones?' · вставки: '+esc(stones):''}${A.size_estimate?' · ≈ '+esc(A.size_estimate):''}${A.notes?'<br>'+esc(A.notes):''}${AI.an.supplier?'<br><span class="chip warn">фото поставщика — получатся черновики, одобрить после фото настоящего изделия</span>':''}${AI.an.suggested&&AI.an.suggested.palette?'<br>Палитра: '+esc(AI.an.suggested.palette):''}</div>`; }
function aiStylesHtml(){
  const sg = (AI.an && AI.an.suggested && AI.an.suggested.styles) || [], why = Object.fromEntries(sg.map(s=>[s.code, s.why]));
  const L = (AI.styles||[]).slice().sort((a,b)=>(why[b.code]?1:0)-(why[a.code]?1:0)); if(!L.length) return '';
  const cur = AI.style || (sg[0] && sg[0].code) || 'catalog';
  return `<div class="stack" style="gap:4px"><span class="label">Стиль</span><div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start">${L.map(s=>`<button type="button" class="btn small ${s.code===cur?'primary':''}" data-aistyle="${esc(s.code)}" title="${esc(why[s.code]||s.purpose||'')}">${why[s.code]?'★ ':''}${esc(s.title)}${s.card_slot?` <span class="meta" style="font-size:10px">фото №${s.card_slot}</span>`:''}</button>`).join('')}</div>
    ${why[cur]?`<span class="meta">★ ${esc(why[cur])}</span>`:(L.find(s=>s.code===cur)||{}).purpose?`<span class="meta">${esc((L.find(s=>s.code===cur)||{}).purpose)}</span>`:''}</div>`; }
function aiStatusChip(x){
  const r = (x.check_result && x.check_result.reasons) || [];
  if(x.status==='approved') return '<span class="chip ok">одобрено</span>';
  if(x.status==='draft') return '<span class="chip ok" title="Прошло автопроверку совпадения с оригиналом">черновик ✓ проверка пройдена</span>';
  if(x.status==='supplier_draft') return '<span class="chip warn" title="Сделано по фото поставщика — одобрить можно после фото настоящего изделия">черновик по фото поставщика</span>';
  if(x.status==='rejected') return `<span class="chip zero" title="${esc(r.join('; '))}">брак ✗</span>${r.length?`<span class="meta" style="font-size:11px">${esc(r.join('; '))}</span>`:''}`;
  return ''; }
function aiCardHtml(e, x){
  const sty = (AI.styles||[]).find(s=>s.code===x.style), main = e.photo_url===x.url;
  return `<div class="stack" style="gap:4px;width:160px"><a href="${esc(x.url)}" target="_blank" rel="noopener"><img src="${esc(x.url)}" alt="" style="width:160px;height:160px;object-fit:cover;border-radius:10px${x.status==='rejected'?';opacity:.55':''}"></a>
    <span class="meta">${esc(sty?sty.title:x.style?x.style:x.mode==='model'?'на модели':'белый фон')} · ${dshort(x.created_at)}</span>${aiStatusChip(x)}
    ${main?'<span class="chip ok">главное фото</span>':x.id&&x.status!=='supplier_draft'?`<button class="btn small primary" data-airev="main:${x.id}"${x.status==='rejected'?' title="Фото не прошло автопроверку — нажимайте, только если сами сверили изделие"':''}>${x.status==='rejected'?'Одобрить вручную и сделать главным':'Одобрить и сделать главным'}</button>`:''}
    ${nmInGal(e.id, x.url)?'<span class="chip">в галерее</span>':x.status==='supplier_draft'?'':`<button class="btn small" data-aigal="${esc(x.url)}">В галерею</button>`}
    ${x.id&&x.status!=='rejected'&&!main?`<button class="btn small" data-airev="reject:${x.id}">В брак</button>`:''}</div>`; }
function aiPhotoHtml(e){
  if(AI.pid !== e.id){ aiReset(e.id); aiLoad(e.id); }
  const sizeTxt = AI.len ? `${AI.len}${AI.wid?' × '+AI.wid:''} мм` : (e.size_mm || AI.sizeGuess || '');
  const step = { wb:'Нажмите на белую (или серую) карточку на фото', r1:'Линейка: нажмите на отметку 0', r2:'Линейка: нажмите на отметку 1 см (10 мм)', l1:'Изделие: нажмите на один край (длина)', l2:'Изделие: нажмите на противоположный край', w1:'Ширина: нажмите на один край', w2:'Ширина: нажмите на другой край' }[AI.mode];
  const L = AI.list || [], good = L.filter(x=>x.status!=='rejected'), bad = L.filter(x=>x.status==='rejected');
  const refSrc = aiSrcList(e).filter(([u]) => /^https:\/\//.test(u));
  const secs = AI.busy ? Math.round((Date.now()-AI.t0)/1000) : 0;
  return `<details class="cust" data-nmdet="ai" ${AI.cv||AI.busy||(S.nm.open||{}).ai?'open':''} id="ai-box"><summary style="cursor:pointer"><b>✨ AI-фото для сайта (Grok)</b> <span class="meta">— каталог, студия, на модели, креатив… с проверкой, что изделие не изменилось</span></summary>
    ${AI.st && !AI.st.has_key ? (AI.st.owner ? `<div class="stack" style="gap:6px;margin-top:8px"><span class="meta">Впишите ключ Grok: console.x.ai → API Keys → Create. Ключ хранится на сервере, в браузер не возвращается.</span><div class="row" style="gap:6px"><input id="ai-key" type="password" placeholder="xai-…" autocomplete="off" style="flex:1"><button class="btn small primary" id="ai-key-save">Сохранить ключ</button></div></div>` : '<div class="meta" style="margin-top:8px">Генерация заработает, когда владелец впишет ключ Grok.</div>') : ''}
    <div class="stack" style="gap:8px;margin-top:8px">
      <label class="btn small" style="cursor:pointer;align-self:flex-start">📷 ${AI.cv?'Заменить фото из магазина':'Загрузить фото из магазина'}<input type="file" id="ai-file" accept="image/*" hidden></label>
      ${(()=>{ const S2 = aiSrcList(e); return S2.length?`<div class="stack" style="gap:4px"><span class="meta">или взять готовое фото:${AI.srcBusy?' загружаем…':''}</span><div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start">${S2.map(([u,t])=>`<button type="button" data-aisrc="${esc(u)}" title="${esc(t)}" style="border:0;padding:0;background:none;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px" ${AI.srcBusy?'disabled':''}><img src="${esc(u)}" alt="" loading="lazy" style="width:60px;height:60px;object-fit:cover;border-radius:8px;border:1px solid var(--line,#ddd)"><span class="meta" style="font-size:10px">${esc(t)}</span></button>`).join('')}</div></div>`:''; })()}
      <span class="meta">Совет: снимайте рядом с белой карточкой (для цвета) и линейкой (для размера) — на готовой картинке их не будет.</span>
      ${AI.cv?`<div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start">
        <button class="btn small ${AI.mode==='wb'?'primary':''}" data-aimode="wb">⚪ Цвет по карточке${AI.wb?' ✓':''}</button>
        <button class="btn small ${/^r/.test(AI.mode||'')?'primary':''}" data-aimode="r1">📏 Линейка${AI.ppm?' ✓':''}</button>
        <button class="btn small ${/^l/.test(AI.mode||'')?'primary':''}" data-aimode="l1" ${AI.ppm?'':'disabled'}>↔ Длина${AI.len?' ✓':''}</button>
        <button class="btn small ${/^w/.test(AI.mode||'')?'primary':''}" data-aimode="w1" ${AI.ppm?'':'disabled'}>↕ Ширина${AI.wid?' ✓':''}</button>
        ${AI.wb?'<button class="btn small" data-aimode="undo">↺ Вернуть исходные цвета</button>':''}</div>
        ${step?`<div class="chip warn" style="align-self:flex-start">👉 ${step}</div>`:''}
        <canvas id="ai-cv" style="max-width:100%;max-height:420px;object-fit:contain;border-radius:10px;cursor:crosshair;touch-action:manipulation;background:#eee"></canvas>
        ${aiAnHtml()}`:''}${aiStylesHtml()}
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px 10px">
        <label class="stack" style="gap:2px"><span class="label">Размер изделия</span><input id="ai-size" value="${esc(sizeTxt)}" placeholder="например 18 × 12 мм"></label>
        <label class="stack" style="gap:2px"><span class="label">Вариантов</span><select id="ai-n">${[1,2,3,4].map(k=>`<option value="${k}" ${k===AI.n?'selected':''}>${k}</option>`).join('')}</select></label>
      </div>
      <label class="stack" style="gap:2px"><span class="label">Пожелания к генерации</span><textarea id="ai-wish" rows="2" placeholder="например: девушка, шея крупно, дневной свет, бежевый свитер">${esc(AI.wish||'')}</textarea></label>
      <details ${AI.refs.length?'open':''}><summary class="meta" style="cursor:pointer">Референсы стиля — необязательно (до 3): свет, палитра и настроение из ваших лучших фото${AI.refs.length?' · выбрано '+AI.refs.length:''}</summary>
        <div class="stack" style="gap:6px;margin-top:6px">
          ${refSrc.length?`<div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start">${refSrc.map(([u,t])=>{ const on = AI.refs.includes(u); return `<button type="button" data-airef="${esc(u)}" title="${esc(t)}" style="border:${on?'2px solid var(--accent,#c58b2e)':'1px solid var(--line,#ddd)'};padding:0;border-radius:8px;overflow:hidden;background:none;cursor:pointer"><img src="${esc(u)}" alt="" loading="lazy" style="width:52px;height:52px;object-fit:cover;display:block${on?'':';opacity:.75'}"></button>`; }).join('')}</div>`:''}
          <div class="row" style="gap:6px"><input id="ai-ref-url" placeholder="или вставьте ссылку на картинку https://…" style="flex:1"><button type="button" class="btn small" id="ai-ref-add">Добавить</button></div>
          ${AI.refs.filter(u=>!refSrc.some(([x])=>x===u)).map(u=>`<span class="chip">${esc(u.slice(0,60))}… <button type="button" data-airef="${esc(u)}" style="border:0;background:none;cursor:pointer">✕</button></span>`).join('')}
        </div></details>
      <div class="row" style="gap:8px;flex-wrap:wrap;justify-content:flex-start">
        <button class="btn primary" data-aigo="1" ${AI.cv&&!AI.busy&&!AI.anBusy?'':'disabled'}>✨ Сгенерировать${AI.style?' — '+esc(((AI.styles||[]).find(s=>s.code===AI.style)||{}).title||AI.style):''}</button>
        ${!AI.cv&&!AI.busy?'<span class="meta">👆 Сначала выберите фото изделия: «Загрузить фото» или любое готовое фото выше. Стиль — из списка, референсы не нужны.</span>':''}${AI.busy?`<span class="meta">Grok рисует ${AI.n} вар. и проверяет каждый на совпадение с изделием, брак перерисовывает… ${secs} с (обычно 30–120 с)</span>`:''}</div>
      ${AI.run?`<span class="meta">Последний запуск: прошло проверку ${AI.run.passed} из ${(AI.run.photos||[]).length}, попыток ${AI.run.attempts}, расход $${(+AI.run.cost_usd||0).toFixed(3)} ≈ ${fmt(Math.round((+AI.run.cost_usd||0)*520))}${AI.run.note?' · '+esc(AI.run.note):''}</span>`:''}
      ${good.length?`<div class="row" style="gap:10px;flex-wrap:wrap;justify-content:flex-start;align-items:flex-start">${good.map(x=>aiCardHtml(e, x)).join('')}</div>`:''}
      ${bad.length?`<button type="button" class="btn small" data-airej="1" style="align-self:flex-start">${AI.showRej?'скрыть':'показать'} брак (${bad.length})</button>${AI.showRej?`<div class="row" style="gap:10px;flex-wrap:wrap;justify-content:flex-start;align-items:flex-start">${bad.map(x=>aiCardHtml(e, x)).join('')}</div>`:''}`:''}
    </div></details>`;
}
function aiPaint(){
  const c = document.getElementById('ai-cv'); if(!c || !AI.cv) return;
  c.width = AI.cv.width; c.height = AI.cv.height; const g = c.getContext('2d'); g.drawImage(AI.cv, 0, 0);
  g.fillStyle = '#e11d48'; g.strokeStyle = '#e11d48'; g.lineWidth = Math.max(2, c.width/400);
  for(const p of AI.pts){ g.beginPath(); g.arc(p[0], p[1], Math.max(5, c.width/160), 0, 7); g.fill(); }
  if(AI.pts.length===2){ g.beginPath(); g.moveTo(...AI.pts[0]); g.lineTo(...AI.pts[1]); g.stroke(); }
}
function aiWhiteBalance(x, y){
  const g = AI.cv.getContext('2d'), r = Math.max(4, Math.round(AI.cv.width/150));
  const d = g.getImageData(Math.max(0,x-r), Math.max(0,y-r), r*2, r*2).data; let R=0,G=0,B=0,n=0;
  for(let i=0;i<d.length;i+=4){ R+=d[i]; G+=d[i+1]; B+=d[i+2]; n++; } R/=n; G/=n; B/=n;
  const k = (R+G+B)/3, s = Math.min(1.6, 240/Math.max(k,1)), gr = k/R*s, gg = k/G*s, gb = k/B*s;
  if(!AI.orig) AI.orig = g.getImageData(0, 0, AI.cv.width, AI.cv.height);
  const img = g.getImageData(0, 0, AI.cv.width, AI.cv.height), p = img.data;
  for(let i=0;i<p.length;i+=4){ p[i]=Math.min(255,p[i]*gr); p[i+1]=Math.min(255,p[i+1]*gg); p[i+2]=Math.min(255,p[i+2]*gb); }
  g.putImageData(img, 0, 0); AI.wb = true;
}
async function aiUseBlob(blob){ const bm = await createImageBitmap(blob); const k = Math.min(1, 1600/Math.max(bm.width, bm.height));
  const c = document.createElement('canvas'); c.width = Math.round(bm.width*k); c.height = Math.round(bm.height*k); c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
  Object.assign(AI, { cv:c, orig:null, wb:false, mode:'wb', pts:[], ppm:null, len:null, wid:null, an:null, srcUrl:null }); render(); aiAnalyze(); }
document.addEventListener('click', async e => { const t = e.target.closest('button[data-aisrc]'); if(!t || AI.srcBusy) return; e.preventDefault();
  const u = t.dataset.aisrc, ext = !/supabase\.co\//.test(u); AI.srcBusy = true; render();
  try{ const r = await fetch(u, { mode:'cors', cache:'no-store' }); if(!r.ok) throw Error('HTTP ' + r.status); const b = await r.blob(); if(!/^image\//.test(b.type||'image/')) throw Error('не картинка');
    AI.srcBusy = false; await aiUseBlob(b); toast('Фото загружено — отметьте белую карточку или сразу генерируйте'); }
  catch(err){ AI.srcBusy = false; render(); toast(ext ? 'Это фото с сайта, браузер не даёт его прочитать — скачайте и загрузите вручную' : 'Не удалось загрузить фото: ' + err.message); } });
document.addEventListener('change', async e => {
  if(e.target.id==='ai-file' && e.target.files[0]){ await aiUseBlob(e.target.files[0]); }
  else if(e.target.id==='ai-wish') AI.wish = e.target.value;
  else if(e.target.id==='ai-n') AI.n = +e.target.value || 2;
});
document.addEventListener('click', async e => {
  const c = e.target.closest('#ai-cv');
  if(c && AI.cv && AI.mode){ const r = c.getBoundingClientRect(), x = Math.round((e.clientX - r.left) * c.width / r.width), y = Math.round((e.clientY - r.top) * c.height / r.height);
    if(AI.mode==='wb'){ aiWhiteBalance(x, y); AI.srcUrl = null; AI.mode = 'r1'; AI.pts = []; return render(); }
    AI.pts.push([x, y]); const dist = () => Math.hypot(AI.pts[1][0]-AI.pts[0][0], AI.pts[1][1]-AI.pts[0][1]);
    if(AI.pts.length===2){
      if(AI.mode==='r2'){ AI.ppm = dist()/10; AI.mode = 'l1'; }
      else if(AI.mode==='l2'){ AI.len = Math.round(dist()/AI.ppm); AI.mode = 'w1'; toast('Длина: '+AI.len+' мм. Можно измерить ширину или сразу генерировать'); }
      else if(AI.mode==='w2'){ AI.wid = Math.round(dist()/AI.ppm); AI.mode = null; }
      setTimeout(()=>{ AI.pts = []; aiPaint(); }, 600);
    } else AI.mode = AI.mode.replace('1','2');
    return render(); }
  const t = e.target.closest('button'); if(!t) return;
  if(t.dataset.aimode){ if(t.dataset.aimode==='undo'){ if(AI.orig){ AI.cv.getContext('2d').putImageData(AI.orig, 0, 0); AI.orig = null; } AI.wb = false; AI.srcUrl = null; } else { AI.mode = t.dataset.aimode; AI.pts = []; } render(); }
  else if(t.id==='ai-key-save'){ const k = $('#ai-key').value.trim(); if(!k) return; t.disabled = true;
    try{ await aiInvoke({ action:'set_key', key:k }); }catch(err){ t.disabled = false; return toast(err.message); }
    t.disabled = false; AI.st = { ...(AI.st||{}), has_key:true }; toast('Ключ Grok сохранён'); render(); if(AI.cv && !AI.an) aiAnalyze(); }
  else if(t.dataset.aian){ aiAnalyze(); }
  else if(t.dataset.aistyle){ AI.style = t.dataset.aistyle; render(); }
  else if(t.dataset.airef){ const u = t.dataset.airef; AI.refs = AI.refs.includes(u) ? AI.refs.filter(x=>x!==u) : AI.refs.length>=3 ? (toast('Не больше 3 референсов'), AI.refs) : [...AI.refs, u]; render(); }
  else if(t.id==='ai-ref-add'){ const u = ($('#ai-ref-url')||{}).value?.trim() || ''; if(!/^https:\/\//.test(u)) return toast('Нужна ссылка на картинку, начинается с https://');
    if(AI.refs.length>=3) return toast('Не больше 3 референсов'); if(!AI.refs.includes(u)) AI.refs = [...AI.refs, u]; render(); }
  else if(t.dataset.airej){ AI.showRej = !AI.showRej; render(); }
  else if(t.dataset.aigo){ if(!AI.cv || AI.busy) return;
    const size = ($('#ai-size')||{}).value || '', wish = ($('#ai-wish')||{}).value || ''; AI.wish = wish; AI.n = +(($('#ai-n')||{}).value || AI.n || 2);
    const pid = AI.pid, style = AI.style || (AI.an && AI.an.suggested && AI.an.suggested.styles && AI.an.suggested.styles[0] && AI.an.suggested.styles[0].code) || 'catalog';
    if(size) sb.rpc('product_size_set', { p_id:pid, p_size:size });
    AI.busy = true; AI.t0 = Date.now(); render(); const tick = setInterval(()=>{ if(AI.busy && S.view==='nom' && AI.pid===pid) render(); }, 5000);
    const body = { action:'gen', product_id:pid, style, n:AI.n, wish, size, refs:AI.refs };
    if(AI.srcUrl) body.image_url = AI.srcUrl; else body.image = AI.cv.toDataURL('image/jpeg', 0.9);
    try{ const d = await aiInvoke(body); if(AI.pid !== pid) return;
      AI.run = d; AI.list = [...(d.photos||[]).map(p => ({ ...p, created_at:new Date().toISOString() })), ...(AI.list||[]).filter(x => !(d.photos||[]).some(p=>p.id===x.id))];
      toast(d.passed ? `Готово: ${d.passed} вар. прошли проверку. Лучший — «Одобрить и сделать главным»` : 'Ни один вариант не прошёл проверку — см. брак и причины'); }
    catch(err){ toast(err.message); }
    finally{ clearInterval(tick); AI.busy = false; render(); } }
  else if(t.dataset.airev){ const [act, id] = t.dataset.airev.split(':'), x = (AI.list||[]).find(p=>String(p.id)===id); if(!x) return;
    if(act==='main' && x.status==='rejected' && t.dataset.sure!=='1'){ t.dataset.sure = '1'; t.textContent = 'Точно? Изделие сверили сами — нажмите ещё раз'; return; }
    t.disabled = true;
    try{ await aiInvoke(act==='main' ? { action:'review', photo_id:+id, decision:'approve', make_main:true, force:x.status==='rejected' } : { action:'review', photo_id:+id, decision:'reject' }); }
    catch(err){ t.disabled = false; return toast(err.message); }
    if(act==='main'){ x.status = 'approved'; if(S.nm.ed) S.nm.ed.photo_url = x.url; const row = (S.nm.data&&S.nm.data.rows||[]).find(r=>r.id===AI.pid); if(row) row.photo_url = x.url; toast('Одобрено и стало главным фото'); nmGalLoad(AI.pid); }
    else { x.status = 'rejected'; toast('Отправлено в брак'); }
    render(); }
  else if(t.dataset.aigal){ t.disabled = true; const { error } = await sb.rpc('product_photo_add', { p_id:AI.pid, p_url:t.dataset.aigal }); if(error){ t.disabled = false; return toast(errText(error)); }
    toast('Добавлено в галерею товара'); await nmGalLoad(AI.pid); }
  else if(t.dataset.aimain){ const { error } = await sb.rpc('product_photo_set', { p_id:AI.pid, p_url:t.dataset.aimain }); if(error) return toast(errText(error)); nmGalLoad(AI.pid);
    if(S.nm.ed) S.nm.ed.photo_url = t.dataset.aimain; const row = (S.nm.data&&S.nm.data.rows||[]).find(x=>x.id===AI.pid); if(row) row.photo_url = t.dataset.aimain; toast('Главное фото обновлено'); render(); }
});
/* страницы номенклатуры: 1 2 3 … N и сколько товаров на странице */
function nmPagerHtml(f, D){
  const lim = f.lim || 50, pages = Math.max(1, Math.ceil((D.total||0) / lim)), cur = Math.floor(f.off / lim) + 1;
  const set = new Set([1, pages, cur-2, cur-1, cur, cur+1, cur+2].filter(n => n>=1 && n<=pages)), list = [...set].sort((a,b)=>a-b);
  let prev = 0, btns = '';
  for(const n of list){ if(n - prev > 1) btns += '<span class="meta">…</span>'; btns += `<button class="btn small ${n===cur?'primary':''}" data-nmpage="${n}" ${n===cur?'aria-current="page"':''}>${n}</button>`; prev = n; }
  return `<div class="row" style="margin-top:10px;flex-wrap:wrap;gap:6px;justify-content:flex-start">
    ${pages>1?`<button class="btn small" data-nmpage="${Math.max(1,cur-1)}" ${cur>1?'':'disabled'}>‹</button>${btns}<button class="btn small" data-nmpage="${Math.min(pages,cur+1)}" ${cur<pages?'':'disabled'}>›</button>`:''}
    <span class="meta" style="margin-left:auto">Показывать по</span><select id="nm-lim">${[50,100,200].map(n=>`<option value="${n}" ${n===lim?'selected':''}>${n}</option>`).join('')}</select>
    <span class="meta">${(D.total||0).toLocaleString('ru-RU')} товаров · стр. ${cur} из ${pages}</span></div>`;
}
document.addEventListener('change', async e => { if(S.view!=='nom' || e.target.id!=='nm-withphoto') return; S.nm.flag = e.target.checked ? 'photo' : null; S.nm.off = 0; S.nm.data = null; render(); await loadNom(); render(); });
document.addEventListener('change', async e => { if(S.view!=='nom' || e.target.id!=='nm-lim') return; S.nm.lim = +e.target.value; S.nm.off = 0; S.nm.data = null; render(); await loadNom(); render(); });
function nmEditorHtml(e, f, cats, inp){
  const op = f.open || {}, G = e.id && Array.isArray((f.gal||{})[e.id]) ? f.gal[e.id] : [], ed = nmCanEdit();
  const sel = (k, label, opts) => `<label class="stack" style="gap:2px"><span class="label">${label}</span><select data-nf="${k}">${opts}</select></label>`;
  return `<div class="stack" style="gap:10px">
     <div class="row" style="align-items:flex-start"><div style="min-width:0">${e.id?`<div class="meta">Карточка товара${e.barcode?' · '+esc(e.barcode):''}</div>`:''}<h2 style="margin:0;text-wrap:balance">${e.id?esc(e.name||'Без названия'):'Новый товар'}</h2></div><button class="btn small" id="nm-close">Закрыть</button></div>
     <div class="row" style="justify-content:flex-start;align-items:flex-start;gap:14px;flex-wrap:wrap">
       <div class="stack" style="gap:6px;width:150px;flex:none">
         ${e.photo_url?`<a href="${esc(e.photo_url)}" target="_blank" rel="noopener"><img src="${esc(e.photo_url)}" alt="" style="width:150px;height:150px;object-fit:cover;border-radius:12px;display:block"></a>`:'<span class="thumb" style="width:150px;height:150px"></span>'}
         ${e.id?nmGalHtml(e, f, G, ed):`<label class="btn small" style="cursor:pointer;text-align:center">📷 Фото<input type="file" id="nm-photo" accept="image/*" hidden></label>`}
         ${e.id&&ed?`<button class="btn small" data-nmai="1">✨ AI-фото</button>`:''}
         ${f.busy?'<span class="meta">Загружаем фото…</span>':''}
       </div>
       <div class="stack" style="gap:8px;flex:1;min-width:260px">
         ${inp('name','Название *')}
         ${e.id?`<div class="meta num" style="line-height:1.4">${esc(nmInfo(e))||'категория, цвет и материал не указаны'}<br>Остаток по сети: <b>${e.stock??'—'}</b>${(e.sites||[]).some(x=>x.url)?' · '+(e.sites||[]).filter(x=>x.url).map(x=>`<a href="${esc(x.url)}" target="_blank" rel="noopener">${x.site==='moon'?'mooncollection.kz':'sunshinejewelry.kz'}</a>`).join(' · '):' · на сайте не найден'}</div>`:''}
         <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px 10px">
           ${inp('price','Цена, ₸ *','type="number" min="0" inputmode="numeric"')}${inp('cost','Закуп, ₸','type="number" min="0" inputmode="numeric"')}
           ${inp('barcode','Штрихкод', 'placeholder="пусто — создать свой"')}${inp('sku','Артикул')}${inp('china_art','Артикул Китая','placeholder="артикул поставщика"')}
           ${sel('brand', 'Бренд'+(e.id?'':' *'), [['','—'],['moon','MOON'],['sunshine','Sunshine'],['both','MOON и Sunshine']].map(([k,v])=>`<option value="${k}" ${(e.brand||'')===k?'selected':''}>${v}</option>`).join(''))}
           ${sel('category_id', 'Категория', `<option value="">—</option>${cats.map(c=>`<option value="${c.id}" ${String(e.category_id)===String(c.id)?'selected':''}>${esc(c.name)}</option>`).join('')}`)}
           ${inp('material','Материал','list="nm-mats"')}${inp('color','Цвет','list="nm-colors"')}${inp('supplier','Поставщик')}
         </div>
         ${inp('purchase_url','Ссылка на закуп')}
       </div>
     </div>
     <datalist id="nm-mats">${['Серебро 925','Нержавейка','Мед сплав','Пластик','мельхиор','Жемчуг','Кожа','другой'].map(m=>`<option value="${m}">`).join('')}</datalist>
     <datalist id="nm-colors">${['золото','серебро','цветной','черный'].map(m=>`<option value="${m}">`).join('')}</datalist>
     <div class="row" style="flex-wrap:wrap;gap:8px 16px">
       <span class="row" style="gap:16px;flex-wrap:wrap;justify-content:flex-start"><label title="Под одним штрихкодом продаются разные изделия одной цены — на сайте это много карточек"><input type="checkbox" data-nf="is_group" ${e.is_group?'checked':''}> Общий штрихкод</label>
         <label><input type="checkbox" data-nf="archived" ${e.archived?'checked':''}> В архиве</label></span>
       <span class="row" style="gap:8px">${e.id&&e.barcode?`<button class="btn small" data-labels='${esc(JSON.stringify([{n:e.name,b:e.barcode,p:+e.price,q:1}]))}'>Этикетка</button>`:''}
         <button class="btn primary" id="nm-save">${e.id?'Сохранить':'Создать товар'}</button></span></div>
     ${invProdHtml(e, f)}
     ${e.id?nmCardHtml(e, f, op):''}
     ${e.id?nmAttrsHtml(e, f):''}
     ${e.id?nmHistHtml((f.hist||{})[e.id], op.hist):''}
     ${e.id&&ed?aiPhotoHtml(e):''}
     <details class="cust" data-nmdet="site" ${op.site||f.sq?'open':''}><summary style="cursor:pointer"><b>🔗 Связь с сайтом</b> <span class="meta">${!e.id?'— сначала сохраните товар':(e.sites||[]).length?'— связан: '+(e.sites||[]).map(x=>x.site==='moon'?'MOON':'Sunshine').join(', '):'— не связан'}</span></summary>
       ${!e.id?'':`<div class="stack" style="gap:6px;margin-top:8px">
       ${(e.sites||[]).map(x=>`<div class="row"><span>${x.site==='moon'?'MOON':'Sunshine'}: ${esc(x.title)} ${x.url?`<a href="${esc(x.url)}" target="_blank" rel="noopener">открыть</a>`:''}</span><button class="btn small" data-nmunlink="${x.site}:${x.uid}">Отвязать</button></div>`).join('')}
       <input id="nm-sq" placeholder="Найти карточку на сайте по названию" value="${esc(f.sq)}" autocomplete="off">
       ${f.sfound.map(x=>`<button class="prod" data-nmlink="${x.site}:${x.uid}">${thumb({photo_url:x.photo})}<span><b>${esc(x.title)}</b><br><span class="meta">${x.site==='moon'?'mooncollection.kz':'sunshinejewelry.kz'}${x.linked_to?' · сейчас связан с: '+esc(x.linked_to):''}</span></span><span class="price num">${fmt(x.price)}</span></button>`).join('')}</div>`}
     </details>
   </div>`.replace(/<label class="stack" style="gap:4px">/g, '<label class="stack" style="gap:2px">');
}
/* галерея фото товара: несколько фото, одно главное (оно же photo_url) */
function nmInGal(pid, url){ const G = (S.nm.gal||{})[pid]; return Array.isArray(G) && G.some(x => x.url===url); }
async function nmGalLoad(pid){
  (S.nm.gal ||= {})[pid] = (S.nm.gal[pid] && S.nm.gal[pid] !== 'wait') ? S.nm.gal[pid] : 'wait';
  const { data } = await sb.from('product_photos').select('id,url,sort').eq('product_id', pid).order('sort').order('id');
  S.nm.gal[pid] = data || []; if(S.view==='nom' && S.nm.ed && S.nm.ed.id===pid) render();
}
function nmGalHtml(e, f, G, ed){
  const list = G.length ? G : (e.photo_url ? [{ id:null, url:e.photo_url }] : []);
  return `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px">
    ${list.map(x=>{ const main = x.url===e.photo_url;
      return `<div style="position:relative">
        <button type="button" ${x.id&&!main&&ed?`data-ngmain="${x.id}" title="Сделать главным"`:'disabled'} style="border:${main?'2px solid var(--accent,#c58b2e)':'1px solid var(--line,#ddd)'};padding:0;border-radius:8px;overflow:hidden;background:none;cursor:${main?'default':'pointer'};display:block;width:100%"><img src="${esc(x.url)}" alt="" loading="lazy" style="width:100%;aspect-ratio:1;object-fit:cover;display:block"></button>
        ${x.id&&ed?`<button type="button" data-ngdel="${x.id}" title="${f.galDel===x.id?'Нажмите ещё раз, чтобы убрать':'Убрать из галереи'}" style="position:absolute;top:2px;right:2px;width:20px;height:20px;border-radius:50%;border:0;padding:0;font-size:11px;line-height:20px;cursor:pointer;background:${f.galDel===x.id?'var(--bad,#d33)':'rgba(0,0,0,.55)'};color:#fff">${f.galDel===x.id?'?':'✕'}</button>`:''}
        ${main?'<span style="position:absolute;left:2px;bottom:2px;font-size:9px;background:rgba(0,0,0,.6);color:#fff;border-radius:4px;padding:0 3px">главное</span>':''}</div>`; }).join('')}
    </div>
    ${ed?`<label class="btn small" style="cursor:pointer;text-align:center">＋ фото<input type="file" id="nm-gal-add" accept="image/*" multiple hidden></label>`:''}
    ${G==='wait'?'<span class="meta">загружаем фото…</span>':''}
    ${list.length>1?'<span class="meta" style="font-size:11px">Нажмите на фото, чтобы сделать главным</span>':''}
    <details data-nmdet="purl" ${(f.open||{}).purl?'open':''}><summary class="meta" style="cursor:pointer;font-size:12px">ссылка на главное фото</summary><input data-nf="photo_url" placeholder="ссылка на картинку" value="${esc(e.photo_url||'')}" style="margin-top:4px;width:100%"></details>`;
}
async function nmGalUpload(files){
  const e = S.nm.ed; if(!e || !e.id || !files.length) return;
  S.nm.busy = true; render(); let ok = 0;
  for(const [i, file] of [...files].entries()){
    try{
      const img = await createImageBitmap(file); const k = Math.min(1, 1600/Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width*k); c.height = Math.round(img.height*k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
      const path = `${e.id}/${Date.now()}-${i}.jpg`;
      const { error } = await sb.storage.from('product-photos').upload(path, blob, { contentType:'image/jpeg', upsert:true }); if(error) throw error;
      const url = sb.storage.from('product-photos').getPublicUrl(path).data.publicUrl;
      const r = await sb.rpc('product_photo_add', { p_id:e.id, p_url:url }); if(r.error) throw r.error;
      if(!e.photo_url){ e.photo_url = url; const row = (S.nm.data&&S.nm.data.rows||[]).find(x=>x.id===e.id); if(row) row.photo_url = url; }
      ok++;
    }catch(err){ toast('Фото не загрузилось: '+errText(err)); }
  }
  S.nm.busy = false; if(ok) toast(ok===1?'Фото добавлено':'Добавлено фото: '+ok); await nmGalLoad(e.id); render();
}
document.addEventListener('change', e => { if(e.target.id==='nm-gal-add' && e.target.files.length) nmGalUpload(e.target.files); });
document.addEventListener('toggle', e => { const d = e.target; if(!d || !d.dataset || !d.dataset.nmdet || S.view!=='nom') return; (S.nm.open ||= {})[d.dataset.nmdet] = d.open; }, true);
document.addEventListener('click', async e => {
  const t = e.target.closest('button[data-ngmain],button[data-ngdel]'); if(!t || S.view!=='nom' || !S.nm.ed) return;
  const ed = S.nm.ed, f = S.nm;
  if(t.dataset.ngmain){ const { data, error } = await sb.rpc('product_photo_main', { p_photo:+t.dataset.ngmain }); if(error) return toast(errText(error));
    ed.photo_url = data; const row = (f.data&&f.data.rows||[]).find(x=>x.id===ed.id); if(row) row.photo_url = data; f.galDel = null; toast('Главное фото обновлено'); await nmGalLoad(ed.id); return; }
  const id = +t.dataset.ngdel;
  if(f.galDel !== id){ f.galDel = id; render(); setTimeout(()=>{ if(f.galDel===id){ f.galDel = null; if(S.view==='nom') render(); } }, 4000); return; }
  f.galDel = null; const { error } = await sb.rpc('product_photo_del', { p_photo:id }); if(error) return toast(errText(error));
  const { data:p } = await sb.from('products').select('photo_url').eq('id', ed.id).maybeSingle(); ed.photo_url = p ? p.photo_url : ed.photo_url;
  const row = (f.data&&f.data.rows||[]).find(x=>x.id===ed.id); if(row) row.photo_url = ed.photo_url; toast('Фото убрано из галереи'); await nmGalLoad(ed.id);
});
function nmInfo(p){ return [p.category, p.color, p.material, p.stone, {moon:'MOON',sunshine:'Sunshine',both:'MOON и Sunshine'}[p.brand]||p.brand, +p.price===0?'⚠ нет розничной цены':'', p.supplier?'поставщик '+p.supplier:''].filter(Boolean).join(' · '); }
function nmSiteLinks(p){ const L=(p.sites||[]).filter(x=>x.url); return L.length?`<div class="meta" style="padding:0 10px 8px">${L.map(x=>`🔗 <a href="${esc(x.url)}" target="_blank" rel="noopener">${x.site==='moon'?'mooncollection.kz':'sunshinejewelry.kz'}${x.status==='review'?' (связь не проверена)':''}</a>`).join(' &nbsp; ')}</div>`:''; }
const ATTR_F = [['metal','Металл'],['plating','Покрытие'],['probe','Проба'],['stones','Вставки'],['size','Размер / длина'],['clasp','Застёжка'],['color','Цвет металла']];
function nmAttrsHtml(e, f){
  const A = (f.attrs ||= {})[e.id];
  if(A===undefined){ f.attrs[e.id] = null; sb.rpc('product_attrs_get', { p_id:e.id }).then(({ data }) => { f.attrs[e.id] = data || { a:null }; if(S.view==='nom' && S.nm.ed && S.nm.ed.id===e.id) render(); }); }
  const a = (A && A.a) || null;
  return `<details class="cust" ${a?'open':''}><summary style="cursor:pointer"><b>💎 Характеристики</b> <span class="meta">${!A?'загружаем…':!a?'ещё не заполнены':a.error?'не удалось распознать':A.ok?'✓ проверено':'заполнено ИИ — проверьте'}</span></summary>
    ${a&&!a.error?`<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:6px 10px;margin-top:8px">
      ${ATTR_F.map(([k,l])=>`<label class="stack" style="gap:2px"><span class="label">${l}</span><input data-nattr="${k}" value="${esc(a[k]==null?'':String(a[k]))}" ${nmCanEdit()?'':'disabled'}></label>`).join('')}
      <label class="stack" style="gap:2px"><span class="label">Гипоаллергенно</span><select data-nattr="hypo" ${nmCanEdit()?'':'disabled'}>${[['','не понятно'],['true','да'],['false','нет']].map(([v,t])=>`<option value="${v}" ${String(a.hypo??'')===v?'selected':''}>${t}</option>`).join('')}</select></label></div>
      ${nmCanEdit()?`<button class="btn small primary" data-nattrok="${e.id}" style="margin-top:8px">${A.ok?'Сохранить':'✓ Верно, сохранить'}</button>`:''}`:''}
  </details>`;
}
function nmOpen(p, keep){ if(p && p.id && !keep && S.nm.card) delete S.nm.card[p.id]; S.nm.ed = { ...NM_EMPTY(), ...p, category_id: p.category_id??'', cost: p.cost??'', supplier: p.supplier||'', sites: p.sites||[] }; S.nm.sq=''; S.nm.sfound=[]; render(); }
async function nmSave(){
  const e = S.nm.ed; if(!e) return;
  const { data, error } = await sb.rpc('product_save', { p: { ...e, sites: undefined } });
  if(error) return toast(errText(error));
  toast(e.id ? 'Сохранено' : 'Товар создан, штрихкод '+data.barcode);
  e.id = data.id; e.barcode = data.barcode;
  const row = [e.id, e.barcode, e.sku||'', e.name, Number(e.price), e.photo_url||'', e.category_id||null, 0, e.brand||''];
  const i = S.catalog.findIndex(a=>a[0]===e.id); if(i>=0) S.catalog[i]=row; else S.catalog.push(row);
  try{ ls.set('kassa_catalog4', { at:S.catalogAt, items:S.catalog }); }catch(_){}
  await loadNom(); const fresh = S.nm.data.rows.find(r=>r.id===e.id); if(fresh) nmOpen(fresh); else render();
}
async function nmPhoto(file){
  const e = S.nm.ed; if(!file || !e) return;
  S.nm.busy = true; render();
  try{
    const img = await createImageBitmap(file); const k = Math.min(1, 1200/Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width*k); c.height = Math.round(img.height*k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    const path = `${e.id || 'new'}/${Date.now()}.jpg`;
    const { error } = await sb.storage.from('product-photos').upload(path, blob, { contentType:'image/jpeg', upsert:true });
    if(error) throw error;
    e.photo_url = sb.storage.from('product-photos').getPublicUrl(path).data.publicUrl;
    toast('Фото загружено — нажмите «Сохранить»');
  }catch(err){ toast('Фото не загрузилось: '+errText(err)); }
  S.nm.busy = false; render();
}

/* ---------- сайт ↔ база ---------- */
const SITE_ST = [['review','Проверить'],['auto','Связано автоматически'],['confirmed','Подтверждено'],['siteonly','Только на сайте — нет в базе'],['group','Общий товар (скрыто)'],['baseonly','Только в базе — нет на сайте']];
const SITE_NAME = { moon:'mooncollection.kz', sunshine:'sunshinejewelry.kz' };
/* «Цепочка товаров»: закуп (1688) → база → сайт в одном месте.
   «Связывание» — подсказки по фото (по товарам, Китай без товара, сайт без товара); «Проверка сайта» — прежняя вкладка «Сайт». */
const CH = { tab:'prod' };
{ const m = INIT_HASH.match(/^#site\/([a-z]+)/); if(m && m[1]==='prod') CH.tab = m[1]; }
const CH_PO = { prod:'prod', china:'transit', sitefree:'site' };
const CH_TABS = [['prod','🔗 Связать']];
const chIsPo = () => !!CH_PO[CH.tab];
function chCnt(k){ if(k==='prod') return PO.pn && PO.pn.all; const f = S.st, D = f && f.data; if(!D || !D.counts) return null; const c0 = x => D.counts[f.site+':'+x] || 0;
  return k==='baseonly' ? (f.baseTotal||null) : ['review','auto','confirmed','group'].includes(k) ? c0(k) : null; }
function chainHead(){
  return `<div class="row" style="flex-wrap:wrap"><h2>Цепочка товаров</h2><span class="meta" style="flex:1">закуп 1688 → база → сайт</span></div>
  <div class="filters" ${CH_TABS.length<2?'hidden':''}>${CH_TABS.map(([k,v])=>{ const n = chCnt(k); return `<button class="btn small ${CH.tab===k?'primary':''}" data-chtab="${k}">${v}${n!=null?` (${n})`:''}</button>`; }).join('')}</div>`; }
// внутри «Цепочки» строка разделов уже сверху — у Китая оставляем только «в пути / получены / все»
// шармы: в базе это общий товар, поэтому карточку сайта связываем прямо с позицией закупа 1688
function charmTable(pic){ const L = PO.clist;
  if(!L) return '<div class="empty">Загружаем…</div>'; if(!L.length) return '<div class="empty">Подсказок нет</div>';
  return `<div class="meta" style="margin:6px 0">Карточки сайта, у которых в базе нет своего товара (общий товар «в асс», шармы и т.п.), связываем прямо с позицией закупа 1688 по фото. Сравниваем только ту же категорию и цвет, шармы — только с шармами. Когда такие товары заведёте в базе отдельно, связь перейдёт на них.</div>
  <div class="scroll"><table class="mc" style="width:100%"><thead><tr><th style="text-align:left">🌐 На сайте</th><th style="text-align:left">🇨🇳 Похожие в закупе</th></tr></thead><tbody>${L.map(r=>`<tr style="vertical-align:top">
    <td style="min-width:220px"><div class="row" style="justify-content:flex-start;gap:8px;align-items:flex-start">${pic(r.photo)}<div><b>${esc(r.title||'')}</b><div class="meta">${r.site==='moon'?'MOON':'Sunshine'}${r.url?` · <a href="${esc(r.url)}" target="_blank" rel="noopener">на сайте</a>`:''}${r.pname?`<br>в базе: ${esc(r.pname)}`:''}</div>
      <button class="btn small" style="margin-top:4px" data-chbno="${r.ref}">✖ Здесь нет</button></div></div></td>
    <td><div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">${(r.cands||[]).map(c=>`<div style="width:150px">${pic(c.photo,130)}<div class="meta" style="max-height:2.4em;overflow:hidden">${esc(noZh(c.title)||'')}</div><div class="meta">заказ №${esc(String(c.order_no||''))}${c.url?` · <a href="${esc(c.url)}" target="_blank" rel="noopener">открыть</a>`:''}</div>
      <button class="btn small ${c.poi===r.pick?'primary':''}" data-chbok="${r.ref}:${c.poi}">✅ Это он</button></div>`).join('')}</div></td></tr>`).join('')}</tbody></table></div>`; }
function poScopeRow(){ if(S.view!=='site') return `<div class="filters">${[['prod','📦 По товарам'],['transit','Китай: в пути'],['received','Китай: получены'],['all','Китай: все'],['site','🌐 Сайт без товара']].map(([k,v])=>`<button class="btn small ${(PO.mscope||'prod')===k?'primary':''}" data-pomscope="${k}">${v}</button>`).join('')}</div>`;
  if(CH.tab!=='china') return ''; return `<div class="filters">${[['transit','в пути'],['received','получены'],['all','все заказы']].map(([k,v])=>`<button class="btn small ${PO.mscope===k?'primary':''}" data-pomscope="${k}">${v}</button>`).join('')}</div>`; }
function chSync(){ if(chIsPo()){ PO.mode = 'match'; const want = CH_PO[CH.tab]; if(CH.tab==='china'){ if(!['transit','received','all'].includes(PO.mscope)) PO.mscope = 'transit'; } else PO.mscope = want; } else if(S.st) S.st.status = CH.tab; }
/* «Цепочка товара» — одна страница: слева закуп 1688, в центре товар базы, справа сайт. Где звена нет — там и дописываем связь. */
const CHN2 = { need:'sug', cat:'', mat:'', q:'', off:0, data:null, rows:null };
const CH_STEPS = [['buychk','Закуп ↔ база: проверить'],['sug','Подсказки по фото'],['check','База ↔ сайт: проверить'],['all','Все товары']];
const CH_NEED = [['buychk','⚠️ Закуп: перепроверить'],['all','Все'],['buy','Нет закупа'],['site','Нет на сайте'],['sug','💡 Есть подсказки'],['check','Сайт: подтвердить'],['warn','⚠️ Не совпадает цвет/категория'],['full','✅ Полная цепочка'],['grp','📦 Общие товары (в асс)'],['charms','🌐 На сайте есть, в базе нет: сайт ↔ закуп']];
/* общий товар: один штрихкод на много моделей. Раскрываем — каждая модель (карточка сайта) со своим закупом */
async function loadGroup(id){ const { data, error } = await sb.rpc('chain_group', { p_id:id }); if(error){ toast(errText(error)); return; } (CHN2.grp ||= {})[id] = data || []; }
function groupRows(p, pic){ const M = (CHN2.grp||{})[p.id]; if(!M) return '<div class="empty">Загружаем модели…</div>'; if(!M.length) return '<div class="empty">Моделей на сайте нет</div>';
  const nb = M.filter(m=>m.buy).length;
  return `<div class="meta" style="margin:2px 0 8px">Моделей на сайте: <b>${M.length}</b>, с закупом: <b>${nb}</b>. Остаток и продажи считаются по общему штрихкоду, закуп — по каждой модели.</div>
  <table class="mc" style="width:100%"><thead><tr><th style="text-align:left;width:60%">🇨🇳 Закуп этой модели</th><th style="text-align:left">🌐 Модель на сайте</th></tr></thead><tbody>${M.map(m=>`<tr style="vertical-align:top">
    <td>${m.buy ? `<div class="row" style="justify-content:flex-start;gap:8px;align-items:flex-start">${pic(m.buy.photo)}<div style="font-size:13px"><div class="meta">✓ закуп</div><div style="max-height:2.6em;overflow:hidden">${esc(noZh(m.buy.title)||'')}</div><div class="meta">заказ №${esc(String(m.buy.order_no||''))}${m.buy.url?` · <a href="${esc(m.buy.url)}" target="_blank" rel="noopener">1688</a>`:''}</div><button class="btn small" style="margin-top:4px" data-grun="${p.id}:${m.site}:${m.uid}">🗑 Отвязать</button></div></div>`
      : (m.cands||[]).length ? `<div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">${m.cands.map(c=>`<div style="width:130px">${pic(c.photo,120)}<div class="meta" style="max-height:2.4em;overflow:hidden">${esc(noZh(c.title)||'')}</div><div class="meta">заказ №${esc(String(c.order_no||''))}${c.url?` · <a href="${esc(c.url)}" target="_blank" rel="noopener">открыть</a>`:''}</div><button class="btn small ${c.poi===m.pick?'primary':''}" data-chbok="${m.ref}:${c.poi}">✅ Это он</button></div>`).join('')}<div><button class="btn small" data-chbno="${m.ref}">✖ Здесь нет</button></div></div>`
      : `<span class="chip warn">${m.skip?'в закупе не нашли':'нет закупа'}</span>`}</td>
    <td><div class="row" style="justify-content:flex-start;gap:8px;align-items:flex-start">${pic(m.photo)}<div style="font-size:13px">${m.url?`<a href="${esc(m.url)}" target="_blank" rel="noopener"><b>${esc(m.title||'карточка')}</b></a>`:`<b>${esc(m.title||'')}</b>`}<div class="meta">${m.site==='moon'?'MOON':'Sunshine'}${m.price?' · '+fmt(+m.price):''}</div><button class="btn small" style="margin-top:4px" data-pmun="s:${m.site}:${m.uid}" title="Убрать модель из этого общего товара">🗑 Не этот товар</button></div></div></td></tr>`).join('')}</tbody></table>`; }
async function loadChain(more){
  const F = CHN2; if(!F.locs){ const { data } = await sb.rpc('local_suppliers'); F.locs = data || []; }
  if(!F.cats){ const { data } = await sb.from('categories').select('id,name').eq('hidden',false).order('name'); F.cats = data || []; }
  if(F.need==='charms'){ PO.mneed = 'charms'; const { data, error } = await sb.rpc('charm_buy_list', { p_limit: 80, p_q: F.q.trim()||null }); if(error) toast(errText(error)); PO.clist = (data&&data.rows)||[]; PO.cn = data&&data.n; return; }
  if(!more) F.off = 0;
  if(F.need==='moonsite' && !more) await sb.rpc('refresh_moon_site_cand');
  const { data, error } = await sb.rpc('chain_list', { p_need:F.need, p_cat:F.cat?+F.cat:null, p_mat:F.mat||null, p_q:F.q.trim()||null, p_offset:F.off, p_limit:50 });
  if(error){ toast(errText(error)); return; }
  F.data = data; F.rows = more ? [...(F.rows||[]), ...(data.rows||[])] : (data.rows||[]);
  if(PO.cn==null) sb.rpc('charm_buy_list', { p_limit: 0 }).then(({data}) => { if(data){ PO.cn = data.n; if(S.view==='site') render(); } });
}
function renderChain(){
  const F = CHN2, D = F.data, N = (D&&D.n)||{}, L = F.rows;
  const pic = (u, w=80) => u?`<img referrerpolicy="no-referrer" src="${esc(/\/product-photos\/base\//.test(u)?u.replace('/product-photos/base/','/product-photos/thumb/base/'):/cbu\d*\.alicdn\.com\/img\/ibank/.test(u)&&!/_\d+x\d+/.test(u)?u+'_400x400.jpg':u)}" data-full="${esc(u)}" onerror="if(this.src!==this.dataset.full)this.src=this.dataset.full" loading="lazy" style="width:${w}px;height:${w}px;object-fit:cover;border-radius:10px;background:#eee;flex:none">`:`<span style="width:${w}px;height:${w}px;border-radius:10px;background:#eee;display:inline-block;flex:none"></span>`;
  const box = (ph, html) => `<div class="row" style="justify-content:flex-start;gap:8px;align-items:flex-start;margin-bottom:8px">${pic(ph)}<div style="min-width:0;font-size:13px">${html}</div></div>`;
  const sug = (kind, x, pid) => box(x.photo, `<div class="meta">💡 похоже</div><div style="max-height:2.6em;overflow:hidden">${esc(noZh(x.title)||'')}</div>
      <div class="meta">${kind==='s'?(x.site==='moon'?'MOON':'Sunshine'):(x.refs>1?x.refs+' позиции · заказы №':'заказ №')+x.order_no}${x.url?` · <a href="${esc(x.url)}" target="_blank" rel="noopener">открыть</a>`:''}</div>
      <span class="row" style="gap:4px;justify-content:flex-start;margin-top:4px"><button class="btn small primary" data-pmok="${kind}:${x.ref}:${pid}">✅ Связать</button><button class="btn small" data-pmno="${kind}:${x.ref}">✖ Не он</button></span>`);
  const buyCol = p => {
    const BG = []; (p.buys||[]).forEach(x => { const k = x.url || noZh(x.title) || x.id; const g = BG.find(g=>g.k===k); if(g) g.L.push(x); else BG.push({ k, L:[x] }); });
    const B = BG.map(({L}) => { const x = L.find(y=>y.chk) || L[0], nos = [...new Set(L.map(y=>y.order_no).filter(Boolean))];
      return box(x.photo, `<div class="meta">✓ закуп</div><div style="max-height:2.6em;overflow:hidden">${esc(noZh(x.title)||'')}</div><div class="meta">${nos.length>1?`<details style="display:inline"><summary style="cursor:pointer">все закупы этого товара: ${nos.length} ▾</summary>${nos.map(n=>'заказ №'+esc(String(n))).join(', ')}</details>`:'заказ №'+esc(String(nos[0]||''))}${x.url?` · <a href="${esc(x.url)}" target="_blank" rel="noopener">1688</a>`:''}</div>${x.chk?`<br><span class="chip" style="background:#c0392b;color:#fff">⚠️ фото не совпало — проверь</span><br><button class="btn small primary" style="margin-top:4px" data-bchkok="${x.id}:${p.id}">✅ Верно</button> `:''}<button class="btn small" style="margin-top:4px" data-pmun="c:${L.map(y=>y.id).join(',')}">🗑 Отвязать</button>`); }).join('');
    const U = !B && p.purchase_url ? `<div class="meta">✓ <a href="${esc(p.purchase_url)}" target="_blank" rel="noopener">ссылка на закуп</a></div>` : '';
    const S2 = (p.cs||[]).map(x => sug('c', x, p.id)).join('');
    const SUP = p.sup && !B && noZh(p.sup) ? `<div class="meta">✓ поставщик: ${esc(p.sup)}</div>` : '';
    const LOC = !B && !U && !p.sup && (CHN2.locs||[]).length ? `<div class="row" style="gap:4px;justify-content:flex-start;margin-top:4px"><select data-chsup="${p.id}"><option value="">Местный поставщик…</option>${CHN2.locs.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div>` : '';
    return (B + U + SUP + S2 || '<span class="chip warn">нет закупа</span>') + LOC; };
  const siteCol = p => {
    const A = (p.sites||[]).map(x => box(x.photo, `${x.warn?`<span class="chip" style="background:#c0392b;color:#fff">⚠️ ${esc(x.warn)}</span><br>`:''}<div class="meta">${['review','auto'].includes(x.st)?'<span class="chip warn">авто — проверь</span>':'✓ сайт'} · ${x.site==='moon'?'MOON':'Sunshine'}</div>
      ${x.url?`<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title||'карточка')}</a>`:esc(x.title||'')}<br>
      ${x.var?`<span class="meta">цвет в карточке: <b>${esc(x.var)}</b></span><br>`:x.colors?`<span class="meta">на сайте цвет: ${esc(x.colors)}</span><br>`:''}
      ${x.main===false?'<span class="meta">одна карточка на несколько цветов</span>':`${['review','auto'].includes(x.st)?`<button class="btn small primary" style="margin-top:4px" data-pmsok="${x.site}:${x.uid}:${p.id}">✅ Верно</button> `:''}<button class="btn small" style="margin-top:4px" data-pmun="s:${x.site}:${x.uid}">🗑 Отвязать</button>`}`)).join('');
    const S2 = (p.ss||[]).map(x => sug('s', x, p.id)).join('');
    const find = PO.sfind===p.id ? `<div style="margin-top:6px"><input id="pm-sq" data-pid="${p.id}" placeholder="Название на сайте" value="${esc(PO.sq||'')}" style="width:100%">
        ${(PO.sfound||[]).map(x=>`<button class="prod" style="width:100%;margin-top:4px" data-pmslink="${x.site}:${x.uid}:${p.id}">${pic(x.photo,48)}<span style="text-align:left"><b>${esc(x.title)}</b><br><span class="meta">${x.site==='moon'?'MOON':'Sunshine'}${x.linked_to?' · сейчас связан с: '+esc(x.linked_to):''}</span></span></button>`).join('')||'<div class="meta">Начните вводить название</div>'}
        <button class="btn small" style="margin-top:4px" data-pmsfind="${p.id}">Закрыть</button></div>`
      : `<button class="btn small" style="margin-top:2px" data-pmsfind="${p.id}" data-name="${esc(p.name)}">🔍 Найти на сайте</button>`;
    return (A + S2 || '<span class="chip warn">нет на сайте</span><br>') + find; };
  const mats = ['Нержавейка','Мед сплав','Серебро 925','Пластик','мельхиор','Жемчуг','Кожа','другой'];
  $('#main').innerHTML = `${tabChild('site')?`<div class="sbar" style="flex-wrap:wrap;margin-bottom:8px"><div class="seg" style="display:inline-flex;flex-wrap:wrap">${poModes().map(([k,v])=>`<button data-pomode="${k}" aria-pressed="false">${v}</button>`).join('')}<button aria-pressed="true">🔗 Связи</button></div></div>`:'<div class="row" style="flex-wrap:wrap"><h2>Связи</h2></div>'}<div class="meta" style="margin-bottom:6px">слева закуп 1688 → в центре товар → справа сайт.</div>
  <div class="filters"><input id="ch-q" placeholder="Поиск: название или штрихкод" value="${esc(F.q)}" style="flex:1;min-width:180px"></div>
  <div style="display:flex;gap:6px;overflow-x:auto;margin:8px 0 4px;padding-bottom:2px">
    ${CH_STEPS.map(([k,v],i)=>{ const ico = ({buychk:'🧾',sug:'🖼',check:'🌐',all:'📚'})[k]||'•', tip = ({buychk:'Закуп связан с товаром автоматически, но фото не совпало точь-в-точь — подтвердить или отвязать',sug:'Silver нашёл похожий товар по фото — связать или «не он»',check:'Карточка сайта связана автоматически — подтвердить или отвязать',all:'Все товары и их связи'})[k]||'';
      return `<button class="card" data-chneed="${k}" title="${tip}" style="flex:1;min-width:110px;text-align:center;cursor:pointer;padding:8px 6px;${F.need===k?'outline:2px solid var(--accent,#6b5bd6)':''}"><div style="font-size:20px">${ico}</div><div class="num" style="font-size:20px;font-weight:700;${k!=='all'&&+N[k]>0?'color:#e0a020':''}">${N[k]!=null?N[k]:'…'}</div><div class="meta" style="font-size:12px">${v}</div></button>`; }).join('')}
  </div>
  <div class="card" style="margin:0 0 8px;padding:8px 12px">
    <div class="meta">${({buychk:'Эти связи с закупом сделаны автоматически, но фото поставщика и фото в базе не совпали точь-в-точь. Нажми «Верно» или «Отвязать».',sug:'Silver нашёл похожее по фото. Нажми «Связать», если это тот же товар, или «Не он».',check:'Эти карточки сайта связаны автоматически. Нажми «Верно» или «Отвязать».',grp:'Один штрихкод на много моделей. Раскрой товар и выбери закуп для каждой модели.'})[F.need]||''}</div></div>
  ${F.need==='moonsite'&&D?`<div class="card meta" style="margin:6px 0">Кандидаты на сайт MOON: в магазинах MOON от 3 шт., за 60 дней продано от 3, есть фото, карточки на сайте нет (и нет второго цвета или похожего названия). Всего: <b>${D.total}</b>. Сверху самые продаваемые. Ничего не загружено — сначала посмотри список.</div>`:''}
  ${F.need==='charms' ? charmTable((u,w)=>pic(u,w||80)) : !L ? '<div class="empty">Загружаем…</div>' : !L.length ? '<div class="empty">Ничего не нашлось</div>' :
  `
  <div class="scroll"><table class="mc" style="width:100%;table-layout:fixed"><thead><tr><th style="text-align:left;width:34%">🇨🇳 Закуп</th><th style="text-align:left;width:28%">📦 Товар в базе</th><th style="text-align:left;width:38%">🌐 Сайт</th></tr></thead><tbody>
  ${L.map(p=>p.grp ? `<tr style="vertical-align:top"><td>${(p.buys||[]).length||p.purchase_url||p.sup||(p.cs||[]).length?buyCol(p):''}<div class="meta">закуп по моделям: <b>${p.models_buy||0}</b> из ${p.models||0}</div></td>
    <td style="background:var(--soft,rgba(127,127,127,.06))">${box(p.photo, `<span class="chip">📦 общий товар</span><br><b>${pcl(p.id, esc(p.name))}</b><div class="meta">${esc(p.barcode||'')} · ${fmt(+p.price||0)}${p.material?' · '+esc(p.material):''}</div>${+p.sold60>0?`<div class="meta">продано за 60 дн: <b>${p.sold60}</b></div>`:''}`)}</td>
    <td><div><b>${p.models||0}</b> ${(n=>n%10===1&&n%100!==11?'модель':[2,3,4].includes(n%10)&&![12,13,14].includes(n%100)?'модели':'моделей')(p.models||0)} на сайте</div><button class="btn small ${CHN2.open===p.id?'':'primary'}" style="margin:4px 0" data-gropen="${p.id}">${CHN2.open===p.id?'▲ Свернуть':'▼ Раскрыть модели'}</button><br>${siteCol(p)}</td></tr>
    ${CHN2.open===p.id?`<tr><td colspan="3" style="padding:10px 14px;border-left:4px solid var(--accent,#888)">${groupRows(p, pic)}</td></tr>`:''}` : `<tr style="vertical-align:top"><td>${buyCol(p)}</td>
    <td style="background:var(--soft,rgba(127,127,127,.06))">${box(p.photo, `<b>${pcl(p.id, esc(p.name))}</b><div class="meta">${esc(p.barcode||'')} · ${fmt(+p.price||0)}${p.material?' · '+esc(p.material):''}</div>${+p.sold60>0?`<div class="meta">продано за 60 дн: <b>${p.sold60}</b></div>`:''}`)}</td>
    <td>${siteCol(p)}</td></tr>`).join('')}</tbody></table></div>
  ${D && L.length < D.total ? `<div class="row" style="justify-content:center;margin:10px 0"><button class="btn" id="ch-more">Показать ещё (${D.total - L.length})</button></div>` : ''}`}`;
}
document.addEventListener('click', async e => { if(S.view!=='site') return; const b = e.target.closest && e.target.closest('[data-chneed],#ch-more,#ch-bulk-go,[data-gropen],[data-grun],[data-bchkok]'); if(!b) return;
  if(b.dataset.bchkok){ const [poi, pid] = b.dataset.bchkok.split(':'); b.disabled = true; const { error } = await sb.rpc('poi_check_set', { p:[{ id:poi, recheck:true, ok:true }] }); if(error){ b.disabled = false; return toast(errText(error)); }
    const r = (CHN2.rows||[]).find(x=>x.id===pid); if(r){ const x = (r.buys||[]).find(y=>y.id===poi); if(x) x.chk = false; if(CHN2.need==='buychk' && !(r.buys||[]).some(y=>y.chk)) CHN2.rows = CHN2.rows.filter(z=>z!==r); } toast('Отмечено: верно'); return render(); }
  if(b.dataset.gropen){ const id = b.dataset.gropen; CHN2.open = CHN2.open===id ? null : id; render(); if(CHN2.open){ await loadGroup(id); render(); } return; }
  if(b.dataset.grun){ const [pid, site, uid] = b.dataset.grun.split(':'); b.disabled = true; const { error } = await sb.rpc('site_buy_unlink', { p_site:site, p_uid:uid }); if(error){ b.disabled = false; return toast(errText(error)); }
    toast('Закуп отвязан'); const r = (CHN2.rows||[]).find(x=>x.id===pid); if(r) r.models_buy = Math.max(0, (r.models_buy||0) - 1); await loadGroup(pid); return render(); }
  if(b.id==='ch-bulk-go'){ const sup = +($('#ch-bulk-sup')||{}).value; if(!sup) return toast('Выберите поставщика'); const ids = Object.keys(CHN2.sel||{}).filter(k=>CHN2.sel[k]); b.disabled = true;
    let n = 0; for(const id of ids){ const { error } = await sb.rpc('product_set_supplier', { p_id:id, p_sup:sup }); if(error){ toast(errText(error)); break; } n++; }
    toast(`Поставщик назначен: ${n}`); CHN2.sel = {}; CHN2.rows = null; render(); await loadChain(); return render(); }
  if(b.id==='ch-more'){ CHN2.off += 50; b.disabled = true; await loadChain(true); return render(); }
  CHN2.need = b.dataset.chneed; CHN2.rows = null; render(); await loadChain(); render(); });
document.addEventListener('change', async e => { if(S.view!=='site') return; const t = e.target;
  if(t.dataset && t.dataset.chsel){ (CHN2.sel ||= {})[t.dataset.chsel] = t.checked; return render(); }
  if(t.id==='ch-selall'){ CHN2.sel ||= {}; (CHN2.rows||[]).filter(p=>!p.has_buy).forEach(p=>{ CHN2.sel[p.id] = t.checked; }); return render(); }
  if(t.dataset && t.dataset.chsup){ if(!t.value) return; const { error } = await sb.rpc('product_set_supplier', { p_id:t.dataset.chsup, p_sup:+t.value }); if(error) return toast(errText(error)); toast('Поставщик сохранён'); const r = (CHN2.rows||[]).find(x=>x.id===t.dataset.chsup); if(r){ r.sup = t.options[t.selectedIndex].text; r.has_buy = true; } return render(); }
  if(t.id==='ch-cat'){ CHN2.cat = t.value; } else if(t.id==='ch-mat'){ CHN2.mat = t.value; } else if(t.id==='ch-other'){ if(!t.value) return; CHN2.need = t.value; CHN2.open = null; } else return; CHN2.rows = null; render(); await loadChain(); render(); });
document.addEventListener('input', e => { if(S.view!=='site' || e.target.id!=='ch-q') return; CHN2.q = e.target.value; clearTimeout(CHN2.qT); CHN2.qT = setTimeout(async()=>{ CHN2.rows = null; await loadChain(); render(); }, 400); });
async function loadSite(){
  const f = S.st; f.data = null;
  const pk = f.site+':'+f.status;
  if(!f.parts || f.partsKey!==pk){ const r = await sb.rpc('site_parts2', { p_site:f.site, p_status: f.status==='baseonly' ? null : f.status }); f.parts = (r.data || []).sort((a,b) => (!a.name)-(!b.name) || b.n-a.n); f.partsKey = pk; if(!f.parts.some(x=>x.part===f.part)) f.part = null; }
  const bo = f.status==='baseonly';
  const [{ data, error }, b] = await Promise.all([
    sb.rpc('site_list2', { p_site:f.site, p_status:bo?'review':f.status, p_q:f.q.trim(), p_offset:f.off, p_limit:bo?0:50, p_part:f.part||null, p_sort:f.sort||null, p_desc:!!f.desc }),
    sb.rpc('site_base_only2', { p_site:f.site, p_q:f.q.trim(), p_offset:f.off, p_limit:bo?50:0, p_sort:f.sort||null, p_desc:!!f.desc }) ]);
  if(error){ toast(errText(error)); f.data = { rows:[], counts:{} }; } else f.data = data;
  f.baseTotal = b.data ? b.data.total : 0; f.base = bo && b.data ? b.data.rows : [];
}
function siteImg(u){ return u ? `<img class="thumb" style="width:64px;height:64px" src="${esc(thumbUrl(u))}" data-full="${esc(u)}" alt="" loading="lazy" decoding="async" onerror="if(this.dataset.full&&this.src!==this.dataset.full)this.src=this.dataset.full">` : '<span class="thumb" style="width:64px;height:64px"></span>'; }
function renderSite(){
  const f = S.st, D = f.data, c0 = k => (D && D.counts && D.counts[f.site+':'+k]) || 0;
  const cnt = k => k==='siteonly' ? c0('none')+c0('rejected') : k==='baseonly' ? (f.baseTotal||0) : c0(k);
  $('#main').innerHTML = `${S.view==='site'?'':`<h2>Сайт ↔ база товаров</h2>`}
    <p class="meta">Слева карточка с сайта, справа товар из базы, с которым она связана. Через эту связь на сайт пойдут остатки, а в кассу — фото. Товары с общим штрихкодом (например «Серьги 3500») на сайт не выводятся и с карточками не связываются.</p>

    <div class="filters">${Object.entries(SITE_NAME).map(([k,v])=>`<button class="btn small ${f.site===k?'primary':''}" data-stsite="${k}">${v}</button>`).join('')}</div>
    <div class="filters">${S.view==='site'?'':SITE_ST.map(([k,v])=>`<button class="btn small ${f.status===k?'primary':''}" data-ststatus="${k}">${v} · ${cnt(k)}</button>`).join('')}
      <input id="st-q" placeholder="Поиск: название или штрихкод" value="${esc(f.q)}" style="flex:1;min-width:200px"></div>
    ${f.status==='baseonly'?'':`<div class="filters"><select id="st-part" aria-label="Раздел сайта"><option value="">Все разделы сайта${(f.parts||[]).length?' ('+(f.parts||[]).length+')':''}</option>${(f.parts||[]).map(x=>`<option value="${esc(x.part)}" ${f.part===x.part?'selected':''}>${esc(x.name || 'Без названия: '+(x.sample||[]).slice(0,2).join(', '))} · ${x.n}</option>`).join('')}</select>
      ${f.part?(()=>{ const P = (f.parts||[]).find(x=>x.part===f.part); return P && /^\d+$/.test(P.part) ? `<input id="st-part-name" placeholder="Назовите раздел, например «Авторская работа»" value="${esc(P.name||'')}" style="min-width:240px"><button class="btn small" id="st-part-save">Сохранить название</button>` : ''; })():''}</div>`}
    ${f.status==='baseonly' ? siteBaseOnlyHtml(f) : !D?'<div class="empty">Загружаем…</div>':!D.rows.length?'<div class="empty">Здесь пусто</div>':`<div class="row" style="justify-content:flex-start;gap:18px;flex-wrap:wrap;padding:6px 12px;margin-bottom:6px;border-bottom:1px solid var(--line);font-size:13px;font-weight:600">${[['name','Товар'],['category','Категория'],['barcode','Штрихкод'],['price','Цена'],['stock','Остаток']].map(([k,v])=>stSortTh(f,k,v)).join('')}</div>`+D.rows.map(r=>{ const key=r.site+':'+r.uid, open=f.open===key;
      return `<div class="card" style="margin-bottom:8px">
      <div class="grid2" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:center">
        <div class="row" style="justify-content:flex-start;align-items:flex-start">${siteImg(r.photo)}<div><b>${esc(r.title)}</b><br><span class="meta">${esc(r.part||'')}</span><br><span class="num">${fmt(r.price)}</span>
          ${r.url?` · <a href="${esc(r.url)}" target="_blank" rel="noopener">на сайте</a>`:''}</div></div>
        <div class="row" style="justify-content:flex-start;align-items:flex-start">${r.product_id?`${siteImg(r.p_photo)}<div><b>${esc(r.p_name)}</b><br><span class="meta num">${esc(r.p_barcode)}</span><br>
          <span class="num" style="${+r.p_price!==+r.price?'color:var(--bad)':''}">${fmt(r.p_price)}${+r.p_price!==+r.price?' — цена отличается':''}</span>${r.score!=null&&r.status!=='confirmed'&&r.status!=='group'?` <span class="chip">сходство ${Math.round(r.score*100)}%</span>`:''}<br><span class="meta">${r.p_cat?esc(r.p_cat)+' · ':''}остаток </span>${+r.stock>0?'<span class="chip ok">'+r.stock+'</span>':'<span class="meta">0</span>'}${r.status==='group'?'<br><span class="chip">общий товар · остаток общий на все виды</span>':''}</div>`
          :'<div class="meta">Не связан с базой</div>'}</div>
      </div>
      <div class="row" style="justify-content:flex-end;flex-wrap:wrap;margin-top:8px">
        ${r.product_id&&r.status!=='confirmed'&&r.status!=='group'?`<button class="btn small primary" data-stok="${key}" data-pid="${r.product_id}">Верно</button>`:''}
        <button class="btn small" data-stopen="${key}">${open?'Скрыть':'Выбрать другой товар'}</button>
        ${isBoss()&&!isViewer()&&!r.product_id?(r.status==='group'?`<button class="btn small" data-stgcard="${key}" data-on="0">Вернуть в «Только на сайте»</button>`:`<button class="btn small" data-stgcard="${key}" data-on="1" title="Изделие продаётся под общим штрихкодом — в базе отдельного товара нет. Карточка уйдёт из списка «Только на сайте»">Пометить как общий товар</button>`):''}
      </div>
      ${open?`<div class="cust stack" style="margin-top:8px">
        <span class="label">Похожие товары в базе</span>
        ${!f.cands?'<div class="meta">Ищем…</div>':f.cands.map(c=>`<button class="prod" data-stpick="${key}" data-pid="${c.product_id}">${thumb({photo_url:c.photo})}<span><b>${esc(c.name)}</b><br><span class="meta num">${esc(c.barcode)} · ${c.grp?'<span class="chip ok">общий штрихкод · тот же тип и цена</span>':'сходство '+Math.round(c.sim*100)+'%'}</span></span><span class="price num">${fmt(c.price)}</span></button>`).join('')}
        <span class="label">Или найдите вручную</span>
        <input id="st-cq" placeholder="Штрихкод или название из базы" value="${esc(f.cq)}" autocomplete="off">
        ${f.cfound.slice(0,10).map(p=>`<button class="prod" data-stpick="${key}" data-pid="${p.id}">${thumb(p)}<span><b>${esc(p.name)}</b><br><span class="meta num">${esc(p.barcode)}</span></span><span class="price num">${fmt(p.price)}</span></button>`).join('')}
      </div>`:''}
    </div>`; }).join('')}
    ${f.status!=='baseonly'&&D&&(f.off||D.rows.length===50)?`<div class="row"><button class="btn" data-stpage="-1" ${f.off?'':'disabled'}>Назад</button><span class="meta">${f.off+1}–${f.off+D.rows.length}</span><button class="btn" data-stpage="1" ${D.rows.length===50?'':'disabled'}>Дальше</button></div>`:''}`;
}
const stSortTh = (f, k, v) => `<button data-stsort="${k}" style="border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer;white-space:nowrap" title="Сортировать">${v} ${f.sort===k?(f.desc?'▼':'▲'):'<span class="meta">↕</span>'}</button>`;
function siteBaseOnlyHtml(f){
  const L = f.base || [];
  return `<p class="meta">Товары из базы, у которых нет карточки на сайте ${esc(SITE_NAME[f.site]||f.site)}. Сверху — те, что есть в наличии. Если карточка на сайте всё-таки есть — нажмите «Найти на сайте» и свяжите.</p>
  ${!f.data?'<div class="empty">Загружаем…</div>':!L.length?'<div class="empty">Здесь пусто</div>':`<div class="scroll"><table class="mc"><thead><tr><th></th>${[['name','Товар'],['category','Категория'],['barcode','Штрихкод'],['price','Цена'],['stock','Остаток']].map(([k,v])=>`<th>${stSortTh(f,k,v)}</th>`).join('')}<th></th></tr></thead><tbody>
  ${L.map(p=>`<tr><td data-l="">${thumb(p)}</td><td class="mc-t"><b>${esc(p.name)}</b>${p.is_group?' <span class="chip">общий штрихкод</span>':''}</td><td data-l="Категория">${esc(p.category||'—')}</td><td class="num" data-l="Штрихкод">${esc(p.barcode)}</td><td class="num" data-l="Цена">${fmt(p.price)}</td>
    <td class="num" data-l="Остаток">${p.stock>0?'<span class="chip ok">'+p.stock+'</span>':'<span class="meta">0</span>'}</td>
    <td class="mc-a" style="white-space:nowrap">${wiponOk()&&!isViewer()?`<button class="btn small" data-stbfind="${p.id}">${f.bfind===p.id?'Скрыть':'Найти на сайте'}</button>
      ${p.is_group?`<button class="btn small" data-stbgrp="${p.id}" data-on="0" title="Снять отметку">✓ общий штрихкод</button>`:`<button class="btn small" data-stbgrp="${p.id}" data-on="1" title="Под этим штрихкодом много разных изделий одной цены">Отметить как общий штрихкод</button>`}`:''}</td></tr>
    ${f.bfind===p.id?`<tr><td data-l=""></td><td class="mc-t" colspan="6"><div class="cust stack" style="gap:4px"><input id="st-bq" placeholder="Название карточки на сайте" value="${esc(f.bq||'')}" autocomplete="off">
      ${(f.bfound||[]).filter(x=>x.site===f.site).map(x=>`<button class="prod" data-stblink="${x.site}:${x.uid}" data-pid="${p.id}">${thumb({photo_url:x.photo})}<span><b>${esc(x.title)}</b><br><span class="meta">${x.linked_to?'сейчас связан с: '+esc(x.linked_to):'не связан'}</span></span><span class="price num">${fmt(x.price)}</span></button>`).join('')}</div></td></tr>`:''}`).join('')}</tbody></table></div>
  ${f.off||L.length===50?`<div class="row" style="margin-top:8px"><button class="btn" data-stpage="-1" ${f.off?'':'disabled'}>Назад</button><span class="meta">${f.off+1}–${f.off+L.length} из ${f.baseTotal}</span><button class="btn" data-stpage="1" ${L.length===50?'':'disabled'}>Дальше</button></div>`:''}`}`;
}
document.addEventListener('click', async e => {
  if(S.view!=='site') return; const t = e.target.closest('button'); if(!t) return; const d = t.dataset, f = S.st;
  if(d.stbfind){ if(f.bfind===d.stbfind){ f.bfind = null; render(); return; } const p = (f.base||[]).find(x=>x.id===d.stbfind); f.bfind = d.stbfind; f.bq = p ? p.name : ''; f.bfound = []; render();
    const { data } = await sb.rpc('site_search', { p_q: f.bq.split(' ').slice(0,2).join(' ') }); f.bfound = data || []; render(); const el = $('#st-bq'); if(el) el.focus(); }
  else if(d.stgrp){ const [site, uid] = d.stgrp.split(':'); t.disabled = true;
    const { data } = await sb.rpc('site_candidates', { p_site:site, p_uid:+uid }); const G = (data||[]).filter(c=>c.grp); t.disabled = false;
    if(G.length===1){ const { error } = await sb.rpc('site_link_set', { p_site:site, p_uid:+uid, p_product:G[0].product_id, p_status:'confirmed' }); if(error) return toast(errText(error)); toast('Связано с «'+G[0].name+'»'); await loadSite(); render(); }
    else { f.open = d.stgrp; f.cands = data||[]; f.cq = ''; f.cfound = []; render(); toast(G.length ? 'Подходит несколько общих штрихкодов — выберите нужный' : 'Общего штрихкода с такой ценой нет — выберите товар вручную'); } }
  else if(d.stbgrp){ t.disabled = true; const on = d.on==='1'; const { data, error } = await sb.rpc('product_mark_group', { p_id:d.stbgrp, p_on:on }); if(error){ t.disabled = false; return toast(errText(error)); }
    toast(on ? 'Отмечен как общий штрихкод — такой товар на сайт не выводится' : 'Отметка снята'); await loadSite(); render(); }
  else if(d.stgcard){ const [site, uid] = d.stgcard.split(':'), on = d.on==='1'; t.disabled = true;
    const { error } = await sb.rpc('site_link_set', { p_site:site, p_uid:+uid, p_product:null, p_status: on ? 'group' : 'none' }); if(error){ t.disabled = false; return toast(errText(error)); }
    toast(on ? 'Помечено как общий товар — карточка скрыта из «Только на сайте»' : 'Карточка вернулась в «Только на сайте»'); S.st.parts = null; await loadSite(); render(); }
  else if(d.stblink){ const [site, uid] = d.stblink.split(':'); const { error } = await sb.rpc('site_link_set', { p_site:site, p_uid:+uid, p_product:d.pid, p_status:'confirmed' });
    if(error) return toast(errText(error)); toast('Связано с карточкой сайта'); f.bfind = null; await loadSite(); render(); }
});
document.addEventListener('input', e => { if(S.view!=='site' || e.target.id!=='st-bq') return; const f = S.st; f.bq = e.target.value; clearTimeout(f.bqT);
  f.bqT = setTimeout(async () => { if(f.bq.trim().length < 2) return; const { data } = await sb.rpc('site_search', { p_q: f.bq.trim() }); f.bfound = data || []; render(); const el = $('#st-bq'); if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 350); });
async function siteSet(key, pid, status){
  const [site, uid] = key.split(':');
  const { error } = await sb.rpc('site_link_set', { p_site:site, p_uid:+uid, p_product:pid||null, p_status:status });
  if(error) return toast(errText(error));
  toast(status==='confirmed'?'Связь подтверждена':'Отмечено: в базе такого товара нет');
  S.st.open=null; S.st.cands=null; await loadSite(); render();
}

/* ---------- сотрудники ---------- */
/* ---------- расходы и внесения ---------- */
const CS = { dir:'out', cat:'', amount:'', comment:'', collector:'', photo:null, photoUrl:'', busy:false, cats:null, list:null, days:7 };
async function loadCash(){
  if(!S.posOn) return loadExp();
  if(!CS.cats){ const { data } = await sb.from('cash_categories').select('direction,name,sort').order('sort'); CS.cats = data || []; }
  const to = new Date(), from = new Date(); from.setHours(0,0,0,0); from.setDate(from.getDate()-(CS.days-1));
  const [lst, bal] = await Promise.all([ sb.rpc('cash_moves_list', { p_stores: isBoss() ? selStores() : [S.store], p_from: from.toISOString(), p_to: to.toISOString() }), sb.rpc('cash_balances'), loadPosShift() ]);
  if(lst.error) toast(errText(lst.error)); CS.list = lst.data || []; CS.bal = bal.data || [];
}
async function cashPhoto(file){
  if(!file) return; CS.busy = true; render();
  try{
    const img = await createImageBitmap(file); const k = Math.min(1, 1600/Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width*k); c.height = Math.round(img.height*k); c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    const path = `${S.store}/${new Date().toISOString().slice(0,10)}/${uuid()}.jpg`;
    const { error } = await sb.storage.from('cash-photos').upload(path, blob, { contentType:'image/jpeg' });
    if(error) throw error;
    CS.photo = path; CS.photoUrl = URL.createObjectURL(blob);
  }catch(err){ toast('Фото не загрузилось: '+errText(err)); }
  CS.busy = false; render();
}
async function openCashPhoto(path){
  const { data, error } = await sb.storage.from('cash-photos').createSignedUrl(path, 600);
  if(error) return toast(errText(error));
  modal(`<img src="${esc(data.signedUrl)}" alt="Фото" style="max-width:100%;border-radius:10px"><div class="row"><button class="btn" data-close>Закрыть</button></div>`);
}
/* касса Silver выключена: «Расходы» = наличные по тетрадям + журнал расходов магазинов (тетради → «Расходы магазинов») */
const EX = { per:'month', list:null };
function exRange(){ const d = new Date(), y = d.getFullYear(), m = d.getMonth(), iso = x => x.toLocaleDateString('sv-SE');
  return EX.per==='prev' ? [iso(new Date(y,m-1,1)), iso(new Date(y,m,0))] : EX.per==='q' ? [iso(new Date(y,m-2,1)), iso(d)] : [iso(new Date(y,m,1)), iso(d)]; }
async function loadExp(){ EX.list = null; const [f,t] = exRange();
  const [l] = await Promise.all([ sb.from('store_expenses').select('id,store_id,day,amount,category,comment').in('store_id', selStores()).gte('day', f).lte('day', t).order('day',{ascending:false}).limit(2000), DAY.cash ? null : loadCashStat() ]);
  if(l.error) toast(errText(l.error)); EX.list = l.data || []; if(!DAY.cash) DAY.cash = {}; }
function renderExp(){
  const L = EX.list, ids = selStores(), [f,t] = exRange(), sum = a => a.reduce((s,x)=>s+(+x.amount||0),0);
  const cats = {}; (L||[]).forEach(x => { const k = (x.category||'прочее').trim().toLowerCase(); cats[k] = (cats[k]||0) + (+x.amount||0); });
  const C = (DAY.cash||{});
  $('#main').innerHTML = `<div class="row" style="flex-wrap:wrap"><h2 style="margin:0">Расходы</h2>${(S.tabs||[]).some(x=>x[0]==='profit')?'<button class="btn small" data-goprofit>Аренда и постоянные расходы → «Рентабельность»</button>':''}</div>
  <h3 style="margin:16px 0 6px">Журнал расходов магазинов <span class="meta">— хозрасходы из тетрадей (файл «Расходы магазинов»)</span></h3>
  <div class="filters">${[['month','Этот месяц'],['prev','Прошлый месяц'],['q','3 месяца']].map(([k,v])=>`<button class="btn small ${EX.per===k?'primary':''}" data-exper="${k}">${v}</button>`).join('')}<span class="meta" style="align-self:center">${new Date(f).toLocaleDateString('ru-RU')} — ${new Date(t).toLocaleDateString('ru-RU')}</span></div>
  ${!L?'<div class="empty">Загружаем…</div>':!L.length?'<div class="empty">За этот период расходов нет</div>':`
  <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;margin-bottom:8px"><span class="chip ok">Всего ${fmt(sum(L))}</span>${Object.entries(cats).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<span class="chip">${esc(k)}: ${fmt(v)}</span>`).join('')}</div>
  <div class="scroll"><table class="mc"><thead><tr><th>Дата</th><th>Магазин</th><th>Категория</th><th>Сумма</th></tr></thead><tbody>
  ${L.slice(0,300).map(x=>`<tr><td class="num mc-t">${new Date(x.day).toLocaleDateString('ru-RU')}</td><td data-l="Магазин">${esc(storeName(x.store_id))}</td><td data-l="Категория">${esc(x.category||'—')}${x.comment?`<br><span class="meta">${esc(x.comment)}</span>`:''}</td><td class="num" data-l="Сумма">${fmt(x.amount)}</td></tr>`).join('')}</tbody></table></div>
  ${L.length>300?`<p class="meta">Показаны последние 300 из ${L.length}.</p>`:''}`}
  <p class="meta" style="margin-top:10px">Новые расходы пока ведутся в тетради и раз в месяц переносятся в файл «Расходы магазинов». Записывать расходы прямо в Silver можно будет, когда включится касса Silver.</p>`;
}
document.addEventListener('click', async e => { const t = e.target.closest('button'); if(!t) return;
  if(t.dataset.exper && S.view==='cash'){ EX.per = t.dataset.exper; render(); await loadExp(); render(); }
  else if('goprofit' in t.dataset || 'gocash' in t.dataset){ const v = 'goprofit' in t.dataset ? 'profit' : 'cash'; S.view = v; (S.lastView ||= {})[groupOf(v)[0]] = v; render(); scrollTo(0,0); await loadView(); } });
function renderCash(){
  if(!S.posOn) return renderExp();
  const ro = isViewer(), open = S.posShift && S.posShift[S.store], inc = CS.cat.trim().toLowerCase()==='инкассация';
  const cats = (CS.cats||[]).filter(c=>c.direction===CS.dir);
  const ST = { ok:'', pending:'<span class="chip warn">ждёт подтверждения</span>', confirmed:'<span class="chip ok">подтверждено</span>', rejected:'<span class="chip zero">не подтверждено</span>' };
  const bal = (CS.bal||[]).filter(b => isBoss() ? selStores().includes(b.store) : b.store===S.store);
  const balTotal = bal.reduce((a,b)=>a+(+b.cash||0),0);
  $('#main').innerHTML = `<h2>Наличные в кассах</h2>
  ${!CS.bal?'<div class="empty">Загружаем…</div>':`<div class="kpis" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px;margin-bottom:14px">
    ${bal.map(b=>`<div class="card" style="padding:12px"><div class="meta">${esc(storeName(b.store))}</div>
      <div style="font-size:20px;font-weight:700" class="num">${b.cash==null?'—':fmt(b.cash)}</div>
      <div class="meta">${b.open?'смена открыта с '+tm(b.at):b.at?'смена закрыта '+tm(b.at)+' · сумма на закрытии':'смен ещё не было'}${b.by?' · '+esc(b.by):''}</div>
      ${+b.today_out?`<div class="meta">расходы сегодня: ${fmt(b.today_out)}</div>`:''}${+b.pending_inc?`<div class="meta" style="color:var(--bad)">инкассация ждёт подтверждения: ${fmt(b.pending_inc)}</div>`:''}</div>`).join('')}
    ${bal.length>1?`<div class="card" style="padding:12px"><div class="meta">Итого по выбранным</div><div style="font-size:20px;font-weight:700" class="num">${fmt(balTotal)}</div></div>`:''}
  </div>`}
  <h2>Расходы и внесения</h2>
  <div class="grid2"><div>
   ${ro?'':open===false?`<div class="card row" style="flex-wrap:wrap;border-color:var(--bad)"><span>Смена не открыта — расходы записываются в открытую смену.</span><button class="btn primary" id="go-shift">Открыть смену</button></div>`:`<div class="card stack">
    <div class="seg" style="display:inline-flex;align-self:flex-start"><button data-csdir="out" aria-pressed="${CS.dir==='out'}">➖ Расход из кассы</button><button data-csdir="in" aria-pressed="${CS.dir==='in'}">➕ Внесение в кассу</button></div>
    <div class="label">${esc(storeName(S.store))}</div>
    <div class="filters" style="margin:0">${cats.map(c=>`<button class="btn small ${CS.cat===c.name?'primary':''}" data-cscat="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div>
    <input id="cs-cat" placeholder="Или своя категория" value="${esc(CS.cat)}">
    <input id="cs-amount" type="number" min="1" inputmode="numeric" placeholder="Сумма, ₸" value="${esc(CS.amount)}">
    ${inc?`<input id="cs-collector" placeholder="Кто забирает деньги (имя, должность) *" value="${esc(CS.collector)}">`:''}
    <input id="cs-comment" placeholder="${CS.dir==='in'?'Комментарий: на что деньги (например, оплата закупа — что именно)':CS.cat==='Закуп'?'Что именно закупили':'Комментарий'}" value="${esc(CS.comment)}">
    <label class="stack" style="gap:4px"><span class="label">Фото ${inc?'записи в тетради / расписки — обязательно':'чека (по желанию)'}</span>
      <input type="file" id="cs-photo" accept="image/*" capture="environment"></label>
    ${CS.busy?'<span class="meta">Загружаем фото…</span>':CS.photoUrl?`<img src="${CS.photoUrl}" alt="" style="max-width:160px;border-radius:8px">`:''}
    ${inc?'<p class="meta" style="margin:0">Инкассация: запишите сумму и имя в тетрадь, сфотографируйте запись. Уведомление с фото сразу уйдёт владельцу в Telegram — пока там не нажмут «Деньги получены», инкассация отмечена как неподтверждённая.</p>':''}
    <button class="btn primary" id="cs-save" ${CS.busy?'disabled':''}>${CS.dir==='in'?'Записать внесение':'Записать расход'}</button>
   </div>`}
  </div><div>
   <h2>Журнал</h2>
   <div class="filters">${[[1,'Сегодня'],[7,'7 дней'],[30,'30 дней']].map(([k,v])=>`<button class="btn small ${CS.days===k?'primary':''}" data-csdays="${k}">${v}</button>`).join('')}</div>
   ${!CS.list?'<div class="empty">Загружаем…</div>':!CS.list.length?'<div class="empty">Записей нет</div>':`<div class="scroll"><table><tbody>
     ${CS.list.map(m=>`<tr><td class="num">${tm(m.created_at)}${isBoss()?`<br><span class="meta">${esc(storeName(m.store_id))}</span>`:''}</td>
       <td><b>${esc(m.category)}</b> ${ST[m.status]||''}${m.collector?`<br><span class="meta">забирает: ${esc(m.collector)}</span>`:''}${m.comment?`<br><span class="meta">${esc(m.comment)}</span>`:''}<br><span class="meta">${esc(m.by||'')}${m.confirmed_by_name?' · проверил(а) '+esc(m.confirmed_by_name):''}</span></td>
       <td class="num" style="color:${m.direction==='in'?'var(--ok)':'var(--bad)'}">${m.direction==='in'?'+':'−'}${fmt(m.amount)}</td>
       <td>${m.photo_path?`<button class="btn small" data-csph="${esc(m.photo_path)}">Фото</button>`:''}
         ${m.status==='pending'&&isBoss()&&!ro?`<button class="btn small primary" data-csok="${m.id}">Получено</button><button class="btn small" data-csno="${m.id}">Нет</button>`:''}</td></tr>`).join('')}
     </tbody></table></div>`}
  </div></div>`;
}

/* ---------- бонусные карты ---------- */
const BK = { brand:'sunshine', q:'', filter:'bonus', sort:'balance', off:0, stats:null, list:null, cur:null, card:null };
const KIND = { earn:'Начисление за покупку', spend:'Списание в чеке', birthday:'День рождения', import:'Перенос из Sagi', manual:'Ручная корректировка', burn:'Сгорание', return:'Возврат' };
async function loadBonus(){
  BK.list = null;
  const [st, ls_] = await Promise.all([ sb.rpc('bonus_stats', { p_brand:BK.brand }), sb.rpc('bonus_clients', { p_brand:BK.brand, p_q:BK.q, p_filter:BK.filter, p_sort:BK.sort, p_offset:BK.off, p_limit:50 }) ]);
  if(st.error) toast(errText(st.error)); if(ls_.error) toast(errText(ls_.error));
  BK.stats = st.data || {}; BK.list = ls_.data || { rows:[], total:0 };
}
async function openBonusClient(id){ BK.cur = id; BK.card = null; render(); const { data, error } = await sb.rpc('bonus_client', { p_customer:id, p_brand:BK.brand }); if(error) toast(errText(error)); BK.card = data; render(); }
const dshort = d => d ? new Date(d).toLocaleDateString('ru-RU') : '—';
/* ---------- загрузка выгрузок Wipon: продажи и остатки ---------- */
const WU = { store:null, msg:'', last:null };
async function wuLoadLast(){ const { data } = await sb.rpc('wipon_last'); WU.last = data || {}; wuLoadSrv(); if(['sales','wh','day'].includes(S.view)) render(); }
/* обновление из Wipon на сервере (закладка один раз передаёт сеанс Wipon) — статус без токена */
async function wuLoadSrv(){ if(!S.me || S.me.role==='consultant') return; const { data } = await sb.functions.invoke('wipon_srv', { body:{ action:'status' } }).catch(() => ({})); if(data && !data.error){ WU.srv = data; if(['day','sales','wh','po'].includes(S.view)) render(); } }
/* история продаж 2025 года из Wipon: прогресс загрузки (для «как в прошлом году» в закупе) */
function wuBfLine(v){ const b = v && v.backfill; if(!b) return '';
  if(b.done) return ` <span class="chip ok" title="Загружено продаж: ${b.sales}, возвратов: ${b.refunds}">📚 история 2025 загружена${b.luna?'':' (без ИП «Луна»)'}</span>`;
  return ` <span class="chip" title="Загружается по ночам и между обновлениями, примерно 10–20 часов. Уже загружено продаж: ${b.sales}">📚 история 2025: ${b.pct}%${b.luna?'':' · ИП «Луна» ещё не подключено'}</span>`; }
function wuLyReady(){ const b = WU.srv && WU.srv.backfill; if(!b) return false; const ly = new Date(Date.now() - 365*864e5).toLocaleDateString('sv-SE',{timeZone:'Asia/Almaty'}); return b.done || b.ready_from <= ly; }
function wuSrvLine(){ const v = WU.srv; if(!v) return '';
  const hm = t => t ? new Date(t).toLocaleString('ru-RU',{ day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit', timeZone:'Asia/Almaty' }) : '—';
  if(v.expired || (!v.active && v.set_at)) return `<div class="card" style="margin-top:12px;border-left:4px solid var(--bad)"><b>⚠ Сеанс Wipon закончился</b><br><span class="meta">Чеки и остатки из Wipon сейчас не приходят. ${S.me.role==='owner'?'Откройте console.wipon.kz и нажмите закладку Silver — сервер снова будет обновлять сам.':'Попросите владельца открыть Wipon и нажать закладку Silver.'}${v.last_ok_at?' Последнее обновление: '+hm(v.last_ok_at)+'.':''}</span></div>`;
  if(v.active) return `<span class="chip ok" title="${esc(v.last_error||'')}">🟢 Обновляется сервером · последнее обновление ${hm(v.last_ok_at)}</span>${v.last_error?` <span class="chip warn" title="${esc(v.last_error)}">была ошибка ${hm(v.last_error_at)}</span>`:''}${wuBfLine(v)}`;
  return ''; }
/* блок «Обновление данных из Wipon» для «Моего дня» владельца: когда последний раз пришли чеки и остатки + закладка */
/* Wipon — одна кнопка и одна галочка: «Все данные получены» / «Получены не все» + причина простыми словами */
function wuState(){ const v = WU.srv; if(!v) return null;
  const hm = t => t ? new Date(t).toLocaleString('ru-RU',{ day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit', timeZone:'Asia/Almaty' }) : '—';
  const sn = ids => (ids||[]).map(i => { const x = S.allStores.find(s => s.id===i); return x ? stShort(x) : ''; }).filter(Boolean).join(', ');
  const why = []; let bm = false;
  if(v.expired || !v.active){ why.push(v.set_at ? 'Сеанс Wipon закончился — нажмите закладку в Wipon' : 'Wipon не подключён — нажмите закладку в Wipon'); bm = true; }
  else {
    const old = !v.last_ok_at || Date.now() - new Date(v.last_ok_at) > 45*6e4;
    if(old) why.push('Давно не обновлялось — нажмите 🔄 рядом с Wipon');
    for(const c of (v.cabs||[])){ if(c.legacy) continue; const cs = [...new Set((c.stores||[]).map(i => [4,5,7].includes(+i) ? 'Астана' : 'Алматы'))]; const w = cs.join(', ') || ('кабинет '+(c.company||c.emp));
      if(!c.ok) why.push(w+': ошибка Wipon');
      else if(c.noitems) why.push(w+': без списка товаров ('+c.noitems+' чек.) — выберите это ИП в Wipon и нажмите закладку'); }
  }
  return { ok: !why.length, why, bm, at: hm(v.last_ok_at) };
}
/* заказы Китай (1688) и Alibaba на главной: загрузка выгрузки одной кнопкой + дата последнего заказа в Silver */
const CHN = { last:null, loading:false, bm:null };
async function cnLoad(){ if(CHN.loading) return; CHN.loading = true;
  const { data } = await sb.from('purchase_orders').select('created_at,source').in('source',['1688','alibaba']).order('created_at',{ ascending:false }).limit(1);
  CHN.last = (data||[])[0] || { none:true }; CHN.loading = false; if(S.view==='day') render(); }
/* расширение Chrome «Silver»: открывает вкладку 1688 / Alibaba / Wipon, само обновляет и закрывает её */
const extOn = () => document.documentElement.dataset.silverExt === '1';
function extRun(kind, key){ return new Promise(res => { const id = Math.random().toString(36).slice(2);
  const h = e => { if(e.source===window && e.data && e.data.silverExt==='done' && e.data.id===id){ window.removeEventListener('message', h); res(e.data); } };
  window.addEventListener('message', h); window.postMessage({ silverExt:'run', id, kind, key }, '*');
  setTimeout(() => { window.removeEventListener('message', h); res({ ok:false, text:'нет ответа от расширения' }); }, 480000); }); }
const EXT_HINT = 'Один раз: скачайте silver-ext.zip, распакуйте → Chrome → chrome://extensions → включите «Режим разработчика» → «Загрузить распакованное» → папка silver-ext.';
function extLink(){ return extOn() ? '' : `<div class="meta" style="margin-top:6px">Чтобы обновлялось одной кнопкой: <a href="silver-ext.zip" download onclick="toast(EXT_HINT)">установить расширение Silver</a> (один раз).</div>`; }
document.addEventListener('click', async e => { const t = e.target.closest && e.target.closest('[data-cnrun]'); if(!t) return;
  const kind = t.dataset.cnrun; if(!extOn()) return;   // без расширения работает как ссылка
  e.preventDefault(); if(CHN.busy) return; CHN.busy = kind; PO.imp = 'Обновляю ' + (kind==='china'?'Китай':'Alibaba') + '…'; render();
  const { data:key, error } = await sb.rpc('po_sync_key'); if(error || !key){ CHN.busy = null; PO.imp = errText(error||'нет доступа'); return render(); }
  const r = await extRun(kind, key); CHN.busy = null; PO.imp = String(r.text||'').replace(/^Silver:?\s*/,'').replace(/ Вкладку можно закрыть\./,''); CHN.last = null; render(); });
/* один блок «Данные» на главной: Wipon + Китай + Alibaba, одна кнопка, короткие статусы; с расширением — автообновление раз в час */
const SYNC = { busy:false, res:(() => { try{ return JSON.parse(localStorage.getItem('silver_sync_res')) || {}; }catch(_){ return {}; } })() };
const syncSave = (k, ok, text) => { SYNC.res[k] = { ok, at:Date.now(), text:String(text||'').replace(/^Silver:?\s*/,'').slice(0,140) }; try{ localStorage.setItem('silver_sync_res', JSON.stringify(SYNC.res)); }catch(_){ } };
const syncKinds = () => ['owner','manager','purchaser'].includes(S.me && S.me.role) ? ['wipon','china','alibaba','sheet','site'] : ['wipon'];
/* рабочая база Google и сайты Tilda — обновляет сервер (catalog_sync), потом сам ищет совпадения по фото */
const CSY = { last:null };
const WORK_SHEET = { id:'1vX72QJqy8k6PltM6hC5bH_qkZN0gwIbU9KcM0sco-yg', gid:'890474029' };   // «Рабочая База данных товаров», лист «база» — только чтение
const extSheet = () => extOn() && (document.documentElement.dataset.silverExtV || '') >= '1.2';
async function csyLoad(){ const { data } = await sb.rpc('catalog_sync_last'); CSY.last = data || {}; for(const k of ['sheet','site']){ const L = CSY.last[k]; if(L) SYNC.res[k] = { ok:L.ok, at:new Date(L.at).getTime(), text:csyText(k, L.res) }; } if(S.view==='day') render(); }
function csyText(k, r){ r = r || {}; if(r.error) return r.error;
  if(k==='sheet') return 'Рабочая база: новых товаров ' + (r.new||0) + (r.names && r.names.length ? ' (' + r.names.slice(0,3).join(', ') + (r.new>3?'…':'') + ')' : '');
  const f = (n, x) => x ? n + ': новых ' + (x.new||0) + (x.gone ? ', скрыто с сайта ' + x.gone : '') : '';
  return 'Сайты — ' + [f('MOON', r.moon), f('Sunshine', r.sunshine)].filter(Boolean).join('; ') + '. Совпадения по фото подберутся за 2–3 минуты.'; }
async function syncAll(auto, only){
  if(SYNC.busy) return; SYNC.busy = true; if(!auto) render();
  try{
    for(const k of syncKinds().filter(k => !only || only.includes(k))){
      SYNC.step = k; if(!auto) render();
      if(k === 'wipon'){
        const st0 = wuState();
        if(extOn()){ const key = await sb.rpc('wipon_sync_key'); const r = key.data ? await extRun('wipon', key.data) : { ok:false, text:errText(key.error||'нет доступа') }; syncSave('wipon', !!r.ok, r.text); }
        else { const { data, error } = await sb.functions.invoke('wipon_srv', { body:{ action:'pull_now' } }).catch(err => ({ error:err })); syncSave('wipon', !!data && !error && !(data.error && !data.sales), error ? errText(error) : data && data.error || ''); }
        await wuLoadSrv();
      } else if(k==='sheet' || k==='site'){
        const body = { action:k };
        if(k==='sheet'){ if(!extSheet()){ syncSave(k, false, 'Для рабочей базы обновите расширение Silver до 1.2: скачайте silver-ext.zip, распакуйте поверх старой папки и нажмите ⟳ у расширения в chrome://extensions'); continue; }
          SYNC.step = k; const r = await extRun('sheet', { id:WORK_SHEET.id, gid:WORK_SHEET.gid, range:'C1:L' }); if(!r.ok || !r.csv){ syncSave(k, false, r.text); continue; } body.csv = r.csv; }
        const { data, error } = await sb.functions.invoke('catalog_sync', { body }).catch(err => ({ error:err }));
        let r = data; if(error){ try{ r = await error.context.json(); }catch(_){ r = { error:errText(error) }; } }
        syncSave(k, !error && r && !r.error, csyText(k, r)); if(!auto) toast(csyText(k, r));
      } else if(extOn()){
        const key = await sb.rpc('po_sync_key'); const r = key.data ? await extRun(k, key.data) : { ok:false, text:errText(key.error||'нет доступа') };
        syncSave(k, !!r.ok, !r.ok && /не дождалась/.test(r.text||'') ? (k==='china'?'1688':'Alibaba') + ' просит проверку «сдвиньте ползунок»: откройте сайт, пройдите её и нажмите 🔄 ещё раз' : r.text); CHN.last = null;
      }
    }
    try{ const now = String(Date.now()); if(!only || only.includes('wipon')) localStorage.setItem('silver_auto_wu', now); if(!only || only.includes('china')) localStorage.setItem('silver_auto_at', now); }catch(_){ }
  } finally { SYNC.busy = false; SYNC.step = null; if((SYNC.q||[]).length){ const nx = SYNC.q.splice(0); setTimeout(() => syncAll(false, nx), 300); } if(S.view==='day'){ if(typeof loadPulse==='function' && S.me.role==='owner') loadPulse(); render(); } }
}
function syncAuto(){ if(!extOn() || SYNC.busy || SYNC.autoT) return; const g = k => { try{ return +localStorage.getItem(k) || 0; }catch(_){ return 0; } };
  // Wipon — раз в час (расширение по очереди открывает каждое ИП); Китай и Alibaba — сами только по понедельникам утром (раз в неделю), в остальное время — по кнопке
  const al = new Date(Date.now() + 5*36e5), mon = al.getUTCDay()===1 && al.getUTCHours() < 14, wk = Date.now() - g('silver_auto_at') > 20*36e5;
  const only = [...(Date.now() - g('silver_auto_wu') > 36e5 ? ['wipon'] : []), ...(mon && wk ? ['china','alibaba','site', ...(extSheet() ? ['sheet'] : [])] : [])];
  if(only.length) SYNC.autoT = setTimeout(() => { SYNC.autoT = null; syncAll(true, only); }, 3000); }   // авто раз в 6 часов: чаще 1688 начинает просить проверку
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-posview]'); if(!b) return; PO.sview = b.dataset.posview; try{ localStorage.setItem('po_sview', PO.sview); }catch(_){} render(); });
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-sync]'); if(!b) return; const k = b.dataset.sync, N = { wipon:'Wipon', china:'Китай', alibaba:'Alibaba', sheet:'Рабочая база', site:'Сайты' };
  if(['china','alibaba','sheet'].includes(k) && !extOn()) return toast(N[k]+' обновляется через расширение Silver в Chrome — на этом компьютере его нет. '+EXT_HINT+' Ссылка на скачивание — под блоком «Данные».');
  if(SYNC.busy){ SYNC.q = SYNC.q || []; if(SYNC.step!==k && !SYNC.q.includes(k)) SYNC.q.push(k); return toast('Сейчас обновляется '+(N[SYNC.step]||'другое')+' — '+N[k]+' обновится сразу следом'); }
  syncAll(false, [k]); });
function dataHtml(){
  if(!S.me || !['owner','manager','purchaser'].includes(S.me.role)) return '';
  syncAuto();
  const hm = t => { const d = new Date(t), tm = d.toLocaleTimeString('ru-RU',{ hour:'2-digit', minute:'2-digit' }); return d.toDateString()===new Date().toDateString() ? tm : d.toLocaleDateString('ru-RU',{ day:'2-digit', month:'2-digit' }) + ' ' + tm; };
  const st = wuState(), N = { wipon:'Wipon', china:'Китай', alibaba:'Alibaba', sheet:'Рабочая база', site:'Сайты' };
  if(CSY.last===null && syncKinds().includes('site')){ CSY.last = {}; csyLoad(); }
  const chip = k => {
    if(SYNC.busy && SYNC.step===k) return `<span class="chip">⏳ ${N[k]}</span>`;
    if(k==='wipon'){ if(!st) return `<span class="chip">${N[k]} …</span>`; return st.ok ? `<span class="chip ok">✓ ${N[k]} ${esc(String(st.at||'').split(', ').pop())}</span>` : `<span class="chip warn" title="${esc(st.why.join('; '))}">⚠ ${N[k]}: ${esc(st.why.map(w => w.split(' — ')[0].replace(/\s*\(\d+ чек\.\)/,'')).join('; '))}</span>`; }
    const r = SYNC.res[k]; if(!extOn() && !r) return `<span class="chip zero">${N[k]} —</span>`;
    return !r ? `<span class="chip zero">${N[k]} —</span>` : r.ok ? `<span class="chip ok">✓ ${N[k]} ${hm(r.at)}</span>` : `<span class="chip warn" title="${esc(r.text)}">⚠ ${N[k]}</span>`;
  };
  // треки карго: дата последнего обновления (загрузка файлов «Карго» или скан прихода), 🔄 — выбрать новые файлы 桔子 из WhatsApp
  if(TRK.stats==null && !TRK.stL){ TRK.stL = true; sb.rpc('cargo_stats').then(r => { TRK.stats = r.data||{}; if(S.view==='day') render(); }); }
  const ts = TRK.stats||{}, tOld = ts.last_sent && (Date.now() - new Date(ts.last_sent)) / 864e5 > 4;
  const trkChip = `<span class="row" style="gap:4px">${TRK.msg==='Загружаю…'?`<span class="chip">⏳ Треки</span>`:!ts.last_at?`<span class="chip zero">Треки —</span>`:`<span class="chip ${tOld?'warn':'ok'}" title="Последний файл отправки из Китая: ${ts.last_sent?dshort(ts.last_sent):'—'} · последний приход в Алматы: ${ts.last_arrived?dshort(ts.last_arrived):'—'} · в пути: ${ts.transit||0}${ts.late?', дольше 21 дня: '+ts.late:''}">${tOld?'⚠':'✓'} Треки ${hm(ts.last_at)}</span>`}<label class="btn small" style="cursor:pointer" title="Обновить треки: выберите новые файлы 桔子 из группы WhatsApp «Карго» (можно несколько)">🔄<input type="file" id="trk-sent" accept=".xlsx,.xls,.csv" multiple hidden></label></span>`;
  const bad = syncKinds().map(k => k!=='wipon' && SYNC.res[k] && !SYNC.res[k].ok ? SYNC.res[k].text : '').filter(Boolean);
  const csOk = ['sheet','site'].filter(k => syncKinds().includes(k) && SYNC.res[k] && SYNC.res[k].ok && Date.now() - SYNC.res[k].at < 6*36e5).map(k => SYNC.res[k].text);
  return `<details class="card" style="margin:12px 0;padding:10px 14px"><summary style="list-style:none;cursor:pointer"><div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap">
    <b>Данные <span class="meta" style="font-weight:400">▾</span></b><span class="row" style="gap:10px;flex-wrap:wrap;justify-content:flex-end">${syncKinds().map(k => `<span class="row" style="gap:4px">${chip(k)}<button class="btn small" data-sync="${k}" ${SYNC.busy && SYNC.step===k?'disabled':''} title="Обновить ${N[k]} сейчас${['china','alibaba','sheet'].includes(k) && !extOn()?' (нужно расширение Silver на этом компьютере)':''}">🔄</button></span>`).join('')}${trkChip}</span></div></summary>
    <div class="meta" style="margin-top:6px">Wipon обновляется сам каждый час. ${syncKinds().length>1?'Китай, Alibaba, рабочая база и сайты — сами по понедельникам утром, в другие дни — кнопкой 🔄. Треки — 🔄 у «Треки»: выберите файлы 桔子 из WhatsApp «Карго».':''}</div>
    ${S.view==='day' && TRK.msg && TRK.msg!=='Загружаю…'?`<div class="meta" style="margin-top:4px">${esc(TRK.msg)}</div>`:''}
    ${csOk.map(t => `<div class="meta" style="margin-top:4px">${esc(t)}</div>`).join('')}
    ${bad.length?`<div class="meta" style="margin-top:6px">${esc(bad[0])}</div>`:''}
    ${extOn()?'':`<div class="meta" style="margin-top:6px"><a href="silver-ext.zip" download onclick="toast(EXT_HINT)">Установить расширение Silver</a> — один раз, чтобы всё обновлялось само.</div>`}</details>`;
}
function chinaHtml(){
  if(!S.me || !['owner','manager','purchaser'].includes(S.me.role)) return '';
  if(!CHN.last) cnLoad();
  const L = CHN.last && !CHN.last.none ? new Date(CHN.last.created_at).toLocaleDateString('ru-RU',{ day:'2-digit', month:'2-digit', timeZone:'Asia/Almaty' }) : null;
  let had = false; try{ had = !!localStorage.getItem('silver_cn_bm'); }catch(_){ }
  const bm = extOn() ? '' : CHN.bm ? `<div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap;margin-top:8px"><a class="btn small primary" href="${esc(CHN.bm)}" title="Перетащите на панель закладок" onclick="event.preventDefault();toast('Перетащите эту кнопку на панель закладок Chrome')">⬆ Silver ← Китай</a><span class="meta">← перетащите на панель закладок (один раз)</span></div>`
    : had ? `<div class="meta" style="margin-top:6px">Откроется страница заказов — нажмите там закладку «Silver ← Китай». <button class="btn small" id="cn-bm" style="padding:2px 8px">Закладка заново</button></div>`
    : `<div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn small" id="cn-bm">Получить закладку «Silver ← Китай»</button><span class="meta">нужна один раз</span></div>`;
  return `<div class="card" style="margin:12px 0"><div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap">
      <span><b>Заказы Китай и Alibaba</b> <span class="meta">${L ? '· последний заказ в Silver от '+L : CHN.last ? '· заказов ещё нет' : ''}</span></span>
      <span class="row" style="gap:8px;flex-wrap:wrap"><a class="btn small primary" data-cnrun="china" href="https://trade.1688.com/order/buyer_order_list.htm" target="_blank" rel="noopener" style="text-decoration:none">${CHN.busy==='china'?'⏳ Обновляю…':'⟳ Обновить Китай'}</a><a class="btn small primary" data-cnrun="alibaba" href="https://biz.alibaba.com/order/list.htm" target="_blank" rel="noopener" style="text-decoration:none">${CHN.busy==='alibaba'?'⏳ Обновляю…':'⟳ Обновить Alibaba'}</a></span></div>
    ${bm}${extLink()}${PO.imp?`<div class="meta" style="margin-top:6px">${esc(PO.imp)}</div>`:''}
    <label class="meta" style="display:inline-block;margin-top:6px;cursor:pointer;text-decoration:underline">или загрузить файл выгрузки<input type="file" id="po-1688" accept=".xlsx,.xls,.csv" hidden></label></div>`;
}
function wiponSyncHtml(){
  if(!S.me || !['owner','manager','purchaser'].includes(S.me.role)) return '';
  const st = wuState(), busy = WU.pulling;
  const btn = `<button class="btn small${st&&!st.ok?' primary':''}" id="wu-pull" ${busy?'disabled':''}>${busy?'⏳ Обновляем…':'🔄 Обновить сейчас'}</button>`;
  if(!st) return `<div class="card wu-one" style="margin:12px 0"><div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><span><b>Данные Wipon</b> <span class="meta">проверяем…</span></span>${btn}</div></div>`;
  return `<div class="card wu-one ${st.ok?'wu-ok':'wu-bad'}" style="margin:12px 0"><div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap">
    <span style="font-size:1.05em">${st.ok?`✅ <b>Все данные получены</b> <span class="meta">· последнее обновление ${st.at} · сервер обновляет сам каждые 15 мин</span>`:`⚠️ <b>Получены не все данные</b> <span class="meta">· последнее обновление ${st.at}</span>`}</span>${btn}</div>
    ${st.ok?'':`<ul class="meta" style="margin:8px 0 0 18px;padding:0">${st.why.map(w=>`<li>${esc(w)}</li>`).join('')}</ul>`}
    ${WU.pmsg?`<div class="meta" style="margin-top:6px">${esc(WU.pmsg)}</div>`:''}
    ${st.ok?'':extLink()}${st.bm&&!extOn()&&['owner','manager','purchaser'].includes(S.me.role)?`<div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap;margin-top:8px">${WU.bm?`<a class="btn small primary" href="${esc(WU.bm)}" title="Перетащите на панель закладок" onclick="event.preventDefault();toast('Перетащите эту кнопку на панель закладок Chrome')">⬆ Silver ← Wipon</a><span class="meta">← перетащите на панель закладок (старую удалите)</span>`:`<button class="btn small" id="wu-bm">Получить закладку</button>`}</div>`:''}</div>`;
}
document.addEventListener('click', async e => { const t = e.target.closest && e.target.closest('#wu-pull'); if(!t || WU.pulling) return;
  WU.pulling = true; WU.pmsg = ''; render();
  const st0 = wuState();
  if(extOn() && !(st0 && st0.ok)){   // сеанс Wipon истёк или не все ИП — расширение откроет Wipon и обновит само
    const k = await sb.rpc('wipon_sync_key'); const r = k.data ? await extRun('wipon', k.data) : { text:errText(k.error||'нет доступа') };
    WU.pulling = false; WU.pmsg = String(r.text||'').replace(/^Silver:?\s*/,'').slice(0,160); await wuLoadSrv(); if(S.view==='day' && typeof loadPulse==='function' && S.me.role==='owner') loadPulse(); return render(); }
  const { data, error } = await sb.functions.invoke('wipon_srv', { body:{ action:'pull_now' } }).catch(err => ({ error:err }));
  WU.pulling = false;
  if(error || !data) WU.pmsg = 'Не получилось: ' + errText(error || 'нет ответа');
  else if(data.error && !data.sales) WU.pmsg = data.error;
  else WU.pmsg = 'Новых чеков: ' + (data.sales||0) + (data.refunds ? ', возвратов: ' + data.refunds : '') + ' · ' + new Date().toLocaleTimeString('ru-RU',{ hour:'2-digit', minute:'2-digit' });
  await wuLoadSrv(); if(S.view==='day' && typeof loadPulse==='function' && S.me.role==='owner') loadPulse(); render(); });
document.addEventListener('toggle', e => { if(e.target && e.target.id==='wu-day') WU.dopen = e.target.open; }, true);
const wuDt = v => v ? new Date(v).toLocaleString('ru-RU',{ day:'2-digit', month:'2-digit', year:'2-digit', hour:'2-digit', minute:'2-digit', timeZone:'Asia/Almaty' }) : '—';
const wiponOk = () => S.me && (['owner','manager','purchaser'].includes(S.me.role));
function wiponUpHtml(kind){
  return ''; // загрузка Excel из Wipon больше не нужна — данные приходят закладкой (см. «Мой день»)
  if(!wiponOk()) return '';
  const st = WU.store || S.store, L = WU.last || {}, last = id => L[kind+':'+id];
  if(!WU.last && !WU.loading){ WU.loading = true; wuLoadLast().finally(()=>{ WU.loading = false; }); }
  const allAt = S.allStores.map(x=>last(x.id)&&last(x.id).at).filter(Boolean).sort();
  return `<details class="card" style="margin-bottom:10px" ${WU.open===kind?'open':''} data-wuopen="${kind}"><summary><b>⬆ ${kind==='sales'?'Загрузить продажи из Wipon':'Обновить остатки из Wipon'}</b> <span class="meta">— последняя загрузка: ${allAt.length?wuDt(allAt[allAt.length-1]):'—'}</span></summary>
    <div class="scroll" style="margin-top:8px"><table><thead><tr><th>Магазин</th><th>Последняя загрузка</th>${kind==='sales'?'<th>Продажи в Silver по</th>':''}<th>Кто загрузил</th></tr></thead><tbody>
      ${S.allStores.map(x=>{ const l = last(x.id); return `<tr><td>${esc(stShort(x))}</td><td class="num">${l?wuDt(l.at):'—'}</td>${kind==='sales'?`<td class="num">${l&&l.to?wuDt(l.to):'—'}</td>`:''}<td>${l&&l.by?esc(l.by):'<span class="meta">—</span>'}</td></tr>`; }).join('')}</tbody></table></div>
    <div class="stack" style="margin-top:8px">
      ${kind==='sales'&&['owner','manager','purchaser'].includes(S.me.role)?`<div class="cust stack" style="gap:6px"><b>⚡ Автозагрузка прямо из кабинета Wipon — без Excel</b>
        <span class="meta">1) Нажмите «Получить закладку» и перетащите появившуюся кнопку на панель закладок Chrome. 2) Откройте console.wipon.kz и нажмите эту закладку. Чеки и возвраты за последние 3 дня сразу попадут в Silver, дальше — каждые 15 минут, а остатки по всем складам — раз в час, пока вкладка Wipon открыта. Внизу справа в Wipon видно время последней загрузки. Переключитесь в кабинете на второе ИП (внизу) хотя бы раз, пока работает закладка, — дальше оба ИП обновляются вместе. Если закладку обновили — перезагрузите страницу Wipon и нажмите её снова.</span>
        <div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">${WU.bm?`<a class="btn small primary" href="${esc(WU.bm)}" title="Перетащите на панель закладок" onclick="event.preventDefault();toast('Перетащите эту кнопку на панель закладок Chrome')">⬆ Silver ← Wipon</a><span class="meta">← перетащите на панель закладок</span>`:`<button class="btn small" id="wu-bm">Получить закладку</button>`}</div></div>`:''}
      <span class="meta">${kind==='sales'?'Выгрузите продажи магазина из Wipon за любой период и загрузите файл. Дубликатов не будет: Silver проверяет номер каждого чека Wipon и добавляет только те, которых ещё нет. Даже если тот же файл или пересекающийся период загрузят случайно ещё раз — повторные чеки просто пропустятся.':'Выгрузите остатки магазина из Wipon и загрузите файл. Остатки этого магазина в Silver станут такими же, как в файле. Новые штрихкоды добавятся в базу товаров.'}</span>
      <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:8px">
        <select id="wu-store-${kind}">${kind==='sales'?`<option value="" ${!WU.storeSales?'selected':''}>Магазин определить автоматически</option>`:`<option value="" ${!WU.store?'selected':''}>Магазин определить автоматически</option>`}${S.allStores.map(x=>`<option value="${x.id}" ${x.id===(kind==='sales'?WU.storeSales:WU.store)?'selected':''}>${esc(stShort(x))}</option>`).join('')}</select>
        ${kind==='stock'?`<label class="meta"><input type="checkbox" id="wu-zero" checked> товары, которых нет в файле, обнулить</label>`:''}
        <label class="btn small primary" style="cursor:pointer">Выбрать файлы Excel (можно сразу все 7)<input type="file" id="wu-file-${kind}" accept=".xlsx,.xls,.csv" multiple hidden></label></div>
      <span class="meta">${kind==='sales'?'Магазин Silver определяет сам по продавцу в файле: «Мун А» — MOON Алматы, «Мун» — MOON Астана; если не понял — по уже загруженным чекам.':'Склад Silver берёт из самого файла: «Мун А» — MOON Алматы, «Мун» — MOON Астана, Sunshine — по адресу склада.'} Если не получится, напишет, и тогда выберите магазин вручную и загрузите тот файл ещё раз.</span>
      ${WU.open===kind&&WU.msg?`<div class="cust">${WU.msg}</div>`:''}</div></details>`;
}
/* закладка «Silver ← Wipon»: работает внутри кабинета console.wipon.kz. Каждые 15 минут: чеки и возвраты за 3 дня; раз в час — остатки по складам.
   Все ИП, которые хоть раз были открыты в кабинете при работающей закладке, обновляются вместе. */
function silverWiponSync(K){
  if(window.__ss){ window.__ss.run(); return; }
  const F = 'https://ottuadjdksxipfjytlyv.supabase.co/functions/v1/ingest?action=';
  const b = document.createElement('div'); b.id = 'silver-wu';
  b.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:99999;background:#1d2b4f;color:#fff;padding:8px 12px;border-radius:10px;font:13px sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3);max-width:420px';
  document.body.appendChild(b);
  const S = t => { t = ' ' + String(t || '').toLowerCase().replace(/ё/g, 'е').replace(/[_.,;:()"«»\-]+/g, ' ').replace(/\s+/g, ' ') + ' '; const W = '(?![а-яa-z])';
    if(new RegExp('(мун|moon)\\s*(а|a)' + W).test(t) || /(мун|moon)\s*алмат/.test(t)) return 6;
    if(/(мун|moon)\s*астан/.test(t) || new RegExp('(мун|moon)' + W).test(t)) return 7;
    if(/курмангаз/.test(t)) return 1; if(/толе\s*би/.test(t)) return 2; if(/гагарин/.test(t)) return 3; if(/республик/.test(t)) return 4; if(/достык/.test(t)) return 5; return null; };
  const day = x => new Date(x.getTime() + 18e6).toISOString().slice(0, 10);
  const L = k => { try{ return JSON.parse(localStorage.getItem(k) || 'null'); }catch(_){ return null; } }, P = (k, v) => { try{ localStorage.setItem(k, JSON.stringify(v)); }catch(_){} };
  const api = async p => { const tk = JSON.parse(localStorage.getItem('vuex')).user.token; const r = await fetch('https://api.wipon.kz' + p, { headers:{ Accept:'application/json', Authorization:'Bearer ' + tk } }); if(!r.ok) throw Error('Wipon ' + r.status); return r.json(); };
  const all = async p => { const out = []; let pg = 1, total = null; for(;;){ const j = await api(p + '&page=' + pg); out.push(...(j.data || [])); total = j.meta ? j.meta.total : null; if(!j.meta || pg >= j.meta.last_page) break; pg++; } return { rows:out, total }; };
  const post = async (a, st, rows) => { const r = await fetch(F + a, { method:'POST', headers:{ 'content-type':'application/json', 'x-ingest':K }, body:JSON.stringify({ store:+st, rows }) }); const j = await r.json(); if(j.error) throw Error(j.error); return j; };
  async function one(emp){
    const now = new Date(), rng = 'date_from=' + day(new Date(now - 2 * 864e5)) + 'T00:00:00%2B05:00&date_to=' + day(now) + 'T23:59:59%2B05:00&per_page=100';
    let ns = 0, nr = 0, nst = 0;
    const sales = (await all('/v1/employee/' + emp + '/sale?' + rng)).rows, by = {};
    for(const s of sales){ const st = S(s.stock && s.stock.name) || S(s.employee_name); if(!st) continue; const pay = (s.payments || []).map(x => x.name).join(',');
      for(const it of s.item_sale || []){ const q = +it.quantity || 1; (by[st] = by[st] || []).push({ no:String(s.id), emp:s.employee_name, at:s.created_at, pay, name:it.item && it.item.title, cat:it.item && it.item.item_category_name, bc:it.item && it.item.barcode, qty:q, total:Math.round((+it.price || +it.selling_price || 0) * q - (+it.discount_amount || 0)), ret:false }); } }
    for(const st in by) ns += +(await post('wipon_sales', st, by[st])).new || 0;
    const refs = (await all('/v1/employee/' + emp + '/refund?' + rng)).rows, rb = {};
    for(const r of refs){ const st = S(typeof r.stock === 'string' ? r.stock : r.stock && r.stock.name) || S(r.employee_name); if(!st) continue;
      (rb[st] = rb[st] || []).push({ id:r.id, at:r.created_at, emp:r.employee_name, pay:r.payment_name || '', amount:+r.amount, items:(r.item_refund || []).map(i => ({ bc:i.item && i.item.barcode, name:i.item && i.item.title, qty:+i.quantity, total:+i.sum })) }); }
    for(const st in rb) nr += +(await post('wipon_refunds', st, rb[st])).new || 0;
    const lk = 'silver_stock_at_' + emp;
    if(Date.now() - (L(lk) || 0) > 36e5){
      const stocks = (await api('/v2/employee/' + emp + '/stock')).data || [];
      for(const k of stocks){ const st = S(k.name); if(!st) continue;
        const x = await all('/v2/employee/' + emp + '/item?type=0&stock_id=' + k.id + '&per_page=250&positive_balance=1&is_weighted=0&trashed=0&only_parents=1');
        if(x.total != null && x.rows.length < x.total) continue; // загрузилось не всё — остатки не трогаем
        const rows = x.rows.filter(i => i.barcode).map(i => ({ bc:i.barcode, name:i.title, qty:+i.quantity, cost:+i.previous_purchase_price || null, price:+i.selling_price || null, cat:i.item_category_name }));
        if(rows.length){ await post('wipon_stock', st, rows); nst++; } }
      try{ // смены Wipon за 3 дня → Silver (для остатка наличных в кассе)
        const d3 = day(new Date(now - 3 * 864e5)), sh = await api('/v1/employee/' + emp + '/shift?per_page=100&page=1&date_from=' + d3 + 'T00:00:00%2B05:00&date_to=' + day(now) + 'T23:59:59%2B05:00');
        const srows = (sh.data || []).map(r => { const x = JSON.parse(JSON.stringify(r)); if(x.employee && typeof x.employee === 'object') delete x.employee.company; if(x.stock && typeof x.stock === 'object') x.stock = { id:x.stock.id, name:x.stock.name }; return x; });
        if(srows.length) await fetch('https://ottuadjdksxipfjytlyv.supabase.co/functions/v1/wipon_hist', { method:'POST', headers:{ 'content-type':'application/json', 'x-ingest':K }, body:JSON.stringify({ kind:'shift', emp, rows:srows }) });
      }catch(_){ /* смены не критичны */ }
      P(lk, Date.now()); }
    return [ns, nr, nst];
  }
  async function run(){
    try{
      b.textContent = 'Silver: обновляем данные из Wipon…';
      const cur = JSON.parse(localStorage.getItem('vuex')).employee.item.id, E = L('silver_wipon_emps') || [];
      if(!E.includes(cur)){ E.push(cur); P('silver_wipon_emps', E); }
      let t = [0, 0, 0]; const bad = [];
      for(const e of E){ try{ const r = await one(e); t = t.map((x, i) => x + r[i]); }catch(err){ bad.push(err.message); } }
      b.textContent = 'Silver ✓ ' + new Date().toLocaleTimeString('ru-RU', { hour:'2-digit', minute:'2-digit' }) + ' · новых чеков: ' + t[0] + ' · возвратов: ' + t[1] + (t[2] ? ' · остатки обновлены (' + t[2] + ' скл.)' : '') + ' · кабинетов ИП: ' + E.length + (bad.length ? ' · ошибка: ' + bad[0] : '') + ' · следующая через 15 мин';
    }catch(e){ b.textContent = 'Silver: ошибка — ' + e.message + ' (повторим через 15 мин)'; }
  }
  // новый режим: передаём сеанс Wipon серверу Silver — дальше он обновляет сам, вкладку можно закрыть
  const SRV = 'https://ottuadjdksxipfjytlyv.supabase.co/functions/v1/wipon_srv';
  const call = async body => { const r = await fetch(SRV, { method:'POST', headers:{ 'content-type':'application/json', 'x-ingest':K }, body:JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if(!r.ok || j.error) throw Error(j.error || ('Silver ' + r.status)); return j; };
  async function srv(){
    b.textContent = 'Silver: передаём сеанс Wipon серверу…';
    const v = JSON.parse(localStorage.getItem('vuex')), cur = v.employee.item.id, E = L('silver_wipon_emps') || [];
    if(!E.includes(cur)){ E.push(cur); P('silver_wipon_emps', E); }
    const it = (v.employee && v.employee.item) || {}, co = String((it.company && (it.company.name || it.company.title)) || it.company_name || (v.company && (v.company.name || v.company.title)) || '');
    const s = await call({ action:'set_token', token:v.user.token, emps:E, cos:{ [cur]: co } });
    b.textContent = 'Silver: сеанс передан (кабинетов ИП: ' + s.cabinets + '), загружаем данные…';
    let p = null; try{ p = await call({ action:'pull_now' }); }catch(_){ /* сервер повторит сам через 15 мин */ }
    b.textContent = 'Silver ✓ будет обновляться сам каждые 15 минут — вкладку можно закрыть' + (p && p.sales != null ? ' · новых чеков: ' + p.sales + ' · возвратов: ' + p.refunds : '') + ' · переключитесь по очереди на каждое ИП (включая ИП «Луна») и нажмите закладку ещё раз';
  }
  srv().then(() => { window.__ss = { run: () => srv().catch(e => { b.textContent = 'Silver: ' + e.message; }) }; })
    .catch(e => { b.textContent = 'Silver: сервер не принял сеанс (' + e.message + ') — обновляем из этой вкладки'; window.__ss = { run }; run(); setInterval(run, 9e5); });
}
/* ---------- закладка «Silver ← Китай»: заказы 1688 и Alibaba прямо со страницы заказов, без файлов ---------- */
function silverChinaSync(K){
  const SB = 'https://ottuadjdksxipfjytlyv.supabase.co/rest/v1/rpc/', AK = 'sb_publishable_OyN1810CuHrR9Ys0VTSExA_XY-nO7zo';
  const rpc = async (fn, body) => { const r = await fetch(SB + fn, { method:'POST', headers:{ 'content-type':'application/json', apikey:AK, authorization:'Bearer ' + AK }, body:JSON.stringify(body) }); const j = await r.json().catch(() => null); if(!r.ok) throw Error((j && (j.message || j.hint)) || ('Silver ' + r.status)); return j; };
  let b = document.getElementById('silver-cn');
  if(!b){ b = document.createElement('div'); b.id = 'silver-cn'; b.style.cssText = 'position:fixed;z-index:2147483647;left:50%;top:16px;transform:translateX(-50%);max-width:92vw;padding:12px 18px;border-radius:14px;background:#111;color:#fff;font:600 14px/1.4 -apple-system,system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.3)'; document.body.appendChild(b); }
  const say = t => { b.textContent = t; };
  const h = location.hostname, day = 864e5, LIMIT = Date.now() - 31 * day;   // только последний месяц
  const send = async (src, orders) => { const tot = { new:0, updated:0, items:0, linked:0 }; for(let i = 0; i < orders.length; i += 40){ const d = await rpc('po_ingest', { p_key:K, p_source:src, p:orders.slice(i, i + 40) }); for(const k in tot) tot[k] += +(d || {})[k] || 0; } return tot; };
  const done = (name, t) => say('Silver ✓ ' + name + ': новых заказов ' + t.new + ', обновлено ' + t.updated + (t.items ? ', позиций ' + t.items + ' (сразу связано с базой ' + t.linked + ')' : '') + '. Вкладку можно закрыть.');
  async function c1688(){
    if(!(window.lib && lib.mtop && lib.mtop.request)){ say('Silver: открываю страницу заказов 1688… Когда она загрузится, нажмите закладку ещё раз.'); location.href = 'https://trade.1688.com/order/buyer_order_list.htm'; return; }
    const ST = { waitsellersend:'等待卖家发货', waitbuyerreceive:'等待买家确认收货', waitbuyersign:'等待买家确认收货', send_goods_but_not_fund:'等待买家确认收货', confirm_goods:'已收货', confirm_goods_but_not_fund:'已收货', success:'交易成功', cancel:'交易关闭', terminated:'交易关闭' };
    const num = v => +(v && typeof v === 'object' ? (v.realAmount ?? v.calAmount) : v) || 0, yuan = v => Math.round(num(v)) / 100;
    const out = []; let old = false;
    for(let page = 1; page <= 8 && !old; page++){
      say('Silver: читаю заказы 1688, страница ' + page + '…');
      const r = await lib.mtop.request({ api:'mtop.1688.trading.dataline.service', v:'1.0', type:'POST', dataType:'json', valueType:'original', data:{ serviceId:'OrderListDataLineService.buyerOrderList', param:JSON.stringify({ page, pageSize:50 }) } });
      let x = r && r.data && r.data.data && r.data.data.result; if(typeof x === 'string') x = JSON.parse(x);
      const L = (x && x.data && x.data.data) || []; if(!L.length) break;
      for(const o of L){
        const t = Date.parse(String(o.gmtCreate).replace(' ', 'T') + '+08:00'); if(t < LIMIT){ old = true; continue; }
        if(o.status === 'waitbuyerpay') continue;   // ещё не оплачен — заберём, когда оплатите
        const qty = e => { let q = e.quantity; if(typeof q === 'string'){ try{ q = JSON.parse(q); }catch(_){ } } return num(q) || 1; };
        out.push({ no:String(o.idStr || o.id), seller:o.sellerInfo && o.sellerInfo.companyName, seller_login:o.sellerInfo && o.sellerInfo.loginId, ship:yuan(o.carriage), adj:yuan(o.adjustFee), status:ST[o.status] || o.statusLabel || o.status, created:o.gmtCreate, track:null,
          items:(o.orderEntries || []).map(e => { let sp = e.specInfo; if(typeof sp === 'string'){ try{ sp = JSON.parse(sp); }catch(_){ sp = null; } } const spec = ((sp && sp.specItems) || []).map(s => s.specValue).filter(Boolean).join(' / ');
            return { title:(e.productName || '') + (spec ? ': ' + spec : ''), price:yuan(e.actualUnitPrice || e.price), qty:qty(e), unit:e.unit || null, art:e.productNumber || null, offer:e.sourceId ? String(e.sourceId) : null, sku:e.skuId ? String(e.skuId) : null, sku_art:null }; }) });
      }
      if(x.data.pages && page >= x.data.pages) break;
    }
    say('Silver: отправляю ' + out.length + ' заказов…');
    done('Китай', await send('1688', out));
  }
  async function cAli(){
    if(h !== 'biz.alibaba.com'){ say('Silver: открываю страницу заказов Alibaba… Когда она загрузится, нажмите закладку ещё раз.'); location.href = 'https://biz.alibaba.com/order/list.htm'; return; }
    const ck = n => (document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)')) || [])[1] || '';
    const list = []; let old = false;
    for(let page = 1; page <= 10 && !old; page++){
      say('Silver: читаю заказы Alibaba, страница ' + page + '…');
      const q = { requests:{ simpleFilter:null, pagination:{ currentPage:page, pageSize:20 } }, pagination:{ currentPage:page, pageSize:20 }, responseModel:'V2', requestEnvironment:{ operator:{ role:'buyer' } } };
      const j = await fetch('/list/ajax/ta/mainv2.json?json=' + encodeURIComponent(JSON.stringify(q)) + '&ctoken=' + ck('ctoken') + '&_tb_token_=' + ck('_tb_token_'), { credentials:'include' }).then(r => r.json());
      const p = j && j.data && j.data.pageData; if(!p || !p.data || !p.data.length) break;
      for(const o of p.data){ if(Date.parse(o.baseInfo.createTime) < LIMIT) old = true; else list.push(o); }
      if(!p.pagination || page >= p.pagination.totalPage) break;
    }
    const L = list.filter(o => o.statusAction && o.statusAction.status && o.statusAction.status.name !== 'unpay');
    const known = new Set(await rpc('po_known', { p_key:K, p_source:'alibaba', p_nos:L.map(o => String(o.baseInfo.id)) }) || []);
    const out = []; let i = 0;
    for(const o of L){
      const no = String(o.baseInfo.id), st = o.statusAction.status.displayName || o.statusAction.status.name, pay = o.paymentInfo || {}, n = v => (v && +v.number) || 0;
      const base = { no, seller:o.seller && o.seller.companyName, created:o.baseInfo.createTime, status:st, track:null, ship:n(pay.shippingFeeAmount), fee:0, discount:0, items:[] };
      if(!known.has(no)){
        say('Silver: читаю состав нового заказа Alibaba ' + (++i) + '…');
        const t = await fetch('/ta/detail.htm?orderId=' + no, { credentials:'include' }).then(r => r.text());
        const a = t.indexOf('window["simpleTradeDetailVO"]'), z = t.indexOf('</script>', a);
        let vo = null; try{ vo = JSON.parse(t.slice(t.indexOf('=', a) + 1, z).trim().replace(/;$/, '')); }catch(_){ }
        const find = (x, d) => { if(!x || typeof x !== 'object' || d > 6) return null; if(Array.isArray(x.products) && x.products[0] && x.products[0].skuId !== undefined) return x.products; for(const v of Object.values(x)){ const r = find(v, d + 1); if(r) return r; } return null; };
        const P = find(vo, 0);
        if(P) base.items = P.map(e => ({ title:e.name, spec:e.sku || null, price:+((e.unitPriceAmountVO && e.unitPriceAmountVO.amount) || 0), qty:+e.quantity || 1, unit:e.unit && (e.unit.name || e.unit.code), offer:e.productId ? String(e.productId) : null, sku:e.skuId ? String(e.skuId) : null, photo:e.snapshotImage || null }));
        else (o.productInfo && o.productInfo.products || []).forEach(pr => (pr.skuList || []).forEach(s => base.items.push({ title:pr.name, spec:s.skuDescription || null, price:n(s.unitPrice), qty:n(s.quantity) || 1, unit:s.unit, offer:String(pr.id), sku:s.skuId ? String(s.skuId) : null, photo:s.imageUrl || pr.imageUrl })));
      }
      out.push(base);
    }
    say('Silver: отправляю ' + out.length + ' заказов…');
    done('Alibaba', await send('alibaba', out));
  }
  (/(^|\.)1688\.com$/.test(h) ? c1688() : /(^|\.)alibaba\.com$/.test(h) ? cAli() : Promise.resolve(say('Silver: откройте страницу заказов 1688 или Alibaba и нажмите закладку там.'))).catch(e => say('Silver: ошибка — ' + e.message));
}
function chinaBookmarklet(key){ return 'javascript:' + encodeURIComponent('(' + silverChinaSync.toString() + ')(' + JSON.stringify(key) + ')'); }
document.addEventListener('click', async e => { const t = e.target.closest('button'); if(!t || t.id!=='cn-bm') return; t.disabled = true;
  const { data, error } = await sb.rpc('po_sync_key'); t.disabled = false; if(error || !data) return toast(error ? errText(error) : 'Нет доступа');
  try{ localStorage.setItem('silver_cn_bm', '1'); }catch(_){ } CHN.bm = chinaBookmarklet(data); render(); });
document.addEventListener('visibilitychange', () => { if(document.visibilityState==='visible' && S.view==='day' && CHN.last){ CHN.last = null; render(); } });
function wiponBookmarklet(key){ return 'javascript:' + encodeURIComponent('(' + silverWiponSync.toString() + ')(' + JSON.stringify(key) + ')'); }
document.addEventListener('click', async e => { const t = e.target.closest('button'); if(!t || t.id!=='wu-bm') return; t.disabled = true;
  const { data, error } = await sb.rpc('wipon_sync_key'); t.disabled = false; if(error || !data) return toast(error ? errText(error) : 'Нет доступа');
  WU.bm = wiponBookmarklet(data); render(); });
function wuNorm(h){ return String(h==null?'':h).toLowerCase().replace(/\s+/g,' ').trim(); }
function wuCol(H, tests, not){ for(const t of tests){ const i = H.findIndex(h => (typeof t==='function' ? t(h) : h.includes(t)) && !(not||[]).some(n=>h.includes(n))); if(i>=0) return i; } return -1; }
function wuDate(v){ if(v instanceof Date){ const p = n => String(n).padStart(2,'0'); return `${v.getFullYear()}-${p(v.getMonth()+1)}-${p(v.getDate())} ${p(v.getHours())}:${p(v.getMinutes())}:${p(v.getSeconds())}`; }
  const m = String(v||'').trim().match(/^(\d{1,2})[.\/](\d{1,2})[.\/](\d{2,4})[ ,T]*(\d{1,2})?:?(\d{2})?:?(\d{2})?/); if(m){ const y = m[3].length===2 ? '20'+m[3] : m[3]; return `${y}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')} ${(m[4]||'00').padStart(2,'0')}:${m[5]||'00'}:${m[6]||'00'}`; }
  const m2 = String(v||'').trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):?(\d{2})?/); if(m2) return `${m2[1]}-${m2[2]}-${m2[3]} ${m2[4]}:${m2[5]}:${m2[6]||'00'}`; return null; }
const wuNum = v => typeof v==='number' ? v : +String(v??'').replace(/\s/g,'').replace(',','.').replace(/[^\d.\-]/g,'') || 0;
async function wuRead(file){
  await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  const wb = XLSX.read(await file.arrayBuffer(), { type:'array', cellDates:true });
  const A = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header:1, raw:true, defval:null });
  const hi = A.slice(0, 25).findIndex(r => (r||[]).some(c => /штрих/.test(wuNorm(c))));
  if(hi < 0) throw new Error('В файле не нашлась колонка со штрихкодом — это точно выгрузка из Wipon?');
  const H = A[hi].map(wuNorm), rows = A.slice(hi+1).filter(r => r && r.some(c => c!=null && c!==''));
  const wc = H.findIndex(h => /склад|магазин|точка/.test(h));
  const head = A.slice(0, hi).flat().filter(c => c!=null && c!=='').map(String);
  const col = wc>=0 ? [...new Set(rows.slice(0, 50).map(r => r[wc]).filter(Boolean).map(String))] : [];
  return { H, rows, place: [...col, ...head, wb.SheetNames[0]].join(' | '), fname: file.name };
}
// Склад по тексту внутри файла: «Мун А» = MOON Алматы, «Мун» = MOON Астана, Sunshine — по адресу
function wuStoreFromText(t){
  const s = ' ' + String(t||'').toLowerCase().replace(/ё/g,'е').replace(/[_.,;:()"«»\-]+/g,' ').replace(/\s+/g,' ') + ' ';
  const W = '(?![а-яa-z])';
  if(new RegExp('(мун|moon)\\s*(а|a)'+W).test(s) || /(мун|moon)\s*алмат/.test(s)) return 6;
  if(/(мун|moon)\s*астан/.test(s) || new RegExp('(мун|moon)'+W).test(s)) return 7;
  const A = [[1,/курмангаз/],[2,/толе\s*би/],[3,/гагарин/],[4,/республик/],[5,/достык/]];
  const hit = A.filter(([,r]) => r.test(s)); return hit.length===1 ? hit[0][0] : null;
}
async function wuImportMany(kind, files){
  const sel = $('#wu-store-'+kind).value; if(sel && files.length>1) toast('Файлов несколько — магазин для каждого Silver определит сам'); if(kind==='sales') WU.storeSales = sel ? +sel : null; else WU.store = sel ? +sel : null; WU.open = kind; const out = [];
  for(let k=0; k<files.length; k++){ WU.pre = files.length>1 ? `Файл ${k+1} из ${files.length} «${esc(files[k].name)}»: ` : ''; await wuImport(kind, files[k], sel && files.length===1 ? +sel : null); out.push(WU.msg); }
  WU.pre = ''; WU.msg = out.join('<br>'); await wuLoadLast(); render();
}
async function wuImport(kind, file, forceStore){
  let store = forceStore || null; const zero = !!($('#wu-zero')||{}).checked; WU.open = kind; WU.msg = (WU.pre||'')+'Читаем файл…'; render();
  try{
    const { H, rows, place, fname } = await wuRead(file), name = c => c>=0 ? H[c] : '—';
    if(kind==='sales'){
      const K = { no: wuCol(H, [h=>/продаж/.test(h)&&/(номер|№|id)/.test(h), h=>/чек/.test(h)&&/(номер|№)/.test(h), 'номер', '№'], ['фиск']), emp: wuCol(H, ['продавец','сотрудник','кассир']),
        at: wuCol(H, ['дата']), pay: wuCol(H, ['оплат']), nm: wuCol(H, ['наимен','товар','назван'], ['штрих','катег','колич']), cat: wuCol(H, ['категор']), bc: wuCol(H, ['штрих']),
        qty: wuCol(H, ['колич','кол-во','кол.'], ['сумм']), total: wuCol(H, ['сумма','итого','стоимость'], ['скид','себест']), ret: wuCol(H, ['возврат']) };
      if(K.no<0 || K.at<0 || K.bc<0 || K.total<0) throw new Error(`Не нашлись нужные колонки (номер продажи: ${name(K.no)}, дата: ${name(K.at)}, штрихкод: ${name(K.bc)}, сумма: ${name(K.total)}). Пришлите файл в чат — я подстрою загрузку.`);
      const R = rows.map(r => ({ no: String(r[K.no]??'').replace(/\D/g,''), emp: K.emp>=0 ? r[K.emp] : null, at: wuDate(r[K.at]), pay: K.pay>=0 ? String(r[K.pay]??'') : '', name: K.nm>=0 ? r[K.nm] : null,
        cat: K.cat>=0 ? r[K.cat] : null, bc: String(r[K.bc]??'').trim(), qty: K.qty>=0 ? wuNum(r[K.qty]) || 1 : 1, total: wuNum(r[K.total]), ret: K.ret>=0 ? /^(да|yes|true|1)$/i.test(String(r[K.ret]??'').trim()) : false }))
        .filter(r => r.no && r.at);
      if(!R.length) throw new Error('В файле нет строк продаж');
      const nos = [...new Set(R.map(r=>r.no))], dates = R.map(r=>r.at).sort();
      // в одном файле Wipon бывают чеки разных магазинов (один ИП = несколько точек): делим по продавцу
      const stOf = r => r.emp ? wuStoreFromText(r.emp) : null;
      const bySt = {}; R.forEach(r => { const st = stOf(r); if(st) (bySt[st] ||= []).push(r); });
      const sts = Object.keys(bySt).map(Number), unk = R.filter(r => !stOf(r));
      let groups;
      if(sts.length>1 || (sts.length===1 && store && store!==sts[0] && !unk.length)){
        if(store && !(sts.length===1 && sts[0]===store)) WU.pre = (WU.pre||'') + `в файле чеки нескольких магазинов — разложили по продавцам (выбранный магазин не применён). `;
        if(unk.length){ const ue = [...new Set(unk.map(r=>String(r.emp||'не указан')))];
          if(!store) throw new Error(`в файле несколько магазинов, и у части чеков продавец не опознан (${esc(ue.join(', '))}). Выберите магазин для них и загрузите файл ещё раз.`);
          (bySt[store] ||= []).push(...unk); }
        groups = Object.entries(bySt).map(([st, rows]) => [+st, rows]);
      } else {
        if(!store && sts.length===1 && !unk.length){ store = sts[0]; WU.pre = (WU.pre||'') + `${esc(storeName(store))} (по продавцу) — `; }
        if(!store){ const emps = [...new Set(R.map(r=>r.emp).filter(Boolean).map(String))];
          const { data:det, error:de } = await sb.rpc('wipon_detect_store', { p_nos: nos.slice(0, 3000), p_emps: emps }); if(de) throw de;
          if(!det || !det.store) throw new Error(`не удалось понять, какой это магазин (продавцы в файле: ${esc(emps.join(', ')||'не указаны')}). Выберите магазин в списке и загрузите этот файл ещё раз.`);
          store = det.store; WU.pre = (WU.pre||'') + `${esc(storeName(store))} (определён ${det.how}) — `; }
        groups = [[store, R]];
      }
      WU.msg = (WU.pre||'')+`нашли ${nos.length} чеков (${R.length} строк) за ${dates[0].slice(0,10)} — ${dates[dates.length-1].slice(0,10)}. Загружаем…`; render();
      const res = [];
      for(const [gst, GR] of groups){
        const tot = { new:0, skipped:0, returns:0, new_products:0 }, gnos = [...new Set(GR.map(r=>r.no))];
        for(let i=0; i<gnos.length; i+=400){
          const part = new Set(gnos.slice(i, i+400)), { data, error } = await sb.rpc('wipon_sales_import', { p_store:gst, p_rows: GR.filter(r=>part.has(r.no)) });
          if(error) throw error; for(const k in tot) tot[k] += +(data||{})[k]||0;
          WU.msg = (WU.pre||'')+`${esc(storeName(gst))}: загружаем… ${Math.min(i+400, gnos.length)} из ${gnos.length} чеков`; render();
        }
        res.push(`✅ ${esc(storeName(gst))}: новых чеков ${tot.new}${tot.returns?', из них с возвратом '+tot.returns:''}; уже были в Silver и пропущены — ${tot.skipped}.${tot.new_products?` Новых товаров добавлено в базу: ${tot.new_products} (проверьте их в «Номенклатуре»).`:''}`);
      }
      WU.msg = (WU.pre||'') + res.join('<br>');
      if(S.view==='sales'){ await loadSales(); }
    } else {
      const K = { bc: wuCol(H, ['штрих']), nm: wuCol(H, ['наимен','товар','назван'], ['штрих','катег']), qty: wuCol(H, ['остат','колич','кол-во'], ['сумм','стоим']),
        cost: wuCol(H, ['себестоим','закуп']), price: wuCol(H, ['розн','цена прод','цена'], ['закуп','себест']), cat: wuCol(H, ['категор']) };
      if(K.bc<0 || K.qty<0) throw new Error(`Не нашлись колонки штрихкода или остатка (штрихкод: ${name(K.bc)}, остаток: ${name(K.qty)}). Пришлите файл в чат — я подстрою загрузку.`);
      const R = rows.map(r => ({ bc: String(r[K.bc]??'').trim(), name: K.nm>=0 ? r[K.nm] : null, qty: wuNum(r[K.qty]), cost: K.cost>=0 ? wuNum(r[K.cost]) || null : null, price: K.price>=0 ? wuNum(r[K.price]) || null : null, cat: K.cat>=0 ? r[K.cat] : null }))
        .filter(r => r.bc);
      if(!R.length) throw new Error('В файле нет строк с товарами');
      if(!store){ store = wuStoreFromText(place) || wuStoreFromText(fname);
        if(!store) throw new Error(`в файле не написано, какой это склад${place.trim()?` (нашли текст: «${esc(place.slice(0,120))}»)`:''}. Выберите магазин в списке и загрузите этот файл ещё раз.`);
        WU.pre = (WU.pre||'') + `${esc(storeName(store))} (склад указан в файле) — `; }
      WU.msg = (WU.pre||'')+`нашли ${R.length} позиций, ${R.reduce((a,r)=>a+r.qty,0)} шт. Обновляем остатки…`; render();
      const { data, error } = await sb.rpc('wipon_stock_import', { p_store:store, p_rows:R, p_zero_missing: zero });
      if(error) throw error;
      WU.msg = (WU.pre||'')+`✅ остатки обновлены · ${esc(storeName(store))}: позиций в файле ${data.positions} (${data.units} шт.), изменилось ${data.changed}${data.zeroed?', обнулено отсутствующих в файле '+data.zeroed:''}.${data.new_products?` Новых товаров добавлено в базу: ${data.new_products}.`:''}`;
      if(S.view==='wh' && S.wmode==='stock'){ await loadStockView(); }
    }
  }catch(e){ WU.msg = (WU.pre||'')+'❌ '+esc(errText(e)); }

}
document.addEventListener('change', async e => { const id = e.target.id||'';
  if(['sf-from','sf-to','sf-kind'].includes(id)){ const F = (S.sf ||= { from:'', to:'', kind:'', lim:100 }); F[id.slice(3)] = e.target.value; F.lim = 100; await loadSales(); render(); return; }
  const m = id.match(/^wu-file-(sales|stock)$/); if(m && e.target.files[0]){ const F = [...e.target.files]; e.target.value=''; wuImportMany(m[1], F); }
  if(id==='wu-store-sales') WU.storeSales = e.target.value ? +e.target.value : null; else if(id==='wu-store-stock') WU.store = e.target.value ? +e.target.value : null; });
document.addEventListener('toggle', e => { const d = e.target; if(d.dataset && d.dataset.wuopen){ WU.open = d.open ? d.dataset.wuopen : (WU.open===d.dataset.wuopen ? null : WU.open); } }, true);
/* ---------- контент-план: идеи → пост → дата выкладки ---------- */
const CT = { brand:'moon', list:null, ai:null, busy:'', add:false, ig:null, sure:'' };
const IG_NAME = { moon:'moon.collection.kz', sunshine:'sunshine_jewelry_kz' };
const CT_FMT = { reels:'Рилс', carousel:'Карусель', stories:'Сторис', photo:'Фото' };
const ctPub = () => !!(CT.ig && CT.ig.can_publish);
const ctEdit = () => S.me && ['owner','manager','purchaser'].includes(S.me.role);
const ctLocal = v => v ? new Date(v).toLocaleString('sv-SE',{ timeZone:'Asia/Almaty' }).slice(0,16).replace(' ','T') : '';
const ctNice = v => v ? new Date(v).toLocaleString('ru-RU',{ timeZone:'Asia/Almaty', weekday:'short', day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) : 'дата не выбрана';
async function loadContent(){
  const [l, st] = await Promise.all([ sb.rpc('content_list', { p_brand:CT.brand }), CT.ai===null ? sb.functions.invoke('content', { body:{ action:'status' } }) : null ]);
  if(l.error) toast(errText(l.error)); CT.list = l.data || [];
  if(st) CT.ai = !!(st.data && st.data.ai);
  if(CT.banned==null){ const b = await sb.rpc('content_banned_get'); CT.banned = b.data || ''; }
  if(CT.ig===null){ const r = await sb.functions.invoke('ig', { body:{ action:'status' } }); CT.ig = (r.data && r.data.brands) ? r.data : { brands:{} }; }
}
async function igCall(body){
  const { data, error } = await sb.functions.invoke('ig', { body });
  if(error){ let m = error.message; try{ m = (await error.context.json()).error || m; }catch(_){} throw new Error(m); }
  return data;
}
/* фото для Instagram: приводим к JPEG 1080×1350 (4:5) и кладём в публичное хранилище ig-media */
async function igPrep(src){
  const img = await new Promise((ok, bad) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = bad; i.src = src; });
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const k = Math.max(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
  x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)); if(!blob) throw new Error('canvas');
  const path = CT.brand + '/' + crypto.randomUUID() + '.jpg';
  const { error } = await sb.storage.from('ig-media').upload(path, blob, { contentType:'image/jpeg' }); if(error) throw error;
  return sb.storage.from('ig-media').getPublicUrl(path).data.publicUrl;
}
async function ctMediaAdd(c, srcs){
  const add = [];
  for(const s of srcs){ try{ add.push({ url: await igPrep(s) }); }catch(_){ if(typeof s==='string') add.push({ url:s, raw:true }); else toast('Не удалось обработать фото'); } }
  const media = [...(c.media||[]), ...add].slice(0, 10);
  const { error } = await sb.rpc('content_save', { p:{ id:c.id, media } }); if(error) throw error; c.media = media;
  if(add.some(m=>m.raw)) toast('Фото добавлено как есть — Instagram примет его, только если пропорции от 4:5 до 1.91:1');
}
function ctMedia(c, ed){
  const M = c.media || [];
  return `<div class="stack" style="gap:4px"><span class="label">Фото к посту ${M.length?`(${M.length}${c.format==='carousel'?' из 10':''})`:''}</span>
    <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px">${M.map((m,i)=>`<span style="position:relative;display:inline-block"><img src="${esc(m.url)}" alt="" style="width:72px;height:90px;object-fit:cover;border-radius:8px;border:1px solid var(--line)">${ed?`<span class="row" style="position:absolute;left:2px;right:2px;bottom:2px;gap:2px">${i?`<button class="btn small" data-ctmv="${c.id}:${i}:-1" style="min-height:24px;padding:0 6px">←</button>`:''}<button class="btn small" data-ctrm="${c.id}:${i}" style="min-height:24px;padding:0 6px">✕</button></span>`:''}</span>`).join('') || '<span class="meta">Пока нет фото — без них пост не выложить</span>'}</div>
    ${ed?`<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px">${(c.products||[]).filter(p=>p.photo_url).map(p=>`<button class="btn small" data-ctpp="${c.id}:${p.id}" title="${esc(p.name)}">+ фото «${esc(p.name.slice(0,18))}»</button>`).join('')}
      <label class="btn small" style="cursor:pointer">+ Загрузить<input type="file" accept="image/*" multiple data-ctup="${c.id}" hidden></label>${CT.busy==='m'+c.id?'<span class="meta">Готовим фото…</span>':''}</div>`:''}</div>`;
}
function ctIgBar(){
  const b = (CT.ig && CT.ig.brands || {})[CT.brand] || {}, own = S.me.role==='owner', need = IG_NAME[CT.brand];
  if(b.connected) return `<div class="card row" style="flex-wrap:wrap;gap:8px;margin-bottom:10px;padding:8px 12px"><span style="flex:1;min-width:200px">📷 Instagram <b>@${esc(b.username||need)}</b> подключён${b.expires?` <span class="meta">· доступ до ${new Date(b.expires).toLocaleDateString('ru-RU')}, продлевается сам</span>`:''}</span>
    <button class="btn small" id="ct-ins">${CT.busy==='ins'?'Собираем…':'📊 Обновить статистику постов'}</button></div>`;
  return `<div class="card" style="margin-bottom:10px"><b>📷 Instagram @${need} не подключён</b> <span class="meta">— пока посты выкладываются вручную (кнопка «Текст» копирует подпись).</span>
    ${own?`<p class="meta" style="margin:6px 0">developers.facebook.com → ваше приложение → Instagram → «API setup with Instagram login» → Generate token у @${need}. Вставьте токен сюда — он хранится на сервере и в браузер не возвращается.</p>
    <div class="row" style="gap:6px;flex-wrap:wrap"><input id="ct-igtok" type="password" placeholder="Токен Instagram (IGAA…)" autocomplete="off" style="flex:1;min-width:200px"><button class="btn small primary" id="ct-igtok-save">Подключить</button></div>`:'<span class="meta"> Подключает владелец.</span>'}</div>`;
}
const ctIgChip = c => c.ig_status==='posted'?'<span class="chip ok">выложено</span>':c.ig_status==='publishing'?'<span class="chip warn">выкладывается…</span>':c.ig_status==='error'?'<span class="chip zero">ошибка</span>':c.status==='posted'?'<span class="chip ok">выложено</span>':c.auto_publish?'<span class="chip">выложится само</span>':'<span class="chip warn">ждёт</span>';
async function ctAI(body){
  const { data, error } = await sb.functions.invoke('content', { body });
  if(error){ let m = error.message; try{ const j = await error.context.json(); m = j.error || m; }catch(_){} throw new Error(m==='no_key' ? 'ИИ ещё не подключён — владелец вписывает ключ Anthropic в «Контенте» или «Моём дне»' : m); }
  return data;
}
function ctProducts(c){ return (c.products||[]).length ? `<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;margin-top:6px">${c.products.map(p=>`<span class="row" style="gap:6px;border:1px solid var(--line);border-radius:10px;padding:4px 8px 4px 4px">${thumb(p)}<span style="font-size:13px">${pcl(p.id, esc(p.name))}<br><span class="meta">${fmt(p.price)} · в наличии ${p.stock}</span></span></span>`).join('')}</div>` : ''; }
function ctCard(c){
  const ed = ctEdit(), chip = `<span class="chip">${CT_FMT[c.format]||c.format}</span>${c.source==='ai'?' <span class="chip ok">ИИ</span>':c.source==='data'?' <span class="chip">из данных</span>':''}`;
  if(c.status==='idea') return `<div class="card" style="margin-bottom:8px"><div class="row" style="flex-wrap:wrap"><b>${esc(c.title)}</b><span>${chip}</span></div>
    ${c.publish_at?`<div class="meta">предложено на ${ctNice(c.publish_at)}</div>`:''}<div style="margin-top:4px">${esc(c.idea||'')}</div>${ctProducts(c)}
    ${ed?`<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;margin-top:8px">
      <button class="btn small primary" data-ctgen="${c.id}" ${CT.ai?'':'disabled title="Нужен ключ ИИ"'}>${CT.busy===c.id?'Пишем…':'✨ Написать пост'}</button>
      <button class="btn small" data-ctst="${c.id}:draft">✍ Написать вручную</button><button class="btn small" data-ctst="${c.id}:rejected">✕ Не нужно</button></div>`:''}</div>`;
  if(c.status==='draft' && ed) return `<div class="card stack" style="margin-bottom:8px;gap:6px"><div class="row" style="flex-wrap:wrap"><input data-ctf="${c.id}:title" value="${esc(c.title)}" style="flex:1;font-weight:600"><span>${chip}</span></div>
    <span class="meta">${esc(c.idea||'')}</span>${ctProducts(c)}
    <label class="stack" style="gap:2px"><span class="label">Текст поста</span><textarea data-ctf="${c.id}:caption" rows="7" placeholder="Подпись к посту">${esc(c.caption||'')}</textarea></label>
    <label class="stack" style="gap:2px"><span class="label">Что снять</span><textarea data-ctf="${c.id}:shot_list" rows="4">${esc(c.shot_list||'')}</textarea></label>
    <label class="stack" style="gap:2px"><span class="label">Хэштеги</span><input data-ctf="${c.id}:hashtags" value="${esc(c.hashtags||'')}"></label>
    ${ctMedia(c, true)}
    <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px">
      <label class="meta">Формат <select data-ctf="${c.id}:format">${Object.entries(CT_FMT).map(([k,v])=>`<option value="${k}" ${c.format===k?'selected':''}>${v}</option>`).join('')}</select></label>
      <label class="meta">Дата и время выкладки <input type="datetime-local" data-ctf="${c.id}:publish_at" value="${ctLocal(c.publish_at)}"></label>
      <label class="meta" style="display:inline-flex;gap:4px;align-items:center"><input type="checkbox" data-ctauto="${c.id}" ${c.auto_publish?'checked':''} ${ctPub()?'':'disabled title="Выкладывать в Instagram может владелец, закуп или менеджер с правом публикации"'}>выложить в Instagram автоматически в эту дату</label></div>
    <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px">
      <button class="btn small primary" data-ctok="${c.id}">✅ Утвердить и поставить в план</button>
      <button class="btn small" data-ctgen="${c.id}" ${CT.ai?'':'disabled title="Нужен ключ ИИ"'}>${CT.busy===c.id?'Пишем…':(c.caption?'✨ Переписать ИИ':'✨ Написать ИИ')}</button>
      <button class="btn small" data-ctcopy="${c.id}">Копировать текст</button><button class="btn small" data-ctst="${c.id}:rejected">✕ Убрать</button></div></div>`;
  return '';
}
function renderContent(){
  const L = CT.list, by = st => (L||[]).filter(c=>c.status===st), plan = (L||[]).filter(c=>['approved','posted'].includes(c.status)).sort((a,b)=>String(a.publish_at).localeCompare(String(b.publish_at)));
  $('#main').innerHTML = `<div class="row" style="flex-wrap:wrap"><h2>Контент-план</h2><div class="seg">${[['moon','MOON'],['sunshine','Sunshine']].map(([k,v])=>`<button data-ctbrand="${k}" aria-pressed="${CT.brand===k}">${v}</button>`).join('')}</div></div>
  ${ctEdit()?`<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;margin-bottom:10px">
    <button class="btn primary" id="ct-ai" ${CT.ai?'':'disabled'}>${CT.busy==='ideas'?'Думаем…':'✨ Идеи ИИ на неделю'}</button>
    <button class="btn" id="ct-data">${CT.busy==='data'?'Собираем…':'💡 Идеи из данных Silver'}</button>
    <button class="btn" id="ct-add">+ Своя идея</button></div>
  <details class="card" style="margin-bottom:10px"><summary style="cursor:pointer"><b>🚫 Нельзя в Instagram</b> <span class="meta">— товары с этими словами в названии не попадают в идеи и посты</span></summary>
    <textarea id="ct-banned" rows="3" style="width:100%;margin-top:6px">${esc(CT.banned||'')}</textarea>
    <div class="row"><span class="meta">Слова через запятую: бренды и узнаваемые модели (клевер, гвоздь…).</span><button class="btn small primary" id="ct-banned-save">Сохранить</button></div></details>`:''}
  ${CT.ig?ctIgBar():''}
  ${CT.ai===false?`<div class="card" style="margin-bottom:10px"><span class="meta">✨ ИИ (Claude) пока не подключён. «Идеи из данных Silver» и ручные посты уже работают.${S.me.role==='owner'?' Впишите ключ Anthropic (console.anthropic.com → API Keys → Create Key) — он хранится на сервере и в браузер не возвращается.':' Ключ Anthropic вписывает владелец.'}</span>
    ${S.me.role==='owner'?`<div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap"><input id="ct-key" type="password" placeholder="sk-ant-…" autocomplete="off" style="flex:1;min-width:200px"><button class="btn small primary" id="ct-key-save">Сохранить ключ</button></div>`:''}</div>`:''}
  ${CT.add?`<div class="card stack" style="margin-bottom:10px;gap:6px"><b>Своя идея</b><input id="ct-n-title" placeholder="Коротко: о чём пост"><textarea id="ct-n-idea" rows="2" placeholder="Что снять, зачем"></textarea>
    <div class="row" style="justify-content:flex-start;gap:6px"><select id="ct-n-fmt">${Object.entries(CT_FMT).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select><button class="btn small primary" id="ct-n-save">Добавить</button><button class="btn small" id="ct-n-cancel">Отмена</button></div></div>`:''}
  ${!L?'<div class="empty">Загружаем…</div>':`<div class="grid2"><div>
    <h3>💡 Идеи (${by('idea').length})</h3>${by('idea').map(ctCard).join('') || '<div class="empty">Идей пока нет — нажмите «Идеи из данных Silver» или «Идеи ИИ»</div>'}
    ${by('draft').length?`<h3 style="margin-top:14px">✍ Посты в работе (${by('draft').length})</h3>${by('draft').map(ctCard).join('')}`:''}
  </div><div>
    <h3>📅 План выкладки</h3>
    ${plan.length?`<div class="scroll"><table><tbody>${plan.map(c=>`<tr><td class="num" style="white-space:nowrap">${ctNice(c.publish_at)}</td><td><b>${esc(c.title)}</b> <span class="chip">${CT_FMT[c.format]||c.format}</span><br>
      <span class="meta">${esc((c.caption||'').slice(0,120))}${(c.caption||'').length>120?'…':''}</span>${(c.media||[]).length?`<br>${(c.media||[]).slice(0,5).map(m=>`<img src="${esc(m.url)}" alt="" style="width:36px;height:45px;object-fit:cover;border-radius:4px;margin:4px 2px 0 0">`).join('')}`:''}${c.posted_url?`<br><a href="${esc(c.posted_url)}" target="_blank" rel="noopener">пост в Instagram ↗</a>`:''}${c.ig_status==='error'&&c.ig_error?`<br><span class="meta" style="color:var(--bad)">${esc(c.ig_error)}</span>`:''}</td>
      <td>${ctIgChip(c)}<br>${ctEdit()?`<button class="btn small" data-ctcopy="${c.id}">Текст</button>${c.status!=='posted'&&c.ig_status!=='posted'?`${((CT.ig||{}).brands||{})[CT.brand]&&CT.ig.brands[CT.brand].connected&&c.ig_status!=='publishing'&&ctPub()?` <button class="btn small primary" data-ctpub="${c.id}">${CT.busy==='p'+c.id?'Выкладываем…':CT.sure===c.id?'Точно выложить?':'📤 Выложить сейчас'}</button>`:''}
        <label class="meta" style="display:inline-flex;gap:4px;align-items:center;margin-top:4px"><input type="checkbox" data-ctauto="${c.id}" ${c.auto_publish?'checked':''} ${ctPub()?'':'disabled title="Выкладывать в Instagram может владелец, закуп или менеджер с правом публикации"'}>авто в дату</label>
        <br><button class="btn small" data-ctdone="${c.id}">✓ Выложено вручную</button> <button class="btn small" data-ctst="${c.id}:draft">Править</button>`:''}`:''}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Утверждённых постов пока нет</div>'}
  </div></div>`}`;
}
document.addEventListener('click', async e => {
  if(S.view!=='content') return; const t = e.target.closest('button'); if(!t) return; const d = t.dataset;
  const find = id => (CT.list||[]).find(x=>x.id===id);
  try{
    if(d.ctbrand){ CT.brand = d.ctbrand; CT.list = null; render(); await loadContent(); render(); }
    else if(t.id==='ct-igtok-save'){ const k = ($('#ct-igtok').value||'').trim(); if(!k) return; t.disabled = true;
      const r = await igCall({ action:'set_token', brand:CT.brand, token:k }).catch(err => { t.disabled = false; throw err; }); CT.ig = null; toast('Instagram @'+(r.username||'')+' подключён'); await loadContent(); render(); }
    else if(t.id==='ct-ins'){ CT.busy = 'ins'; render(); await igCall({ action:'insights', brand:CT.brand }).finally(()=>{ CT.busy=''; }); toast('Статистика постов обновлена — ИИ учтёт её в новых идеях'); render(); }
    else if(d.ctpub){ if(CT.sure!==d.ctpub){ CT.sure = d.ctpub; render(); setTimeout(()=>{ if(CT.sure===d.ctpub){ CT.sure=''; render(); } }, 5000); return; }
      CT.sure = ''; CT.busy = 'p'+d.ctpub; render(); const r = await igCall({ action:'publish', id:d.ctpub }).finally(()=>{ CT.busy=''; }); toast('Выложено в Instagram'); await loadContent(); render(); if(r && r.url) window.open(r.url, '_blank', 'noopener'); }
    else if(d.ctpp){ const [id, pid] = d.ctpp.split(':'), c = find(id), p = (c.products||[]).find(x=>x.id===pid); if(!p) return; CT.busy = 'm'+id; render(); await ctMediaAdd(c, [p.photo_url]).finally(()=>{ CT.busy=''; }); render(); }
    else if(d.ctrm){ const [id, i] = d.ctrm.split(':'), c = find(id); const media = (c.media||[]).filter((_,k)=>k!==+i); const { error } = await sb.rpc('content_save', { p:{ id, media } }); if(error) throw error; c.media = media; render(); }
    else if(d.ctmv){ const [id, i] = d.ctmv.split(':'), c = find(id), M = [...(c.media||[])], k = +i; [M[k-1], M[k]] = [M[k], M[k-1]]; const { error } = await sb.rpc('content_save', { p:{ id, media:M } }); if(error) throw error; c.media = M; render(); }
    else if(t.id==='ct-key-save'){ const k = ($('#ct-key').value||'').trim(); if(!k) return; t.disabled = true; await ctAI({ action:'set_key', key:k }).catch(err => { t.disabled = false; throw err; }); CT.ai = null; AN.st = null; toast('Ключ Claude сохранён'); await loadContent(); render(); }
    else if(t.id==='ct-add'){ CT.add = true; render(); }
    else if(t.id==='ct-banned-save'){ const v = $('#ct-banned').value; const { error } = await sb.rpc('content_banned_set', { p:v }); if(error) throw error; CT.banned = v; toast('Список сохранён'); }
    else if(t.id==='ct-n-cancel'){ CT.add = false; render(); }
    else if(t.id==='ct-n-save'){ const title = $('#ct-n-title').value.trim(); if(!title) return toast('Напишите, о чём пост');
      const { error } = await sb.rpc('content_save', { p:{ brand:CT.brand, title, idea:$('#ct-n-idea').value, format:$('#ct-n-fmt').value, status:'idea' } }); if(error) throw error; CT.add = false; await loadContent(); render(); }
    else if(t.id==='ct-data'){ CT.busy = 'data'; render(); const { data, error } = await sb.rpc('content_suggest', { p_brand:CT.brand }); CT.busy = ''; if(error) throw error; toast('Новых идей: '+data); await loadContent(); render(); }
    else if(t.id==='ct-ai'){ CT.busy = 'ideas'; render(); const r = await ctAI({ action:'ideas', brand:CT.brand, count:7 }).finally(()=>{ CT.busy=''; }); toast('ИИ предложил идей: '+(r.created||0)); await loadContent(); render(); }
    else if(d.ctgen){ CT.busy = d.ctgen; render(); await ctAI({ action:'post', brand:CT.brand, id:d.ctgen }).finally(()=>{ CT.busy=''; }); toast('Пост написан — проверьте и утвердите'); await loadContent(); render(); }
    else if(d.ctst){ const [id, st] = d.ctst.split(':'); const { error } = await sb.rpc('content_save', { p:{ id, status:st } }); if(error) throw error; await loadContent(); render(); }
    else if(d.ctok){ const c = find(d.ctok); if(!c.publish_at) return toast('Поставьте дату и время выкладки'); if(!(c.caption||'').trim()) return toast('Напишите текст поста');
      const { error } = await sb.rpc('content_save', { p:{ id:c.id, status:'approved' } }); if(error) throw error; toast('Пост утверждён и стоит в плане'); await loadContent(); render(); }
    else if(d.ctdone){ const { error } = await sb.rpc('content_save', { p:{ id:d.ctdone, status:'posted' } }); if(error) throw error; toast('Отмечено: выложено'); await loadContent(); render(); }
    else if(d.ctcopy){ const c = find(d.ctcopy); const txt = (c.caption||'') + (c.hashtags ? '\n\n'+c.hashtags : ''); try{ await navigator.clipboard.writeText(txt); toast('Текст скопирован'); }catch(_){ toast('Не удалось скопировать — выделите текст вручную'); } }
  }catch(err){ CT.busy=''; toast(errText(err)); render(); }
});
document.addEventListener('change', async e => {
  if(S.view!=='content') return; const t = e.target;
  if(t.dataset.ctauto){ const id = t.dataset.ctauto, c = (CT.list||[]).find(x=>x.id===id), v = t.checked;
    if(v && !(((CT.ig||{}).brands||{})[CT.brand]||{}).connected) toast('Instagram ещё не подключён — пост выложится, когда подключите');
    const { error } = await sb.rpc('content_save', { p:{ id, auto_publish:v } }); if(error){ t.checked = !v; return toast(errText(error)); } if(c) c.auto_publish = v; render(); return; }
  if(t.dataset.ctup){ const c = (CT.list||[]).find(x=>x.id===t.dataset.ctup), files = [...(t.files||[])]; if(!c || !files.length) return;
    CT.busy = 'm'+c.id; render(); try{ await ctMediaAdd(c, files.map(f => URL.createObjectURL(f))); }catch(err){ toast(errText(err)); } CT.busy = ''; render(); return; }
  const f = t.dataset.ctf; if(!f) return; const [id, k] = f.split(':');
  let v = t.value; if(k==='publish_at') v = v ? v + ':00+05:00' : '';
  const { error } = await sb.rpc('content_save', { p:{ id, [k]: v } }); if(error) return toast(errText(error));
  const c = (CT.list||[]).find(x=>x.id===id); if(c) c[k] = k==='publish_at' ? (v||null) : v;
  if(k==='format' || k==='publish_at') render(); else toast('Сохранено');
});

/* ---------- консультанты: список, телефоны, магазины — для доступа к Telegram-боту ---------- */
const CN = { q:'', store:'', show:'active' };
function renderCons(){
  if(!S.emps){ $('#main').innerHTML = '<div class="empty">Загружаем…</div>'; return; }
  if(!document.getElementById('emp-css')){ const st = document.createElement('style'); st.id = 'emp-css'; st.textContent = `.emp-tbl td,.emp-tbl th{padding:5px 8px;vertical-align:middle}.emp-tbl td{white-space:nowrap}.emp-tbl input,.emp-tbl select{padding:4px 6px;font-size:13px}.emp-tbl details.dd summary{padding:4px 8px;font-size:13px}.emp-tbl tr.off td{opacity:.5}.emp-add>summary,.emp-acc>summary{cursor:pointer;font-weight:600;list-style:none}.emp-add>summary::-webkit-details-marker,.emp-acc>summary::-webkit-details-marker{display:none}`; document.head.append(st); }
  const all = (S.emps||[]).filter(e=>e.role==='consultant'), ids = e => e.store_ids||(e.home_store_id?[e.home_store_id]:[]);
  const q = CN.q.trim().toLowerCase();
  const C = all.filter(e => (CN.show==='all' || (CN.show==='active' ? e.active : CN.show==='nophone' ? e.active && !e.phone : CN.show==='notg' ? e.active && !e.telegram_id : !e.active))
    && (!CN.store || ids(e).includes(+CN.store)) && (!q || (e.full_name||'').toLowerCase().includes(q) || (e.phone||'').includes(q.replace(/\D/g,''))))
    .sort((a,b)=>(b.active-a.active)||a.full_name.localeCompare(b.full_name,'ru'));
  const act = all.filter(e=>e.active), noPh = act.filter(e=>!e.phone).length, noTg = act.filter(e=>!e.telegram_id).length;
  $('#main').innerHTML = `<div class="row" style="flex-wrap:wrap"><h2 style="margin:0">Консультанты <span class="meta">${act.length}</span></h2></div>
  <p class="meta" style="margin:4px 0 10px">Консультант пользуется ботом так: вы вписываете его телефон и магазины → он открывает Telegram-бота и жмёт «Поделиться номером». Бот узнаёт его по номеру. В саму программу консультанты не входят.</p>
  <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;margin-bottom:8px">
    <div class="seg">${[['active','Работают'],['nophone',`Без телефона${noPh?' ('+noPh+')':''}`],['notg',`Без Telegram${noTg?' ('+noTg+')':''}`],['off','Уволены'],['all','Все']].map(([k,v])=>`<button data-cnshow="${k}" aria-pressed="${CN.show===k}">${v}</button>`).join('')}</div>
    <select id="cn-store"><option value="">Все магазины</option>${S.allStores.map(x=>`<option value="${x.id}" ${String(CN.store)===String(x.id)?'selected':''}>${esc(stShort(x))}</option>`).join('')}</select>
    <input id="cn-q" type="search" placeholder="Поиск по имени или телефону" value="${esc(CN.q)}" style="min-width:200px"></div>
  <details class="card emp-add" style="margin-bottom:10px"><summary>+ Добавить консультанта</summary>
    <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;margin-top:8px"><input id="nc-name" placeholder="Имя и фамилия" style="min-width:180px"><input id="nc-phone" placeholder="+7 7__ ___ __ __" inputmode="tel" style="width:150px">
      ${storesDD([], id=>`class="nc-store" value="${id}"`)}<button class="btn primary small" id="nc-add">Добавить</button></div></details>
  <div class="scroll"><table class="emp-tbl"><thead><tr><th>Имя</th><th>Телефон</th><th>Магазины</th><th>Telegram</th><th title="Официально трудоустроен">Офиц.</th><th title="Снимите галочку, если уволен">Работает</th></tr></thead><tbody>
  ${C.map(e=>`<tr class="${e.active?'':'off'}"><td><input data-ename="${e.id}" value="${esc(e.full_name)}" style="min-width:170px;font-weight:600;border-color:transparent;background:transparent"></td>
    <td><input data-ephone="${e.id}" value="${esc(e.phone||'')}" placeholder="нет телефона" inputmode="tel" style="width:140px;${e.active&&!e.phone?'border-color:var(--warn,#d90)':''}"></td>
    <td>${storesDD(ids(e), id=>`data-estores="${e.id}:${id}"`)}</td>
    <td>${e.telegram_id?'<span class="chip ok">✓ подключён</span>':e.phone?'<span class="meta">ждём «Поделиться номером»</span>':'<span class="meta">—</span>'}</td>
    <td style="text-align:center"><input type="checkbox" data-eoff="${e.id}" ${e.official?'checked':''} aria-label="официально"></td>
    <td style="text-align:center"><input type="checkbox" data-eact="${e.id}" ${e.active?'checked':''} aria-label="работает"></td></tr>`).join('') || '<tr><td colspan="6" class="meta">Никого не найдено</td></tr>'}</tbody></table></div>`;
}
document.addEventListener('click', e => { if(S.view!=='cons') return; const t = e.target.closest('button[data-cnshow]'); if(t){ CN.show = t.dataset.cnshow; render(); } });
document.addEventListener('input', e => { if(S.view!=='cons' || e.target.id!=='cn-q') return; CN.q = e.target.value; clearTimeout(CN.t); CN.t = setTimeout(()=>{ render(); const i = $('#cn-q'); if(i){ i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 300); });
document.addEventListener('change', async e => { const t = e.target;
  if(S.view==='cons' && t.id==='cn-store'){ CN.store = t.value; render(); return; }
  if(t.dataset && t.dataset.ename){ const v = t.value.trim(); const em = (S.emps||[]).find(x=>x.id===t.dataset.ename); if(!v || !em){ if(em) t.value = em.full_name; return; } em.full_name = v; await updEmp(em.id, { full_name:v }); }
});

/* ---------- приёмки в пути (Астана): пересчитать и подтвердить ---------- */
function transitHtml(){
  const L = S.trIn || []; if(!L.length) return '';
  const can = r => !isViewer() && canEdit(r.store_id) && (S.me.role!=='purchaser');
  S.trc = S.trc || {};
  return `<div class="card stack" style="margin:8px 0 12px;border-color:var(--warn,#d90);gap:8px"><b>🚚 Ожидают приёмки (${L.length})</b>
    <span class="meta">Товар отправлен в магазин, но ещё не на остатках. Когда коробка придёт — пересчитайте, впишите фактическое количество и подтвердите. Только после этого товар можно продавать.</span>
    ${L.map(r=>{ const open = S.trOpen===r.id, C = S.trc[r.id] || {}, units = (r.items||[]).reduce((a,i)=>a+i.qty,0);
      return `<div style="border-top:1px solid var(--line);padding-top:8px"><div class="row" style="flex-wrap:wrap;gap:6px">
        <button class="btn small" data-rcopen="${r.id}" style="border:0;background:none;padding:0;font-weight:600;text-align:left">${open?'▾':'▸'} №${r.number||''} · ${esc(r.store)} · ${units} шт.</button>
        <span class="meta">${new Date(r.created_at).toLocaleDateString('ru-RU')}${r.by?' · отправил(а) '+esc(r.by):''}${r.note?' · '+esc(r.note):''}</span></div>
      ${open?`<div class="scroll" style="margin-top:6px"><table><thead><tr><th></th><th>Товар</th><th>Отправлено</th><th>Пришло</th></tr></thead><tbody>${(r.items||[]).map(i=>`<tr><td>${thumb(i)}</td><td>${esc(i.name)}<br><span class="meta num">${esc(i.barcode||'')}${+i.price>0?' · '+fmt(i.price):' · <span style="color:var(--bad)">нет цены</span>'}</span></td><td class="num">${i.qty}</td>
        <td>${can(r)?`<input type="number" min="0" inputmode="numeric" data-rcc="${r.id}:${i.product_id}" value="${C[i.product_id]??''}" placeholder="${i.qty}" style="width:70px;${C[i.product_id]!=null&&+C[i.product_id]!==i.qty?'border-color:var(--bad)':''}">`:'<span class="meta">—</span>'}</td></tr>`).join('')}</tbody></table></div>
        ${can(r)?`<div class="row" style="justify-content:flex-start;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn small" data-rcall="${r.id}">Всё сходится</button><button class="btn small primary" data-rcok="${r.id}">✅ Подтвердить приёмку</button></div>`:'<span class="meta">Подтверждает менеджер этого магазина.</span>'}`:''}</div>`; }).join('')}</div>`;
}
document.addEventListener('click', async e => { if(S.view!=='wh') return; const t = e.target.closest('button'); if(!t) return; const d = t.dataset; S.trc = S.trc || {};
  if(d.rcopen){ S.trOpen = S.trOpen===d.rcopen ? null : d.rcopen; render(); }
  else if(d.rcall){ const r = (S.trIn||[]).find(x=>x.id===d.rcall); if(!r) return; S.trc[r.id] = {}; r.items.forEach(i=>S.trc[r.id][i.product_id]=i.qty); render(); }
  else if(d.rcok){ const r = (S.trIn||[]).find(x=>x.id===d.rcok); if(!r) return; const C = S.trc[r.id] || {};
    const miss = r.items.filter(i=>C[i.product_id]==null||C[i.product_id]==='').length; if(miss) return toast(`Впишите, сколько пришло, по всем товарам (осталось ${miss}) или нажмите «Всё сходится»`);
    t.disabled = true; const { data, error } = await sb.rpc('receipt_confirm', { p_id:r.id, p_items:r.items.map(i=>({ product_id:i.product_id, counted:+C[i.product_id] })) });
    if(error){ t.disabled = false; return toast(errText(error)); }
    const diff = (data&&data.diff)||[]; toast(diff.length ? `Принято с расхождениями: ${diff.length} поз. — владелец увидит в приёмке` : 'Приёмка подтверждена, товар на остатках');
    delete S.trc[r.id]; S.trOpen = null; await loadWhSide(); render(); }
});
document.addEventListener('change', e => { const t = e.target; if(S.view!=='wh' || !t.dataset || !t.dataset.rcc) return; const [rid, pid] = t.dataset.rcc.split(':'); S.trc = S.trc || {}; S.trc[rid] = S.trc[rid] || {}; S.trc[rid][pid] = t.value===''?null:+t.value; render(); });

/* ---------- «Требует внимания»: всё, что ждёт действия, на одном экране ---------- */
async function loadAttn(){ const { data, error } = await sb.rpc('attention'); if(error) toast(errText(error)); S.attn = data || {};
  if(S.me.role==='owner'){ const [b, d] = await Promise.all([ sb.rpc('backup_status'), sb.rpc('my_day', { p_store:null }) ]); S.attn.backups = b.data || []; S.attn.team = d.data || null; } }
function renderAttn(){ $('#main').innerHTML = attnHtml(false); }
/* embed: блок внизу «Моего дня» — без пунктов, которые уже есть в списке дел этой роли или в «Пульсе» владельца */
function attnHtml(embed, role){
  const A = S.attn; if(!A) return embed ? '<h3 style="margin:18px 0 6px">Требует внимания</h3><div class="meta">Проверяем…</div>' : '<h2>Требует внимания</h2><div class="empty">Проверяем…</div>';
  const today = new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Almaty'}), dayOf = t => t ? new Date(t).toLocaleDateString('sv-SE',{timeZone:'Asia/Almaty'}) : null;
  const ago = t => { if(!t) return 'ни разу'; const d = Math.round((new Date(today) - new Date(dayOf(t)))/864e5); return d<=0 ? 'сегодня '+new Date(t).toLocaleTimeString('ru-RU',{timeZone:'Asia/Almaty',hour:'2-digit',minute:'2-digit'}) : d===1 ? 'вчера' : d+' дн. назад'; };
  const items = [];
  // владельцу не показываем то, что уже есть в списках дел менеджера и закупа (team) — только просрочки и своё
  const own = S.me.role==='owner';
  // в «Пульсе» владельца уже есть: просроченные приёмки и перемещения, свежесть загрузок Wipon
  const inPulse = (lvl, view, btn) => view==='day' || (view==='wh' && (btn==='К перемещениям' || (btn==='К приёмкам' && lvl==='bad' && own)));
  const add = (lvl, title, text, view, btn, team) => { if(own && team) return; if(embed && team && team===role) return;
    if(embed && role==='own' && inPulse(lvl, view, btn)) return;
    items.push({ lvl, title, text, view, btn }); };
  const hp = (A.hours||[]).reduce((a,h)=>a+h.pending,0), ho = (A.hours||[]).reduce((a,h)=>a+h.open_old,0);
  if(hp || ho) add('warn', `Часы консультантов: ждут подтверждения ${hp}${ho?`, не отмечен уход ${ho}`:''}`, (A.hours||[]).map(h=>esc(storeName(h.store_id))+': '+(h.pending?h.pending+' ждут':'')+(h.open_old?' · без ухода '+h.open_old:'')).join(' · '), 'pay', 'Открыть табель', 'mgr');
  if(A.transit) add(A.transit_old?'bad':'warn', `Товар едет в магазин, не принят: ${A.transit}${A.transit_old?` (из них ${A.transit_old} дольше 4 дней)`:''}`, 'Пока приёмку не подтвердили после пересчёта, товар не на остатках и его нельзя продать.', 'wh', 'К приёмкам', 'mgr');
  if(own && A.transit_old) add('bad', `Просрочено у менеджера: товар в пути не принят дольше 4 дней — ${A.transit_old}`, 'Менеджер видит это в своём списке дел, но не закрыл.', 'wh', 'К приёмкам');
  if(A.transfers_old) add('bad', `${own?'Просрочено у менеджера: перемещения':'Перемещения'} в пути дольше 3 дней: ${A.transfers_old}`, 'Отправлены, но не приняты в магазине-получателе.', 'wh', 'К перемещениям');
  if(A.writeoffs) add('warn', `Списания ждут ${own?'вашего ':''}решения: ${A.writeoffs}`, '', 'wh', 'К списаниям');
  if(A.requests) add('warn', `Запросы на оприходование: ${A.requests}`, 'Продавцы просят поставить товар на остаток.', 'wh', 'К запросам', 'mgr');
  if(A.noprice) add('bad', `Товары в наличии без розничной цены: ${A.noprice}`, 'Касса не продаст товар с ценой 0. Найдите их в «Номенклатуре» и поставьте цену: '+(A.noprice_names||[]).map(esc).join(', '), 'nom', 'Номенклатура', 'buy');
  const W = (A.wipon||[]).filter(w => dayOf(w.sales)!==today);
  if(W.length) add('warn', `Продажи из Wipon сегодня не загружены: ${W.length} маг.`, W.map(w=>esc(storeName(w.store_id))+' — '+ago(w.sales)).join(' · ')+'. Откройте кабинет Wipon и нажмите закладку «Silver ← Wipon».', 'day', 'Мой день');
  if(S.consOn && A.cons_nophone) add('warn', `Консультанты без телефона: ${A.cons_nophone}`, 'Без телефона консультант не сможет пользоваться ботом смен и зарплаты.', 'cons', 'Вписать телефоны', 'mgr');
  if(S.consOn && A.cons_notg) add('', `Телефон есть, но бот не подключён: ${A.cons_notg}`, 'Попросите открыть бота и нажать «Поделиться номером».', 'cons', 'Список', 'mgr');
  if(A.nophoto) add('', `Товары в наличии без фото: ${A.nophoto.toLocaleString('ru-RU')}`, 'Без фото товар не выложить на сайт и в Instagram. Начните с ходовых — «Путь товара» покажет их первыми.', 'flow', 'Путь товара', 'mgr');
  for(const x of (A.site||[])){ const nm = x.site==='moon'?'MOON':'Sunshine', days = x.loaded ? Math.floor((Date.now()-new Date(x.loaded))/864e5) : null;
    if(x.review) add('warn', `Сайт ${nm}: связи ждут проверки — ${x.review}`, 'Silver нашёл похожий товар в базе, но не уверен. Подтвердите или исправьте связь.', 'site', 'Проверить', 'buy');
    if(x.siteonly) add('', `Сайт ${nm}: карточки без привязки к базе — ${x.siteonly}`, 'На сайте есть, в базе не найден. Привяжите к товару или отметьте общий штрихкод.', 'site', 'Связать', 'buy');
    if(x.baseonly) add('', `Сайт ${nm}: товары в наличии, которых нет на сайте — ${x.baseonly.toLocaleString('ru-RU')}`, 'Есть в магазинах, но не выставлены на сайте.', 'site', 'Открыть', 'buy');
    if(days!=null && days>=2) add('warn', `Данные сайта ${nm} устарели: обновлялись ${days} дн. назад`, 'Каталог сайта загружен '+new Date(x.loaded).toLocaleString('ru-RU',{timeZone:'Asia/Almaty',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+'. Пока каталог сайта подгружается в Silver вручную, автообновление — следующий шаг.', 'site', 'Сайт', 'buy'); }
  const col = { bad:'var(--bad)', warn:'var(--warn,#d90)', '':'var(--line)' };
  const list = items.length ? `<div class="stack" style="gap:8px">${items.sort((a,b)=>({bad:0,warn:1,'':2}[a.lvl]-{bad:0,warn:1,'':2}[b.lvl])).map(i=>`<div class="card row" style="flex-wrap:wrap;gap:10px;border-left:4px solid ${col[i.lvl]}"><div style="flex:1;min-width:220px"><b>${i.title}</b>${i.text?`<br><span class="meta">${i.text}</span>`:''}</div><button class="btn small" data-attngo="${i.view}">${i.btn} →</button></div>`).join('')}</div>` : '';
  if(embed) return `<div class="row" style="flex-wrap:wrap;margin:18px 0 6px"><h3 style="margin:0">Требует внимания</h3><span class="meta" style="flex:1">— то, чего нет в списке дел выше</span><button class="btn small" id="attn-ref">Обновить</button></div>
    ${list || '<div class="card meta">✅ Сверх списка дел ничего не ждёт</div>'}
    <details style="margin-top:10px"><summary class="meta" style="cursor:pointer">Сайты${S.me.role==='owner'?', резервные копии':''} и загрузки из Wipon</summary>${attnTables(A, ago, today, dayOf)}</details>`;
  return `<div class="row" style="flex-wrap:wrap"><h2 style="margin:0">Требует внимания</h2><button class="btn small" id="attn-ref">Обновить</button></div>
  <p class="meta" style="margin:4px 0 12px">${own?'Только то, что ждёт именно вас: просрочки команды и вопросы, которых нет ни в чьём списке дел.':'Всё, что ждёт действия, по вашим магазинам.'} Когда пункт закрыт — он исчезает отсюда.</p>
  ${own&&A.team?teamLine(A.team).replace(/data-dayrole=/g,'data-attnteam='):''}
  ${list || '<div class="card" style="text-align:center;padding:24px">✅ Всё в порядке — ничего не ждёт</div>'}
  ${attnTables(A, ago, today, dayOf)}`;
}
function attnTables(A, ago, today, dayOf){
  return `${(A.site||[]).length?`<div class="card" style="margin-top:14px"><b>Сайты</b><div class="scroll"><table style="margin-top:6px"><thead><tr><th>Сайт</th><th>Каталог обновлён</th><th>Проверить связи</th><th>Без привязки</th><th>Нет на сайте</th></tr></thead><tbody>
    ${A.site.map(x=>`<tr><td>${x.site==='moon'?'MOON':'Sunshine'}</td><td>${ago(x.loaded)}</td><td class="num">${x.review}</td><td class="num">${x.siteonly}</td><td class="num">${(+x.baseonly).toLocaleString('ru-RU')}</td></tr>`).join('')}</tbody></table></div></div>`:''}
  ${S.me.role==='owner'?`<div class="card" style="margin-top:14px"><b>🛟 Резервные копии базы</b><p class="meta" style="margin:4px 0">Каждую ночь в 03:00 Silver сохраняет копию всех данных и хранит 7 дней. Видите только вы.</p>${gdHtml()}
    ${(A.backups||[]).length?`<div class="scroll"><table style="margin-top:4px"><tbody>${A.backups.map(b=>`<tr><td>${b.day.split('-').reverse().join('.')}</td><td>${b.ok===b.parts?`<span class="chip ok">✓ полная</span>`:`<span class="chip warn">${b.ok} из ${b.parts} частей</span>`}</td><td class="meta">${(+b.rows||0).toLocaleString('ru-RU')} строк${b.at?' · '+new Date(b.at).toLocaleTimeString('ru-RU',{timeZone:'Asia/Almaty',hour:'2-digit',minute:'2-digit'}):''}</td><td><button class="btn small" data-bkday="${b.day}">⬇ Скачать</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="meta">Первая копия появится сегодня ночью.</div>'}</div>`:''}
  <div class="card" style="margin-top:14px"><b>Загрузки из Wipon</b><div class="scroll"><table style="margin-top:6px"><thead><tr><th>Магазин</th><th>Продажи</th><th>Остатки</th></tr></thead><tbody>
    ${(A.wipon||[]).map(w=>`<tr><td>${esc(storeName(w.store_id))}</td><td style="color:${dayOf(w.sales)===today?'var(--ok)':'inherit'}">${ago(w.sales)}</td><td>${ago(w.stock)}</td></tr>`).join('')}</tbody></table></div></div>`;
}
document.addEventListener('click', async e => { if(S.view!=='day') return; const t = e.target.closest('button[data-attnteam]'); if(!t) return;
  DAY.role = t.dataset.attnteam; S.view = 'day'; (S.lastView ||= {})[groupOf('day')[0]] = 'day'; render(); scrollTo(0,0); await loadView(); });
document.addEventListener('click', async e => { if(S.view!=='day') return; const t = e.target.closest('button'); if(!t) return;
  if(t.id==='attn-ref'){ S.attn = null; render(); await loadAttn(); render(); }
  else if(t.dataset.bkday){ const day = t.dataset.bkday; const { data:files } = await sb.storage.from('backups').list(day, { limit:500 }); const paths = (files||[]).filter(f=>/\.\d{3}\.ndjson\.gz$/.test(f.name)).map(f=>day+'/'+f.name);
    const { data:urls, error } = await sb.storage.from('backups').createSignedUrls(paths, 3600); if(error) return toast(errText(error));
    modal(`<div class="row"><h3 style="margin:0">Копия за ${day.split('-').reverse().join('.')}</h3><button class="btn small" data-close>✕</button></div>
      <p><button class="btn primary" data-bktar="${day}">⬇ Скачать всё одним файлом (.tar)</button></p>
      <p class="meta">Или по отдельности: каждая таблица — отдельный файл (сжатый JSON). Ссылки действуют 1 час.</p><div class="stack" style="gap:4px;max-height:60vh;overflow:auto">${(urls||[]).map(u=>`<a href="${esc(u.signedUrl)}" target="_blank" rel="noopener">${esc(u.path.split('/')[1])}</a>`).join('')}</div>`); }
  else if(t.dataset.attngo){ const v = t.dataset.attngo; if(v==='day'){ scrollTo(0,0); return; } if(!(S.tabs||[]).some(x=>x[0]===v)) return toast('У вас нет доступа к этой вкладке'); S.view = v; (S.lastView ||= {})[groupOf(v)[0]] = v; render(); scrollTo(0,0); await loadView(); }
});

/* ---------- резервная копия одним файлом: все части за день → .tar (без сторонних библиотек) ---------- */
const BKI = { info:null, busy:'' };
async function bkInfo(){ const { data } = await sb.rpc('backup_info'); BKI.info = data || null; if(S.view==='day') render(); }
function bkTarHeader(name, size){
  const h = new Uint8Array(512), enc = new TextEncoder(), put = (s, off, len) => { const b = enc.encode(s); h.set(b.slice(0, len), off); };
  const oct = (n, len) => n.toString(8).padStart(len - 1, '0') + '\0';
  put(name, 0, 100); put(oct(0o644, 8), 100, 8); put(oct(0, 8), 108, 8); put(oct(0, 8), 116, 8); put(oct(size, 12), 124, 12);
  put(oct(Math.floor(Date.now()/1000), 12), 136, 12); put('        ', 148, 8); put('0', 156, 1); put('ustar\0', 257, 6); put('00', 263, 2);
  let sum = 0; for(const b of h) sum += b; put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8); return h;
}
async function bkTar(day){
  if(BKI.busy) return; BKI.busy = day; render(); toast('Собираем копию — это займёт до минуты');
  try{
    const { data:files, error:le } = await sb.storage.from('backups').list(day, { limit:1000 }); if(le) throw le;
    const paths = (files||[]).filter(f => /\.ndjson\.gz$/.test(f.name)).map(f => day + '/' + f.name);
    if(!paths.length) throw new Error('В копии за этот день нет файлов');
    const { data:urls, error } = await sb.storage.from('backups').createSignedUrls(paths, 3600); if(error) throw error;
    const parts = []; let total = 0;
    for(const u of urls){ const r = await fetch(u.signedUrl); if(!r.ok) throw new Error('Не скачался файл ' + u.path); const b = new Uint8Array(await r.arrayBuffer());
      const pad = (512 - b.length % 512) % 512; parts.push(bkTarHeader('silver-' + u.path, b.length), b, new Uint8Array(pad)); total += b.length; }
    parts.push(new Uint8Array(1024));
    const blob = new Blob(parts, { type:'application/x-tar' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `silver-backup-${day}.tar`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
    await sb.rpc('backup_mark_downloaded'); BKI.info = { ...(BKI.info||{}), downloaded_at: new Date().toISOString() };
    toast(`Скачано: ${paths.length} файлов, ${(total/1e6).toFixed(1)} МБ. Сохраните файл на свой компьютер или Google Drive.`);
  }catch(err){ toast(errText(err)); }
  BKI.busy = ''; render();
}
/* ---------- копия на Google Диск владельца: скрипт Google Apps Script в её аккаунте сам забирает архив каждый день ---------- */
const gdFresh = I => !!(I && I.gdrive_at && Date.now() - new Date(I.gdrive_at) < 36 * 3600e3);
function gdHtml(){
  const I = BKI.info || {}, b = I.bundle, at = I.gdrive_at ? new Date(I.gdrive_at).toLocaleString('ru-RU',{timeZone:'Asia/Almaty',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : '';
  return `<div class="card" style="margin:8px 0;padding:8px 12px;border-left:4px solid ${gdFresh(I)?'var(--ok)':'var(--warn,#e2a400)'}"><b>☁️ Копия на Google Диск каждый день</b><br>
    <span class="meta">${I.gdrive_at ? `Последняя копия на Диске: ${esc(at)}${I.gdrive_name?' · '+esc(I.gdrive_name):''}${gdFresh(I)?'':' — давно не обновлялась, проверьте скрипт'}` : 'Ещё не настроено.'}${b&&b.bytes?` Размер архива: ${(b.bytes/1e6).toFixed(1)} МБ, на Диске хранится 10 последних (≈ ${(b.bytes*10/1e6).toFixed(0)} МБ).`:''}</span>
    <div class="row" style="justify-content:flex-start;gap:6px;margin-top:6px"><button class="btn small" data-gdscript="1">${I.gdrive_at?'Показать скрипт':'Настроить — показать скрипт'}</button></div></div>`;
}
function gdScript(key){
  return `// Silver → Google Диск: каждый день сохраняет свежую резервную копию базы Silver
// в папку «Silver — резервные копии» и хранит 10 последних (старые уходят в корзину Диска).
// Ключ ниже даёт право только скачать архив копии — не храните скрипт в общих папках.
const SILVER_URL = 'https://ottuadjdksxipfjytlyv.supabase.co/functions/v1/backup_pull';
const SILVER_KEY = '${key}';
const FOLDER = 'Silver — резервные копии';
const KEEP = 10;

// Главная функция: её запускает расписание раз в день.
function silverBackup() {
  // 1. Спрашиваем у Silver ссылку на свежий архив
  const r = UrlFetchApp.fetch(SILVER_URL, { method: 'get', headers: { 'x-backup-key': SILVER_KEY }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Silver не отдал копию: ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
  const info = JSON.parse(r.getContentText());
  // 2. Папка на Диске (создаём, если её ещё нет)
  const it = DriveApp.getFoldersByName(FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER);
  // 3. Архив может быть из нескольких частей (по 45 МБ): silver-ДАТА.tar, silver-ДАТА.p2.tar …
  //    Части, которые за этот день уже лежат, второй раз не качаем
  const parts = info.parts && info.parts.length ? info.parts : [info];
  parts.forEach(p => {
    if (folder.getFilesByName(p.name).hasNext()) return;
    const f = UrlFetchApp.fetch(p.url, { muteHttpExceptions: true });
    if (f.getResponseCode() !== 200) throw new Error('Не скачалась часть архива ' + p.name + ': ' + f.getResponseCode());
    folder.createFile(f.getBlob().setName(p.name));
  });
  // 4. Оставляем копии 10 последних дней, остальные — в корзину Диска (30 дней можно восстановить)
  const files = [];
  const fi = folder.getFiles();
  while (fi.hasNext()) { const x = fi.next(); if (/^silver-\\d{4}-\\d{2}-\\d{2}(\\.p\\d+)?\\.tar$/.test(x.getName())) files.push(x); }
  const days = [...new Set(files.map(x => x.getName().slice(7, 17)))].sort().reverse();
  const keepDays = new Set(days.slice(0, KEEP));
  files.forEach(x => { if (!keepDays.has(x.getName().slice(7, 17))) x.setTrashed(true); });
  // 5. Сообщаем Silver, что копия сохранена (чтобы в «Моём дне» было видно)
  UrlFetchApp.fetch(SILVER_URL, { method: 'post', contentType: 'application/json', headers: { 'x-backup-key': SILVER_KEY },
    payload: JSON.stringify({ action: 'done', name: info.name + (parts.length > 1 ? ' (' + parts.length + ' части)' : ''), kept: keepDays.size }), muteHttpExceptions: true });
}

// Запустите ОДИН раз: ставит ежедневный запуск около 04:00 по Алматы и сразу делает первую копию.
function install() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'silverBackup') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('silverBackup').timeBased().everyDays(1).atHour(4).inTimezone('Asia/Almaty').create();
  silverBackup();
}
`;
}
document.addEventListener('click', async e => { const t = e.target.closest && e.target.closest('button[data-gdscript],button[data-gdcopy]'); if(!t) return;
  if(t.dataset.gdcopy){ const ta = $('#gd-code'); try{ await navigator.clipboard.writeText(ta.value); toast('Скрипт скопирован'); }catch(_){ ta.select(); toast('Выделено — нажмите Ctrl+C / ⌘C'); } return; }
  t.disabled = true; const { data:key, error } = await sb.rpc('backup_gdrive_script'); t.disabled = false; if(error || !key) return toast(error ? errText(error) : 'Нет доступа');
  modal(`<div class="row"><h3 style="margin:0">Копия на Google Диск</h3><button class="btn small" data-close>✕</button></div>
    <ol class="meta" style="margin:8px 0;padding-left:18px;line-height:1.6">
      <li>Откройте <b>script.google.com</b> под своим Google-аккаунтом → <b>Новый проект</b>.</li>
      <li>Сотрите всё в редакторе и вставьте скрипт ниже (кнопка «Скопировать»).</li>
      <li>Нажмите <b>Сохранить</b> (значок дискеты), назовите проект, например «Silver копии».</li>
      <li>Сверху выберите функцию <b>install</b> и нажмите <b>Выполнить</b>.</li>
      <li>Google попросит разрешения — выберите свой аккаунт и разрешите доступ к Диску (если пишет «приложение не проверено» — «Дополнительно» → «Перейти»). Готово: папка «Silver — резервные копии» появится на Диске, дальше копия сохраняется каждый день около 04:00.</li></ol>
    <textarea id="gd-code" readonly rows="14" style="width:100%;font-family:ui-monospace,monospace;font-size:12px">${esc(gdScript(key))}</textarea>
    <div class="row" style="justify-content:flex-start;gap:6px;margin-top:8px"><button class="btn primary" data-gdcopy="1">Скопировать</button><span class="meta">В скрипте ключ доступа к копиям — не пересылайте его никому.</span></div>`); });
function bkRemind(){
  const I = BKI.info; if(!I || !I.last_day) return '';
  if(gdFresh(I)) return '';  // копия на Google Диске свежая — это и есть копия «на стороне»
  const days = I.downloaded_at ? Math.floor((Date.now() - new Date(I.downloaded_at)) / 864e5) : null;
  if(days !== null && days < 7) return '';
  return `<div class="card row" style="flex-wrap:wrap;gap:8px;margin-top:12px;border-left:4px solid var(--warn,#e2a400)"><span style="flex:1;min-width:220px">🛟 <b>Скачайте резервную копию себе</b><br><span class="meta">Копии хранятся там же, где сама база. Раз в неделю сохраняйте свежую копию на компьютер или Google Drive — ${days===null?'ещё ни разу не скачивали':'последний раз '+days+' дн. назад'}.</span></span>
    <button class="btn small" data-gdscript="1">☁️ Копировать на Google Диск каждый день</button><button class="btn small primary" data-bktar="${I.last_day}">${BKI.busy?'Собираем…':'⬇ Скачать копию за '+String(I.last_day).split('-').reverse().join('.')}</button></div>`;
}
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('[data-bktar]'); if(!t) return; e.preventDefault(); bkTar(t.dataset.bktar); });

/* ---------- фотосессия: товары в наличии без фото, самые продаваемые первыми ---------- */
const PH = { store:null, q:'', data:null, i:0, busy:false, done:0 };
async function loadPhoto(){ if(PH.store===null) PH.store = S.store || ''; const { data, error } = await sb.rpc('photo_queue', { p_store: PH.store ? +PH.store : null, p_q: PH.q || null, p_limit: 60 }); if(error) toast(errText(error)); PH.data = data || { total:0, rows:[] }; PH.i = 0; }
function renderPhoto(){
  const D = PH.data, R = (D&&D.rows)||[], p = R[PH.i];
  $('#main').innerHTML = `${tabChild('photo')?'<button class="btn small" data-goview="nom" style="margin-bottom:8px">← Номенклатура</button>':''}<div class="row" style="flex-wrap:wrap;gap:8px"><h2 style="margin:0">📷 Фотосессия</h2>${D?`<span class="meta">без фото в наличии: <b>${D.total.toLocaleString('ru-RU')}</b>${PH.done?` · снято сегодня: <b>${PH.done}</b>`:''}</span>`:''}</div>
  <p class="meta" style="margin:4px 0 10px">Сначала идут товары, которые чаще продаются. Снимайте на светлом фоне, украшение крупно. Можно отсканировать штрихкод — откроется именно этот товар.</p>
  <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;margin-bottom:10px">
    <select id="ph-store"><option value="">Все магазины</option>${S.stores.map(x=>`<option value="${x.id}" ${String(PH.store)===String(x.id)?'selected':''}>${esc(stShort(x))}</option>`).join('')}</select>
    <input id="ph-q" placeholder="Скан штрихкода или название" value="${esc(PH.q)}" style="flex:1;min-width:200px" autocomplete="off"><button class="btn" id="ph-find">Найти</button>${PH.q?'<button class="btn small" id="ph-clear">Сбросить</button>':''}</div>
  ${!D?'<div class="empty">Загружаем…</div>':!p?`<div class="card" style="text-align:center;padding:24px">${PH.q?'Такого товара без фото нет — возможно, фото уже есть':'✅ Здесь все товары с фото'}</div>`:`
  <div class="card stack" style="gap:10px;max-width:560px">
    <div class="meta">${PH.i+1} из ${R.length}${D.total>R.length?' (показаны первые '+R.length+')':''}</div>
    <div style="font-size:20px;font-weight:600;line-height:1.25">${esc(p.name)}</div>${p.for_site?'<div><span class="chip warn">📷 для сайта MOON — есть только фото поставщика, нужно своё</span></div>':''}
    <div class="row" style="justify-content:flex-start;gap:14px;flex-wrap:wrap"><span class="num" style="font-size:18px">${esc(p.barcode||'')}</span><span><b>${+p.price>0?fmt(p.price):'нет цены'}</b></span><span class="meta">в наличии ${p.stock} · продано за 30 дн. ${p.sold30}</span></div>
    <label class="btn primary" style="cursor:pointer;text-align:center;padding:16px;font-size:17px">${PH.busy?'Загружаем…':'📷 Снять фото'}<input type="file" id="ph-file" accept="image/*" capture="environment" hidden ${PH.busy?'disabled':''}></label>
    <div class="row" style="gap:8px"><button class="btn" id="ph-prev" ${PH.i?'':'disabled'}>← Назад</button><button class="btn" id="ph-skip">Пропустить →</button></div>
    <button class="btn small" id="ph-grp" title="Под этим штрихкодом много разных изделий (например «Брелок Сделай сам») — одно фото не подойдёт. Товар уйдёт из фотосессии и не будет выводиться на сайт.">🧩 Сборный товар — фото не нужно</button>
  </div>
  ${R.length>1?`<details style="margin-top:12px"><summary class="meta" style="cursor:pointer">Вся очередь (${R.length})</summary><div class="scroll"><table>${R.map((x,n)=>`<tr style="${n===PH.i?'background:var(--soft)':''}"><td><button class="btn small" data-phgo="${n}" style="border:0;background:none;padding:0;text-align:left">${esc(x.name)}</button></td><td class="num meta">${esc(x.barcode||'')}</td><td class="num">${x.sold30}</td></tr>`).join('')}</table></div></details>`:''}`}`;
}
async function photoUpload(file){
  const p = ((PH.data||{}).rows||[])[PH.i]; if(!file || !p) return;
  PH.busy = true; render();
  try{
    const img = await createImageBitmap(file); const k = Math.min(1, 1200/Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width*k); c.height = Math.round(img.height*k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    const path = `${p.id}/${Date.now()}.jpg`;
    const { error } = await sb.storage.from('product-photos').upload(path, blob, { contentType:'image/jpeg', upsert:true }); if(error) throw error;
    const url = sb.storage.from('product-photos').getPublicUrl(path).data.publicUrl;
    const r = await sb.rpc('product_photo_set', { p_id:p.id, p_url:url }); if(r.error) throw r.error;
    const cp = S.catalog && S.catalog.find(x=>x.id===p.id); if(cp) cp.photo_url = url;
    PH.data.rows.splice(PH.i, 1); PH.data.total--; PH.done++; if(PH.i >= PH.data.rows.length) PH.i = Math.max(0, PH.data.rows.length-1);
    toast('✅ Фото сохранено — следующий товар');
    if(!PH.data.rows.length && !PH.q){ PH.busy = false; await loadPhoto(); }
  }catch(err){ toast('Фото не сохранилось: '+errText(err)); }
  PH.busy = false; render();
}
document.addEventListener('click', async e => { if(S.view!=='photo') return; const t = e.target.closest('button'); if(!t) return; const R = (PH.data&&PH.data.rows)||[];
  if(t.id==='ph-skip'){ PH.i = Math.min(R.length-1, PH.i+1); render(); }
  else if(t.id==='ph-grp'){ const p = R[PH.i]; if(!p) return; t.disabled = true; const { error } = await sb.rpc('product_mark_group', { p_id:p.id, p_on:true }); if(error){ t.disabled = false; return toast(errText(error)); }
    R.splice(PH.i, 1); if(PH.data.total) PH.data.total--; if(PH.i >= R.length) PH.i = Math.max(0, R.length-1); toast(`«${p.name}» отмечен как сборный товар (общий штрихкод) — фото больше не попросит`); render(); }
  else if(t.id==='ph-prev'){ PH.i = Math.max(0, PH.i-1); render(); }
  else if(t.id==='ph-find'){ PH.q = $('#ph-q').value.trim(); PH.data = null; render(); await loadPhoto(); render(); }
  else if(t.id==='ph-clear'){ PH.q = ''; PH.data = null; render(); await loadPhoto(); render(); }
  else if(t.dataset.phgo){ PH.i = +t.dataset.phgo; render(); scrollTo(0,0); }
});
document.addEventListener('change', async e => { if(S.view!=='photo') return; const t = e.target;
  if(t.id==='ph-file'){ const f = t.files[0]; t.value = ''; photoUpload(f); }
  else if(t.id==='ph-store'){ PH.store = t.value; PH.data = null; render(); await loadPhoto(); render(); }
});
document.addEventListener('keydown', async e => { if(S.view!=='photo' || e.target.id!=='ph-q' || e.key!=='Enter') return; e.preventDefault(); PH.q = e.target.value.trim(); PH.data = null; render(); await loadPhoto(); render(); });

/* ---------- логин и пароль для сотрудника (задаёт владелец) ---------- */
document.addEventListener('click', async e => { const t = e.target.closest('button'); if(!t) return;
  if(t.dataset.epass){ const em = (S.emps||[]).find(x=>x.id===t.dataset.epass); if(!em) return;
    const sug = (em.full_name||'').toLowerCase().replace(/[^a-zа-яё0-9]+/gi,'').replace(/[а-яё]/g, c => ({а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'c',ч:'ch',ш:'sh',щ:'sh',ы:'y',э:'e',ю:'yu',я:'ya'})[c]||'').slice(0,20);
    modal(`<div class="row"><h3 style="margin:0">🔑 Вход для «${esc(em.full_name)}»</h3><button class="btn small" data-close>✕</button></div>
      <div class="stack" style="gap:8px;margin-top:10px"><span class="meta">Сотрудник сможет входить без Telegram: на экране входа ввести логин и пароль. Регистрация не нужна. Если пароль уже был — он заменится.</span>
      <label class="stack" style="gap:2px"><span class="label">Логин (латиницей)</span><input id="ep-login" value="${esc(sug)}" autocapitalize="off" spellcheck="false"></label>
      <label class="stack" style="gap:2px"><span class="label">Пароль (от 6 символов)</span><input id="ep-pass" type="text" autocomplete="off"></label>
      <div class="row"><span></span><button class="btn primary" id="ep-save" data-id="${em.id}">Сохранить</button></div></div>`); }
  else if(t.id==='ep-save'){ t.disabled = true; const { data, error } = await sb.functions.invoke('staff', { body:{ employee_id:t.dataset.id, login:$('#ep-login').value, password:$('#ep-pass').value } });
    let msg = error ? error.message : null; if(error){ try{ const j = await error.context.json(); msg = j.error || msg; }catch(_){} }
    t.disabled = false; if(msg) return toast(msg); closeModal(); toast(`Готово: логин «${data.login}» — передайте сотруднику логин и пароль`); await loadEmps(); render(); }
});

document.addEventListener('click', e => { if(S.view!=='po') return; const t = e.target.closest('button[data-poopen]'); if(!t) return; PO.openO = PO.openO || {}; PO.openO[t.dataset.poopen] = !PO.openO[t.dataset.poopen]; render(); });

/* ---------- закуп: группы «что дозаказать» и справочник поставщиков ---------- */
document.addEventListener('click', async e => { if(S.view!=='po' && !(S.view==='analytics' && S.anMode==='sup')) return; const t = e.target.closest('button'); if(!t) return; const d = t.dataset;
  if('poscat' in d){ PO.scat = d.poscat; render(); }
  else if('poscity' in d){ PO.scity = d.poscity; render(); }
  else if('posbrand' in d || d.posper || d.posdays){ if('posbrand' in d) PO.sbrand = d.posbrand; if(d.posper){ if(d.posper==='ly') PO.smode = 'ly'; else { PO.smode = 'recent'; PO.sper = +d.posper; } } if(d.posdays) PO.sdays = +d.posdays; PO.sug = null; PO.scat = ''; render(); await loadPo(); render(); }
  else if(t.id==='po-supmore'){ PO.supLim = (PO.supLim||100) + 100; render(); }
  else if(d.supoq){ const s = (PO.sups||[]).find(x=>x.name===d.supoq); if(S.view!=='po'){ S.view = 'po'; (S.lastView ||= {})[groupOf('po')[0]] = 'po'; } PO.mode = 'orders'; PO.filter = 'all'; PO.oq = s ? (s.name) : ''; PO.list = null; render(); await loadPo(); render(); }
  else if(d.supedit){ const s = (PO.sups||[]).find(x=>x.name===d.supedit); if(!s) return;
    modal(`<div class="row"><h3 style="margin:0">Поставщик</h3><button class="btn small" data-close>✕</button></div>
      <div class="stack" style="gap:8px;margin-top:10px"><span class="meta">${esc(noZh(s.ru)||'')}${s.login?' · '+esc(s.login):''}</span>
      <label class="stack" style="gap:2px"><span class="label">Как называем у себя</span><input id="sp-alias" value="${esc(s.alias||noZh(s.ru)||'')}" placeholder="например, «Мейди — серьги смола»"></label>
      <label class="stack" style="gap:2px"><span class="label">Ссылка на магазин</span><input id="sp-shop" value="${esc(s.shop_url||s.url||'')}" placeholder="https://…"></label>
      <label class="stack" style="gap:2px"><span class="label">Контакт (WeChat, телефон, менеджер)</span><input id="sp-contact" value="${esc(s.contact||'')}"></label>
      <label class="stack" style="gap:2px"><span class="label">Заметки</span><textarea id="sp-notes" rows="3">${esc(s.notes||'')}</textarea></label>
      <div class="row"><span></span><button class="btn primary" id="sp-save" data-name="${esc(s.name)}">Сохранить</button></div></div>`); }
  else if(t.id==='sp-save'){ const { error } = await sb.rpc('supplier_save', { p:{ name:t.dataset.name, alias:$('#sp-alias').value, shop_url:$('#sp-shop').value, contact:$('#sp-contact').value, notes:$('#sp-notes').value } });
    if(error) return toast(errText(error)); closeModal(); toast('Сохранено'); const r = await sb.rpc('suppliers_list'); PO.sups = r.data||PO.sups; render(); }
});
document.addEventListener('toggle', e => { const t = e.target; if(S.view!=='po' || !t.dataset || !t.dataset.posgrp) return; PO.sopen = PO.sopen || {}; PO.sopen[t.dataset.posgrp] = t.open; }, true);
document.addEventListener('input', e => { if(S.view!=='po' && !(S.view==='analytics' && S.anMode==='sup')) return; const t = e.target; if(t.id!=='po-sq' && t.id!=='po-supq') return;
  if(t.id==='po-sq') PO.sq = t.value; else PO.supq = t.value; clearTimeout(PO.qt); PO.qt = setTimeout(()=>{ render(); const i = $('#'+t.id); if(i){ i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 300); });
async function importSuppliers(raw){ try{ const p = JSON.parse(decodeURIComponent(raw)); const { data, error } = await sb.rpc('suppliers_import', { p }); if(error) throw error; toast('Магазины поставщиков добавлены: '+data); }catch(e){ toast('Поставщики не загрузились: '+errText(e)); } }

function loadScriptOnce(src){ return new Promise((ok,no)=>{ if(document.querySelector(`script[src="${src}"]`)) return ok(); const el=document.createElement('script'); el.src=src; el.onload=ok; el.onerror=no; document.head.appendChild(el); }); }
async function sagiImport(file){
  const brand = BK.brand; BK.imp = 'Читаем файл…'; render();
  try{
    await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
    const wb = XLSX.read(await file.arrayBuffer(), { type:'array' });
    const A = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header:1, raw:false });
    const h = (A[0]||[]).map(x=>String(x||'').toLowerCase()), col = re => h.findIndex(x=>re.test(x));
    const iN=col(/имя/), iP=col(/телефон/), iC=col(/транзак/), iT=col(/сумма/), iL=col(/последн/), iB=col(/бонус/);
    if(iP<0) throw new Error('В файле нет колонки «Номер телефона» — это точно выгрузка клиентов из Sagi?');
    const rows = [];
    for(const r of A.slice(1)){ const d = String(r[iP]||'').replace(/\D/g,''); if(d.length<10) continue;
      rows.push([d.slice(-10), String(r[iN]||'').trim(), +String(r[iC]||0).replace(/[^\d.]/g,'')||0, +String(r[iT]||0).replace(/[^\d.]/g,'')||0, String(r[iL]||'').slice(0,16), +String(r[iB]||0).replace(/[^\d.]/g,'')||0]); }
    let tot = { new_customers:0, brand_rows:0, bonus_rows:0 };
    for(let i=0;i<rows.length;i+=4000){
      BK.imp = `Загружаем ${Math.min(i+4000, rows.length)} из ${rows.length}…`; render();
      const { data, error } = await sb.rpc('sagi_import', { p_brand: brand, p_rows: rows.slice(i, i+4000) });
      if(error) throw error; for(const k in tot) tot[k] += +(data[k]||0);
    }
    BK.imp = `Готово: в файле ${rows.length} клиентов. Новых клиентов в базе: ${tot.new_customers}, добавлено в ${brand==='moon'?'MOON':'Sunshine'}: ${tot.brand_rows}, перенесено бонусов: ${tot.bonus_rows}. Повторная загрузка того же файла ничего не задвоит.`;
    BK.stats = null; await loadBonus();
  }catch(e){ BK.imp = 'Ошибка импорта: ' + errText(e); }
  render();
}
function renderBonus(){
  const T = BK.stats || {}, L = BK.list, C = BK.card, ro = isViewer();
  const n = v => Math.round(+v||0).toLocaleString('ru-RU');
  $('#main').innerHTML = `<h2>Бонусные карты</h2>
  <div class="filters"><div class="seg">${[['sunshine','Sunshine'],['moon','MOON']].map(([k,v])=>`<button data-bkbrand="${k}" aria-pressed="${BK.brand===k}">${v}</button>`).join('')}</div>
    <span class="meta" style="align-self:center">Бонусы у брендов раздельные, база клиентов общая.</span>
    ${S.me.role==='owner'?`<label class="btn small" style="margin-left:auto;cursor:pointer">⬆ Импорт клиентов из Sagi (${BK.brand==='moon'?'MOON':'Sunshine'})<input type="file" id="sg-import" accept=".xlsx" hidden></label>`:''}</div>
  ${BK.imp?`<div class="card meta" style="margin-bottom:10px">${esc(BK.imp)}</div>`:''}
  <div class="pays" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))">
    ${[['Клиентов',n(T.clients)],['С бонусами',n(T.with_bonus)],['Бонусов на счетах',n(T.balance)],['Ждут активации',n(T.pending)],['Сгорят за 30 дней',n(T.burn30)],['Начислено за 30 дней',n(T.accrued30)],['Списано за 30 дней',n(T.spent30)],['Новых за 30 дней',n(T.new30)],['Дни рождения в базе',n(T.birthdays)+(T.bday_week?` · ${T.bday_week} на этой неделе`:'')]]
      .map(([k,v])=>`<div class="card"><div class="label">${k}</div><div class="total num" style="font-size:20px">${v}</div></div>`).join('')}
  </div>
  <div class="grid2" style="margin-top:12px"><div>
    <div class="filters"><input id="bk-q" placeholder="Телефон или имя" value="${esc(BK.q)}" style="flex:1;min-width:160px" inputmode="search">
      <select id="bk-filter">${[['bonus','С бонусами'],['all','Все клиенты'],['nobonus','Без бонусов'],['birthday','ДР в ближайшие 7 дней'],['nobday','Без даты рождения']].map(([k,v])=>`<option value="${k}" ${BK.filter===k?'selected':''}>${v}</option>`).join('')}</select>
      <select id="bk-sort">${[['balance','По бонусам'],['purchases','По числу покупок'],['total','По сумме покупок'],['last','По последней покупке'],['name','По имени']].map(([k,v])=>`<option value="${k}" ${BK.sort===k?'selected':''}>${v}</option>`).join('')}</select></div>
    ${!L?'<div class="empty">Загружаем…</div>':L.need_q?'<div class="card" style="padding:14px">🔎 Введите телефон или имя (от 4 символов), чтобы найти клиента</div>':`<p class="meta">Найдено: ${n(L.total)}</p>
    <div class="list">${L.rows.map(c=>`<button class="prod" style="grid-template-columns:minmax(0,1fr) auto;${BK.cur===c.id?'background:var(--soft)':''}" data-bkopen="${c.id}"><span><b>${esc(c.name||'Без имени')}</b><br>
      <span class="meta num">${esc(c.phone)} · покупок ${c.purchases||0} на ${fmt(c.total||0)}${c.last_at?' · последняя '+dshort(c.last_at):''}${c.birthday?' · ДР '+new Date(c.birthday).toLocaleDateString('ru-RU',{day:'numeric',month:'long'}):''}</span>
      ${c.next_burn?`<br><span class="meta">ближайшее сгорание ${dshort(c.next_burn)}</span>`:''}</span><span class="price num">${n(c.balance)} б.</span></button>`).join('') || '<div class="empty">Никого не найдено</div>'}</div>
    ${BK.off||L.rows.length===50?`<div class="row" style="margin-top:8px"><button class="btn" data-bkpage="-1" ${BK.off?'':'disabled'}>Назад</button><span class="meta">${BK.off+1}–${BK.off+L.rows.length}</span><button class="btn" data-bkpage="1" ${L.rows.length===50?'':'disabled'}>Дальше</button></div>`:''}`}
  </div><div>
    ${!BK.cur?'<div class="card empty">Выберите клиента слева</div>':!C?'<div class="card empty">Загружаем…</div>':(()=>{ const k=C.client||{}; return `<div class="card stack">
      <div class="row"><h2 style="margin:0">${esc(k.name||'Без имени')}</h2><span class="chip">${{new:'новый',regular:'постоянный',imported:'из Sagi'}[k.status]||k.status||''}</span></div>
      <div class="meta num">${esc(k.phone)} · покупок ${k.purchases||0} на ${fmt(k.total||0)}${k.last_at?' · последняя '+dshort(k.last_at):''}</div>
      <div class="total num">${n(k.available)} бонусов доступно</div>
      ${ro?'':`<div class="row" style="flex-wrap:wrap;justify-content:flex-start"><input id="bk-name" value="${esc(k.name||'')}" placeholder="Имя" style="flex:1;min-width:140px">
        <label class="meta">День рождения <input id="bk-bd" type="date" value="${esc(k.birthday||'')}"></label><button class="btn small" id="bk-save">Сохранить</button></div>
      <div class="cust stack"><span class="label">Корректировка бонусов</span>
        <div class="row" style="flex-wrap:wrap;justify-content:flex-start"><input id="bk-amt" type="number" placeholder="+500 или −500" style="width:140px" inputmode="numeric">
        <input id="bk-ttl" type="number" value="91" min="1" style="width:80px" title="Срок действия начисления, дней"><span class="meta">дней</span>
        <input id="bk-reason" placeholder="Причина *" style="flex:1;min-width:140px"><button class="btn small primary" id="bk-adj">Провести</button></div>
        <span class="meta">Плюс — начислить (действует указанное число дней), минус — списать.</span></div>`}
      <h2 style="margin:8px 0 0">История бонусов</h2>
      <div class="scroll"><table><thead><tr><th>Дата</th><th>Операция</th><th>Сумма</th><th>Остаток</th><th>Срок</th></tr></thead><tbody>
      ${(C.history||[]).map(h=>`<tr><td class="num">${dshort(h.at)}</td><td>${esc(KIND[h.kind]||h.kind)}${h.reason&&h.reason!==KIND[h.kind]?`<br><span class="meta">${esc(h.reason)}</span>`:''}${h.by?`<br><span class="meta">${esc(h.by)}${h.store?' · '+esc(storeName(h.store)):''}</span>`:''}</td>
        <td class="num" style="color:${h.amount<0?'var(--bad)':'var(--ok)'}">${h.amount>0?'+':''}${n(h.amount)}</td><td class="num">${h.amount>0?n(h.remaining):''}</td>
        <td class="meta">${h.amount>0?(new Date(h.available_at)>new Date()?'с '+dshort(h.available_at)+'<br>':'')+(h.expires_at?'до '+dshort(h.expires_at):''):''}</td></tr>`).join('') || '<tr><td colspan="5" class="meta">Операций нет</td></tr>'}</tbody></table></div>
      <h2 style="margin:8px 0 0">Покупки в ${BK.brand==='moon'?'MOON':'Sunshine'}</h2>
      <div class="scroll"><table><tbody>${(C.sales||[]).map(x=>`<tr><td class="num">${dshort(x.at)}</td><td>${x.kind==='return'?'Возврат':'Чек'} ${x.number?'№'+x.number:''}</td><td>${esc(storeName(x.store))}</td><td class="num">${fmt(x.total)}</td></tr>`).join('') || '<tr><td class="meta">Покупок в новой кассе пока нет (история Sagi — только итоги)</td></tr>'}</tbody></table></div>
    </div>`; })()}
  </div></div>`;
}

/* ---------- закуп ---------- */
/* закуп → «Все остатки»: весь ассортимент с остатками и продажами, решение о дозаказе — вручную */
const PA = { brand:'', per:30, q:'', cat:'', sup:'', sort:'sold', dir:-1, lim:100, list:null, flt:'' };
function paHtml(){
  const A = PA.list, q = PA.q.trim().toLowerCase(), segB = (k, cur, arr) => `<div class="seg">${arr.map(([v,t])=>`<button data-${k}="${v}" aria-pressed="${String(cur)===String(v)}">${t}</button>`).join('')}</div>`;
  const cats = A ? [...A.reduce((m,p)=>m.set(p.cat,(m.get(p.cat)||0)+1), new Map())].sort((a,b)=>b[1]-a[1]) : [];
  const F = { '':()=>true, low:p=>p.per_day>0 && (p.days_left??0) < 30, out:p=>p.stock<=0 && p.sold>0, dead:p=>p.stock>0 && !(p.sold>0), over:p=>p.per_day>0 && p.days_left>120 };
  let L = A ? A.filter(p => (!PA.cat || p.cat===PA.cat) && (!PA.sup || (PA.sup==='—' ? !p.sup : p.sup===PA.sup)) && F[PA.flt||''](p) && (!q || q.split(/\s+/).every(w => (p.name+' '+p.barcode).toLowerCase().includes(w)))) : null;
  const key = { sold:p=>+p.sold||0, stock:p=>+p.stock||0, inc:p=>+p.incoming||0, need:p=>(+p.per_day||0)*30 - Math.max(+p.stock||0,0) - (+p.incoming||0), days:p=>p.days_left==null?1e9:+p.days_left, name:p=>p.name, cost:p=>(+p.cost||0)*Math.max(+p.stock||0,0) };
  if(L){ const f = key[PA.sort]||key.sold; L = [...L].sort((a,b)=>{ const x=f(a), y=f(b); return (x>y?1:x<y?-1:0)*PA.dir; }); }
  const th = (k,t) => `<th><button data-pasort="${k}" style="border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer;white-space:nowrap">${t} ${PA.sort===k?(PA.dir<0?'▼':'▲'):'<span class="meta">↕</span>'}</button></th>`;
  const inPO = id => (PO.d&&PO.d.items||[]).some(i=>i.pid===id);
  const tot = L ? L.reduce((a,p)=>a+Math.max(+p.stock||0,0)*(+p.cost||0),0) : 0;
  return `<style>.po-fx .seg button{font-size:12px;padding:3px 8px;min-height:0}.po-fx .meta{font-size:12px}</style><div class="row po-fx" style="flex-wrap:wrap;justify-content:flex-start;gap:6px 10px;margin-bottom:8px">
      <span class="row" style="gap:4px"><span class="meta">Бренд:</span>${segB('pabrand', PA.brand, [['','Все'],['moon','MOON'],['sunshine','Sunshine']])}</span>
      <span class="row" style="gap:4px"><span class="meta">Продажи за:</span>${segB('paper', PA.per, [[30,'30 дн.'],[60,'60 дн.'],[90,'90 дн.']])}</span></div>
    <div class="row po-fx" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;margin-bottom:8px"><input id="pa-q" type="search" placeholder="🔍 Название или штрихкод" value="${esc(PA.q)}" style="flex:1;min-width:200px" autocomplete="off">${A?`<select id="pa-cat" style="font-size:12px;height:30px;max-width:220px"><option value="">Все категории</option>${cats.map(([c,n])=>`<option value="${esc(c)}" ${PA.cat===c?'selected':''}>${esc(c)} · ${n}</option>`).join('')}</select>`:''}
      ${segB('paflt', PA.flt, [['','Все'],['low','Хватит < 30 дн.'],['out','Закончились, но продаются'],['dead','Лежат без продаж'],['over','Запас > 120 дн.']])}</div>
    ${!L?'<div class="empty">Загружаем весь ассортимент…</div>':!L.length?'<div class="empty">Ничего не найдено</div>':`
    <p class="meta">Найдено ${L.length.toLocaleString('ru-RU')} товаров${tot?` · в остатке на ${fmt(tot)} по закупу`:''}</p>
    <div class="scroll"><table class="mc"><thead><tr><th></th>${th('name','Товар')}${th('sold','Продано '+PA.per+' дн.')}${th('stock','Остаток')}${th('inc','Едет')}${th('days','Хватит на')}${th('cost','Закуп')}${th('need','В заказ')}</tr></thead><tbody>
    ${L.slice(0, PA.lim).map(p=>`<tr><td data-l="">${thumb(p)}</td><td class="mc-t">${pcl(p.id, esc(p.name))}<br><span class="meta">${esc(p.cat)} · ${esc(p.barcode||'')} · ${fmt(p.price)}</span>${p.purchase_url?` · <a href="${esc(p.purchase_url)}" target="_blank" rel="noopener" class="meta">товар у поставщика ↗</a>`:''}${p.sup?`<br><span class="meta">🏪 ${p.sup_url?`<a href="${esc(p.sup_url)}" target="_blank" rel="noopener">${esc(p.sup)} ↗</a>`:esc(p.sup)}</span>`:''}</td>
      <td class="num" data-l="Продано ${PA.per} дн.">${poByStore(p,'sold',p.sold)}${p.per_day>0?`<br><span class="meta">≈ ${(+p.per_day).toLocaleString('ru-RU')}/день</span>`:''}${p.last?`<br><span class="meta">посл. ${dshort(p.last)}</span>`:''}</td>
      <td class="num" data-l="Остаток" ${p.stock<=0?'style="color:var(--bad)"':''}>${poByStore(p,'stock',p.stock)}</td><td class="num" data-l="Едет">${p.incoming||'—'}</td>
      <td class="num" data-l="Хватит на">${p.days_left==null?'<span class="meta">нет продаж</span>':`<b style="color:${p.days_left<14?'var(--bad)':p.days_left<30?'#c08a00':'inherit'}">${p.days_left} дн.</b>`}</td>
      <td class="num" data-l="Закуп">${p.cost!=null?fmt(p.cost):'—'}</td>
      <td class="mc-a">${poEdit()?`<span class="row" style="gap:4px"><input type="number" min="0" class="small" data-paqty="${p.id}" value="${Math.max(0, Math.ceil((+p.per_day||0)*30 - Math.max(+p.stock||0,0) - (+p.incoming||0)))}" style="width:64px" inputmode="numeric"><button class="btn small" data-paadd="${p.id}" ${inPO(p.id)?'disabled':''}>${inPO(p.id)?'В заказе':'В заказ'}</button></span>`:''}</td></tr>`).join('')}</tbody></table></div>
    ${L.length>PA.lim?`<button class="btn" data-pamore="1" style="width:100%;margin-top:8px">Показать ещё (${L.length-PA.lim})</button>`:''}
    ${PO.d&&PO.d.items.length?`<div class="card row" style="margin-top:10px;position:sticky;bottom:70px"><span style="flex:1">В новом заказе ${PO.d.items.length} поз.</span><button class="btn small primary" data-pomode="new">Открыть заказ →</button></div>`:''}`}`;
}
document.addEventListener('click', async e => { if(S.view!=='po' || PO.mode!=='all') return; const t = e.target.closest('button'); if(!t) return; const d = t.dataset;
  if('pabrand' in d || d.paper){ if('pabrand' in d) PA.brand = d.pabrand; if(d.paper) PA.per = +d.paper; PA.lim = 100; PA.cat = ''; render(); await loadPo(); render(); }
  else if('pacat' in d){ PA.cat = d.pacat; PA.lim = 100; render(); }
  else if('paflt' in d){ PA.flt = d.paflt; PA.lim = 100; render(); }
  else if(d.pasort){ if(PA.sort===d.pasort) PA.dir = -PA.dir; else { PA.sort = d.pasort; PA.dir = d.pasort==='days'||d.pasort==='name' ? 1 : -1; } render(); }
  else if(d.pamore){ PA.lim += 200; render(); }
  else if(d.paadd){ const p = (PA.list||[]).find(x=>x.id===d.paadd); if(!p) return; const q = Math.max(1, +(document.querySelector(`[data-paqty="${p.id}"]`)||{}).value||1);
    const dd = PO.d || (PO.d = poNew()); if(!dd.items.some(i=>i.pid===p.id)) dd.items.push({ pid:p.id, name:p.name, barcode:p.barcode, qty:q, cost:p.cost??'' }); toast('Добавлено в новый заказ ('+dd.items.length+' поз.)'); render(); }
});
document.addEventListener('change', e => { if(S.view!=='po' || e.target.id!=='pa-cat') return; PA.cat = e.target.value; PA.lim = 100; render(); });
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-possort]'); if(!b || S.view!=='po') return; const k = b.dataset.possort; PO.ssort = PO.ssort===k ? '' : k; render(); });
let paTimer; document.addEventListener('input', e => { if(S.view!=='po' || e.target.id!=='pa-q') return; PA.q = e.target.value; clearTimeout(paTimer); paTimer = setTimeout(() => { PA.lim = 100; render(); }, 250); });
/* ---------- закуп → идеи и тренды: что растёт, что заканчивается, что брали в это время год назад + идеи ИИ с поиском трендов ---------- */
const PI = { brand:'', per:30, t:null, ai:null, busy:false, err:'', hist:null, open:{} };
async function piLoad(){ const k = PI.brand+'|'+PI.per; PI.t = null; PI.ai = undefined;
  if(PI.hist==null){ const h = await sb.rpc('sales_history_from'); PI.hist = h.data || ''; }
  const [a, b] = await Promise.all([ sb.rpc('po_trends', { p_brand:PI.brand||null, p_days:PI.per }), sb.functions.invoke('po_ideas', { body:{ action:'get', brand:PI.brand } }) ]);
  if(k !== PI.brand+'|'+PI.per) return;
  if(a.error) toast(errText(a.error)); PI.t = a.data || { cats:[], bands:[], rising:[], runout:[], ly_next:[] }; PI.ai = b.error ? null : (b.data || null); }
const pn = x => Math.round(+x||0).toLocaleString('ru-RU');
const piPct = (a, b) => { a = +a||0; b = +b||0; if(!b) return a ? '<span class="chip ok">новое</span>' : '—'; const v = Math.round((a-b)/b*100); return `<span style="color:${v>=10?'var(--ok,#1a7f4b)':v<=-10?'var(--bad)':'inherit'};font-weight:600">${v>0?'+':''}${v}%</span>`; };
const piZh = s => `https://s.1688.com/selloffer/offer_search.htm?charset=utf8&keywords=${encodeURIComponent(s)}`;
function piList(L, cols){ return !L || !L.length ? '<div class="meta" style="padding:6px 0">Нет таких товаров</div>' : `<div class="scroll"><table class="mc"><thead><tr><th></th><th>Товар</th>${cols.map(c=>`<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${L.map(p=>`<tr><td data-l="">${thumb(p)}</td><td class="mc-t">${pcl(p.id, esc(p.name))}<br><span class="meta">${esc(p.cat)} · ${fmt(p.price)}</span></td>${cols.map(c=>`<td class="num" data-l="${c[0]}">${c[1](p)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; }
function piHtml(){
  const T = PI.t, A = PI.ai, segB = (k, cur, arr) => `<div class="seg">${arr.map(([v,t])=>`<button data-${k}="${v}" aria-pressed="${String(cur)===String(v)}">${t}</button>`).join('')}</div>`;
  const short = PI.hist && PI.hist > '2025-11-01';
  const sec = (id, title, html, open) => `<details class="card" data-pisec="${id}" style="margin-bottom:10px" ${(PI.open[id] ?? open)?'open':''}><summary style="cursor:pointer;font-weight:700">${title}</summary><div style="margin-top:8px">${html}</div></details>`;
  const ai = A===undefined ? '<p class="meta">Загружаю…</p>' : PI.busy ? '<p class="meta">Claude смотрит продажи и ищет тренды в интернете… (~1–2 мин)</p>' : PI.err ? `<p class="meta" style="color:var(--bad)">${esc(PI.err)}</p>` : !A ? '<p class="meta">Идей ещё нет — нажмите «Собрать идеи». Claude посмотрит цифры ниже, найдёт в интернете актуальные тренды украшений и предложит: что дозаказать, что новое успеть заказать к праздникам и что искать у поставщиков в Китае.</p>' : (()=>{ const d = A.data||{}, li = (a, f) => (a||[]).length ? `<ul style="margin:4px 0 10px;padding-left:20px">${a.map(f).join('')}</ul>` : '';
      const hv = h => !h ? '' : /^есть/i.test(h) ? '<span class="chip ok">есть у нас</span>' : /^мало/i.test(h) ? '<span class="chip warn">мало</span>' : '<span class="chip zero">нет у нас</span>';
      return `<p class="meta" style="margin:0 0 6px">Собрано ${anAt(A.created_at)} · продажи за ${A.days} дн.</p>
        ${(d.trends||[]).length?`<div class="label">Сейчас в тренде</div>${li(d.trends, x=>`<li><b>${esc(x.title)}</b> ${hv(x.have)}${x.note?` <span class="meta">· ${esc(x.note)}</span>`:''}${x.deadline?` <span class="meta">· ⏰ ${esc(x.deadline)}</span>`:''}</li>`)}`:''}
        ${(d.reorder||[]).length?`<div class="label">Дозаказать из нашего</div>${li(d.reorder, x=>`<li><b>${esc(x.name)}</b>${x.qty_hint?` <span class="chip">${esc(x.qty_hint)}</span>`:''}</li>`)}`:''}
        ${(d.search||[]).length?`<div class="label">Искать в Китае</div>${li(d.search, x=>`<li><b>${esc(x.ru)}</b>${x.cny?` <span class="meta">· ${esc(x.cny)}</span>`:''}${x.zh?` <a class="meta" href="${esc(piZh(x.zh))}" target="_blank" rel="noopener">искать ↗</a>`:''}</li>`)}`:''}
        ${(d.stop||[]).length?`<div class="label">Не дозаказывать</div>${li(d.stop, x=>`<li>${esc(x.name)}</li>`)}`:''}`; })();
  const canRun = S.me && ['owner','manager','purchaser'].includes(S.me.role);
  const cats = T && T.cats || [], bands = T && T.bands || [];
  return `<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:8px 14px;margin-bottom:10px">
      <span class="row" style="gap:6px"><span class="meta">Бренд:</span>${segB('pibrand', PI.brand, [['','Все'],['moon','MOON'],['sunshine','Sunshine']])}</span>
      <span class="row" style="gap:6px"><span class="meta">Период:</span>${segB('piper', PI.per, [[30,'30 дн.'],[60,'60 дн.'],[90,'90 дн.']])}</span></div>
    <div class="card" style="margin-bottom:10px"><div class="row" style="flex-wrap:wrap;gap:8px"><b style="flex:1">✨ Идеи к заказу от ИИ</b>${canRun?`<button class="btn small primary" id="pi-run" ${PI.busy||A===undefined?'disabled':''}>${PI.busy?'Думает…':A?'Собрать заново':'Собрать идеи'}</button>`:''}</div>${ai}</div>`;
}
document.addEventListener('click', async e => { if(S.view!=='po' || PO.mode!=='ideas') return; const t = e.target.closest('button'); if(!t) return; const d = t.dataset;
  if('pibrand' in d || d.piper){ if('pibrand' in d) PI.brand = d.pibrand; if(d.piper) PI.per = +d.piper; PI.err = ''; render(); await piLoad(); render(); }
  else if(t.id==='pi-run'){ PI.busy = true; PI.err = ''; render();
    const { data, error } = await sb.functions.invoke('po_ideas', { body:{ action:'run', brand:PI.brand, days:PI.per } }); PI.busy = false;
    if(error){ let m = error.message; try{ m = (await error.context.json()).error || m; }catch(_){} PI.err = m; } else PI.ai = data; render(); }
});
document.addEventListener('toggle', e => { const el = e.target; if(el && el.dataset && el.dataset.pisec) PI.open[el.dataset.pisec] = el.open; }, true);
/* что дозаказать: при наведении — остаток и продажи по каждому магазину */
function poByStore(p, k, total){ const B = p.by_store || {}, ids = Object.keys(B); if(!ids.length) return `${total}`;
  return `<span class="nm-st" tabindex="0">${total}<span class="nm-st-pop">${S.allStores.filter(st=>B[st.id]).map(st=>{ const b = B[st.id]; return `<span class="row" style="gap:12px"><span>${esc(stShort(st))}</span><span class="num">остаток <b>${+b.stock||0}</b> · продано <b>${+b.sold||0}</b></span></span>`; }).join('')}</span></span>`; }
const PO_H = (location.hash.match(/^#po\/([a-z]+)(?:\/([a-z]+))?/)||[]);
const PO = { mode:(['new','suggest','all','ideas','sup','an','match','tracks','flow','come','nom','dist'].includes(PO_H[1])?PO_H[1]:'orders'), mscope:(PO_H[2]||'prod'), mneed:'china', filter:'open', list:null, sug:null, an:null, anPer:'month', q:'', found:[], d:null, sbrand:'', sper:30, sdays:30, smode:'recent' };
/* «К заказу» по городам: Алматы и Астана считаются отдельно */
const poNd = p => PO.scity==='ast' ? (+p.need_ast||0) : PO.scity==='alm' ? (+p.need_alm||0) : (+p.need||0);
const PO_ST = { ordered:['warn','заказано'], transit:['warn','в пути'], received:['ok','получено'], cancelled:['zero','отменён'] };
const poNew = () => ({ supplier:'', store:S.store, eta:'', cargo:'', note:'', items:[], cur:'CNY', rate:'', pct:10 });
const CUR = { KZT:'₸', CNY:'¥', USD:'$', RUB:'₽' };
const fxNow = c => c==='KZT' ? 1 : +(((PO.fx||{})[c]||{}).rate)||0;
const poRate = d => +d.rate || fxNow(d.cur) || 1;
// себестоимость единицы: цена × курс × (1 + % доставки до Казахстана) + доставка по Китаю (в валюте заказа) поровну на каждую единицу
const poLanded = (price, rate, pct, cargo, units) => (+price||0)*rate*(1+(+pct||0)/100) + (units ? (+cargo||0)*rate/units : 0);
const poEdit = () => S.me && ['owner','manager','purchaser'].includes(S.me.role);
async function loadPo(){
  if(S.view==='site') return loadChain();
  if(PO.mode==='new') PO.mode = 'suggest';  // «Выбранное на заказ» теперь сверху во вкладке «К заказу»
  if(!PO.fx){ const r = await sb.rpc('fx_current'); PO.fx = r.data || {}; }
  if(PO.mode==='orders'){ const { data, error } = await sb.rpc('po_list', { p_status: PO.filter==='all'?null:PO.filter }); if(error) toast(errText(error)); PO.list = data||[];
    { const tr = PO.list.map(o=>o.track).filter(Boolean); if(tr.length){ const r = await sb.rpc('cargo_map', { p_tracks:tr }); PO.cargo = r.data||{}; } }
    // китайские названия переводим сами в фоне (встроенный переводчик Chrome) — кнопка не нужна
    if(!PO.trAuto && 'Translator' in self && PO.list.some(o=>(o.supplier&&/[\u4e00-\u9fff]/.test(o.supplier)&&!o.supplier_ru)||(o.items||[]).some(i=>i.supplier_title&&!i.title_ru))){ PO.trAuto = true; translate1688(true); } }
  if(false){ const { data, error } = await sb.rpc('buy_list_get'); if(error) toast(errText(error)); PO.blist = data||[]; }
  if(PO.mode==='suggest'){ if(!WU.srv) wuLoadSrv(); const k = [PO.sdays, PO.sbrand, PO.sper, PO.smode].join('|');
    const { data, error } = await sb.rpc('po_suggest3', { p_days:PO.sdays||30, p_brand:PO.sbrand||null, p_sales_days:PO.sper||30, p_mode:PO.smode==='ly'?'ly':'recent' }); if(error) toast(errText(error));
    if(k===[PO.sdays, PO.sbrand, PO.sper, PO.smode].join('|')) PO.sug = data||[]; }
  if(PO.mode==='all'){ const k = [PA.brand, PA.per].join('|'); PA.list = null; const { data, error } = await sb.rpc('po_stock_all', { p_brand:PA.brand||null, p_sales_days:PA.per||30 }); if(error) toast(errText(error)); if(k===[PA.brand, PA.per].join('|')) PA.list = data||[]; }
  if(PO.mode==='ideas') await piLoad();
  if(PO.mode==='tracks') await trkLoad();
  if(PO.mode==='orders' && PO.osub!=='ord'){ await Promise.all([pbLoad(), AF.list ? null : afLoad()]); }
  if(afMode()){ try{ await sb.rpc('po_mark_wipon_received'); }catch(e){} await afLoad(); await Promise.all([afPoLoad(), afHintLoad(), pbLoad()]); }   // уже принятое в Wipon убирается из приёмки
  if(PO.mode==='match' && (PO.mscope||'prod')==='prod' && PO.mneed==='charms'){ const { data, error } = await sb.rpc('charm_buy_list', { p_limit: 60, p_q: (PO.mq||'').trim()||null }); if(error) toast(errText(error)); PO.clist = (data&&data.rows)||[]; PO.cn = data&&data.n; }
  else if(PO.mode==='match' && (PO.mscope||'prod')==='prod'){ sb.rpc('charm_buy_list', { p_limit: 0 }).then(({data}) => { if(data){ PO.cn = data.n; } }); const { data, error } = await sb.rpc('match_by_product', { p_need: PO.mneed||'all', p_limit: 60, p_q: (PO.mq||'').trim()||null }); if(error) toast(errText(error)); PO.plist = (data&&data.rows)||[]; PO.pn = (data&&data.n)||{}; }
  else if(PO.mode==='match'){ const site = PO.mscope==='site'; const { data, error } = site ? await sb.rpc('site_match_list', { p_limit: 60 }) : await sb.rpc('po_match_list', { p_scope: PO.mscope||'transit', p_limit: 60 }); if(error) toast(errText(error));
    PO.mlist = (data||[]).map(m => site ? { ...m, poi_id:m.ref, site_card:true } : m); }
  if(PO.mode==='an' || PO.mode==='sup') PO.mode = 'orders';
  if(PO.mode==='sup'){ const [a, b] = await Promise.all([sb.rpc('suppliers_list'), sb.rpc('supplier_profit')]); if(a.error) toast(errText(a.error)); PO.sups = a.data||[]; PO.sprof = b.error ? {} : (b.data||{}); }
  if(PO.mode==='an'){ const now = new Date(), iso = x => x.toLocaleDateString('sv-SE'); const from = PO.anPer==='month' ? new Date(now.getFullYear(), now.getMonth(), 1) : PO.anPer==='q' ? new Date(now.getFullYear(), now.getMonth()-2, 1) : new Date(now.getFullYear(), 0, 1);
    const { data, error } = await sb.rpc('po_analytics', { p_from: iso(from), p_to: iso(now) }); if(error) toast(errText(error)); PO.an = data||{}; }
}
function poMqRes(poi){ const q = (PO.mq||'').trim(); if(q.length<2 || !S.catalog) return q.length<2?'<span class="meta">Начните вводить — например «заколка леопард»</span>':'<span class="meta">Загружаем базу…</span>';
  const L = searchCatalog(q).slice(0,18); if(!L.length) return '<span class="meta">Ничего не нашлось</span>';
  return L.map(p=>`<button class="btn small" data-pomatch="${poi}:other:${p.id}" title="${esc(p.name)}" style="padding:2px;display:flex;flex-direction:column;align-items:center;width:96px">${p.photo_url?`<img referrerpolicy="no-referrer" src="${esc(p.photo_url?(/supabase\.co\/storage/.test(p.photo_url)?p.photo_url:thumbUrl(p.photo_url)):'')}" data-full="${esc(p.photo_url||'')}" onerror="if(this.dataset.full&&this.src!==this.dataset.full)this.src=this.dataset.full" loading="lazy" style="width:88px;height:88px;object-fit:cover;border-radius:8px;background:#eee">`:`<span style="width:88px;height:88px;border-radius:8px;background:#eee;display:flex;align-items:center;justify-content:center;font-size:11px;color:#999">нет фото</span>`}<span style="font-size:11px;line-height:1.2;max-height:3.6em;overflow:hidden">${esc(p.name)}</span><span class="meta" style="font-size:10px">${esc(p.barcode||'')}</span></button>`).join(''); }
document.addEventListener('input', e => { if(e.target.id!=='po-mq') return; PO.mq = e.target.value; const r = document.getElementById('po-mq-res'); if(r) r.innerHTML = poMqRes(PO.mfind); });
/* поставщики и прибыль по ним — теперь в «Аналитике» (раньше были в «Закупе») */
function supHtml(){ let body = '';
    const A = PO.sups, q = (PO.supq||'').trim().toLowerCase();
    const nm = s => s.alias || noZh(s.ru) || noZh(s.login) || s.name;
    const PF = PO.sprof || {}, pf = s => PF[s.id] || PF[String(s.id)] || {}, hasM = Object.values(PF).some(v => v && v.m!=null);
    const L = A && A.filter(s => !q || [s.name, s.ru, s.alias, s.login, s.contact, s.notes].filter(Boolean).join(' ').toLowerCase().includes(q))
      .sort((x,y) => hasM ? (+pf(y).m||0) - (+pf(x).m||0) : (+pf(y).sc||0) - (+pf(x).sc||0));
    const kk = v => v==null ? '—' : ((+v||0) >= 1e6 ? ((+v)/1e6).toLocaleString('ru-RU',{maximumFractionDigits:1})+' млн ₸' : fmt(v));
    body = `<p class="meta" style="margin:0 0 8px">${hasM ? 'Сверху — поставщики, чьи товары приносят больше всего маржи. <b>Маржа в год</b> — выручка минус себестоимость по их товарам (по последним 3 месяцам, в пересчёте на год). <b>Отдача</b> — сколько маржи в год даёт 1 ₸, вложенный в их товар на полках: чем больше, тем выгоднее у них закупать.' : 'Сверху — поставщики, чьего товара больше всего на полках.'} Нажмите ✎, чтобы дать понятное название, контакт и заметки.</p>
    <div class="row" style="margin-bottom:8px"><input id="po-supq" type="search" placeholder="🔍 Поиск поставщика" value="${esc(PO.supq||'')}" style="flex:1" autocomplete="off"></div>
    ${!A?'<div class="empty">Загружаем…</div>':!L.length?'<div class="empty">Не найдено</div>':`<div class="scroll"><table class="mc"><thead><tr><th>Поставщик</th>${hasM?'<th>Маржа в год</th><th>Отдача</th>':'<th>Продано за 30 дн.</th>'}<th>Товар на полках</th><th>Заказов</th><th></th></tr></thead><tbody>
      ${L.slice(0, PO.supLim||100).map(s=>`<tr><td class="mc-t"><b>${esc(nm(s))}</b>${s.alias&&noZh(s.ru)?`<br><span class="meta">${esc(s.ru)}</span>`:''}${nm(s)===s.name?' <span class="meta">(перевода ещё нет)</span>':''}${s.contact?`<br><span class="meta">📞 ${esc(s.contact)}</span>`:''}${s.notes?`<br><span class="meta">${esc(s.notes)}</span>`:''}</td>
        ${hasM?`<td class="num" data-l="Маржа в год"><b>${kk(pf(s).m)}</b></td><td class="num" data-l="Отдача" style="color:${pf(s).g==null?'var(--muted)':+pf(s).g>=3?'var(--ok)':+pf(s).g<1.5?'var(--bad)':'inherit'}">${pf(s).g!=null?String(pf(s).g).replace('.',',')+' ₸':'—'}</td>`:`<td class="num" data-l="Продано за 30 дн.">${(+pf(s).u30||0).toLocaleString('ru-RU')} шт.</td>`}<td class="num" data-l="Товар на полках">${kk(pf(s).sc)}${pf(s).n?`<br><span class="meta">${pf(s).n} поз.</span>`:''}</td><td class="num" data-l="Заказов">${s.orders}${s.open?`<br><span class="meta">в пути ${s.open}</span>`:''}<br><span class="meta">${dshort(s.last)}</span></td>
        <td class="mc-a" style="white-space:nowrap">${s.shop_url||s.url?`<a class="btn small" href="${esc(s.shop_url||s.url)}" target="_blank" rel="noopener">Магазин ↗</a> `:''}<button class="btn small" data-supoq="${esc(s.name)}" title="Заказы этого поставщика">Заказы</button> ${poEdit()?`<button class="btn small" data-supedit="${esc(s.name)}">✎</button>`:''}</td></tr>`).join('')}</tbody></table></div>
      ${L.length>(PO.supLim||100)?`<button class="btn" id="po-supmore" style="width:100%;margin-top:6px">Показать ещё (${L.length-(PO.supLim||100)})</button>`:''}`}`;
    return body; }
document.addEventListener('change', e => { if(e.target && e.target.id==='po-scat'){ PO.scat = e.target.value; render(); } });
// выпадающие фильтры «К заказу»: выбор работает так же, как прежние кнопки
document.addEventListener('change', e => { const k = e.target && e.target.dataset && e.target.dataset.possel; if(!k) return; const b = document.createElement('button'); b.setAttribute('data-'+k, e.target.value); b.style.display = 'none'; $('#main').appendChild(b); b.click(); b.remove(); });
const poModes = () => [['orders','🚚 Заказы и треки'],['suggest','🛒 К заказу'],['ideas','✨ Тренды']].filter(([k]) => k!=='ideas' || !simpleOn() || PO.mode==='ideas');
function renderPo(){
  const modes = poModes();
  if(PO.mode==='new') PO.mode = 'suggest';
  if(PO.mode==='an') PO.mode = 'sup'; if(PO.mode==='tracks'){ PO.mode = 'orders'; PO.osub = 'board'; } if(PO.osub==='trk') PO.osub = 'board';  // «Аналитика закупа» убрана: прибыль по поставщикам — во вкладке «Поставщики»
  const head = `${PO.imp?`<div class="card meta" style="margin-bottom:8px">${esc(PO.imp)}</div>`:''}
  <div class="sbar" style="flex-wrap:wrap;margin-bottom:8px"><div class="seg" style="display:inline-flex;flex-wrap:wrap">${modes.map(([k,v])=>`<button data-pomode="${k}" aria-pressed="${PO.mode===k||(k==='suggest'&&PO.mode==='all')||(k==='orders'&&afMode())}">${v}</button>`).join('')}${tabHas('site')?'<button data-goview="site" aria-pressed="false">🔗 Связи</button>':''}</div><span style="flex:1"></span>${PO.mode==='suggest'||PO.mode==='all'?`<div class="seg" style="display:inline-flex"><button data-pomode="suggest" aria-pressed="${PO.mode==='suggest'}">Только что дозаказать</button><button data-pomode="all" aria-pressed="${PO.mode==='all'}">Все остатки</button></div>`:''}</div>`;
  let body = '';
  if(PO.mode==='orders'){
    const q = (PO.oq||'').trim().toLowerCase(), all = PO.list;
    const hay = o => [o.number, o.ext_no, o.track, o.supplier, o.supplier_ru, o.note, storeName(o.store), ...(o.items||[]).flatMap(i=>[i.name, i.title_ru, i.supplier_title, i.barcode, i.spec, i.supplier_art])].filter(Boolean).join(' ').toLowerCase();
    const F = all && q ? all.filter(o => q.split(/\s+/).every(w => hay(o).includes(w))) : all;
    const L = F && F.slice(0, PO.lim || 40);
    body = `<div class="row" style="margin-bottom:8px"><input id="po-oq" placeholder="🔍 Поиск: номер заказа, трек, магазин или поставщик, товар" value="${esc(PO.oq||'')}" style="flex:1;min-width:0" autocomplete="off"></div>
    ${F&&q?`<div class="meta" style="margin-bottom:6px">Найдено заказов: ${F.length}</div>`:''}
    
    <div class="filters">${[['open','Заказано и в пути'],['received','Получены'],['cancelled','Отменённые'],['all','Все']].map(([k,v])=>`<button class="btn small ${PO.filter===k?'primary':''}" data-pofilter="${k}">${v}</button>`).join('')}</div>
    ${!L?'<div class="empty">Загружаем…</div>':!L.length?'<div class="empty">Заказов нет</div>':L.map(o=>{ const goods=(o.items||[]).reduce((a,i)=>a+i.qty*(+i.unit_cost||0),0), units=(o.items||[]).reduce((a,i)=>a+i.qty,0);
      const nl = (o.items||[]).filter(i=>!i.product_id).length, open = (PO.openO||{})[o.id] || (PO.rcv&&PO.rcv.id===o.id);
      return `<div class="card" style="margin-bottom:8px;padding:10px 12px"><div class="row" style="flex-wrap:wrap;gap:6px"><b>№${o.number} · ${esc(poSupplier(o))} → ${o.store?esc(storeName(o.store)):'<span class="meta">магазин при приёмке</span>'}</b><span class="chip ${PO_ST[o.status][0]}">${PO_ST[o.status][1]}${o.status==='received'&&!o.receipt_id&&o.source==='1688'?' · история':''}</span></div>
        <div class="meta">${dshort(o.created_at)}${o.source==='1688'?' · Китай №'+esc(o.ext_no):o.source==='alibaba'?' · Alibaba №'+esc(o.ext_no):''}${o.track?' · трек '+esc(o.track)+(()=>{ const c = (PO.cargo||{})[trkOk(o.track)]; return !c ? '' : c.arrived ? ' · 📦 посылка в Алматы '+dshort(c.arrived) : c.sent ? ' · 🚚 карго в пути с '+dshort(c.sent) : ''; })():''}${o.eta?' · ждём к '+dshort(o.eta):''}${o.received_at?' · получен '+dshort(o.received_at):''}${noZh(o.note)&&!/Китай №/.test(o.note)?' · '+esc(o.note):''}</div>
        <div class="row" style="flex-wrap:wrap;gap:8px;margin-top:6px;justify-content:flex-start"><button class="btn small" data-poopen="${o.id}" style="border:0;background:none;padding:0;font-weight:600">${open?'▾':'▸'} ${(o.items||[]).length} поз. · ${units} шт. · ${fmt(goods)}</button>
          ${nl?`<span class="chip zero">не связано: ${nl}</span>`:''}${!open?`<span style="display:flex;gap:3px">${(o.items||[]).slice(0,10).map(i=>thumb(i)).join('')}${(o.items||[]).length>10?`<span class="meta">+${(o.items||[]).length-10}</span>`:''}</span>`:''}</div>
        ${open?`<div class="scroll" style="margin-top:6px"><table class="mc"><tbody>${(o.items||[]).map(i=>poItemRow(o,i)).join('')}</tbody></table></div>`:''}
        ${PO.rcv&&PO.rcv.id===o.id?poRcvHtml(o):''}
        <div class="row" style="flex-wrap:wrap;margin-top:6px"><span class="meta">${open?`${o.currency&&o.currency!=='KZT'?'курс '+o.currency+' '+(+o.rate).toFixed(2)+' · ':''}${+o.cargo?'доставка по Китаю '+(+o.cargo).toLocaleString('ru-RU')+' '+(CUR[o.currency]||'₸')+' · ':''}+${o.delivery_pct??10}% до Казахстана`:''}</span>
          <span>${poEdit()&&o.status==='ordered'&&!o.source?`<button class="btn small" data-postatus="${o.id}:transit">Отправлен — в пути</button>`:''}
          ${poBulkOk()&&['ordered','transit'].includes(o.status)&&!o.track&&!(PO.rcv&&PO.rcv.id===o.id)?`<button class="btn small primary" data-poreceive="${o.id}">Получить на склад</button>`:''}
          
          ${poEdit()&&['ordered','transit'].includes(o.status)&&!o.source?`<button class="btn small" data-postatus="${o.id}:cancelled">Отменить</button>`:''}</span></div></div>`; }).join('')}
    ${F&&F.length>L.length?`<button class="btn" id="po-more" style="width:100%">Показать ещё (${F.length-L.length})</button>`:''}`;
  }
  let basketBody = ''; if(false){  /* отдельный список «Выбрано на заказ» убран: закуп добавляет товар в корзину сразу на 1688 */ const _b = body;  // «Выбранное на заказ»: список, по которому потом заказывают на 1688 / Alibaba (Claude может сам добавить в корзину)
    const L = PO.blist, n = (L||[]).reduce((a,x)=>a+(+x.qty||0),0);
    const pic = u => u ? `<img referrerpolicy="no-referrer" src="${esc(/cbu\d*\.alicdn\.com\/img\/ibank/.test(u)&&!/_\d+x\d+/.test(u)?u+'_200x200.jpg':u)}" data-full="${esc(u)}" onerror="if(this.src!==this.dataset.full)this.src=this.dataset.full" loading="lazy" style="width:56px;height:56px;object-fit:cover;border-radius:8px;background:#eee">` : '<span style="width:56px;height:56px;border-radius:8px;background:#eee;display:inline-block"></span>';
    body = `<p class="meta" style="margin:0 0 8px">Сюда попадают товары из «Что дозаказать» (кнопка «В список»). Сам заказ делается на 1688 или Alibaba: откройте «Заказать ↗» у товара — или попросите Claude: <b>«добавь выбранное на заказ в корзину 1688»</b>. Оформленный там заказ сам появится в «Заказах» при обновлении. Местный товар (Татьяна, Сергей, Мельхиор, Студия) сюда не нужен — его сразу оформляют приёмкой на складе.</p>
    ${!L?'<div class="empty">Загружаем…</div>':!L.length?'<div class="empty">Список пуст — добавьте товары из «Что дозаказать»</div>':`<div class="row" style="justify-content:space-between;flex-wrap:wrap;margin-bottom:6px"><span class="meta">${L.length} поз. · ${n.toLocaleString('ru-RU')} шт.${L.some(x=>x.cost!=null)?' · ≈ '+fmt(L.reduce((a,x)=>a+(+x.cost||0)*(+x.qty||0),0))+' по себестоимости':''}</span><button class="btn small" id="bl-clear">Очистить список</button></div>
    <div class="scroll"><table class="mc"><thead><tr><th></th><th>Товар</th><th>Сейчас есть</th><th>Заказать, шт.</th><th></th></tr></thead><tbody>
    ${L.map(x=>`<tr><td>${pic(x.photo)}</td><td class="mc-t"><b>${esc(x.name)}</b><br><span class="meta">${esc(x.barcode||'')}${x.sup?' · '+esc(noZh(x.sup)||x.sup):''}${x.who?' · добавила '+esc(x.who):''}</span></td>
      <td class="num" data-l="Сейчас есть">${+x.stock||0}</td><td data-l="Заказать"><input type="number" min="0" inputmode="numeric" value="${+x.qty||1}" data-blqty="${x.id}" style="width:80px"></td>
      <td class="mc-a" style="white-space:nowrap">${x.url?`<a class="btn small" href="${esc(x.url)}" target="_blank" rel="noopener">Заказать ↗</a> `:'<span class="meta">нет ссылки</span> '}<button class="btn small" data-bldel="${x.id}" title="Убрать из списка">✕</button></td></tr>`).join('')}</tbody></table></div>`}`;
  basketBody = body; body = _b; }
  if(PO.mode==='match' && (PO.mscope||'prod')==='prod'){ const L = PO.plist;
    const pic = (u, w=96) => u?`<img referrerpolicy="no-referrer" src="${esc(/\/product-photos\/base\//.test(u)?u.replace('/product-photos/base/','/product-photos/thumb/base/'):/cbu\d*\.alicdn\.com\/img\/ibank/.test(u)&&!/_\d+x\d+/.test(u)?u+'_400x400.jpg':u)}" data-full="${esc(u)}" onerror="if(this.src!==this.dataset.full)this.src=this.dataset.full" loading="lazy" style="width:${w}px;height:${w}px;object-fit:cover;border-radius:10px;background:#eee">`:`<span style="width:${w}px;height:${w}px;border-radius:10px;background:#eee;display:inline-block"></span>`;
    const sug = (kind, x, pid) => `<div class="row" style="justify-content:flex-start;gap:8px;align-items:flex-start;margin-bottom:6px">${pic(x.photo,72)}<div style="min-width:0"><div class="meta" style="max-height:3.6em;overflow:hidden">${esc(noZh(x.title)||'')}</div>
      <div class="meta">${kind==='s'?(x.site==='moon'?'mooncollection.kz':'sunshinejewelry.kz'):(x.refs>1?x.refs+' позиции · заказы №':'заказ №')+x.order_no+' · '+x.qty+' шт.'}${x.url?` · <a href="${esc(x.url)}" target="_blank" rel="noopener">открыть</a>`:''}</div>
      <span class="row" style="gap:4px;justify-content:flex-start;margin-top:4px"><button class="btn small primary" data-pmok="${kind}:${x.ref}:${pid}">✅ Связать</button><button class="btn small" data-pmno="${kind}:${x.ref}">✖ Не он</button></span></div></div>`;
    body = `<div class="card meta" style="margin-bottom:8px">Одна строка — один товар базы. Справа сайт и закуп из Китая. «✅ Связать» — сохранить подсказку, «✖ Не он» — убрать, «✅ Верно» — подтвердить автоматическую связь с сайтом, «🗑 Отвязать» — убрать неправильную.${PO.pn&&PO.pn.check?` Автосвязей с сайтом на проверку: <b>${PO.pn.check}</b>.`:''}</div>
    ${poScopeRow()}
    <div class="filters" style="margin-top:4px">${[['china','1️⃣ База ↔ закуп: подсказки'],['buy','1️⃣ Нет закупа'],['check','2️⃣ База ↔ сайт: подтвердить'],['warn','2️⃣ ⚠️ Не совпадает цвет/категория'],['site','2️⃣ Нет на сайте'],['charms','🧿 Шармы (общий товар): сайт ↔ закуп'],['all','Все']].map(([k,v])=>`<button class="btn small ${(PO.mneed||'all')===k?'primary':''}" data-pomneed="${k}">${v}${k==='charms'?(PO.cn!=null?` (${PO.cn})`:''):PO.pn&&PO.pn[k]!=null?` (${PO.pn[k]})`:''}</button>`).join('')}
      <input id="pm-q" placeholder="Поиск: название или штрихкод" value="${esc(PO.mq||'')}" style="flex:1;min-width:180px"></div>
    ${PO.mneed==='charms'?charmTable(pic):!L?'<div class="empty">Загружаем…</div>':!L.length?'<div class="empty">Подсказок нет</div>':`<div class="scroll"><table class="mc" style="width:100%"><thead><tr><th style="text-align:left">Товар в базе</th><th style="text-align:left">🌐 Сайт</th><th style="text-align:left">🇨🇳 Закуп (Китай)</th></tr></thead><tbody>${L.map(p=>`<tr style="vertical-align:top">
      <td style="min-width:200px"><div class="row" style="justify-content:flex-start;gap:8px;align-items:flex-start">${pic(p.photo)}<div><b>${esc(p.name)}</b><div class="meta">${esc(p.barcode||'')} · ${fmt(+p.price||0)}${+p.sold60>0?` · продано за 60 дн: <b>${p.sold60}</b>`:''}</div></div></div></td>
      <td style="min-width:240px">${(p.sites||[]).map(x=>`<div class="row" style="justify-content:flex-start;gap:8px;align-items:flex-start;margin-bottom:6px">${pic(x.photo,72)}<div class="meta">${x.warn?`<span class="chip bad" style="background:#c0392b;color:#fff">⚠️ ${esc(x.warn)}</span><br>`:''}${['review','auto'].includes(x.st)?'<span class="chip warn">связано автоматически — проверь</span>':'✓ уже связано'} · ${x.site==='moon'?'MOON':'Sunshine'}<br>${x.url?`<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title||'карточка')}</a>`:esc(x.title||'')}<br>${['review','auto'].includes(x.st)?`<button class="btn small primary" style="margin-top:4px" data-pmsok="${x.site}:${x.uid}:${p.id}">✅ Верно</button> `:''}<button class="btn small" style="margin-top:4px" data-pmun="s:${x.site}:${x.uid}">🗑 Отвязать</button></div></div>`).join('')}${(p.ss||[]).map(x=>sug('s',x,p.id)).join('')}${PO.sfind===p.id?`<div style="margin-top:6px"><input id="pm-sq" data-pid="${p.id}" placeholder="Название на сайте" value="${esc(PO.sq||'')}" style="width:100%">
        ${(PO.sfound||[]).map(x=>`<button class="prod" style="width:100%;margin-top:4px" data-pmslink="${x.site}:${x.uid}:${p.id}">${pic(x.photo,56)}<span style="text-align:left"><b>${esc(x.title)}</b><br><span class="meta">${x.site==='moon'?'MOON':'Sunshine'}${x.linked_to?' · сейчас связан с: '+esc(x.linked_to):''}</span></span></button>`).join('')||'<div class="meta">Начните вводить название</div>'}
        <button class="btn small" style="margin-top:4px" data-pmsfind="${p.id}">Закрыть</button></div>`
      :`<button class="btn small" style="margin-top:4px" data-pmsfind="${p.id}" data-name="${esc(p.name)}">🔍 Найти на сайте</button>`}</td>
      <td style="min-width:240px">${(p.buys||[]).map(x=>`<div class="row" style="justify-content:flex-start;gap:8px;align-items:flex-start;margin-bottom:6px">${pic(x.photo,72)}<div class="meta">✓ уже связано · заказ №${esc(String(x.order_no||''))}<br><span style="display:block;max-height:2.4em;overflow:hidden">${esc(noZh(x.title)||'')}</span><button class="btn small" style="margin-top:4px" data-pmun="c:${x.id}">🗑 Отвязать</button></div></div>`).join('')}${p.has_buy&&!(p.buys||[]).length?`<div class="meta">✓ ${p.purchase_url?`<a href="${esc(p.purchase_url)}" target="_blank" rel="noopener">ссылка на закуп</a>`:'есть в заказах'}</div>`:''}${(p.cs||[]).map(x=>sug('c',x,p.id)).join('')}${!p.has_buy&&!(p.cs||[]).length?'<span class="meta">—</span>':''}</td></tr>`).join('')}</tbody></table></div>`}`;
  }
  else if(PO.mode==='match'){ const L = PO.mlist;
    body = `<div class="card meta" style="margin-bottom:8px">Silver сравнил фото из заказов Китая с фото наших товаров и подобрал похожие. Проверьте: если совпало — «✅ Это он», если подходит другой из списка — нажмите на него, если такого у нас нет — «➕ Новый товар».</div>
    ${poScopeRow()}
    ${!L?'<div class="empty">Загружаем…</div>':!L.length?'<div class="empty">Нет позиций на проверку — Silver ещё сравнивает фото или всё уже связано</div>':L.map(m=>{ const c = m.cands||[], pk = c.find(x=>x.id===m.pick);
      return `<div class="card" style="margin-bottom:8px;padding:10px 12px"><div class="row" style="gap:12px;align-items:flex-start;justify-content:flex-start;flex-wrap:wrap">
        <div style="width:130px;text-align:center"><img referrerpolicy="no-referrer" src="${esc(/alicdn/.test(m.photo||'')?(m.photo||'').replace(/(_\d+x\d+.*)?$/,'_400x400.jpg'):(m.photo||''))}" onerror="this.onerror=null;this.src='${esc(m.photo||'')}'" loading="lazy" style="width:130px;height:130px;object-fit:cover;border-radius:10px"><div class="meta">${m.site_card?`${m.site==='moon'?'mooncollection.kz':'sunshinejewelry.kz'}${m.url?` · <a href="${esc(m.url)}" target="_blank" rel="noopener">открыть</a>`:''}`:`Китай · заказ №${m.order_no} · ${m.qty} шт.`}</div></div>
        <div style="flex:1;min-width:220px"><div class="meta" style="margin-bottom:6px">${esc(noZh(m.title)||'')}</div>
          ${pk?`<div class="row" style="justify-content:flex-start;gap:10px"><img referrerpolicy="no-referrer" src="${esc(pk.photo||'')}" loading="lazy" style="width:110px;height:110px;object-fit:cover;border-radius:10px;outline:3px solid var(--ok,#3a9)"><div><b>${esc(pk.name)}</b><div class="meta">${esc(pk.barcode||'')} · ${fmt(+pk.price||0)}</div><div class="meta">совпадение ${Math.round((+m.conf||0)*100)}% · ${esc(m.reason||'')}</div>
            <button class="btn small primary" data-pomatch="${m.poi_id}:link:${pk.id}" style="margin-top:6px">✅ Это он</button></div></div>`:`<div class="meta">${esc(m.reason||'Точного совпадения нет')}</div>`}
          ${c.filter(x=>x.id!==m.pick).length?`<div class="meta" style="margin-top:8px">Другие похожие — нажмите, если это он:</div><div class="row" style="justify-content:flex-start;gap:6px;flex-wrap:wrap">${c.filter(x=>x.id!==m.pick).map(x=>`<button class="btn small" data-pomatch="${m.poi_id}:other:${x.id}" title="${esc(x.name)}" style="padding:2px;display:flex;flex-direction:column;align-items:center;width:84px"><img referrerpolicy="no-referrer" src="${esc(x.photo||'')}" loading="lazy" style="width:76px;height:76px;object-fit:cover;border-radius:8px"><span style="font-size:11px;line-height:1.2;max-height:2.4em;overflow:hidden">${esc(x.name)}</span></button>`).join('')}</div>`:''}
          <div class="row" style="justify-content:flex-start;gap:6px;margin-top:8px"><button class="btn small" data-pomatch="${m.poi_id}:new:">➕ Новый товар</button><button class="btn small" data-pomatch="${m.poi_id}:skip:">Пропустить</button><button class="btn small" data-pomfind="${m.poi_id}">🔍 Найти в базе</button></div>
          ${PO.mfind===m.poi_id?`<div class="stack" style="gap:6px;margin-top:8px"><input id="po-mq" placeholder="Название или штрихкод товара из базы" value="${esc(PO.mq||'')}" autocomplete="off"><div id="po-mq-res" class="row" style="justify-content:flex-start;gap:6px;flex-wrap:wrap">${poMqRes(m.poi_id)}</div></div>`:''}</div></div></div>`; }).join('')}`;
  }
  if(PO.mode==='all') body = paHtml();
  if(PO.mode==='ideas') body = piHtml();
  if(PO.mode==='orders'){ const ed = poEdit() || ['owner','manager','purchaser'].includes(S.me.role);
    body = PO.osub==='ord' ? `<button class="btn small" data-posub="board" style="margin-bottom:8px">← Заказы и треки</button>` + body : pbHtml(ed); }
  if(afMode()){ if(PO.mode==='flow') PO.mode = 'dist'; const ed = poEdit() || ['owner','manager','purchaser'].includes(S.me.role); body = pbScanHtml(ed) + pbPipeHtml(PB.list) + afHtml(); }
  if(PO.mode==='suggest'){
    const A = PO.sug, q = (PO.sq||'').trim().toLowerCase(), cat = PO.scat||'';
    const cats = A ? [...A.reduce((m,p)=>m.set(p.cat,(m.get(p.cat)||0)+1), new Map())].sort((a,b)=>b[1]-a[1]) : [];
    const L = A && A.filter(p => poNd(p) >= Math.max(1,+PO.smin||1) && (!cat || p.cat===cat) && (!q || q.split(/\s+/).every(w => (p.name+' '+p.barcode).toLowerCase().includes(w))));
    const bySup = false, gk = p => bySup ? (p.sup||'') : '';  // без группировки по категориям: один общий список, категория — фильтром
    const groups = L ? [...L.reduce((m,p)=>{ (m.get(gk(p)) || m.set(gk(p), []).get(gk(p))).push(p); return m; }, new Map())].sort((a,b)=> bySup ? ((!a[0])-(!b[0]) || b[1].reduce((s,p)=>s+(+p.need||0),0)-a[1].reduce((s,p)=>s+(+p.need||0),0)) : b[1].length-a[1].length) : [];
    const gTitle = (k, ps) => !bySup ? (cat ? esc(cat) : 'Все товары') : !k ? 'Поставщик не известен' : esc(ps[0].sup_ru && !/[\u4e00-\u9fff]/.test(ps[0].sup_ru) ? ps[0].sup_ru : 'Поставщик из Китая');
    const row = p => `<tr><td data-l="">${thumb(p)}</td><td class="mc-t">${pcl(p.id, esc(p.name))}<br><span class="meta num">${esc(p.barcode)}${p.cost?' · закуп '+fmt(p.cost):''}</span>${p.purchase_url?` · <a href="${esc(p.purchase_url)}" target="_blank" rel="noopener" class="meta">у поставщика ↗</a>`:''}</td>
        <td class="num" data-l="Продано ${PO.sper||30} дн.">${poByStore(p, 'sold', p.sold??p.sold30)}${PO.smode==='ly'?`<br><span class="meta">${p.ly_missing?'прошлого года нет — по последним '+(PO.sper||30)+' дн.: ':'прошлый год ≈ '+(+p.per_day_ly).toLocaleString('ru-RU')+'/день · '}сейчас ≈ ${(+p.per_day_recent).toLocaleString('ru-RU')}/день</span>`:p.per_day!=null?`<br><span class="meta">≈ ${(+p.per_day).toLocaleString('ru-RU')} в день</span>`:''}</td><td class="num" data-l="Остаток" ${p.stock<=0?'style="color:var(--bad)"':''}>${poByStore(p, 'stock', p.stock)}${p.days_left!=null?(()=>{ const d=+p.days_left, c=d<14?'var(--bad,#d44)':d<30?'#e0a020':'var(--ok,#2a8)'; return `<div title="При нынешних продажах остатка хватит на ${d} дн." style="margin-top:3px"><div style="height:8px;width:90px;border-radius:4px;background:var(--soft,rgba(127,127,127,.12));overflow:hidden;margin-left:auto"><div style="width:${Math.max(4,Math.min(100,Math.round(d/60*100)))}%;height:100%;background:${c}"></div></div><span class="meta" style="color:${c}">хватит на ${d} дн.</span></div>`; })():''}</td><td class="num" data-l="Едет">${p.incoming||'—'}</td><td class="num" data-l="Дозаказать"><b>${poNd(p)}</b>${p.need_ast!=null?`<br><span class="meta" style="white-space:nowrap">${PO.scity?`в городе остаток ${PO.scity==='ast'?+p.stock_ast:+p.stock_alm} · продано ${PO.scity==='ast'?+p.sold_ast:+p.sold_alm}`:`Алматы ${+p.need_alm} · Астана ${+p.need_ast}`}</span>`:''}</td>
        <td class="mc-a">${p.purchase_url?`<a class="btn small" href="${esc(p.purchase_url)}" target="_blank" rel="noopener">Открыть у поставщика ↗</a>`:''}</td></tr>`;
    // тепловая таблица: слева продажи по магазинам, справа остатки; больше — зеленее, меньше — краснее
    if(PO.sview==null){ try{ PO.sview = localStorage.getItem('po_sview') || 'heat'; }catch(_){ PO.sview = 'heat'; } }
    const heat = true, HST = (S.allStores||[]).filter(st => (!PO.scity || (PO.scity==='ast') === [4,5,7].includes(+st.id)) && (!PO.sbrand || st.brand===PO.sbrand));   // выбран бренд — магазины другого бренда не показываем
    const HLAB = { 1:'Курм', 2:'ТБ', 3:'Гаг', 4:'Респ', 5:'Дост', 6:'Мун Алм', 7:'Мун Аст' }, hlab = st => PO.sbrand==='moon' ? ([4,5,7].includes(+st.id)?'Аст':'Алм') : (HLAB[st.id] || street(st.address).split(' ')[0].slice(0,5));
    const hv = (p, k, id) => { const b = (p.by_store||{})[id]; return b ? (+b[k]||0) : null; };   // null — товара в этом магазине нет вообще
    const hmax = k => { const v = (L||[]).flatMap(p => HST.map(st => hv(p, k, st.id))).filter(x => x>0).sort((a,b)=>a-b); return Math.max(1, v.length ? v[Math.floor(v.length*0.9)] : 1); };
    const HMS = heat ? hmax('sold') : 1, HMK = heat ? hmax('stock') : 1;
    const hc = (v, m) => { if(v===null) return ''; const x = v<=0 ? 0 : Math.min(1, Math.sqrt(v/m)), h = Math.round(x*120); return `background:hsla(${h},75%,${v<=0?55:45}%,${v<=0?.28:.22+x*.38});`; };
    const hcell = (v, m, first) => { v = v || 0; return `<td class="num" style="${hc(v,m)}text-align:center;vertical-align:middle;padding:2px 3px;width:40px;min-width:34px;font-size:13px;${first?'border-left:3px solid var(--line,rgba(127,127,127,.4));':''}">${v}</td>`; };
    const hrow = (p, G) => { G = G || HST; const so = G.map(st=>hv(p,'sold',st.id)), sk = G.map(st=>hv(p,'stock',st.id)), sum = a => a.reduce((x,y)=>x+(y||0),0);
      const br = p.brand, bg = br==='sunshine' ? 'rgba(255,140,30,.16)' : br==='moon' ? 'rgba(160,110,235,.17)' : br==='both' ? 'linear-gradient(90deg,rgba(160,110,235,.15),rgba(255,140,30,.15))' : '', bc = br==='sunshine' ? '#ff8c1e' : br==='moon' ? '#a06eeb' : br==='both' ? '#d08cb0' : 'transparent';
      return `<tr style="${bg?'background:'+bg:''}"><td data-l="" style="padding:4px;box-shadow:inset 4px 0 0 ${bc}">${p.photo_url?`<img src="${esc(p.photo_url)}" loading="lazy" onerror="this.style.visibility='hidden'" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:8px;display:block">`:'<div style="width:64px;height:64px;border-radius:8px;background:rgba(127,127,127,.12)"></div>'}</td><td style="min-width:220px;max-width:280px;font-size:13.5px;line-height:1.25;vertical-align:middle;padding:4px 8px">${pcl(p.id, esc(p.name))}<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;align-items:center;font-size:11.5px">${p.cat?`<span style="padding:1px 7px;border-radius:7px;${afBgCss('c', p.cat)}">${esc(p.cat)}</span>`:''}${p.purchase_url?`<a href="${esc(p.purchase_url)}" target="_blank" rel="noopener" class="meta" title="Открыть у поставщика">Китай ↗</a>`:''}</div></td>
        ${so.map((v,i)=>hcell(v,HMS,i===0)).join('')}<td class="num" style="text-align:center"><b>${sum(so)}</b></td>
        ${sk.map((v,i)=>hcell(v,HMK,i===0)).join('')}<td class="num" style="text-align:center"><b>${sum(sk)}</b></td>
        <td class="num" style="text-align:center;border-left:3px solid var(--line,rgba(127,127,127,.4))">${p.incoming||'—'}</td><td class="num" style="text-align:center"><b>${poNd(p)}</b></td>${(()=>{ const pd = sum(so)/(+PO.sper||30), st = sum(sk), dd = pd>0 ? Math.floor(st/pd) : null; const c = dd===null ? '' : dd<14 ? 'color:#d33;font-weight:700' : dd<30 ? 'color:#c80;font-weight:600' : ''; return `<td class="num" style="text-align:center;border-left:3px solid var(--line,rgba(127,127,127,.4))">${pd>0 ? (pd>=10?Math.round(pd):pd.toFixed(1).replace('.0','')) : '0'}</td><td class="num" style="text-align:center;${c}">${dd===null ? (st>0?'∞':'—') : dd+' дн.'}</td>`; })()}</tr>`; };
    const hgs = ps => { const g = HST.filter(st => ps.some(p => (p.by_store||{})[st.id])); return g.length ? g : HST; };
    const hhead = (HST) => `<thead><tr><th colspan="2"></th><th colspan="${HST.length+1}" style="text-align:center;border-left:3px solid var(--line,rgba(127,127,127,.4))">Продажи за ${PO.sper||30} дн.</th><th colspan="${HST.length+1}" style="text-align:center;border-left:3px solid var(--line,rgba(127,127,127,.4))">Остатки сейчас</th><th colspan="2" style="text-align:center;border-left:3px solid var(--line,rgba(127,127,127,.4))"></th><th colspan="2" style="text-align:center;border-left:3px solid var(--line,rgba(127,127,127,.4))"></th></tr>
      <tr><th></th><th>Товар</th>${[0,1].map(()=>HST.map((st,i)=>`<th title="${esc(stShort(st))}" style="text-align:center;font-size:11px;font-weight:600;white-space:nowrap;padding:2px 3px;${i===0?'border-left:3px solid var(--line,rgba(127,127,127,.4))':''}">${esc(hlab(st))}</th>`).join('')+'<th style="text-align:center;font-size:11px;padding:2px 3px">Всего</th>').join('')}<th style="text-align:center;font-size:11px;padding:2px 3px;border-left:3px solid var(--line,rgba(127,127,127,.4))"><button data-possort="inc" style="border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer">Едет ${PO.ssort==='inc'?'▼':'<span class="meta">↕</span>'}</button></th><th style="text-align:center;font-size:11px;padding:2px 3px"><button data-possort="need" title="Сколько дозаказать" style="border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer">Заказать ${PO.ssort==='need'?'▼':'<span class="meta">↕</span>'}</button></th><th style="text-align:center;font-size:11px;padding:2px 3px;border-left:3px solid var(--line,rgba(127,127,127,.4))" title="Сколько штук в среднем продаётся в день (по выбранным магазинам)">В день, шт.</th><th style="text-align:center;font-size:11px;padding:2px 3px" title="На сколько дней хватит остатка при таких продажах">Хватит на</th></tr></thead>`;
    const selB = (k, cur, arr) => `<select data-possel="${k}" style="width:auto">${arr.map(([v,t])=>`<option value="${v}" ${String(cur)===String(v)?'selected':''}>${t}</option>`).join('')}</select>`;
    const segB = (k, cur, arr) => `<div class="seg">${arr.map(([v,t])=>`<button data-${k}="${v}" aria-pressed="${String(cur)===String(v)}">${t}</button>`).join('')}</div>`;
    body = `<style>.po-fx .seg button{font-size:12px;padding:3px 8px;min-height:0}.po-fx .meta{font-size:12px}.po-fx select{font-size:12px;height:30px;min-height:0;padding:2px 6px}.po-fx{gap:6px 8px!important;margin-bottom:6px!important}details[data-posgrp]>summary{display:none}details[data-posgrp]{padding:0!important}</style><div class="row po-fx" style="flex-wrap:wrap;justify-content:flex-start;gap:6px 10px;margin-bottom:8px">
      ${selB('poscity', PO.scity||'', [['','Все города'],['alm','Алматы'],['ast','Астана']])}${selB('posbrand', PO.sbrand||'', [['','Все бренды'],['moon','MOON'],['sunshine','Sunshine']])}
      <select id="po-smin" style="width:auto" title="Показать только товары, которых нужно дозаказать не меньше N штук">${[1,2,3,5,10,20].map(v=>`<option value="${v}" ${Math.max(1,+PO.smin||1)===v?'selected':''}>Дозаказ от ${v} шт.</option>`).join('')}</select>
      ${selB('posper', PO.smode==='ly'?'ly':(PO.sper||30), [[30,'Продажи за 30 дн.'],[60,'Продажи за 60 дн.'],[90,'Продажи за 90 дн.'], ...((wuLyReady()||PO.smode==='ly')?[['ly','Год назад']]:[])])}${selB('posdays', PO.sdays||30, [[30,'Запас на 30 дн.'],[45,'Запас на 45 дн.'],[60,'Запас на 60 дн.'],[90,'Запас на 90 дн.']])}
    <input id="po-sq" type="search" placeholder="🔍 Название" value="${esc(PO.sq||'')}" style="width:170px;min-height:0;height:30px;font-size:13px" autocomplete="off">
      <select id="po-scat" style="width:auto;${cat?'outline:2px solid var(--accent,#e0a020)':''}"><option value="">Все категории</option>${cats.map(([c,n])=>`<option value="${esc(c||'')}" ${c===cat?'selected':''}>${esc(c||'без категории')} (${n})</option>`).join('')}</select>
      </div>
    ${!A?'<div class="empty">Считаем…</div>':!L.length?'<div class="empty">Ничего не найдено</div>':groups.map(([c,ps])=>`<details class="card" style="margin-bottom:8px;padding:8px 12px" ${groups.length===1||(PO.sopen||{})[(bySup?'s:':'')+c]?'open':''} data-posgrp="${esc((bySup?'s:':'')+c)}"><summary style="cursor:pointer;font-weight:600">${gTitle(c, ps)} <span class="meta">· ${ps.length} поз. · дозаказать ${ps.reduce((a,p)=>a+poNd(p),0)} шт.</span></summary>
      ${bySup&&c?`<div class="row" style="justify-content:flex-start;gap:6px;flex-wrap:wrap;margin-top:6px">${ps[0].sup_url?`<a class="btn small" href="${esc(ps[0].sup_url)}" target="_blank" rel="noopener">Магазин ↗</a>`:''}${poEdit()?`<button class="btn small primary" data-posupall="${esc(c)}">Сформировать заказ у этого поставщика (${ps.length} поз.)</button>`:''}</div>`:''}
      ${bySup&&!c?'<div class="meta" style="margin-top:6px">У этих товаров нет связи с заказами из Китая — поставщик не определён. Ссылка «у поставщика ↗» ведёт на товар.</div>':''}
      <div class="scroll" style="margin-top:6px">${heat?`<table class="po-heat" style="border-collapse:separate;border-spacing:1px;width:100%">${hhead(hgs(ps))}<tbody>${(PO.ssort?[...ps].sort((a,b)=>(+b[PO.ssort==='inc'?'incoming':'need']||0)-(+a[PO.ssort==='inc'?'incoming':'need']||0)):ps).map(p=>hrow(p, hgs(ps))).join('')}</tbody></table></div><div class="meta" style="font-size:11.5px;margin-top:4px">Зелёный — много, красный — 0.</div>`:''}${heat?'':`<table class="mc"><thead><tr><th></th><th>Товар</th><th>Продано ${PO.sper||30} дн.${PO.smode==='ly'?' / год назад':''}</th><th>Остаток</th><th><button data-possort="inc" style="border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer">Едет ${PO.ssort==='inc'?'▼':'<span class="meta">↕</span>'}</button></th><th><button data-possort="need" style="border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer">Дозаказать ${PO.ssort==='need'?'▼':'<span class="meta">↕</span>'}</button></th><th></th></tr></thead><tbody>${(PO.ssort?[...ps].sort((a,b)=>(+b[PO.ssort==='inc'?'incoming':'need']||0)-(+a[PO.ssort==='inc'?'incoming':'need']||0)):ps).map(row).join('')}</tbody></table></div>`}</details>`).join('')}`;
  }
  if(PO.mode==='sup') body = supHtml();
  if(PO.mode==='an'){
    const A = PO.an, n = v => (+v||0).toLocaleString('ru-RU');
    body = `<div class="filters">${[['month','Этот месяц'],['q','3 месяца'],['year','С начала года']].map(([k,v])=>`<button class="btn small ${PO.anPer===k?'primary':''}" data-poper="${k}">${v}</button>`).join('')}</div>
    ${!A?'<div class="empty">Считаем…</div>':`<div class="pays" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))">
      ${[['Заказов',n(A.orders)],['Закуплено товара',fmt(A.goods||0)],['Карго',fmt(A.cargo||0)],['Штук',n(A.units)],['Заказано, ещё не отправлено',n(A.ordered_units)+' шт.'],['В пути',n(A.transit_units)+' шт.'],['Не получено на сумму',fmt(A.open_goods||0)],['Средний срок доставки',A.lead_days!=null?A.lead_days+' дн.':'—']]
        .map(([k,v])=>`<div class="card"><div class="label">${k}</div><div class="total num" style="font-size:20px">${v}</div></div>`).join('')}</div>
      <h2 style="margin-top:14px">По поставщикам</h2>${(A.by_supplier||[]).length?`<div class="scroll"><table><thead><tr><th>Поставщик</th><th>Заказов</th><th>Товар</th><th>Карго</th></tr></thead><tbody>${A.by_supplier.map(r=>`<tr><td>${esc(r.supplier)}</td><td class="num">${r.orders}</td><td class="num">${fmt(r.goods)}</td><td class="num">${fmt(r.cargo)}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">За период заказов нет</div>'}`}
    <p class="meta">Закуп в рентабельности считается по фактической приёмке на склад; здесь — по оформленным заказам.</p>`;
  }

  if(basketBody) body = '<h3 style="margin:4px 0 6px">🧺 Выбрано на заказ</h3>' + basketBody + '<h3 style="margin:16px 0 6px">Что ещё дозаказать</h3>' + body;
  $('#main').innerHTML = (S.view==='site' ? chainHead() : head) + body;
}

/* ---------- треки карго: отправка из Китая (файлы из WhatsApp «Карго») → приход в Алматы (скан) ---------- */
const TRK = { st:'transit', q:'', list:null, stats:null, msg:'' };
async function trkLoad(){
  const [a, b] = await Promise.all([sb.rpc('cargo_list', { p_status:TRK.st, p_q:TRK.q.trim()||null, p_limit:300 }), sb.rpc('cargo_stats')]);
  if(a.error) toast(errText(a.error)); TRK.list = a.data||[]; TRK.stats = b.data||{};
}
// дата отправки берётся из имени файла (…2026-11-30.xlsx), иначе — сегодня
function trkFileDate(name){ const m = String(name).match(/(20\d\d)[-._](\d{1,2})[-._](\d{1,2})/); if(m) return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;
  const r = String(name).match(/(\d{1,2})[-._](\d{1,2})[-._](20\d\d)/); if(r) return `${r[3]}-${r[2].padStart(2,'0')}-${r[1].padStart(2,'0')}`; return new Date().toLocaleDateString('sv-SE'); }
const TRK_RU = 'ЙЦУКЕНГШЩЗФЫВАПРОЛДЯЧСМИТЬ', TRK_EN = 'QWERTYUIOPASDFGHJKLZXCVBNM';
const trkOk = v => { const t = String(v??'').replace(/\s/g,'').toUpperCase().replace(/[А-ЯЁ]/g, c => { const i = TRK_RU.indexOf(c); return i<0 ? c : TRK_EN[i]; }); return /^[A-Z]{0,4}\d{8,20}$/.test(t) ? t : null; };
async function trkUpload(files, kind){
  await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  const out = []; TRK.msg = 'Загружаю…'; render();
  for(const f of files){ try{
    const wb = XLSX.read(await f.arrayBuffer(), { type:'array', raw:false });
    const tr = new Set(); wb.SheetNames.forEach(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header:1, raw:false, defval:null }).forEach(row => (row||[]).forEach(c => { const t = trkOk(c); if(t) tr.add(t); })));
    if(!tr.size){ out.push(`${f.name}: треков не найдено`); continue; }
    if(kind==='sent'){ const d = trkFileDate(f.name); const { data, error } = await sb.rpc('cargo_sent_upload', { p_tracks:[...tr], p_date:d, p_file:f.name });
      out.push(error ? `${f.name}: ${errText(error)}` : `${f.name}: ${tr.size} треков, отправка ${dshort(d)}, новых ${data.new}`); }
    else { const { data, error } = await sb.rpc('cargo_arrive', { p_tracks:[...tr], p_date:null });
      out.push(error ? `${f.name}: ${errText(error)}` : `${f.name}: принято ${data.all}${data.unknown?`, из них ${data.unknown} не было в отправке`:''}`); }
  }catch(e){ out.push(`${f.name}: не удалось прочитать файл`); } }
  TRK.msg = out.join(' · '); await trkLoad(); render();
}
async function trkScan(v){
  const t = trkOk(v); if(!t){ TRK.msg = 'Это не похоже на трек'; return render(); }
  const { data, error } = await sb.rpc('cargo_arrive', { p_tracks:[t], p_date:null });
  TRK.msg = error ? errText(error) : `✅ ${t} — получено${data.unknown?' (этого трека не было в отправке)':''}`;
  await trkLoad(); if(S.view==='po' && (PO.mode==='orders' || afMode())){ await pbLoad(); await afLoad(); } render(); const el = document.getElementById('trk-scan'); if(el){ el.value=''; el.focus(); }
}
function trkPoHtml(id){ const D = (TRK.items||{})[id]; if(!D) return '<div class="meta" style="flex-basis:100%">Загружаем заказ…</div>'; const o = D.order||{}, L = D.items||[];
  return `<div style="flex-basis:100%;border-top:1px solid var(--line);padding-top:8px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:6px"><span class="meta">Заказ ${esc(o.number||o.ext_no||'')}${o.supplier&&!/[\u4e00-\u9fff]/.test(o.supplier)?' · '+esc(o.supplier):''} · от ${dshort(o.created_at)}${o.received_at?' · получен '+dshort(o.received_at):''} · ${L.length} поз., ${L.reduce((a,i)=>a+(+i.qty||0),0)} шт.</span>${tabHas('po')&&!(S.view==='po'&&PO.mode==='orders')?`<button class="btn small" data-trkgo="${esc(o.number||o.ext_no||'')}" data-trkgoid="${o.id}">Открыть в Закупе →</button>`:''}</div>
  <div class="list" style="margin-top:6px">${L.map(i=>`<div class="prod" style="grid-template-columns:44px minmax(0,1fr) auto">${thumb(i)}<span>${i.product_id?`<b>${pcl(i.product_id, esc(i.name||''))}</b><br><span class="meta num">${esc(i.barcode||'')}</span>`:`<span class="chip zero">не связан</span> ${(nm => `<span title="${esc(nm)}">${esc(nm.length>45?nm.slice(0,45)+'…':nm)}</span>`)(/[\u4e00-\u9fff]/.test(i.name||'')?'товар из Китая':(i.name||''))}${i.item_id&&(poEdit()||['owner','manager','purchaser'].includes(S.me.role))?(PO.lnk&&PO.lnk.item===i.item_id?`<div class="stack" style="gap:4px;margin-top:6px"><input id="po-lnk-q" placeholder="Штрихкод, артикул или название в нашей базе" value="${esc(PO.lnk.q)}" autocomplete="off">${PO.lnk.found.slice(0,6).map(p=>`<button class="prod" data-polink="${i.item_id}:${p.id}">${thumb(p)}<span><b>${esc(p.name)}</b><br><span class="meta num">${esc(p.barcode)}</span></span><span class="price num">${fmt(p.price)}</span></button>`).join('')}</div>`:`<br><button class="btn small" data-polinkopen="${i.item_id}" style="margin-top:4px">🔍 Найти и связать</button>`):''}`}</span><span class="num">${i.qty} шт.</span></div>`).join('')}</div></div>`; }
document.addEventListener('click', async e => { const b = e.target.closest && e.target.closest('[data-trkpo],[data-trkgo]'); if(!b) return;
  if(b.dataset.trkgo!=null){ PO.mode='orders'; PO.filter='all'; PO.oq=b.dataset.trkgo; PO.openO = PO.openO||{}; PO.openO[b.dataset.trkgoid]=true; S.view='po'; render(); scrollTo(0,0); await loadPo(); render(); return; }
  const id = b.dataset.trkpo; TRK.open = TRK.open===id ? null : id; TRK.items = TRK.items||{}; render();
  if(TRK.open && !TRK.items[id]){ const { data, error } = await sb.rpc('cargo_po_items', { p_po:id }); if(error) return toast(errText(error)); TRK.items[id] = data||{items:[]}; render(); } });
function trkHtml(){
  const s = TRK.stats||{}, L = TRK.list, ed = poEdit() || ['owner','manager','purchaser'].includes(S.me.role);
  const seg = [['transit',`🚚 В пути (${s.transit||0})`],['received',`✅ Получено (${s.received||0})`],['unknown',`❓ Принято без отправки (${s.unknown||0})`],['all','Все']];
  const row = r => `<div class="card row" style="gap:10px;flex-wrap:wrap;padding:10px 12px">
    <b style="font-family:monospace;min-width:150px">${esc(r.track)}</b>
    <span class="chip ${r.status==='received'?'':'warn'}">${r.status==='received'?'получено':r.status==='transit'?'в пути':'нет в отправке'}</span>
    <span class="meta" style="flex:1">${r.sent?'отправлено '+dshort(r.sent):''}${r.arrived?' · пришло '+dshort(r.arrived)+(r.who?' ('+esc(r.who)+')':''):''}${r.days!=null?` · в пути ${r.days} дн.`:''}</span>${r.po?`<button class="btn small" data-trkpo="${r.po.id}">📦 Заказ ${esc(r.po.number||r.po.ext_no||'')} ${(TRK.open===r.po.id)?'▾':'▸'}</button>`:'<span class="meta">заказ не найден</span>'}
    ${ed&&r.arrived?`<button class="btn small" data-trkundo="${esc(r.track)}">отменить приход</button>`:''}${r.po&&TRK.open===r.po.id?trkPoHtml(r.po.id):''}</div>`;
  return `${ed?`<div class="card" style="margin-bottom:10px">
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <label class="btn small primary" style="cursor:pointer">⬆ Отправка из Китая: файлы из группы «Карго» (можно несколько)<input type="file" id="trk-sent" accept=".xlsx,.xls,.csv" multiple hidden></label>
        <label class="btn small" style="cursor:pointer">⬆ Приход: файл сканов<input type="file" id="trk-arr" accept=".xlsx,.xls,.csv" multiple hidden></label></div>
      <div class="row" style="gap:8px;margin-top:8px"><input id="trk-scan" placeholder="Приход в Алматы: отсканируйте трек и Enter" style="flex:1" autocomplete="off"></div>
      <div class="meta" style="margin-top:6px">Дата отправки берётся из названия файла. Скан трека отмечает посылку полученной сегодня.</div>
      ${TRK.msg?`<div class="meta" style="margin-top:6px">${esc(TRK.msg)}</div>`:''}</div>`:''}
    ${s.late?`<div class="card meta" style="margin-bottom:8px">⚠ ${s.late} посылок в пути больше 3 недель</div>`:''}
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px"><div class="seg" style="display:inline-flex;flex-wrap:wrap">${seg.map(([k,v])=>`<button data-trkst="${k}" aria-pressed="${TRK.st===k}">${v}</button>`).join('')}</div>
      <input id="trk-q" placeholder="Поиск по треку" value="${esc(TRK.q)}" style="max-width:220px"></div>
    ${L===null?'<p class="meta">Загрузка…</p>':L.length?L.map(row).join(''):'<p class="meta">Пусто</p>'}`;
}
/* общая таблица «Заказы и треки»: заказы и треки карго вместе — видно заказы без трека и треки без заказа */
const PB = { f:'all', q:'', list:null };
async function pbLoad(){ const { data, error } = await sb.rpc('po_cargo_board', { p_filter:PB.f, p_q:PB.q.trim()||null }); if(error) toast(errText(error)); PB.list = data||[]; }
/* путь заказа: из Китая до полки — сколько заказов на каждом этапе */
const pbLate = r => pbStage(r)==='cargo' && r.sent && (Date.now()-new Date(r.sent))/864e5 > 20;
const pbStage = r => r.kind==='track' ? (r.arrived?'':'cargo') : r.status==='received' ? 'done' : r.arrived ? afOrdStage(r.id) : r.sent ? 'cargo' : (r.tracks||[]).length ? 'tocargo' : 'ordered';
function pbPipeHtml(L){ if(!L || !L.length) return '';
  const S1 = [['ordered','📝','Заказано','продавец ещё не отправил'],['tocargo','🚚','Едет до карго','трек есть, в карго ещё не пришло'],['cargo','✈️','Карго в пути','отправлено из Китая в Казахстан'],['arrived','📦','Пришло','Наташа: связать с базой, создать карточку или общий товар'],['nom','🏷','Номенклатура','Анна: название, штрихкод, розничная цена — и «ОК»'],['dist','🏬','Распределение','разложить по магазинам и отправить'],['done','✅','Принято','лежит в магазинах']];
  const c = {}, u = {}, late = L.filter(pbLate).length;
  for(const r of L){ const k = pbStage(r); if(!k) continue; c[k] = (c[k]||0)+1; u[k] = (u[k]||0)+(+r.units||0); }
  return `<div style="display:flex;gap:4px;align-items:stretch;overflow-x:auto;margin-bottom:10px;padding-bottom:2px">${S1.map(([k,ico,t,tip],i)=>`${i?'<div style="align-self:center;opacity:.4">➜</div>':''}<button class="card" data-pbstage="${k}" title="${tip}${u[k]?' · '+u[k].toLocaleString('ru-RU')+' шт.':''} — нажмите, чтобы открыть" style="flex:1;min-width:84px;text-align:center;cursor:pointer;padding:8px 4px;${(PO.mode==='orders'&&PB.stage===k)||(k==='arrived'&&PO.mode==='come')||(k===PO.mode&&(k==='nom'||k==='dist'))?'outline:2px solid var(--accent,#6b5bd6)':''}"><div style="font-size:20px">${ico}</div><div class="num" style="font-size:20px;font-weight:700">${c[k]||0}</div><div class="meta" style="font-size:12px">${t}</div></button>`).join('')}</div>${late?`<button class="btn small" data-pbstage="late" style="margin:-4px 0 8px;color:var(--bad,#d44);border-color:var(--bad,#d44);${PB.stage==='late'?'outline:2px solid var(--bad,#d44)':''}">⚠️ ${late} ${late===1?'посылка идёт':late<5?'посылки идут':'посылок идут'} из Китая дольше 20 дней — ${PB.stage==='late'?'показаны ниже':'показать какие'}</button>`:''}`; }
document.addEventListener('click', async e => { const b = e.target.closest && e.target.closest('[data-pbstage]'); if(!b) return; const k = b.dataset.pbstage;
  if(k==='arrived' || k==='nom' || k==='dist'){ PO.mode = k==='arrived' ? 'come' : k; PB.stage = ''; AF.sel = {}; AF.grp = null; render(); await loadPo(); return render(); }
  if(afMode()){ PO.mode = 'orders'; PB.stage = k; render(); await loadPo(); return render(); }
  PB.stage = PB.stage===k ? '' : k; render(); });
function pbScanHtml(ed){ return ed?`<div class="card" style="margin-bottom:8px"><div class="row" style="gap:8px;flex-wrap:wrap"><input id="trk-scan" placeholder="📦 Пришла посылка: отсканируйте трек и Enter — заказ уйдёт в «Пришло»" style="flex:1;min-width:220px" autocomplete="off"><label class="btn small" style="cursor:pointer">⬆ Отправка из Китая (файлы «Карго»)<input type="file" id="trk-sent" accept=".xlsx,.xls,.csv" multiple hidden></label></div>${TRK.msg?`<div class="meta" style="margin-top:6px">${esc(TRK.msg)}</div>`:''}</div>`:''; }
function pbHtml(ed){
  const F = [['open','Заказано и в пути'],['notrack','Заказы без трека'],['all','Все']], L = PB.list;
  const st = r => r.kind==='track' ? (r.arrived?'<span class="chip">📦 пришло '+dshort(r.arrived)+'</span>':'<span class="chip warn">🚚 карго'+(r.sent?' с '+dshort(r.sent)+' · '+Math.round((Date.now()-new Date(r.sent))/864e5)+' дн.':'')+'</span>')
    : r.status==='received' ? '<span class="chip ok">✅ принят</span>' : r.arrived ? '<span class="chip ok">📦 пришло '+dshort(r.arrived)+' — '+({ arrived:'связать', nom:'номенклатура', dist:'распределение' }[afOrdStage(r.id)]||'в приёмке')+'</span>'
    : r.sent ? '<span class="chip warn">🚚 карго с '+dshort(r.sent)+' · '+Math.round((Date.now()-new Date(r.sent))/864e5)+' дн.</span>' : (r.tracks||[]).length ? '<span class="chip">едет до карго</span>' : '<span class="chip zero">нет трека</span>';
  const row = r => r.kind==='track'
    ? `<tr><td><span class="chip zero">заказ не найден</span></td><td class="meta">${r.who?'принял(а) '+esc(r.who):'—'}</td><td style="font-family:monospace;font-size:12px">${esc(r.track)}</td><td>${st(r)}</td><td><button class="btn small" data-pbpers="${esc(r.track)}" title="Личная посылка, не для Silver — убрать из списка">🙈 Личное</button></td></tr>`
    : `<tr><td><b>№${esc(String(r.number))}</b> <span class="meta">${r.source==='alibaba'?'Alibaba':'Китай'} · ${dshort(r.created)}</span></td><td class="meta"><div class="pb-sup" title="${esc(noZh(r.supplier)||'')}">${noZh(r.supplier)?esc(noZh(r.supplier))+' · ':''}${r.n} поз. · ${r.units} шт.${r.unl?` · <span style="color:var(--bad)">не связано ${r.unl}</span>`:''}</div></td><td style="font-family:monospace;font-size:12px" title="${esc((r.tracks||[]).map(t=>t.track).join(', '))}">${(r.tracks||[]).length ? esc(r.tracks[0].track)+((r.tracks.length>1)?` <span class="meta">+${r.tracks.length-1}</span>`:'') : '—'}</td><td>${st(r)}</td><td><button class="btn small" data-trkpo="${r.id}">${TRK.open===r.id?'▾ свернуть':'▸ открыть'}</button>${r.status!=='received'&&r.status!=='cancelled'?` <button class="btn small" data-pbpo="${r.id}" title="Личный товар, не для магазинов: закрыть заказ без оприходования на склад">${PB.arm===r.id?'Точно? Ещё раз':'🙈'}</button>`:''}</td></tr>${TRK.open===r.id?`<tr><td colspan="5">${trkPoHtml(r.id)}</td></tr>`:''}`;
  return `${pbScanHtml(ed)}
  ${pbPipeHtml(L)}
  <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">${PB.stage?`<button class="btn small" data-pbstage="">✕ показать все</button>`:''}<input id="pb-q" placeholder="🔍 Заказ, трек, поставщик + Enter" value="${esc(PB.q)}" style="max-width:240px"></div>
  ${L===null?'<p class="meta">Загрузка…</p>':!L.length?'<p class="meta">Пусто</p>':`<style>.pb-sup{max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pb-tbl td,.pb-tbl th{padding:3px 8px!important;white-space:nowrap;vertical-align:middle}.pb-tbl .chip{font-size:11.5px;padding:1px 7px}.pb-tbl .btn.small{padding:2px 8px;min-height:0;font-size:12px}</style><div class="scroll"><table class="pb-tbl"><thead><tr><th>Заказ</th><th>Поставщик и товары</th><th>Трек</th><th>Где сейчас</th><th></th></tr></thead><tbody>${(PB.stage==='late'?L.filter(pbLate):PB.stage?L.filter(r=>pbStage(r)===PB.stage):L).map(row).join('')}</tbody></table></div>`}`;
}
document.addEventListener('click', async e => { if(S.view!=='po' || PO.mode!=='orders') return;
  const f = e.target.closest && e.target.closest('[data-pbf]'); if(f){ PB.f = f.dataset.pbf; PB.list = null; render(); await pbLoad(); render(); return; }
  const po = e.target.closest && e.target.closest('[data-pbpo]'); if(po){ const id = po.dataset.pbpo;
    if(PB.arm!==id){ PB.arm = id; render(); setTimeout(() => { if(PB.arm===id){ PB.arm = null; render(); } }, 5000); return; }   // защита от случайного нажатия: второе нажатие подтверждает
    PB.arm = null; po.disabled = true; const { data, error } = await sb.rpc('po_set_personal', { p_order:id }); if(error){ po.disabled = false; return toast(errText(error)); }
    toast('Заказ №'+(data&&data.number)+' закрыт как личный — на склад не оприходован'); await pbLoad(); render(); return; }
  const pp = e.target.closest && e.target.closest('[data-pbpers]'); if(pp){ pp.disabled = true; const { error } = await sb.rpc('cargo_set_personal', { p_track:pp.dataset.pbpers, p_on:true }); if(error){ pp.disabled = false; return toast(errText(error)); } toast('Скрыто как личная посылка'); await pbLoad(); render(); return; }
  const o = e.target.closest && e.target.closest('[data-pbopen]'); if(o){ PO.osub = 'ord'; PO.filter = 'all'; PO.oq = o.dataset.pbopen; PO.openO = PO.openO||{}; render(); await loadPo(); const x = (PO.list||[]).find(z=>String(z.number)===o.dataset.pbopen); if(x) PO.openO[x.id] = true; render(); } });
document.addEventListener('keydown', async e => { if(e.key!=='Enter' || e.target.id!=='pb-q') return; e.preventDefault(); PB.q = e.target.value; PB.list = null; render(); await pbLoad(); render(); });
const trkOn = () => (S.view==='po' && (PO.mode==='tracks' || PO.mode==='orders' || afMode())) || (S.view==='wh' && S.wmode==='tracks');
document.addEventListener('click', async e => { if(!trkOn()) return;
  const a = e.target.closest && e.target.closest('[data-trkst]'); if(a){ TRK.st = a.dataset.trkst; TRK.list = null; render(); await trkLoad(); render(); return; }
  const u = e.target.closest && e.target.closest('[data-trkundo]'); if(u){ const { error } = await sb.rpc('cargo_undo_arrive', { p_track:u.dataset.trkundo }); if(error) toast(errText(error)); await trkLoad(); render(); } });
document.addEventListener('keydown', async e => { if(!trkOn() || e.key!=='Enter') return;
  if(e.target.id==='trk-scan'){ e.preventDefault(); await trkScan(e.target.value); }
  else if(e.target.id==='trk-q'){ e.preventDefault(); TRK.q = e.target.value; await trkLoad(); render(); } });

/* ---------- приёмка посылок: Наташа (сверка, карточки, бренд) → Анна (название, цена, этикетки) → раскладка по магазинам → магазины подтверждают ---------- */
const AF = { list:null, ed:{} };
/* путь посылки после прихода: «Пришло» (Наташа связывает или создаёт карточку) → «Номенклатура» (Анна: название, штрихкод, розница, «ОК») → «Распределение» (по магазинам, «Отправить») */
const afMode = () => ['flow','come','nom','dist'].includes(PO.mode);
const afCur = () => PO.mode==='come' ? 'come' : PO.mode==='nom' ? 'nom' : 'dist';
const afStage2 = i => !i.product_id ? 'come' : (i.nom || afBad(i.name) || !(+i.price>0) || !i.barcode) ? 'nom' : 'dist';
function afOrdStage(id){ const o = (AF.list||[]).find(x=>x.id===id); if(!o) return 'arrived'; const it = o.items||[];
  return it.some(i=>!i.product_id) ? 'arrived' : it.some(i=>afStage2(i)==='nom') ? 'nom' : 'dist'; }
const afMissC = d => [[!d.b, 'бренд'], [!d.c, 'категория'], [!d.col, 'цвет'], [!d.mat, 'материал']].filter(x=>x[0]).map(x=>x[1]);
async function afPhoto(file, iid){
  try{ const img = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = URL.createObjectURL(file); });
    const k = Math.min(1, 1200/Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width*k); c.height = Math.round(img.height*k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    const path = `po/${Date.now()}-${iid.slice(0,8)}.jpg`;
    const { error } = await sb.storage.from('product-photos').upload(path, blob, { contentType:'image/jpeg', upsert:true }); if(error) throw error;
    const url = sb.storage.from('product-photos').getPublicUrl(path).data.publicUrl;
    afDrSet(iid, 'ph', url); for(const o of AF.list||[]) for(const i of o.items||[]) if(i.item_id===iid) i.photo = url;
    toast('Фото добавлено'); render();
  }catch(err){ toast('Фото не загрузилось: '+errText(err)); } }
async function afLoad(){ const { data, error } = await sb.rpc('arrival_flow'); if(error) toast(errText(error)); AF.list = data||[]; }
const afBad = n => !n || n==='Без названия' || /[一-鿿]/.test(n);
function afStage(o){ return o.unlinked>0 ? 1 : (o.noname>0 || o.noprice>0) ? 2 : 3; }
/* Приёмка посылок — одна большая таблица, как в базе: один товар — одна строка. Ничего не прыгает и не прячется после сохранения */
function afMain(br){ const el = (S.stores||[]).filter(st => !br || br==='both' || st.brand===br); return (el[0] || (S.stores||[])[0] || {}).id || S.store; }
function afAlloc(o, i){
  const al = (AF.al ||= {}); if(al[i.item_id]) return al[i.item_id];
  const H = AF.hint, P = H && i.product_id && H.products && H.products[i.product_id], br = i.product_id ? ((P && P.brand) || i.brand) : (afDraft(i).b || '');
  let el = (S.stores||[]).filter(st => !br || br==='both' || st.brand===br); if(!el.length) el = S.stores||[];
  const st = (P && P.st) || {}, bal = id => Math.max(0, +((st[id]||[])[0])||0), dem = id => { const v = st[id]||[]; return (+v[1]||0) + (+v[2]||0)/2; };
  const hasHist = el.some(x => dem(x.id) > 0), w = {};
  const SW = { 6:1.2, 7:0.8 };   // MOON: Алматы 60%, Астана 40%
  el.forEach(x => { w[x.id] = (hasHist ? dem(x.id) + 0.5 : 1) * (SW[x.id]||1); });   // новый товар — поровну по магазинам своего бренда (MOON 60/40)
  const W = Object.values(w).reduce((a,v)=>a+v,0), total = i.qty + el.reduce((a,x)=>a+bal(x.id),0), need = {};
  el.forEach(x => { need[x.id] = Math.max(0, total*w[x.id]/W - bal(x.id)); });
  const A = allocSplit(i.qty, Object.values(need).some(v=>v>0) ? need : w);
  const out = Object.fromEntries(Object.entries(A).filter(([,v])=>v>0).map(([k,v]) => [+k, v]));
  return Object.keys(out).length ? out : { [afMain(br)]: i.qty };
}
const afDr = id => { if(!AF.dr){ try{ AF.dr = JSON.parse(localStorage.getItem('af_dr')||'{}'); }catch(_){ AF.dr = {}; } } return AF.dr[id] || {}; };
const afDrSet = (id, k, v) => { afDr(id); (AF.dr[id] ||= {})[k] = v; try{ localStorage.setItem('af_dr', JSON.stringify(AF.dr)); }catch(_){} };
const afMatGuess = t => { t = String(t||'').toLowerCase(); if(/925|s925|серебр|silver/.test(t)) return 'Серебро 925'; if(/нерж|титан|сталь|steel|钢/.test(t)) return 'Нержавейка'; if(/жемчуг|pearl|珍珠/.test(t)) return 'Жемчуг'; if(/мельхиор/.test(t)) return 'Мельхиор'; if(/кож|leather|皮/.test(t)) return 'Кожа'; if(/пластик|акрил|смол|resin|acrylic|塑料|亚克力/.test(t)) return 'Пластик'; if(/мед|латун|сплав|alloy|copper|合金|铜/.test(t)) return 'Мед сплав'; return ''; };
// черновик несвязанной строки: что вписали руками, а пустое — угадываем по названию поставщика
// строка рабочей базы без штрихкода с той же ссылкой на закуп (если вариантов несколько — по цвету)
const afOffer = i => { const u = String(i.supplier_url||''); return (u.match(/offer\/(\d+)/)||u.match(/_(\d{8,})\.html/)||[])[1] || ''; };
function afBase(i){ const L = (AF.base||{})[afOffer(i)]; if(!L || !L.length) return null; if(L.length===1) return L[0];
  const g = colorRu([i.title_ru, i.spec].filter(Boolean).join(' ')) || '', m = L.filter(x => (x.color||'').toLowerCase()===g.toLowerCase()); return (m.length ? m : L)[0]; }
const afDraft = i => { const d = afDr(i.item_id), src = [i.title_ru, i.spec].filter(Boolean).join(' '), B = afBase(i) || {};
  const bc = B.cat ? (((PO.cats||[]).find(c => c.name.toLowerCase()===B.cat.toLowerCase())||{}).id) : null;
  return { bc:B.barcode||null, n:d.n||'', b:d.b || B.brand || '', c:d.c ?? (bc!=null ? String(bc) : catGuess(i.title_ru||'')), col:d.col ?? (B.color || colorRu(src) || ''), mat:d.mat ?? (B.material || afMatGuess(src)), p:d.p||'', cost:B.cost||null, fromBase:!!B.offer }; };
const afMiss = d => [[!d.n || afBad(d.n), 'название'], [!d.b, 'бренд'], [!d.c, 'категория'], [!d.col, 'цвет'], [!d.mat, 'материал'], [!(+d.p>0), 'розница']].filter(x=>x[0]).map(x=>x[1]);
function afMkRefresh(iid){ const o = (AF.list||[]).find(x=>(x.items||[]).some(i=>i.item_id===iid)), i = o && o.items.find(x=>x.item_id===iid), b = document.querySelector(`[data-afmk$="|${iid}"]`); if(!i || !b) return;
  const m = afMissC(afDraft(i)); b.disabled = !!m.length; b.textContent = m.length ? `＋ Карточка ${4-m.length}/4` : '＋ Создать карточку'; b.title = m.length ? 'Не хватает: '+m.join(', ') : 'Всё заполнено — создать карточку и связать'; }
// цветокодинг: категория, цвет и материал — каждый своим оттенком, как в рабочей базе
const AF_CATH = { 'серьги':330, 'браслеты':175, 'кольца':275, 'колье':215, 'цепочки':200, 'подвески':30, 'кулоны':30, 'броши':95, 'часы':250, 'заколки':55, 'ободки':55, 'резинки':55, 'наборы':15, 'брелоки':130, 'пирсинг':300 };
function afBg(kind, v){ v = String(v||'').toLowerCase().trim(); if(!v) return '';
  const hs = (h, s=70, l=55, a=.28) => `hsla(${h},${s}%,${l}%,${a})`;
  if(kind==='c'){ const k = Object.keys(AF_CATH).find(x => v.startsWith(x.slice(0,5))); let h = k!=null ? AF_CATH[k] : [...v].reduce((a,c)=>(a*31+c.charCodeAt(0))%360, 7); return hs(h); }
  if(kind==='col'){ if(/роз\S* зол/.test(v)) return 'linear-gradient(135deg,rgba(240,170,160,.55),rgba(220,140,130,.35))'; if(/зол/.test(v)) return 'linear-gradient(135deg,rgba(245,200,80,.6),rgba(200,150,40,.4))';
    if(/серебр|сталь|металл/.test(v)) return 'linear-gradient(135deg,rgba(215,220,228,.55),rgba(150,158,170,.4))'; if(/черн/.test(v)) return 'rgba(20,20,24,.75)'; if(/бел|жемч|молоч/.test(v)) return 'rgba(250,248,240,.55)';
    if(/красн|бордо/.test(v)) return hs(355,75,50,.4); if(/розов/.test(v)) return hs(330,75,65,.4); if(/син|голуб/.test(v)) return hs(210,75,55,.4); if(/зелен|изумруд/.test(v)) return hs(140,60,45,.4); if(/фиол|сирен/.test(v)) return hs(275,60,60,.4); if(/коричн|беж|корич/.test(v)) return hs(30,45,45,.4);
    if(/цветн|мульти|разн/.test(v)) return 'linear-gradient(90deg,rgba(255,90,90,.35),rgba(255,210,60,.35),rgba(80,200,120,.35),rgba(80,140,255,.35))'; return hs([...v].reduce((a,c)=>(a*31+c.charCodeAt(0))%360, 3), 50, 55, .25); }
  if(kind==='mat'){ if(/925|серебр/.test(v)) return hs(200,60,70,.35); if(/нерж|сталь|титан/.test(v)) return hs(215,15,60,.4); if(/мед|сплав|латун/.test(v)) return hs(22,70,50,.38); if(/пласт|акрил|смол/.test(v)) return hs(150,55,50,.32);
    if(/жемч/.test(v)) return 'rgba(250,244,230,.5)'; if(/мельх/.test(v)) return hs(190,20,65,.4); if(/кож/.test(v)) return hs(25,45,35,.45); return hs(60,10,55,.3); }
  return ''; }
const afBgCss = (k, v) => { const b = afBg(k, v); return b ? `background:${b};` : ''; };
function afTint(el){ const d = el.dataset||{}, key = d.afp || d.afd; if(!key) return; const k = key.split('|')[1]; if(!['c','col','mat'].includes(k)) return;
  const v = k==='c' ? ((PO.cats||[]).find(c=>String(c.id)===String(el.value))||{}).name : el.value; el.style.background = afBg(k, v) || ''; }
const AF_MATS = ['Нержавейка','Мед сплав','Серебро 925','Пластик','Жемчуг','Мельхиор','Кожа','другой'];
// выпадающий список вместо ввода руками: значения в нижнем регистре, как уже лежат в базе; нестандартное старое значение тоже показываем
const afOpts = (list, v, ph) => { const cur = String(v||'').trim().toLowerCase(), L = list.map(x=>x.toLowerCase()); if(cur && !L.includes(cur)) L.unshift(cur);
  return `<option value="">${ph}</option>` + L.map(x=>`<option value="${esc(x)}" ${x===cur?'selected':''}>${esc(x)}</option>`).join(''); };
const afSt = i => !i.product_id ? 'link' : (afBad(i.name) || !(+i.price>0)) ? 'name' : 'ok';
function afEst(o, i){ const units = (o.items||[]).reduce((a,x)=>a+x.qty,0), rt = (o.currency||'KZT')==='KZT' ? 1 : (+o.rate_now||+o.rate||1);
  return Math.round(poLanded(i.price_cur!=null ? +i.price_cur : (+i.unit_cost||0)/(+o.rate||1), rt, o.delivery_pct??10, o.cargo, units)); }
async function afHintLoad(){ if(!PO.cats){ const { data } = await sb.from('categories').select('id,name').eq('hidden',false).order('name'); PO.cats = data||[]; }
  { const { data } = await sb.from('base_drafts').select('offer,brand,cat,material,color,cost,barcode').limit(5000); AF.base = {}; for(const x of data||[]) if(x.offer) (AF.base[x.offer] ||= []).push(x); }
  const pids = [...new Set((AF.list||[]).flatMap(o=>(o.items||[]).map(i=>i.product_id)).filter(Boolean))];
  if(!pids.length){ AF.hint = { products:{}, stores:{} }; return; }
  const { data } = await sb.rpc('po_alloc_hint', { p_products:pids }); AF.hint = data || { products:{}, stores:{} }; }
function afHtml(){
  const L = AF.list; if(L===null) return '<p class="meta">Загрузка…</p>';
  const cur = afCur(), ST = S.stores||[], R = L.flatMap(o => (o.items||[]).map(i => ({ o, i }))).filter(r => afStage2(r.i)===cur), f = 'all', q = (AF.q||'').trim().toLowerCase();
  if(!R.length) return `<p class="meta">${cur==='come' ? 'Пришедших и не связанных товаров нет. Посылка появится здесь, когда её трек отсканируют.' : cur==='nom' ? 'Новых карточек, которые ждут названия, штрихкода и цены, нет.' : 'Товаров, готовых к распределению по магазинам, нет.'}</p>`;
  const showAl = cur==='dist';
  const cnt = { all:R.length, link:R.filter(r=>afSt(r.i)==='link').length, name:R.filter(r=>afSt(r.i)==='name').length, ok:R.filter(r=>afSt(r.i)==='ok').length };
  const FB = AF.fb||'', FC = AF.fc||'', FCO = AF.fcol||'', FM = AF.fm||'';
  const V = R.filter(r => { if(!(f==='all' || afSt(r.i)===f) || (q && ![r.i.name, r.i.title_ru, r.i.barcode, '№'+r.o.number].join(' ').toLowerCase().includes(q))) return false;
    if(!FB && !FC && !FCO && !FM) return true; const v = afVal(r.i);
    return (!FB || (FB==='none' ? !v.b : v.b===FB)) && (!FC || (FC==='none' ? !v.c : String(v.c)===FC)) && (!FCO || (v.col||'').toLowerCase()===FCO) && (!FM || (v.mat||'').toLowerCase()===FM.toLowerCase()); });
  const uniq = k => [...new Set(R.map(r => (afVal(r.i)[k]||'').toLowerCase()).filter(Boolean))].sort();
  const fsel = (id, cur, opts, all) => `<select id="${id}" class="af-f" style="${cur?'outline:2px solid var(--accent,#e0a020)':''}"><option value="">${all}</option>${opts.map(([v,t])=>`<option value="${esc(v)}" ${String(cur)===String(v)?'selected':''}>${esc(t)}</option>`).join('')}</select>`;
  const lim = AF.lim || 100, H = AF.hint;
  const bal = (pid, sid) => { const v = H && H.products && H.products[pid] && (H.products[pid].st||{})[sid]; return v ? (+v[0]||0) : 0; };
  const BL = 'border-left:2px solid var(--line,rgba(127,127,127,.35));', stk = 'position:sticky;left:0;z-index:1;background:var(--surface,var(--bg,#fff));';
  const unl = (o, i) => { const po = (PO.list||[]).find(x=>x.id===o.id), pi = po && (po.items||[]).find(x=>x.item_id===i.item_id), lnk = PO.lnk && PO.lnk.item===i.item_id;
    const cands = ((pi && pi.candidates) || []).slice(0,3), t = noZh(i.title_ru) || 'товар из Китая';
    return `<input data-afd="${i.item_id}|n" value="${esc(afDr(i.item_id).n||'')}" placeholder="${esc(t.slice(0,40))}" title="От поставщика: ${esc(t)}" style="width:100%">
      <div class="af-act"><span class="chip zero" style="font-size:10px;padding:0 5px" title="Не связан с базой. От поставщика: ${esc(t)}">не связан</span>${afBase(i)?'<span class="chip" style="font-size:10px;padding:0 5px;background:rgba(80,170,255,.18)" title="Бренд, категория, цвет, материал и себестоимость подставлены из рабочей базы (строка без штрихкода с той же ссылкой на закуп)">из базы</span>':''}${!pi ? '<span class="meta">…</span>' : `${!lnk?`<button class="af-lk" data-polinkopen="${i.item_id}" title="Найти в нашей базе">🔍 Найти</button>${poEdit()?(m => `<button class="af-lk af-mk" data-afmk="${o.id}|${i.item_id}" ${m.length?'disabled':''} title="${m.length?'Не хватает: '+m.join(', '):'Всё заполнено — создать карточку и связать'}">${m.length?`＋ Карточка ${4-m.length}/4`:'＋ Создать карточку'}</button>`)(afMissC(afDraft(i))):''}<button class="af-lk" data-afgrp="${i.item_id}" title="Общий товар: несколько цветов или моделей в одной карточке «в асс» (как шармы)">🧺 Общий</button>`:''}${pi.suggest?`<button class="af-lk" data-polink="${i.item_id}:${pi.suggest.id}" title="Связать с «${esc(pi.suggest.name)}»">🔗 ${esc(pi.suggest.name.slice(0,14))}</button>`:''}${cands.slice(0,1).map(p=>`<button class="af-lk" data-polink="${i.item_id}:${p.id}" title="Связать с «${esc(p.name)}»">🔗 ${esc((p.name||'').slice(0,14))}</button>`).join('')}`}</div>
      ${lnk?`<div class="stack" style="gap:4px;margin-top:4px"><input id="po-lnk-q" placeholder="Штрихкод, артикул или название в нашей базе" value="${esc(PO.lnk.q)}" autocomplete="off">
        ${PO.lnk.found.slice(0,6).map(p=>`<button class="prod" data-polink="${i.item_id}:${p.id}">${thumb(p)}<span><b>${esc(p.name)}</b><br><span class="meta num">${esc(p.barcode)}</span></span><span class="price num">${fmt(p.price)}</span></button>`).join('')}</div>`:''}`; };
  const afVal = i => { if(i.product_id) return { b:i.brand||'', c:i.category_id??'', col:i.color||'', mat:i.material||'' }; const d = afDraft(i); return { b:d.b||'', c:d.c||'', col:d.col||'', mat:d.mat||'' }; };
  const afAttr = (o, i) => { const L = !!i.product_id, dr = L ? {} : afDraft(i), k = (f) => L ? `data-afp="${i.product_id}|${f}"` : `data-afd="${i.item_id}|${f}"`;
    const br = L ? (i.brand||'') : (dr.b||''), cat = L ? (i.category_id??'') : (dr.c||''), col = L ? (i.color||'') : (dr.col||''), mat = L ? (i.material||'') : (dr.mat||''), pr = L ? (e => e.p ?? (+i.price>0?i.price:''))(AF.ed[i.product_id]||{}) : (dr.p||'');
    return `<td><div class="af-2"><select ${k('b')} style="width:128px;${br?'':'outline:1px solid #e0a020'}">${[['','Бренд…'],['moon','MOON'],['sunshine','Sunshine'],['both','Оба']].map(([v,t])=>`<option value="${v}" ${br===v?'selected':''}>${t}</option>`).join('')}</select>
        <select ${k('c')} style="width:128px;${afBgCss('c', ((PO.cats||[]).find(c=>String(c.id)===String(cat))||{}).name)}"><option value="">Категория…</option>${(PO.cats||[]).map(c=>`<option value="${c.id}" ${String(cat)===String(c.id)?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div></td>
      <td><div class="af-2"><select ${k('col')} style="width:118px;${afBgCss('col', col)}">${afOpts(COLORS_RU, col, 'Цвет…')}</select><select ${k('mat')} style="width:118px;${afBgCss('mat', mat)}">${afOpts(AF_MATS, mat, 'Материал…')}</select></div></td>
      <td><div class="af-2">${afCur()==='come'?'':`<input ${k('p')} type="number" min="0" inputmode="numeric" value="${esc(pr)}" placeholder="розница ₸" title="Розничная цена" style="width:92px">`}
        <input data-afcost="${i.item_id}" type="number" min="0" inputmode="numeric" value="${i.cost_manual!=null?esc(i.cost_manual):(!L && dr.cost ? esc(dr.cost) : '')}" placeholder="≈ ${afEst(o,i)}" title="Себестоимость. Пусто — посчитаем сами: цена × курс + доставка (≈ ${afEst(o,i)} ₸)" style="width:92px"></div></td>`; };
  const row = ({ o, i }) => { const A = afAlloc(o, i), sum = Object.values(A).reduce((a,v)=>a+(+v||0),0), e = AF.ed[i.product_id] || {}, s = afSt(i);
    const img = i.photo ? `<img src="${esc(i.photo)}" referrerpolicy="no-referrer" loading="lazy" onerror="this.style.visibility='hidden'" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:8px;display:block">` : '<div style="width:64px;height:64px"></div>';
    const br = i.product_id ? i.brand : afDraft(i).b, bg = br==='sunshine' ? 'rgba(255,140,30,.16)' : br==='moon' ? 'rgba(160,110,235,.17)' : br==='both' ? 'linear-gradient(90deg,rgba(160,110,235,.15),rgba(255,140,30,.15))' : '', bc = br==='sunshine' ? '#ff8c1e' : br==='moon' ? '#a06eeb' : br==='both' ? '#d08cb0' : 'transparent';
    return `<tr data-afrow="${i.item_id}" style="${bg?'background:'+bg:''}">
      <td style="${stk}padding:4px;box-shadow:inset 4px 0 0 ${bc}">${cur==='come'?`<label style="display:block;cursor:pointer;position:relative" title="Нажмите, чтобы загрузить своё фото">${img}<span style="position:absolute;right:0;bottom:0;font-size:13px;background:var(--surface,#fff);border-radius:6px;padding:0 3px">📷</span><input type="file" accept="image/*" data-afph="${i.item_id}" hidden></label><label style="display:flex;gap:3px;align-items:center;font-size:11px;margin-top:3px;cursor:pointer" title="Выбрать для общего товара"><input type="checkbox" data-afsel="${i.item_id}" ${(AF.sel||{})[i.item_id]?'checked':''} style="width:14px;height:14px;min-height:0">общий</label>`:img}</td>
      <td style="${stk}left:72px;width:250px;min-width:250px;max-width:250px">${i.product_id ? `<input data-afname="${i.product_id}" value="${esc(e.n ?? (afBad(i.name)?'':(i.name||'')))}" placeholder="Название по-русски" style="width:100%">
        <div class="af-sub num" style="display:flex;gap:4px;align-items:center"><input data-afp="${i.product_id}|bc" value="${esc(i.barcode||'')}" title="Штрихкод: вставьте из Wipon или нажмите «↻ новый»" style="height:22px;width:120px;font-size:11px;padding:0 5px;border-radius:5px"><button class="af-lk" data-afbcnew="${i.product_id}" title="Присвоить новый штрихкод">↻ новый</button><span class="chip ok" style="font-size:10px;padding:0 5px">связан</span></div>` : unl(o, i)}</td>
      ${afAttr(o, i)}
      <td class="num" style="text-align:center"><b>${i.qty}</b>${s==='ok'?`<div><button class="af-lk" style="margin-top:4px" data-labels='${esc(JSON.stringify([{n:i.name,b:i.barcode,p:+i.price,q:i.qty}]))}' title="Напечатать этикетки на этот товар — столько, сколько пришло">🏷 ${i.qty}</button></div>`:''}</td>
      ${showAl?ST.map((st,k)=>{ const v = i.product_id ? bal(i.product_id, st.id) : null; return `<td style="${k===0?BL:''}"><div class="af-al"><input data-afal="${o.id}|${i.item_id}|${st.id}" class="${+A[st.id]>0?'on':''}" type="number" min="0" inputmode="numeric" value="${+A[st.id]||''}" placeholder="–">${v?`<span class="af-has num" title="Уже лежит в этом магазине">есть ${v}</span>`:''}</div></td>`; }).join('')+`<td class="num" id="afsum-${i.item_id}" style="text-align:center;font-weight:600;${sum!==i.qty?'color:var(--bad,#d44)':''}">${sum}</td>`:''}
      <td class="meta" style="white-space:nowrap">№${esc(o.number)}</td></tr>`; };
  const ready = L.filter(o => (o.items||[]).every(i => afStage2(i)==='dist'));
  const rcv = L.map(o => { const it = o.items||[], b = it.filter(i=>afSt(i)==='link').length, n = it.filter(i=>afSt(i)==='name').length, u = it.reduce((a,i)=>a+i.qty,0);
    return !b && !n ? `<button class="btn small primary" data-afrcv="${o.id}">✓ Принять №${esc(o.number)} · ${u} шт.</button>` : `<span class="chip ${b?'zero':'warn'}" title="${b?'не связано с базой: '+b:''}${b&&n?'; ':''}${n?'без названия или цены: '+n:''}">№${esc(o.number)} · ${b?'не связано '+b:''}${b&&n?', ':''}${n?'нет назв./цены '+n:''}</span>`; }).join(' ');
  const lab = V.filter(r=>afSt(r.i)==='ok').map(r=>r.i);   // этикетки — только по строкам, которые сейчас видны (фильтры, поиск)
  const chip = (k, t) => `<button data-aff="${k}" aria-pressed="${f===k}">${t} <b>${cnt[k]}</b></button>`;
  return `<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;margin-bottom:6px">
      <div class="meta" style="font-weight:600">${cur==='come' ? '📦 Пришло — свяжите с базой, создайте карточку или отметьте общий товар' : cur==='nom' ? '🏷 Номенклатура — название, штрихкод и розничная цена, потом «ОК» по посылке' : '🏬 Распределение — сколько в какой магазин'}: <b>${R.length}</b> поз.</div>
      <input id="af-q" type="search" placeholder="🔍 Название, штрихкод, №заказа" value="${esc(AF.q||'')}" style="flex:1;min-width:140px;height:32px" autocomplete="off">
      ${fsel('af-fb', FB, [['moon','MOON'],['sunshine','Sunshine'],['both','Оба'],['none','без бренда']], 'Бренд: все')}
      ${fsel('af-fc', FC, [...(PO.cats||[]).map(c=>[String(c.id), c.name]), ['none','без категории']], 'Категория: все')}
      ${fsel('af-fcol', FCO, uniq('col').map(x=>[x,x]), 'Цвет: все')}
      ${fsel('af-fm', FM, uniq('mat').map(x=>[x,x]), 'Материал: все')}
      ${FB||FC||FCO||FM?`<button class="af-lk" id="af-freset">✕ сбросить фильтры</button>`:''}
      ${showAl?'<button class="btn small" id="af-hint" title="Разложить заново по бренду, остаткам и продажам">✨ Разложить</button>':''}${cur==='come'&&Object.keys(AF.sel||{}).length?`<button class="btn small primary" data-afgrpopen="1">🧺 Общий товар для выбранных (${Object.keys(AF.sel).length})</button>`:''}
      ${lab.length?`<button class="btn small" data-labels='${esc(JSON.stringify(lab.map(i=>({n:i.name,b:i.barcode,p:+i.price,q:1}))))}' title="По одной этикетке на каждый товар из видимых строк — образец или для полки">🏷 По 1 шт. (${lab.length})</button>${lab.reduce((a,i)=>a+i.qty,0)<=400?`<button class="btn small" data-labels='${esc(JSON.stringify(lab.map(i=>({n:i.name,b:i.barcode,p:+i.price,q:i.qty}))))}' title="Столько этикеток, сколько пришло штук">🏷 На все штуки (${lab.reduce((a,i)=>a+i.qty,0)})</button>`:`<span class="meta" title="Сузьте фильтром или поиском: например, один заказ (№…) или одна категория">на все штуки — сузьте список до 400 шт.</span>`}`:''}<span class="af-lk" style="cursor:help" title="Всё сохраняется само, когда уходите из клетки. Не связанный товар: «Найти» в базе или заполните строку и нажмите «Создать карточку». Себестоимость пусто — посчитаем по цене поставщика, курсу и доставке. Справа — сколько в какой магазин положить, «есть N» — уже лежит в магазине. Раскладка предложена по бренду и продажам.">ⓘ</span></div>
    <datalist id="po-colors">${COLORS_RU.map(c=>`<option value="${c}">`).join('')}</datalist><datalist id="af-mats">${AF_MATS.map(c=>`<option value="${c}">`).join('')}</datalist>
    
    <style>.af-tbl td{padding:3px 5px;vertical-align:middle;border-bottom:1px solid var(--line,rgba(127,127,127,.2))}
      .af-tbl th{padding:6px;font-weight:600;font-size:12px;white-space:nowrap}
      .af-tbl input,.af-tbl select{height:30px;padding:2px 7px;font-size:13px;border-radius:7px}
      .af-sub{font-size:11px;color:var(--muted,#888);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .af-act{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;align-items:center}
      .af-lk{border:1px solid var(--line,rgba(127,127,127,.35));background:transparent;color:inherit;border-radius:999px;padding:1px 8px;font-size:11px;line-height:18px;flex:none;cursor:pointer;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
      .af-lk:hover{border-color:var(--accent,#e0a020)} .af-mk{background:var(--accent,#e0a020);color:var(--accent-fg,#000);border-color:transparent;font-weight:600} .af-mk:disabled{background:transparent;color:var(--muted,#888);border-color:var(--line,rgba(127,127,127,.35));font-weight:500;cursor:not-allowed}
      .af-2{display:flex;flex-direction:column;gap:3px} .af-f{height:32px;padding:2px 8px;font-size:13px;border-radius:7px;max-width:130px} .af-al{display:flex;flex-direction:column;align-items:center;gap:1px}
      .af-tbl .af-al input{width:36px;height:26px;text-align:center;padding:0 2px;background:transparent;border:1px dashed rgba(127,127,127,.3);box-shadow:none;-moz-appearance:textfield}
      .af-al input::-webkit-outer-spin-button,.af-al input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
      .af-al input::placeholder{color:rgba(127,127,127,.45)}
      .af-tbl .af-al input.on{background:rgba(224,160,32,.22);border:1px solid var(--accent,#e0a020);font-weight:700}
      .af-has{font-size:10px;line-height:11px;color:var(--muted,#888);white-space:nowrap}</style>
    <div class="scroll" style="max-height:calc(100vh - 200px);min-height:300px;overflow:auto;border:1px solid var(--line,rgba(127,127,127,.3));border-radius:8px">
    <table class="af-tbl" style="border-collapse:collapse;font-size:13px;min-width:100%"><thead style="position:sticky;top:0;z-index:2;background:var(--surface,var(--bg,#fff))">
      <tr><th style="${stk}" rowspan="2"></th><th style="${stk}left:72px" rowspan="2">Товар</th><th rowspan="2">Бренд<br><span class="meta" style="font-weight:400">категория</span></th><th rowspan="2">Цвет<br><span class="meta" style="font-weight:400">материал</span></th><th rowspan="2">${cur==='come'?'Себестоимость ₸':'Розница ₸<br><span class="meta" style="font-weight:400">себестоимость</span>'}</th><th rowspan="2">Пришло</th>
        ${showAl?`<th colspan="${ST.length}" style="text-align:center;${BL}">Куда положить, шт. <span class="meta" style="font-weight:400">· «есть N» — уже лежит в магазине</span></th><th rowspan="2">Σ</th>`:''}<th rowspan="2">Заказ</th></tr>
      <tr>${showAl?ST.map((st,k)=>`<th style="font-size:11px;font-weight:500;text-align:center;white-space:nowrap;${k===0?BL:''}">${esc(stShort(st))}</th>`).join(''):''}</tr></thead>
      <tbody>${V.slice(0, lim).map(row).join('')}</tbody></table></div>
    ${V.length>lim?`<button class="btn small" id="af-more" style="margin-top:6px">Показать ещё (${V.length-lim})</button>`:''}
    ${!V.length?'<p class="meta">Ничего не найдено</p>':''}
    ${cur==='come' ? `${AF.grp?afGrpHtml():''}<p class="meta" style="margin-top:8px">Связанный или созданный товар уходит дальше сам: новая карточка — в «Номенклатуру» к Анне, уже знакомый товар — сразу в «Распределение».</p>`
    : cur==='nom' ? (() => { const os = L.map(o => ({ o, it:(o.items||[]).filter(i=>afStage2(i)==='nom') })).filter(x=>x.it.length);
      return `<div class="card" style="margin-top:10px;padding:10px 12px"><b>Номенклатура готова?</b> <span class="meta">— проверьте название, штрихкод и розничную цену и нажмите «ОК» по посылке. Товары уйдут в «Распределение».</span>
      <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:8px;margin-top:8px">${os.map(x=>`<button class="btn small primary" data-afnomok="${x.o.id}">✓ ОК №${esc(x.o.number)} · ${x.it.length} поз.</button>`).join('')}</div></div>`; })()
    : (() => { const SS = {}; ready.forEach(o => (o.items||[]).forEach(i => Object.entries(afAlloc(o,i)).forEach(([sid,v]) => { SS[sid] = (SS[sid]||0) + (+v||0); }))); const tot = Object.values(SS).reduce((a,v)=>a+v,0);
      return `<div class="card" style="margin-top:10px;padding:10px 12px"><b>Отправить в магазины</b> <span class="meta">— готовые товары из ${ready.length} заказ(ов) уйдут <b>одной приёмкой в каждый магазин</b>, по колонкам «Куда положить»</span>
      <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;margin-top:6px">${ST.filter(st=>SS[st.id]).map(st=>`<span class="chip">${esc(stShort(st))}: <b>${SS[st.id]}</b> шт.</span>`).join('') || '<span class="meta">Пока нечего отправлять</span>'}</div>
      <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:8px;margin-top:8px"><button class="btn primary" id="af-send" ${ready.length?'':'disabled'}>📦 Отправить в магазины${tot?` (${tot} шт.)`:''}</button>${L.length>ready.length?`<span class="meta">Ещё не готовы ${L.length-ready.length} заказ(ов): часть их товаров ещё в «Пришло» или «Номенклатуре». Их уже связанные товары можно разложить заранее — отправятся, когда посылка будет готова целиком.</span>`:''}</div>
      <p class="meta" style="margin:6px 0 0">⚠️ Товар, который уже приняли в магазин через Wipon, второй раз не отправляйте — остаток задвоится.</p></div>`; })()}`;
}
function afGrpHtml(){ const G = AF.grp, sel = Object.keys(AF.sel||{});
  return `<div class="card" style="margin-top:10px;padding:10px 12px;border:2px solid var(--accent,#e0a020)"><div class="row" style="justify-content:space-between"><b>🧺 Общий товар для ${sel.length} поз.</b><button class="btn small" data-afgrpclose="1">✕</button></div>
    <div class="meta" style="margin:4px 0 8px">Несколько цветов или моделей — в одну карточку «в асс», как шармы. Найдите существующий общий товар или создайте новый.</div>
    <input id="af-gq" placeholder="🔍 Название общего товара, например «шарфы» или «шармы»" value="${esc(G.q||'')}" autocomplete="off" style="width:100%">
    <div class="stack" style="gap:4px;margin-top:6px">${G.found===null?'<div class="meta">Ищем…</div>':(G.found||[]).map(p=>`<button class="prod" data-afgrplink="${p.id}">${thumb(p)}<span><b>${esc(p.name)}</b><br><span class="meta num">${esc(p.barcode||'')}</span></span><span class="price num">${fmt(p.price)}</span></button>`).join('') || '<div class="meta">Не нашли — создайте новый ниже</div>'}</div>
    <div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap"><input id="af-gname" placeholder="Название нового, например «Шарфы в асс»" value="${esc(G.name||'')}" style="flex:1;min-width:200px"><button class="btn small primary" data-afgrpnew="1">＋ Создать общий товар</button></div>
    <div class="meta" style="margin-top:4px">Бренд, категория, цвет и материал возьмутся из первой выбранной строки — заполните их там.</div></div>`; }
async function afGrpFind(){ const G = AF.grp; if(!G) return; G.found = null; render(); const { data, error } = await sb.rpc('po_group_find', { p_q:(G.q||'').trim()||null }); if(error) toast(errText(error)); if(AF.grp===G){ G.found = data||[]; render(); const el = document.getElementById('af-gq'); if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); } } }
async function afGrpLink(pid){ const ids = Object.keys(AF.sel||{}); let bad = 0;
  for(const iid of ids){ const { error } = await sb.rpc('po_link_item', { p_item:iid, p_product:pid }); if(error){ bad++; toast(errText(error)); } }
  AF.sel = {}; AF.grp = null; return ids.length - bad; }
document.addEventListener('change', e => { if(S.view!=='po' || !afMode()) return; const d = e.target.dataset || {};
  if(d.afsel){ AF.sel ||= {}; if(e.target.checked) AF.sel[d.afsel] = 1; else delete AF.sel[d.afsel]; render(); }
  if(d.afph && e.target.files && e.target.files[0]) afPhoto(e.target.files[0], d.afph); });
document.addEventListener('input', e => { if(S.view!=='po' || !afMode() || !AF.grp) return;
  if(e.target.id==='af-gq'){ AF.grp.q = e.target.value; clearTimeout(AF.gT); AF.gT = setTimeout(afGrpFind, 350); }
  if(e.target.id==='af-gname') AF.grp.name = e.target.value; });
document.addEventListener('click', async e => { if(S.view!=='po' || !afMode()) return; const t = e.target.closest && e.target.closest('[data-afgrp],[data-afgrpopen],[data-afgrpclose],[data-afgrplink],[data-afgrpnew],[data-afnomok]'); if(!t) return; const d = t.dataset;
  if(d.afgrp){ AF.sel ||= {}; AF.sel[d.afgrp] = 1; AF.grp = AF.grp || { q:'', name:'', found:[] }; render(); afGrpFind(); setTimeout(()=>{ const el = document.getElementById('af-gq'); if(el) el.scrollIntoView({ block:'center', behavior:'smooth' }); }, 80); return; }
  if(d.afgrpopen){ AF.grp = AF.grp || { q:'', name:'', found:[] }; render(); return afGrpFind(); }
  if(d.afgrpclose){ AF.grp = null; return render(); }
  if(d.afgrplink){ t.disabled = true; await sb.rpc('po_mark_group', { p_product:d.afgrplink }); const n = await afGrpLink(d.afgrplink); toast(`Связано с общим товаром: ${n} поз.`); await afLoad(); await afHintLoad(); return render(); }
  if(d.afgrpnew){ const ids = Object.keys(AF.sel||{}); if(!ids.length) return toast('Отметьте строки галочкой «общий»');
    const o = (AF.list||[]).find(x=>(x.items||[]).some(i=>i.item_id===ids[0])), i = o && o.items.find(x=>x.item_id===ids[0]); if(!i) return;
    const dr = afDraft(i), miss = afMissC(dr); if(miss.length) return toast('В первой выбранной строке не хватает: '+miss.join(', '));
    let name = (AF.grp.name||'').trim(); if(!name) return toast('Напишите название общего товара'); if(!/в асс/i.test(name)) name += ' в асс';
    t.disabled = true;
    const { data, error } = await sb.rpc('product_save', { p:{ name, price:0, barcode:null, brand:dr.b, category_id:dr.c?+dr.c:null, color:dr.col||null, material:dr.mat||null, photo_url:afDr(i.item_id).ph||i.photo||null, purchase_url:i.supplier_url||null, supplier:o.supplier||null } });
    if(error){ t.disabled = false; return toast(errText(error)); }
    await sb.rpc('po_card_new', { p_product:data.id, p_group:true });
    S.catalog.push([data.id, data.barcode, '', name, 0, i.photo||'', dr.c?+dr.c:null]);
    const n = await afGrpLink(data.id); toast(`Создан общий товар «${name}», связано ${n} поз. — ушло в «Номенклатуру»`); await afLoad(); await afHintLoad(); return render(); }
  if(d.afnomok){ const o = (AF.list||[]).find(x=>x.id===d.afnomok); if(!o) return;
    const pids = [...new Set((o.items||[]).filter(i=>afStage2(i)==='nom').map(i=>i.product_id).filter(Boolean))];
    t.disabled = true; const { error } = await sb.rpc('po_nom_ok', { p_products:pids });
    if(error){ t.disabled = false; return toast(errText(error)); }
    toast(`№${o.number}: номенклатура готова — товары ушли в «Распределение»`); await afLoad(); await afHintLoad(); return render(); }
});
async function afReceive(id){
  const o = (AF.list||[]).find(x=>x.id===id); if(!o) return 'заказ не найден';
  const items = (o.items||[]).map(i => ({ item_id:i.item_id, alloc:Object.entries(afAlloc(o,i)).filter(([,v])=>+v>0).map(([s,v])=>({ store:+s, qty:+v })) }));
  const main = +((items.flatMap(x=>x.alloc)[0]||{}).store) || S.store;
  const { error } = await sb.rpc('po_receive', { p_id:id, p_items:items, p_rate:(o.currency||'KZT')==='KZT' ? 1 : (+o.rate_now||+o.rate), p_store:main });
  return error ? errText(error) : null;
}
document.addEventListener('click', async e => { if(S.view!=='po' || !afMode()) return; const t = e.target.closest && e.target.closest('[data-aff],[data-afrcv],[data-afrcvall],[data-afmk],#af-hint,#af-more'); if(!t) return;
  if(t.dataset.afmk){ const [oid, iid] = t.dataset.afmk.split('|'), o = AF.list.find(x=>x.id===oid), i = o && o.items.find(x=>x.item_id===iid); if(!i) return;
    const dr = afDraft(i), po = (PO.list||[]).find(x=>x.id===oid), pi = po && (po.items||[]).find(x=>x.item_id===iid), miss = afMissC(dr);
    if(miss.length) return toast('Не хватает: '+miss.join(', ')); if(/[\u4e00-\u9fff]/.test((dr.col||'')+(dr.mat||''))) return toast('Цвет и материал — по-русски');
    let name = (dr.n||'').trim(); if(!name || afBad(name)) name = 'Без названия';
    t.disabled = true;
    const { data, error } = await sb.rpc('product_save', { p:{ name, price:+dr.p||0, barcode:dr.bc||null, brand:dr.b, category_id:dr.c?+dr.c:null, color:dr.col||null, material:dr.mat||null, photo_url:afDr(iid).ph||(pi&&pi.supplier_photo)||i.photo||null, purchase_url:(pi&&pi.purchase_url)||i.supplier_url||null, supplier:o.supplier||null } });
    if(error){ t.disabled = false; return toast(errText(error)); }
    const l = await sb.rpc('po_link_item', { p_item:iid, p_product:data.id }); if(l.error){ t.disabled = false; return toast(errText(l.error)); }
    await sb.rpc('po_card_new', { p_product:data.id, p_group:false });
    S.catalog.push([data.id, data.barcode, '', name, +dr.p||0, (pi&&pi.supplier_photo)||'', dr.c?+dr.c:null]);
    delete AF.dr[iid]; try{ localStorage.setItem('af_dr', JSON.stringify(AF.dr)); }catch(_){}
    if(i.cost_manual==null && dr.cost) await sb.rpc('po_item_cost', { p_item:iid, p_cost:+dr.cost });
    toast('Карточка создана — ушла в «Номенклатуру» к Анне'); await afLoad(); await afHintLoad(); return render(); }
  if(t.dataset.aff){ AF.f = t.dataset.aff; AF.lim = 100; return render(); }
  if(t.id==='af-more'){ AF.lim = (AF.lim||100) + 100; return render(); }
  if(t.id==='af-hint'){ AF.al = {}; await afHintLoad(); toast('Разложено заново по бренду, остаткам и продажам'); return render(); }
  const ids = t.dataset.afrcvall ? (AF.list||[]).filter(o => (o.items||[]).every(i=>afStage2(i)==='dist')).map(o=>o.id) : [t.dataset.afrcv];
  const off = ids.flatMap(id => { const o = AF.list.find(x=>x.id===id); return (o.items||[]).filter(i => Object.values(afAlloc(o,i)).reduce((a,v)=>a+(+v||0),0)!==i.qty).map(()=>o.number); });
  if(off.length && t.dataset.sure!=='1'){ t.dataset.sure = '1'; t.textContent = `Раскладка не совпадает с пришедшим (${off.length} поз.) — всё равно принять?`; return; }
  t.disabled = true; let ok = 0; const bad = [];
  for(const id of ids){ const err = await afReceive(id); if(err) bad.push('№'+(AF.list.find(x=>x.id===id)||{}).number+': '+err); else ok++; }
  toast(ok ? `Принято заказов: ${ok}` + (bad.length?` · не приняты: ${bad.join('; ')}`:'') : bad.join('; '));
  await afLoad(); await afHintLoad(); render(); });
document.addEventListener('input', e => { if(S.view!=='po' || !afMode()) return; const d = e.target.dataset || {};
  if(e.target.id==='af-q'){ AF.q = e.target.value; clearTimeout(AF.qT); AF.qT = setTimeout(()=>{ render(); const el = document.getElementById('af-q'); if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 350); return; }
  if(d.afname) (AF.ed[d.afname] ||= {}).n = e.target.value;
  if(d.afp && d.afp.endsWith('|p')) (AF.ed[d.afp.split('|')[0]] ||= {}).p = e.target.value;
  if(d.afd){ const [iid, k] = d.afd.split('|'); if(e.target.tagName!=='SELECT'){ afDrSet(iid, k, e.target.value); afMkRefresh(iid); } }
  if(d.afal){ const [oid, iid, sid] = d.afal.split('|'), o = AF.list.find(x=>x.id===oid), i = o && o.items.find(x=>x.item_id===iid); if(!i) return;
    const A = { ...afAlloc(o,i) }; A[sid] = Math.max(0, parseInt(e.target.value)||0); AF.al[iid] = A; e.target.classList.toggle('on', A[sid]>0);
    const s = Object.values(A).reduce((a,v)=>a+(+v||0),0), c = document.getElementById('afsum-'+iid); if(c){ c.textContent = s; c.style.color = s!==i.qty ? 'var(--bad,#d44)' : ''; } }
});
document.addEventListener('change', e => { if(S.view!=='po' || !afMode()) return; const m = { 'af-fb':'fb', 'af-fc':'fc', 'af-fcol':'fcol', 'af-fm':'fm' }[e.target.id]; if(!m) return; AF[m] = e.target.value; AF.lim = 100; render(); });
document.addEventListener('input', e => { if(S.view==='po' && afMode()) afTint(e.target); });
document.addEventListener('change', e => { if(S.view==='po' && afMode()) afTint(e.target); });
document.addEventListener('click', async e => { if(S.view!=='po' || !afMode()) return; const t = e.target.closest && e.target.closest('#af-send,[data-afbcnew]'); if(!t) return;
  if(t.dataset.afbcnew){ if(t.dataset.sure!=='1'){ t.dataset.sure = '1'; t.textContent = 'точно новый?'; return; }
    const { error } = await sb.rpc('product_quick_set', { p_id:t.dataset.afbcnew, p_name:null, p_price:null, p_brand:null, p_category:null, p_color:null, p_material:null, p_barcode:'' });
    if(error) return toast(errText(error)); toast('Присвоен новый штрихкод'); await afLoad(); return render(); }
  const ready = (AF.list||[]).filter(o => (o.items||[]).every(i => afStage2(i)==='dist')); if(!ready.length) return;
  if(t.dataset.sure!=='1'){ t.dataset.sure = '1'; t.textContent = `Точно отправить ${ready.length} заказ(ов) в магазины? Нажмите ещё раз`; return; }
  t.disabled = true; t.textContent = 'Отправляю…';
  const orders = ready.map(o => ({ id:o.id, rate:(o.currency||'KZT')==='KZT' ? 1 : (+o.rate_now||+o.rate), items:(o.items||[]).map(i => ({ item_id:i.item_id, alloc:Object.entries(afAlloc(o,i)).filter(([,v])=>+v>0).map(([s,v])=>({ store:+s, qty:+v })) })) }));
  const { data, error } = await sb.rpc('po_receive_batch', { p_orders:orders });
  if(error){ t.disabled = false; t.dataset.sure = ''; t.textContent = '📦 Отправить в магазины'; return toast(errText(error)); }
  const nm = id => { const st = (S.stores||[]).find(x=>+x.id===+id); return st ? stShort(st) : id; };
  toast('Отправлено: ' + (data||[]).map(x => nm(x.store)+' '+(+x.units)+' шт.').join(', '));
  AF.al = {}; await afLoad(); await afHintLoad(); render(); });
document.addEventListener('click', e => { if(S.view==='po' && afMode() && e.target.id==='af-freset'){ AF.fb = AF.fc = AF.fcol = AF.fm = ''; render(); } });
document.addEventListener('change', async e => { if(S.view!=='po' || !afMode()) return; const d = e.target.dataset || {}, el = e.target;
  const mark = (ok, msg) => { el.style.outline = ok ? '2px solid var(--ok,#2a8)' : '2px solid var(--bad,#d44)'; setTimeout(()=>{ el.style.outline=''; }, 1500); if(!ok) toast(msg); };
  if(d.afd){ const [iid, k] = d.afd.split('|'); afDrSet(iid, k, el.value); if(k==='b'){ delete (AF.al||{})[iid]; render(); } else afMkRefresh(iid); return; }
  if(d.afname || d.afp){ const [pid, f] = d.afname ? [d.afname, 'n'] : d.afp.split('|'), v = el.value.trim();
    if(f==='n' && (!v || afBad(v))) return mark(false, 'Напишите название по-русски');
    if((f==='col' || f==='mat') && /[\u4e00-\u9fff]/.test(v)) return mark(false, 'По-русски, пожалуйста');
    const P = { p_id:pid, p_name:null, p_price:null, p_brand:null, p_category:null, p_color:null, p_material:null, p_barcode:null };
    if(f==='bc'){ if(!v) return mark(false, 'Пусто — нажмите «↻ новый», чтобы присвоить новый штрихкод'); P.p_barcode = v; const { error } = await sb.rpc('product_quick_set', P); if(error) return mark(false, errText(error));
      for(const o of AF.list||[]) for(const i of o.items||[]) if(i.product_id===pid) i.barcode = v.replace(/\s/g,''); return mark(true); }
    if(f==='n') P.p_name = v; if(f==='p') P.p_price = +v||null; if(f==='b') P.p_brand = v||null; if(f==='c') P.p_category = v?+v:null; if(f==='col') P.p_color = v; if(f==='mat') P.p_material = v;
    const { error } = await sb.rpc('product_quick_set', P);
    if(error) return mark(false, errText(error));
    for(const o of AF.list||[]) for(const i of o.items||[]) if(i.product_id===pid){ if(f==='n') i.name = v; if(f==='p') i.price = +v; if(f==='b'){ i.brand = v; delete (AF.al||{})[i.item_id]; if(AF.hint&&AF.hint.products&&AF.hint.products[pid]) AF.hint.products[pid].brand = v; } if(f==='c') i.category_id = v?+v:null; if(f==='col') i.color = v; if(f==='mat') i.material = v; }
    if(AF.ed[pid]){ if(f==='n') delete AF.ed[pid].n; if(f==='p') delete AF.ed[pid].p; }
    if(f==='b') return render();
    return mark(true); }
  if(d.afcost){ const { error } = await sb.rpc('po_item_cost', { p_item:d.afcost, p_cost:+el.value||null }); if(error) return mark(false, errText(error));
    for(const o of AF.list||[]) for(const i of o.items||[]) if(i.item_id===d.afcost) i.cost_manual = +el.value||null; return mark(true); }
});
async function afPoLoad(){ const { data, error } = await sb.rpc('po_list', { p_status:null }); if(error) toast(errText(error)); PO.list = data||[]; }
function afOrderHtml(id){ const po = (PO.list||[]).find(x=>x.id===id); if(!po) return '<p class="meta">Загрузка заказа…</p>';
  const it = [...(po.items||[])].sort((a,b)=>(a.product_id?1:0)-(b.product_id?1:0));
  return `<div class="meta">Для каждого товара: «Найти в базе» — связать с тем, что уже есть (поиск по названию, штрихкоду, артикулу), или «+ Создать товар» — новая карточка.</div><div class="scroll"><table class="mc"><tbody>${it.map(i=>poItemRow(po,i)).join('')}</tbody></table></div>`; }
async function afGoOrder(id, rcv){
  const o = (AF.list||[]).find(x=>x.id===id); if(!o) return;
  // osub='ord' — список заказов с раскладкой; без него открывалась общая доска «Заказы и треки» и раскладки не было видно
  PO.mode = 'orders'; PO.osub = 'ord'; PO.filter = 'all'; PO.oq = String(o.number); PO.openO = PO.openO || {}; PO.openO[id] = true; PO.list = null; render(); await loadPo();
  if(rcv){ const x = (PO.list||[]).find(z=>z.id===id); if(x) PO.rcv = { id, rate: x.currency!=='KZT' ? (+x.rate_now||+x.rate||'') : 1, qty:{} }; else toast('Заказ №'+o.number+' не найден в списке заказов'); }
  render(); scrollTo(0,0); if(rcv && PO.rcv) await poAllocHint();   // сразу раскладываем по бренду, остаткам и продажам
  if(rcv) setTimeout(() => { const el = document.getElementById('po-rcv-store'); if(el) el.scrollIntoView({ block:'center', behavior:'smooth' }); }, 60);
}
document.addEventListener('click', async e => { if(S.view!=='po' || !afMode()) return; const b = e.target.closest && e.target.closest('[data-flopen],[data-flrcv],[data-flsave]'); if(!b) return;
  if(b.dataset.flopen){ const id = b.dataset.flopen; AF.open = AF.open||{}; AF.open[id] = !AF.open[id]; render(); if(AF.open[id] && !(PO.list||[]).some(x=>x.id===id)){ await afPoLoad(); render(); } return; }
  if(b.dataset.flrcv) return afGoOrder(b.dataset.flrcv, true);
  const id = b.dataset.flsave, n = (document.querySelector(`[data-flname="${id}"]`)||{}).value||'', pr = +((document.querySelector(`[data-flprice="${id}"]`)||{}).value||0);
  if(!n.trim() || afBad(n.trim())) return toast('Напишите название по-русски'); if(!(pr>0)) return toast('Укажите розничную цену');
  b.disabled = true; const { error } = await sb.rpc('product_name_price', { p_id:id, p_name:n.trim(), p_price:pr }); if(error){ b.disabled = false; return toast(errText(error)); }
  delete AF.ed[id]; toast('Сохранено'); await afLoad(); render(); });
document.addEventListener('input', e => { const d = e.target.dataset; if(!d) return; if(d.flname){ (AF.ed[d.flname] ||= {}).n = e.target.value; } if(d.flprice){ (AF.ed[d.flprice] ||= {}).p = e.target.value; } });

/* ---------- рентабельность ---------- */
const PF = { per:'month', from:'', to:'', data:null, costs:null, add:{ store:'', month:new Date().toISOString().slice(0,7), cat:'Аренда', amount:'', note:'' } };
const PF_CATS = ['Аренда','Коммунальные','Налоги','Интернет и связь','Охрана','Реклама','Банк и эквайринг','Другое'];
function pfRange(){
  const d = new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Almaty'})), iso = x => x.toLocaleDateString('sv-SE');
  const y = d.getFullYear(), m = d.getMonth();
  if(PF.per==='month') return [iso(new Date(y,m,1)), iso(d)];
  if(PF.per==='prev') return [iso(new Date(y,m-1,1)), iso(new Date(y,m,0))];
  if(PF.per==='q') return [iso(new Date(y,m-2,1)), iso(d)];
  if(PF.per==='year') return [iso(new Date(y,0,1)), iso(d)];
  return [PF.from || iso(new Date(y,m,1)), PF.to || iso(d)];
}
async function loadProfit(){
  const [f,t] = pfRange(); PF.data = null;
  const [p, c] = await Promise.all([ sb.rpc('profitability', { p_from:f, p_to:t, p_stores: selStores() }), sb.rpc('store_costs_list', { p_from:f, p_to:t }) ]);
  if(p.error) toast(errText(p.error)); PF.data = p.data || []; PF.costs = c.data || [];
}
/* точка безубыточности — в «Рентабельности» (данные из сводки владельца owner_pulse) */
function pfBeHtml(){
  const P = DAY.pulse; if(!P){ if(S.me && S.me.role==='owner' && !PF.beLoading){ PF.beLoading = true; sb.rpc('owner_pulse').then(({ data }) => { PF.beLoading = false; if(data){ DAY.pulse = data; if(S.view==='profit') render(); } }); } return S.me && S.me.role==='owner' ? '<div class="meta" style="margin:8px 0">Считаем точку безубыточности…</div>' : ''; }
  const St = (P.stores||[]).filter(x => !(PF.sel && PF.sel.length) || PF.sel.includes(x.id));
  return `<div class="card" style="margin:12px 0"><b>Точка безубыточности — этот месяц</b>
    <div class="scroll"><table class="mc" style="margin-top:6px"><thead><tr><th>Магазин</th><th>Продано с начала месяца</th><th>Нужно продать за месяц</th></tr></thead><tbody>
    ${St.map(x=>`<tr><td class="mc-t">${esc(stShort(x))}</td><td class="num" data-l="С начала месяца">${fmt(x.mtd)}</td><td data-l="Безубыточность">${beCell(x)}</td></tr>`).join('')}</tbody></table></div>
    <p class="meta" style="margin:8px 0 0">Безубыточность = (аренда, коммуналка и другие расходы из «Рентабельности» + хозрасходы магазина из журнала «Расходы магазинов», в среднем за 3 мес.) ÷ доля, что остаётся с продажи после себестоимости и налога (по продажам за 90 дней). Зарплаты пока не учтены — впишите их в расходы магазина, и точка станет точной.</p></div>`;
}
function renderProfit(){
  const D = PF.data, [f,t] = pfRange(), sum = o => Object.values(o||{}).reduce((a,v)=>a+ +v,0);
  const rows = (D||[]).map(r => { const gross = r.revenue - r.cogs, tax = r.tax ?? Math.round(Math.max(r.revenue,0)*0.03), cash = sum(r.cash), adm = +((r.fixed||{})['Административные (по доле продаж)']) || 0, fixed = sum(r.fixed) - adm, net = gross - tax - r.wages - cash - fixed - adm;
    return { ...r, tax, gross, cashT:cash, fixedT:fixed, admT:adm, net, margin: r.revenue ? net/r.revenue*100 : 0 }; });
  const T = rows.reduce((a,r)=>{ for(const k of ['revenue','cogs','gross','tax','wages','cashT','fixedT','admT','net','purchases']) a[k]=(a[k]||0)+r[k]; return a; }, {});
  T.margin = T.revenue ? T.net/T.revenue*100 : 0;
  const pfK = v => Math.round((+v||0)/1000).toLocaleString('ru-RU') + '\u00a0K₸';  // суммы в таблице — в тысячах тенге (K₸)
  const cell = (v, neg) => `<td class="num" ${neg&&v<0?'style="color:var(--bad)"':''}>${pfK(v)}</td>`;
  const lines = [['Выручка','revenue'],['Себестоимость проданного','cogs',-1],['Валовая прибыль','gross'],[`Налог ${(D&&D[0]&&D[0].tax_rate)||3}% с выручки`,'tax',-1],['Зарплата','wages',-1],['Расходы из кассы','cashT',-1],['Аренда и постоянные расходы','fixedT',-1],['Административные (по доле продаж)','admT',-1],['Чистая прибыль','net'],['Рентабельность','margin']];
  const per = [['month','Этот месяц'],['prev','Прошлый месяц'],['q','3 месяца'],['year','С начала года'],['custom','Свой период']];
  $('#main').innerHTML = `<div class="row" style="flex-wrap:wrap"><h2 style="margin:0">Рентабельность магазинов</h2>${(S.tabs||[]).some(x=>x[0]==='cash')?'<button class="btn small" data-gocash>Журнал расходов →</button>':''}</div>
  <div class="filters">${per.map(([k,v])=>`<button class="btn small ${PF.per===k?'primary':''}" data-pfper="${k}">${v}</button>`).join('')}
    ${PF.per==='custom'?`<input type="date" id="pf-from" value="${f}"><input type="date" id="pf-to" value="${t}">`:''}<span class="meta" style="align-self:center">${new Date(f).toLocaleDateString('ru-RU')} — ${new Date(t).toLocaleDateString('ru-RU')}</span></div>
  ${!D?'<div class="empty">Считаем…</div>':`<div class="scroll"><table><thead><tr><th></th>${rows.map(r=>`<th>${esc(storeName(r.store))}</th>`).join('')}${rows.length>1?'<th>Итого</th>':''}</tr></thead><tbody>
    ${lines.map(([t,k,sign])=>`<tr ${['gross','net'].includes(k)?'style="font-weight:700"':''}><td>${t}</td>${rows.map(r=>k==='margin'?`<td class="num" style="font-weight:700;color:${r.margin<0?'var(--bad)':'var(--ok)'}">${r.margin.toFixed(1)}%</td>`:cell(sign?-r[k]:r[k], k==='net')).join('')}${rows.length>1?(k==='margin'?`<td class="num" style="font-weight:700">${T.margin.toFixed(1)}%</td>`:cell(sign?-T[k]:T[k], k==='net')):''}</tr>`).join('')}
  </tbody></table></div>
  ${pfBeHtml()}
  <details style="margin:8px 0"><summary class="meta">Расшифровка расходов по магазинам</summary>
    ${rows.map(r=>`<div class="meta" style="margin:6px 0"><b>${esc(storeName(r.store))}:</b> ${[...Object.entries(r.cash).map(([k,v])=>k+' (касса) '+fmt(v)), ...Object.entries(r.fixed).map(([k,v])=>k+' '+fmt(v))].join(' · ') || 'расходов нет'}</div>`).join('')}</details>
  <p class="meta">Налог — ${(D&&D[0]&&D[0].tax_rate)||3}% с выручки (продажи минус возвраты). Себестоимость — по закупочной цене проданных товаров. Зарплата — из ваших зарплатных файлов Google (консультанты; по Астане ещё и менеджер). Из расходов кассы не учитываются инкассация, зарплата и закуп — они считаются отдельно. Постоянные расходы за неполный месяц берутся пропорционально дням.</p>`}
  <div class="grid2" style="margin-top:14px"><div class="card stack"><b>Добавить постоянный расход</b>
    <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px">
      <select id="pf-store">${S.allStores.map(st=>`<option value="${st.id}" ${String(PF.add.store)===String(st.id)?'selected':''}>${esc(storeName(st.id))}</option>`).join('')}</select>
      <input type="month" id="pf-month" value="${PF.add.month}">
      <select id="pf-cat">${PF_CATS.map(c=>`<option ${PF.add.cat===c?'selected':''}>${c}</option>`).join('')}</select>
      <input id="pf-amount" type="number" min="1" inputmode="numeric" placeholder="сумма за месяц, ₸" value="${esc(PF.add.amount)}" style="width:160px">
      <input id="pf-note" placeholder="комментарий" value="${esc(PF.add.note)}" style="flex:1;min-width:120px">
      <button class="btn primary" id="pf-add">Добавить</button></div>
    <span class="meta">Аренду и другие ежемесячные расходы вносите на каждый месяц. Расходы из журнала кассы («Расходы») подтягиваются сами.</span></div>
  <div><b>Постоянные расходы за период</b>${(PF.costs||[]).length?`<table><tbody>${PF.costs.map(c=>`<tr><td class="num">${new Date(c.month).toLocaleDateString('ru-RU',{month:'short',year:'numeric'})}</td><td>${esc(storeName(c.store))}</td><td>${esc(c.category)}${c.note?'<br><span class="meta">'+esc(c.note)+'</span>':''}</td><td class="num">${fmt(c.amount)}</td><td><button class="btn small" data-pfdel="${c.id}">✕</button></td></tr>`).join('')}</tbody></table>`:'<div class="meta">Пока ничего не внесено</div>'}</div></div>`;
}

/* ---------- зарплата ---------- */
const PYF = { official:false };
const PY = { month: new Date().toISOString().slice(0,7), data:null, open:null, store:null, day:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Almaty'}), sheet:null, add:{ emp:'', hours:'', kind:'sale' } };
async function loadPay(){
  const [y,m] = PY.month.split('-').map(Number), from = `${PY.month}-01`, to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0,10);
  PY.data = null;
  if(!PY.rules){ const { data } = await sb.rpc('get_pay_rules'); PY.rules = data || {}; }
  const jobs = [ sb.rpc('payroll', { p_from:from, p_to:to, p_stores: isBoss() ? selStores() : null }) ];
  const tabel = S.me && ['owner','manager'].includes(S.me.role);
  if(tabel){ PY.store = PY.store || S.store; jobs.push(sb.rpc('work_hours_list', { p_store:PY.store, p_day:PY.day })); if(!S.emps) jobs.push(loadEmps()); }
  jobs.unshift(sb.rpc('pay_adj_list', { p_month: from }));
  const [aj, p, w] = await Promise.all(jobs);
  if(p.error) toast(errText(p.error)); PY.data = p.data || []; PY.adj = aj.data || [];
  // сотрудники, у которых есть выплаты, но нет часов в этом месяце
  const have = new Set(PY.data.map(e=>e.employee));
  for(const a of PY.adj) if(!have.has(a.employee)){ have.add(a.employee);
    const em = (S.emps||[]).find(x=>x.id===a.employee) || (S.me.id===a.employee ? { full_name:S.me.full_name } : null);
    PY.data.push({ employee:a.employee, name: em ? em.full_name : '—', total:0, hours:0, days:[] }); }
  if(w) PY.sheet = w.data || [];
}
const tabelOk = () => S.me && ['owner','manager'].includes(S.me.role);
function payRuleText(r){
  if(!r) return 'для магазина нет правила';
  if(r.mode==='each') return `каждому ${r.pct}% от продаж дня, минимум ${fmt(r.min)}`;
  return `${r.pct_high===r.pct_low?r.pct_high+'%':r.pct_high+'%, если по часам работало больше одного человека, иначе '+r.pct_low+'%'} от продаж дня делится по часам${r.min_div?' (минимум на '+r.min_div+' ч)':''}; минимум ${fmt(r.min_full)} за полную смену ${r.full} ч, за неполную — ${fmt(r.min_hour)}/ч`;
}
function payLine(x){
  const r = x.rule || {}, d = new Date(x.day+'T00:00').toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit',weekday:'short'});
  let f;
  if(x.kind==='dress') f = `переодевание: ${x.hours} ч × ${fmt(1200)} = ${fmt(x.amount)}`;
  else if(r.mode==='each'){ const base = Math.round(x.sales*x.pct/100); f = `продажи ${fmt(x.sales)} × ${x.pct}% = ${fmt(base)}${x.amount>base?` → минимум ${fmt(x.amount)}`:''}`; }
  else { const div = Math.max(x.team_hours, r.min_div||0), base = Math.round(x.rate*x.hours);
    f = `продажи ${fmt(x.sales)} × ${x.pct}% ÷ ${div} ч${r.min_div&&div>x.team_hours?' (минимум '+r.min_div+')':''} = ${fmt(x.rate)}/ч × ${x.hours} ч = ${fmt(base)}${x.amount>base?` → минимум ${fmt(x.amount)}${x.hours==r.full?' за полную смену':' ('+fmt(r.min_hour)+'/ч)'}`:''}`; }
  const team = (x.team||[]).map(t=>esc(t.name)+' '+t.hours+' ч').join(', ');
  return `<tr><td class="num">${d}</td><td>${esc(storeName(x.store))}<br><span class="meta">${x.kind==='dress'?'переодевание':'на смене: '+team}</span></td><td class="meta">${f}</td><td class="num"><b>${fmt(x.amount)}</b></td></tr>`;
}
const PADJ = { bonus:['Бонус',1], audit:['Доплата за ревизию',1], carry_in:['Долг с прошлого месяца',1], fine:['Штраф',-1], overpay:['Переплата в прошлом месяце',-1], advance:['Аванс',0], paid:['Выплачено наличными',0], card:['Переведено на карту',0] };
function paySum(e){
  const A = (PY.adj||[]).filter(a=>a.employee===e.employee), by = k => A.filter(a=>a.kind===k).reduce((s,a)=>s+ +a.amount,0);
  const plus = by('bonus')+by('audit')+by('carry_in'), minus = by('fine')+by('overpay');
  const due = e.total + plus - minus, paid = by('advance')+by('paid')+by('card');
  return { A, by, plus, minus, due, paid, rest: due - paid };
}
function consHtml(){
  const C = (S.emps||[]).filter(e=>e.role==='consultant').sort((a,b)=>(b.active-a.active)||a.full_name.localeCompare(b.full_name,'ru'));
  const noTg = C.filter(e=>e.active&&!e.telegram_id).length, noPh = C.filter(e=>e.active&&!e.phone).length;
  return `<details class="card" style="margin-top:12px" ${PY.consOpen?'open':''} id="py-cons"><summary><b>Консультанты и Telegram-бот (${C.filter(e=>e.active).length})</b>${noTg?` <span class="chip warn">без Telegram: ${noTg}</span>`:''}</summary>
    <p class="meta">Чтобы консультант пользовался ботом: впишите телефон → консультант открывает бота, жмёт «Поделиться номером». Без телефона${noPh?` (сейчас таких ${noPh})`:''} бот его не узнает.</p>
    <div class="scroll"><table><tbody>${C.map(e=>`<tr style="${e.active?'':'opacity:.55'}"><td>${esc(e.full_name)}<br><input class="small" data-ephone="${e.id}" value="${esc(e.phone||'')}" placeholder="телефон" inputmode="tel" style="width:140px;margin-top:4px"></td>
      <td>${storesDD(e.store_ids||(e.home_store_id?[e.home_store_id]:[]), id=>`data-estores="${e.id}:${id}"`)}</td>
      <td>${e.telegram_id?'<span class="chip ok">Telegram ✓</span>':'<span class="meta">не подключён</span>'}<br><label class="meta"><input type="checkbox" data-eoff="${e.id}" ${e.official?'checked':''}> офиц.</label> <label class="meta"><input type="checkbox" data-eact="${e.id}" ${e.active?'checked':''}> работает</label></td></tr>`).join('')}</tbody></table></div>
    <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;margin-top:8px"><input id="nc-name" placeholder="Имя консультанта"><input id="nc-phone" placeholder="+7 7__ ___ __ __" inputmode="tel" style="width:150px">
      ${storesDD([], id=>`class="nc-store" value="${id}"`)}<button class="btn primary" id="nc-add">Добавить консультанта</button></div></details>`;
}
function renderPay(){
  const D0 = PY.data, D = D0 && PYF.official ? D0.filter(e=>e.official) : D0, tabel = tabelOk() && !isViewer();
  const mode = tabel ? (PY.mode||'calc') : 'calc';
  const stEmps = (S.emps||[]).filter(e => e.active && (!e.store_ids || !e.store_ids.length || e.store_ids.includes(+PY.store)));
  if(!document.getElementById('pay-css')){ const st = document.createElement('style'); st.id = 'pay-css'; st.textContent = `.pay-tbl td,.pay-tbl th{padding:6px 8px;vertical-align:middle}.pay-tbl th{font-size:12px;white-space:nowrap}.pay-tbl td.num{white-space:nowrap}.pay-tbl tfoot td{border-top:2px solid var(--line);font-weight:600}.pay-kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:8px 0 10px}.pay-kpi>div{border:1px solid var(--line);border-radius:12px;padding:8px 12px}.pay-kpi b{display:block;font-size:18px}.pay-det{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(260px,1fr);gap:12px;padding:6px 0 12px}@media(max-width:800px){.pay-det{grid-template-columns:1fr}}.pay-det table td{padding:4px 6px;font-size:13px}`; document.head.append(st); }
  const T = (D||[]).map(paySum).reduce((a,p)=>({due:a.due+p.due, cash:a.cash+p.paid-p.by('card'), card:a.card+p.by('card'), rest:a.rest+p.rest}),{due:0,cash:0,card:0,rest:0}), total = (D||[]).reduce((a,e)=>a+e.total,0);
  const head = `<div class="row" style="flex-wrap:wrap;gap:8px"><h2 style="margin:0">${isBoss()?'Зарплата':'Моя зарплата'}</h2>
    ${tabel?`<div class="seg"><button data-pymode="calc" aria-pressed="${mode==='calc'}">Расчёт за месяц</button><button data-pymode="tabel" aria-pressed="${mode==='tabel'}">Табель часов</button></div>`:''}
    ${mode==='calc'?`<label class="meta">Месяц <input type="month" id="py-month" value="${PY.month}"></label>`:''}</div>`;
  if(mode==='tabel'){
    const shift = n => { const d = new Date(PY.day+'T12:00'); d.setDate(d.getDate()+n); return d.toLocaleDateString('sv-SE'); };
    $('#main').innerHTML = `${head}
    <div class="card stack" style="margin-top:10px;gap:10px">
      <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px"><select id="py-store">${S.stores.map(s=>`<option value="${s.id}" ${+PY.store===s.id?'selected':''}>${esc(stShort(s))}</option>`).join('')}</select>
        <button class="btn small" data-pyday="${shift(-1)}" title="Предыдущий день">‹</button><input type="date" id="py-day" value="${PY.day}"><button class="btn small" data-pyday="${shift(1)}" title="Следующий день">›</button></div>
      <span class="meta">Правило магазина: ${esc(payRuleText((PY.rules||{})[String(PY.store)]))}</span>
      ${(PY.sheet||[]).length?`<table class="pay-tbl"><thead><tr><th>Консультант</th><th>Часы</th><th></th></tr></thead><tbody>${PY.sheet.map(w=>`<tr><td><b>${esc(w.name)}</b>${w.kind==='dress'?' <span class="chip">переодевание</span>':''}${w.status==='open'?` <span class="chip warn">на смене с ${esc(w.from||'')}</span>`:w.status==='pending'?` <span class="chip warn" title="Отмечено в Telegram, ждёт подтверждения">ждёт подтверждения</span>`:''}${w.from&&w.status!=='open'?` <span class="meta">${esc(w.from)}–${esc(w.to||'')} · Telegram</span>`:''}</td>
        <td style="white-space:nowrap"><input type="number" min="0" max="24" step="0.5" value="${w.hours}" data-pyh="${w.employee}:${w.kind}" inputmode="decimal" style="width:70px"> ч</td>
        <td><button class="btn small" data-pydel="${w.employee}:${w.kind}" title="Убрать из табеля">✕</button></td></tr>`).join('')}</tbody></table>`:'<div class="empty" style="padding:10px">В этот день в табеле никого нет. Кто открывает смену в боте — попадает сюда сам.</div>'}
      <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;border-top:1px solid var(--line);padding-top:10px"><b style="margin-right:4px">Добавить:</b>
        <select id="py-emp"><option value="">Консультант…</option>${stEmps.map(e=>`<option value="${e.id}" ${PY.add.emp===e.id?'selected':''}>${esc(e.full_name)}</option>`).join('')}</select>
        <input id="py-hours" type="number" min="0.5" max="24" step="0.5" placeholder="часы" value="${esc(PY.add.hours)}" inputmode="decimal" style="width:80px">
        <select id="py-kind"><option value="sale" ${PY.add.kind==='sale'?'selected':''}>продажи</option><option value="dress" ${PY.add.kind==='dress'?'selected':''}>переодевание (1 200/ч)</option></select>
        <button class="btn primary small" id="py-add">Добавить</button></div>
      <span class="meta">Консультанты отмечают приход и уход в Telegram-боте, в 22:30 менеджеру приходит сводка «Подтвердить / Скорректировать». Часы, изменённые здесь, сразу считаются подтверждёнными. Список консультантов и телефоны — во вкладке «Консультанты».</span>
    </div>`;
    return;
  }
  $('#main').innerHTML = `${head}
  ${isBoss()?`<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:8px;margin-top:8px"><label class="chip ${PYF.official?'ok':''}" style="cursor:pointer;padding:4px 10px"><input type="checkbox" id="py-official" ${PYF.official?'checked':''} style="margin-right:4px">только официальные</label></div>`:''}
  ${D&&D.length?`<div class="pay-kpi"><div><span class="meta">Начислено</span><b>${fmt(total)}</b></div><div><span class="meta">К выплате</span><b>${fmt(T.due)}</b></div><div><span class="meta">Выдано наличными</span><b>${fmt(T.cash)}</b></div><div><span class="meta">Переведено на карту</span><b>${fmt(T.card)}</b></div><div><span class="meta">Осталось выплатить</span><b style="color:${T.rest>0?'inherit':'var(--ok)'}">${fmt(T.rest)}</b></div></div>`:''}
  <p class="meta" style="margin:0 0 8px">💰 ${advanceText(PY.month)} · <details style="display:inline"><summary style="display:inline;cursor:pointer;text-decoration:underline dotted">как считается</summary> ${['Курмангазы, Толе би, Гагарина — 12/10% от продаж дня по часам','MOON Курмангазы — 5%','Астана — 6% Sunshine, 3% MOON'].join(' · ')}. Без штрафов и удержаний.</details></p>
  ${!D?'<div class="empty">Считаем…</div>':!D.length?'<div class="empty">За этот месяц нет часов в табеле</div>':`<div class="scroll"><table class="pay-tbl"><thead><tr><th>Сотрудник</th><th>Часы</th><th>Начислено</th><th>Бонусы</th><th>К выплате</th><th>Наличными</th><th>На карту</th><th>Остаток</th></tr></thead><tbody>
   ${D.map(e=>{ const P = paySum(e), open = PY.open===e.employee || D.length===1; return `<tr style="${open?'background:var(--soft)':''}"><td><button class="btn small" data-pyopen="${e.employee}" style="border:0;background:none;padding:0;font-weight:600;text-align:left">${open?'▾':'▸'} ${esc(e.name)}</button>${e.official?' <span class="chip ok" title="Официально трудоустроен">офиц.</span>':''}</td><td class="num">${e.hours}</td><td class="num">${fmt(e.total)}</td>
     <td class="num">${P.plus?'+'+fmt(P.plus):''}${P.minus?' <span style="color:var(--bad)">−'+fmt(P.minus)+'</span>':''}</td><td class="num"><b>${fmt(P.due)}</b></td><td class="num">${P.paid-P.by('card')?fmt(P.paid-P.by('card')):'—'}</td><td class="num">${P.by('card')?fmt(P.by('card')):'—'}</td>
     <td class="num" style="color:${P.rest<0?'var(--bad)':P.rest>0?'inherit':'var(--ok)'}"><b>${P.rest<0?'переплата '+fmt(-P.rest):P.rest===0?'✓':fmt(P.rest)}</b></td></tr>
     ${open?`<tr><td colspan="8" style="background:var(--soft)"><div class="pay-det">
       <div>${e.days.length?`<b>По дням</b><div class="scroll"><table><tbody>${e.days.map(payLine).join('')}</tbody></table></div>`:'<span class="meta">Смен в этом месяце нет</span>'}</div>
       <div class="cust stack" style="gap:6px;align-self:start"><b>Расчёт</b>
         <div class="row"><span>Начислено по продажам</span><span class="num">${fmt(e.total)}</span></div>
         ${P.A.map(a=>`<div class="row"><span>${PADJ[a.kind][0]}${a.note?' <span class="meta">— '+esc(a.note)+'</span>':''} <span class="meta">${dshort(a.at)}</span></span><span class="num">${PADJ[a.kind][1]>0?'+':PADJ[a.kind][1]<0?'−':''}${fmt(a.amount)}${tabelOk()?` <button class="btn small" data-padel="${a.id}" title="Удалить">✕</button>`:''}</span></div>`).join('')}
         <div class="row" style="border-top:1px solid var(--line);padding-top:6px"><b>${P.rest<0?'Переплата (учесть в следующем месяце)':'Остаток к выплате'}</b><b class="num">${fmt(Math.abs(P.rest))}</b></div>
         ${tabelOk()?`<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px">
           <select id="pa-kind-${e.employee}">${Object.entries(PADJ).filter(([k])=>k!=='fine').map(([k,[t]])=>`<option value="${k}">${t}</option>`).join('')}</select>
           <input id="pa-amt-${e.employee}" type="number" min="1" inputmode="numeric" placeholder="сумма" style="width:100px">
           <input id="pa-note-${e.employee}" placeholder="комментарий" style="flex:1;min-width:110px">
           <button class="btn small primary" data-paadd="${e.employee}">Добавить</button></div>
           ${P.rest>0?`<div class="row" style="justify-content:flex-start;gap:6px;flex-wrap:wrap"><button class="btn small" data-papayall="${e.employee}" data-rest="${Math.round(P.rest)}" data-kind="paid">Выдать ${fmt(P.rest)} наличными</button><button class="btn small" data-papayall="${e.employee}" data-rest="${Math.round(P.rest)}" data-kind="card">Перевести ${fmt(P.rest)} на карту</button></div>`:''}`:''}
       </div></div></td></tr>`:''}`; }).join('')}</tbody>
   ${D.length>1?`<tfoot><tr><td>Итого</td><td></td><td class="num">${fmt(total)}</td><td></td><td class="num">${fmt(T.due)}</td><td class="num">${fmt(T.cash)}</td><td class="num">${fmt(T.card)}</td><td class="num">${fmt(T.rest)}</td></tr></tfoot>`:''}</table></div>`}
  ${!tabel && !isBoss()?`<div class="card meta" style="margin-top:10px">Часы в табель ставит менеджер. Если видите ошибку в часах — напишите менеджеру.</div>`:''}`;
}
document.addEventListener('click', async e => { if(S.view!=='pay') return; const t = e.target.closest('button'); if(!t) return;
  if(t.dataset.pymode){ PY.mode = t.dataset.pymode; render(); }
  else if(t.dataset.pyday){ PY.day = t.dataset.pyday; await loadPay(); render(); }
});

/* ---------- мой день: список дел по роли ---------- */
const NM_FLAG = { photo:'с фото', noprice:'без розничной цены', nocost:'без закупочной цены', nourl:'без ссылки на поставщика', nocat:'без категории', nophoto:'без фото' };
const DAY = { role:null, data:null, sug:null, store:null };
const DAY_ROLES = [['own','Владелец'],['mgr','Менеджер магазина'],['buy','Закуп'],['sell','Продавец']];
const dayDefRole = () => ({ owner:'own', viewer:'own', purchaser:'buy', consultant:'sell' })[S.me.role] || 'mgr';
/* «Мой день» владельца: выручка по дням — все магазины или каждый отдельно */
const DREV = { st:'all', days:30, data:null, busy:false, key:'' };
async function dayRevLoad(){ const ids = DREV.st==='all' ? S.allStores.map(s=>s.id) : [+DREV.st], to = new Date(), from = new Date(to - DREV.days*864e5), key = DREV.st+'|'+DREV.days; DREV.key = key;
  const { data, error } = await sb.rpc('sales_analytics', { p_stores: ids, p_from: from.toISOString(), p_to: to.toISOString() });
  if(DREV.key!==key) return; if(error){ DREV.data = {}; toast(errText(error)); } else DREV.data = Object.fromEntries(Object.entries((data&&data.byDay)||{}).map(([k,v])=>[k,+v])); if(S.view==='day') render(); }
function dayRevHtml(){ if(DREV.data===null && !DREV.busy){ DREV.busy = true; dayRevLoad().finally(() => { DREV.busy = false; }); }
  const chips = [['all','Все магазины'], ...(S.allStores||[]).map(s=>[String(s.id), stShort(s)])], days = DREV.data ? Object.entries(DREV.data).sort() : [];
  return `<div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start;margin-top:12px">${chips.map(([k,t])=>`<button class="btn small ${DREV.st===k?'primary':''}" data-drevst="${k}">${esc(t)}</button>`).join('')}<span style="flex:1"></span>${[[30,'30 дн.'],[90,'3 мес.'],[365,'Год']].map(([d,t])=>`<button class="btn small ${DREV.days===d?'primary':''}" data-drevd="${d}">${t}</button>`).join('')}</div>
  ${DREV.data===null?'<p class="meta">Загружаем выручку…</p>':days.length?revenueChart(days):'<p class="meta">Продаж за период нет</p>'}`; }
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-drevst],[data-drevd]'); if(!b) return;
  if(b.dataset.drevst) DREV.st = b.dataset.drevst; else DREV.days = +b.dataset.drevd; DREV.data = null; render(); });
/* «Остатки»: наглядно — сколько товара в каждом магазине, залежи и что заканчивается */
const STV = { data:null, busy:false };
function stkVisHtml(){ if(!STV.data && !STV.busy){ STV.busy = true; sb.rpc('stock_by_store').then(({data}) => { STV.data = data||[]; STV.busy = false; render(); }); }
  const L = STV.data; if(!L || !L.length) return '';
  const mx = Math.max(1, ...L.map(x=>+x.retail||0)), tot = L.reduce((a,x)=>a+(+x.retail||0),0);
  return `<details class="card" open style="margin:8px 0"><summary style="cursor:pointer"><b>📦 Товар по магазинам: ${shortNum(tot)} ₸ в рознице</b> <span class="meta">— наведите на полоску</span></summary>
  <div class="stack" style="gap:8px;margin-top:8px">${L.map(x=>`<div title="${esc(storeName(+x.store))}: ${(+x.units).toLocaleString('ru-RU')} шт. на ${fmt(x.retail)} в рознице${x.cost!=null?', '+fmt(x.cost)+' по себестоимости':''}. Залежи: ${x.dead} тов., заканчиваются ходовые: ${x.low} тов." style="cursor:help">
    <div class="row" style="justify-content:space-between;gap:6px;flex-wrap:wrap"><b>${esc(storeName(+x.store))}</b><span class="num"><b>${shortNum(+x.retail||0)} ₸</b> <span class="meta">${(+x.units).toLocaleString('ru-RU')} шт.</span></span></div>
    <div style="height:12px;border-radius:6px;background:var(--soft,rgba(127,127,127,.12));overflow:hidden;margin-top:3px"><div style="width:${Math.max(2,Math.round((+x.retail||0)/mx*100))}%;height:100%;background:#38c"></div></div>
    <div class="row" style="gap:6px;justify-content:flex-start;margin-top:3px">${x.low?`<span class="chip warn">🛒 заканчиваются ${x.low}</span>`:''}${x.dead?`<span class="chip zero">🧊 залежи ${x.dead}</span>`:''}</div></div>`).join('')}</div></details>`; }
async function loadDay(){
  if(!DAY.role || S.me.role==='owner') DAY.role = dayDefRole();
  // сводку показываем сразу из прошлого раза, свежую грузим параллельно с делами (раньше шло по очереди и долго)
  if(DAY.role==='own'){ if(!DAY.pulse){ const c = ls.get('silver_pulse', null); if(c){ DAY.pulse = c; render(); } } loadPulse(); }
  else if(DAY.role!=='sell' && S.me.role!=='consultant') loadSPulse();
  const { data, error } = await sb.rpc('my_day', { p_store: DAY.store || S.store || null });
  if(error){ toast(errText(error)); DAY.data = { mgr:[], buy:[], sell:[] }; } else DAY.data = data;
  if(DAY.role==='buy') loadDaySug();
  if(S.me.role==='owner') wuLoadLast(); else if(S.me.role!=='consultant' && !WU.srv) wuLoadSrv();
  if(S.canAttn && !S.attn) loadAttn().then(() => { if(S.view==='day') render(); });
}
async function loadSPulse(){ if(!DAY.spulse){ DAY.spulse = ls.get('silver_spulse', null); DAY.spulseWait = !DAY.spulse; }
  const { data, error } = await sb.rpc('sales_pulse'); DAY.spulseWait = false; if(!error && data){ DAY.spulse = data; ls.set('silver_spulse', data); } if(S.view==='day') render(); }
async function loadPulse(){ const { data, error } = await sb.rpc('owner_pulse'); if(error) return toast(errText(error)); DAY.pulse = data; ls.set('silver_pulse', data); if(S.view==='day') render(); if(!data.ai) loadAiSpend(); loadCashStat(); loadTodo(); anStatus(); bkInfo(); }
/* наличные в кассе: остаток по тетради + наличные продажи Wipon с тех пор − расходы, внесённые в Silver */
// наличные считаем только по Алматы — по Астане владельцу не нужны (22.11.2026)
const cashStore = id => { const z = (S.allStores||S.stores||[]).find(q => q.id===+id); return z && z.city ? z.city !== 'Астана' : ![4,5,7].includes(+id); };
async function loadCashStat(){ const { data, error } = await sb.rpc('cash_status'); if(error) return; DAY.cash = {}; (data||[]).filter(c => cashStore(c.store)).forEach(c => DAY.cash[c.store] = c); if(['day','cash'].includes(S.view)) render(); }
document.addEventListener('click', async e => { const b = e.target.closest && e.target.closest('[data-cashset]'); if(!b) return; e.preventDefault(); e.stopPropagation();
  const st = +b.dataset.cashset, inp = document.querySelector(`[data-cashfact="${st}"]`), v = inp && inp.value.trim()!=='' ? +inp.value : NaN;
  if(!(v>=0)) return toast('Впишите сумму в кассе'); b.disabled = true;
  const { error } = await sb.rpc('cash_snapshot_set', { p_store: st, p_kzt: v }); b.disabled = false;
  if(error) return toast(errText(error)); toast('Сверено: '+storeName(st)+' — '+fmt(v)); DAY.cash = null; await loadCashStat(); render(); }, true);
function cashCell(x){ const c = (DAY.cash||{})[x.id]; if(!cashStore(x.id)) return ''; if(!c) return '<span class="meta">…</span>'; if(c.est_kzt == null) return '<span class="meta">нет данных</span>';
  const dd = String(c.snap_day||'').slice(8,10)+'.'+String(c.snap_day||'').slice(5,7);
  const tip = `Остаток по тетради на конец ${dd}: ${fmt(c.snap_kzt)}${+c.snap_usd?' и $'+(+c.snap_usd).toLocaleString('ru-RU'):''}. Плюс наличные продажи по Wipon с тех пор: ${fmt(c.cash_since)}.${+c.moves_since?' Минус расходы и сдача денег, внесённые в Silver: '+fmt(c.moves_since)+'.':''} Расходы после этой даты учтены, только если внесены в Silver, — реальная сумма может быть меньше.${c.snap_note?' Источник: '+c.snap_note:''}`;
  return `<span title="${esc(tip)}"><b class="num">${fmt(c.est_kzt)}</b>${+c.snap_usd?` <b class="num">· $${(+c.snap_usd).toLocaleString('ru-RU')}</b>`:''}<br><span class="meta" style="font-size:11px">по тетради на ${dd}: ${fmt(c.snap_kzt)} + наличные продажи с тех пор ${fmt(c.cash_since)}${+c.moves_since?' − расходы '+fmt(c.moves_since):''}</span></span>`; }
/* расход на Grok (AI): сегодня и с начала месяца — из таблицы ai_usage */
async function loadAiSpend(){
  const now = new Date(), day = now.toLocaleDateString('sv-SE',{timeZone:'Asia/Almaty'}), m0 = day.slice(0,8)+'01';
  const [{ data }, { data:rt }] = await Promise.all([ sb.from('ai_usage').select('at,cost_usd').gte('at', m0+'T00:00:00+05:00').limit(10000),
    sb.from('settings').select('value').eq('key','usd_kzt').maybeSingle() ]);
  const R = data || [], sum = L => L.reduce((a,x)=>a+(+x.cost_usd||0),0), td = R.filter(x => new Date(x.at).toLocaleDateString('sv-SE',{timeZone:'Asia/Almaty'})===day);
  DAY.ai = { today:sum(td), month:sum(R), n_today:td.length, n_month:R.length, rate:+(rt&&rt.value)||520 }; if(S.view==='day') render(); }
function aiTile(P){ const A = P.ai ? { rate:520, ...(DAY.ai||{}), ...P.ai } : DAY.ai; if(!A) return '';
  const usd = v => '$'+(+v||0).toFixed((+v||0)<10?2:0), kzt = v => fmt(Math.round((+v||0)*(A.rate||520)));
  return `<div class="card" style="flex:1;min-width:170px;padding:10px 12px" title="Grok (xAI): AI-фото и распознавание отчётов смен · Claude: контент-план и разбор"><div class="meta">Расход на ИИ</div><div style="font-size:22px;font-weight:700" class="num">${usd(A.today)} <span class="meta" style="font-size:13px;font-weight:400">≈ ${kzt(A.today)} сегодня</span></div><div class="meta">с начала месяца ${usd(A.month)} ≈ ${kzt(A.month)} · ${(+(A.n_month||0)).toLocaleString('ru-RU')} запросов</div></div>`; }
/* у команды в работе: дела менеджера и закупа (их не дублируем владельцу) */
function teamLine(D){ if(!D) return ''; const c = L => (L||[]).filter(i => +i.n > 0).length, m = c(D.mgr), b = c(D.buy);
  return `<div class="card row" style="flex-wrap:wrap;gap:8px;padding:8px 12px;margin-top:10px"><span style="flex:1;min-width:200px">У команды в работе: менеджер — <b>${m}</b>, закуп — <b>${b}</b> <span class="meta">· эти дела в их списках, вам за ними следить не нужно</span></span>
    <button class="btn small" data-dayrole="mgr">Дела менеджера →</button><button class="btn small" data-dayrole="buy">Дела закупа →</button></div>`; }
/* точка безубыточности магазина: постоянные расходы месяца ÷ доля, что остаётся с продажи после себестоимости и налога */
function beCell(x){
  const m = +x.be_margin, fx = (+x.be_fixed||0) + (+x.be_opex||0); if(!(m>0) || !fx) return '<span class="meta">нет расходов</span>';
  const be = Math.round(fx / m / 1000) * 1000, now = new Date(), dim = new Date(now.getFullYear(), now.getMonth()+1, 0).getDate();
  const done = Math.round(+x.mtd / be * 100), need = Math.round((now.getDate() - 1 + now.getHours()/24) / dim * 100);
  const cats = String(x.be_cats||''), miss = [/аренд/i.test(cats)?'':'аренда'].filter(Boolean);
  return `<b class="num">${fmt(be)}</b><br><span class="chip ${done>=100?'ok':done>=need?'ok':'warn'}" title="к этому дню по плану нужно ${need}%">${done>=100?'✓ пройдена':done+'% · надо '+need+'%'}</span>${miss.length?` <span class="chip zero" title="Не внесено в «Рентабельность → расходы магазина»">нет: ${miss.join(', ')}</span>`:''}`;
}
/* разбор ИИ (Claude) для владельца: ежедневный разбор (сервер, 08:05) + вопросы. Карточка — в самом верху «Моего дня» */
const AN = { busy:false, text:'', q:'', st:null, key:false, d:null, dBusy:false, dErr:'' };
/* разбор ИИ всегда открывается свёрнутым; разворачивается по клику (состояние помним только до перезагрузки) */
function anOpen(){ return !!AN.open; }
function anFmt(t){ const out = []; let ul = false;
  for(const raw of String(t||'').split('\n')){ const l = raw.trim();
    const m = l.match(/^[-•*]\s+(.*)$/);
    if(m){ if(!ul){ out.push('<ul style="margin:2px 0 6px;padding-left:20px">'); ul = true; } out.push((/^\s{2,}/.test(raw)?'<li style="margin-left:16px;list-style:circle">':'<li>')+anInl(m[1])+'</li>'); continue; }
    if(ul){ out.push('</ul>'); ul = false; }
    if(!l) continue;
    const h = l.match(/^#+\s*(.*)$/) || l.match(/^\*\*(.+?)\*\*:?$/);
    out.push(h ? `<div style="font-weight:700;margin:10px 0 2px">${anInl(h[1].replace(/\*\*/g,''))}</div>` : `<div style="margin:2px 0">${anInl(l)}</div>`); }
  if(ul) out.push('</ul>'); return out.join(''); }
function anInl(x){ return esc(x).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>'); }
function anAt(iso){ if(!iso) return ''; const d = new Date(iso); if(isNaN(d)) return '';
  return d.toLocaleString('ru-RU',{timeZone:'Asia/Almaty',day:'2-digit',month:'2-digit'})+' '+d.toLocaleTimeString('ru-RU',{timeZone:'Asia/Almaty',hour:'2-digit',minute:'2-digit'}); }
function anKeyForm(primary){ return `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px"><input id="an-key" type="password" placeholder="sk-ant-…" autocomplete="off" style="flex:1;min-width:200px"><button class="btn small${primary?' primary':''}" id="an-key-save">Сохранить ключ</button></div>`; }
function anHtml(){
  const st = AN.st;
  if(st && !st.ai) return `<div class="card" style="margin:0 0 12px"><b>✨ Разбор дня от ИИ</b><p class="meta" style="margin:4px 0 8px">Подключите ключ Anthropic — и Claude каждое утро будет разбирать цифры сети: вчера, неделя, месяц, тенденции и на что обратить внимание. Ключ: console.anthropic.com → API Keys → Create Key. Хранится на сервере, в браузер не возвращается.</p>${anKeyForm(true)}</div>`;
  const d = AN.d, open = anOpen(), off = !st || AN.dBusy || AN.busy;
  const body = AN.dBusy ? `<p class="meta" style="margin:8px 0">Claude разбирает цифры… (~30–60 сек)</p>`
    : AN.dErr ? `<p class="meta" style="margin:8px 0;color:var(--bad,#c33)">${esc(AN.dErr)}</p>`
    : d && d.text ? `<div style="line-height:1.5;margin-top:6px">${anFmt(d.text)}</div>`
    : d ? `<p class="meta" style="margin:8px 0">Разбора ещё нет — он появится завтра в 8:05 или нажмите «Обновить».</p>`
    : `<p class="meta" style="margin:8px 0">Загружаю разбор…</p>`;
  return `<details class="card" id="an-card" style="margin:0 0 12px" ${open?'open':''}>
    <summary class="row" style="cursor:pointer;flex-wrap:wrap;gap:8px;list-style:none"><b style="flex:1">✨ Разбор дня от ИИ</b>${d&&d.at?`<span class="meta">обновлено ${anAt(d.at)}</span>`:''}
      <button class="btn small primary" id="an-daily" ${off?'disabled':''}>${AN.dBusy?'Думает… (~30–60 сек)':'Обновить'}</button></summary>
    ${body}
    <div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap"><input id="an-q" placeholder="Спросите: почему просел Толе би? где взять 2 млн до конца месяца?" value="${esc(AN.q)}" style="flex:1;min-width:200px"><button class="btn small" id="an-ask" ${off?'disabled':''}>${AN.busy?'Думает…':'Спросить'}</button></div>
    ${AN.text?`<div style="line-height:1.5;margin-top:10px;padding-top:8px;border-top:1px solid var(--line,#ddd)">${anFmt(AN.text)}</div>`:''}
    <details style="margin-top:8px"><summary class="meta" style="cursor:pointer">Сменить ключ Claude</summary>${anKeyForm(false)}</details></details>`;
}
async function anErr(error){ let m = error.message; try{ m = (await error.context.json()).error || m; }catch(_){} return m==='no_key'?'Ключ Claude не подключён':m; }
async function anStatus(){ if(!AN.st){ const { data } = await sb.functions.invoke('content', { body:{ action:'status' } }); AN.st = data || { ai:false }; }
  if(AN.st.ai && !AN.d && !AN.dBusy){ const { data, error } = await sb.functions.invoke('content', { body:{ action:'daily_get' } }); AN.d = error ? { text:'', at:null } : (data || { text:'', at:null }); }
  if(S.view==='day') render(); }
document.addEventListener('toggle', e => { if(e.target && e.target.id==='an-card') AN.open = e.target.open; }, true);
document.addEventListener('click', async e => { if(S.view!=='day') return; const t = e.target.closest('button'); if(!t) return;
  if(t.id==='an-key-save'){ const k = ($('#an-key').value||'').trim(); if(!k) return; t.disabled = true;
    const { error } = await sb.functions.invoke('content', { body:{ action:'set_key', key:k } });
    if(error){ t.disabled = false; return toast(await anErr(error)); }
    AN.st = null; AN.d = null; CT.ai = null; toast('Ключ Claude сохранён'); await anStatus(); }
  else if(t.id==='an-daily'){ e.preventDefault(); e.stopPropagation(); AN.dBusy = true; AN.dErr = ''; AN.open = true; render();
    const { data, error } = await sb.functions.invoke('content', { body:{ action:'daily' } }); AN.dBusy = false;
    if(error){ AN.dErr = await anErr(error); render(); return; }
    AN.d = { text:data.text||'', at:data.at }; render(); }
  else if(t.id==='an-ask'){ AN.q = ($('#an-q').value||'').trim(); if(!AN.q) return toast('Напишите вопрос');
    AN.busy = true; render();
    const { data, error } = await sb.functions.invoke('content', { body:{ action:'analyze', question:AN.q } }); AN.busy = false;
    if(error){ toast(await anErr(error)); render(); return; }
    AN.text = data.text || ''; DAY.ai = null; render(); }
});
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('button[data-pday]'); if(!t || S.view!=='day') return; DAY.pday = t.dataset.pday; render(); });
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('button[data-pgrp]'); if(!t || S.view!=='day') return; DAY.pgrp = t.dataset.pgrp; try{ localStorage.setItem('silver_pgrp', DAY.pgrp); }catch(_){} render(); });
try{ DAY.pgrp = localStorage.getItem('silver_pgrp') || 'city'; }catch(_){}
if(DAY.pgrp!=='brand') DAY.pgrp = 'city';
{ const t = new Date(Date.now()+5*36e5), iso = d => d.toISOString().slice(0,10); DAY.pto = iso(t); DAY.pfrom = iso(new Date(t.getTime()-6*864e5)); }
async function loadPer(){ DAY.perBusy = true; if(S.view==='day') render();
  const { data, error } = await sb.rpc('sales_period_by_store', { p_from:DAY.pfrom, p_to:DAY.pto }); DAY.perBusy = false;
  if(error) toast(errText(error)); else DAY.per = data; if(S.view==='day') render(); }
document.addEventListener('click', e => { if(S.view!=='day') return; const t = e.target.closest && e.target.closest('button');
  if(t && t.dataset.pday==='p' && !DAY.per && !DAY.perBusy) loadPer();
  if(t && t.id==='pp-go'){ const f = ($('#pp-from')||{}).value, to = ($('#pp-to')||{}).value; if(!f || !to) return toast('Выберите даты'); if(to < f) return toast('Дата «по» раньше даты «с»');
    DAY.pfrom = f; DAY.pto = to; DAY.per = null; loadPer(); } });
/* сводка по магазинам: владельцу — с наличными в кассе; менеджеру и закупу (lite) — только продажи */
function storesHtml(P, lite){
  const St = P.stores || [], sum = k => St.reduce((a,x)=>a+(+x[k]||0),0), pct = (a,b) => b>0 ? Math.round((a-b)/b*100) : null;
  const chip = v => v==null ? '<span class="meta">—</span>' : `<span class="chip ${v>=0?'ok':'zero'}">${v>0?'+':''}${v}%</span>`;
  const yd = DAY.pday==='y' && St.some(x => 'yday' in x), pm = DAY.pday==='p', PR = (DAY.per && DAY.per.stores) || {};
  const colT = pm ? 'За период' : yd ? 'Вчера' : 'Сегодня', pz = x => PR[x.id] || PR[String(x.id)] || {};
  return `    <div class="row" style="margin:16px 0 6px;gap:10px;flex-wrap:wrap;justify-content:flex-start"><h3 style="margin:0">Магазины</h3><div class="seg" role="group" aria-label="День">${[['t','Сегодня'],['y','Вчера'],['p','Период']].map(([k,t])=>`<button data-pday="${k}" aria-pressed="${(DAY.pday||'t')===k}">${t}</button>`).join('')}</div>${yd?`<span class="meta">вчера всего ${fmt(sum('yday'))} · чеков ${sum('chk_yday').toLocaleString('ru-RU')}</span>`:''}${pm?`<span class="row" style="gap:6px;flex-wrap:wrap"><input type="date" id="pp-from" value="${DAY.pfrom}" aria-label="С"><span class="meta">—</span><input type="date" id="pp-to" value="${DAY.pto}" aria-label="По"><button class="btn small primary" id="pp-go">Показать</button>${DAY.perBusy?'<span class="meta">считаем…</span>':DAY.per?`<span class="meta">чеков ${St.reduce((a,x)=>a+(+pz(x).chk||0),0).toLocaleString('ru-RU')} · % к такому же периоду до него</span>`:''}</span>`:''}</div>
    ${(()=>{ // коротко: выручка + % к прошлой неделе, месяц в млн + %, наличные одной цифрой; группировка: все / по городам / по брендам, с итогами
      const mln = v => (+v||0) >= 1e6 ? ((+v)/1e6).toLocaleString('ru-RU',{maximumFractionDigits:2})+' млн ₸' : fmt(v);
      const cashV = x => { const c = (DAY.cash||{})[x.id]; return c && c.est_kzt!=null ? +c.est_kzt : null; };
      const cashN = x => { const c = (DAY.cash||{})[x.id]; return !cashStore(x.id)?'':!c?'…':c.est_kzt==null?'—':fmt(c.est_kzt)+(+c.snap_usd?' · $'+(+c.snap_usd).toLocaleString('ru-RU'):''); };
      const city = x => { const z = (S.allStores||[]).find(q => q.id===x.id); return (z && z.city) || x.city || ([4,5,7].includes(+x.id) ? 'Астана' : 'Алматы'); };
      const g = DAY.pgrp==='brand' ? 'brand' : 'city';
      const dv = x => pm ? [+pz(x).sum||0, +pz(x).prev||0] : yd ? [+x.yday||0, +x.yday_week_ago||0] : [+x.today||0, +x.week_ago||0];
      const dly = x => pm ? null : yd ? +x.yday_ly||0 : +x.day_ly||0;
      const flags = x => (+x.returns_2d?` <span class="chip warn" title="Возвраты за 2 дня">↩ ${x.returns_2d}</span>`:'');
      const nm = x => `<b style="font-weight:600">${esc((g==='brand'?street(x.address):stShort(x)))}</b>${g==='brand'?` <span class="meta">${esc(city(x))}</span>`:''}${flags(x)}`;
      const tot = L => { const d = L.reduce((a,x)=>{ const [v,w] = dv(x); a[0]+=v; a[1]+=w; a[2]+=+x.mtd||0; a[3]+=+x.mtd_prev||0; const c = cashV(x); if(c!=null) a[4]+=c; a[5]+=+x.mtd_ly||0; a[6]+=dly(x)||0; return a; }, [0,0,0,0,0,0,0]); return d; };
      const groups = g==='all' ? [['', St]] : [...[...St].sort((a,b)=>a.id-b.id).reduce((m,x)=>{ const k = g==='city' ? city(x) : (BRAND[x.brand]||x.brand); (m.get(k) || m.set(k, []).get(k)).push(x); return m; }, new Map())];
      const seg = `<div class="seg" role="group" aria-label="Группировка" style="margin:0 0 8px">${[['city','По городам'],['brand','По брендам']].map(([k,t])=>`<button data-pgrp="${k}" aria-pressed="${g===k}">${t}</button>`).join('')}</div>`;
      const T0 = tot(St);
      const cashFold = (lite || true) ? '' : (()=>{   // наличные с главной убраны: остатки из тетрадей в Silver не поступают
         const L = St.filter(x => cashStore(x.id)); if(!L.length) return '';
        return `<details class="card" style="margin:8px 0 0;padding:10px 12px"><summary style="cursor:pointer"><b>Наличные в кассе</b> <span class="num" style="float:right">${T0[4]?fmt(T0[4]):'—'}</span></summary><div style="margin-top:8px">${L.map(x=>`<div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px solid var(--line)"><span>${esc(stShort(x))}</span><b class="num">${cashN(x)}</b></div>`).join('')}</div><div class="meta" style="margin-top:6px">Остаток по тетради + наличные продажи после неё − расходы из Silver.</div></details>`; })();
      if(g!=='all'){ // «гонка магазинов»: доли сети одной полосой, итоги дня, у каждого магазина полоса выручки и отметка «неделю назад»
        const ck = x => pm ? +pz(x).chk||0 : yd ? +x.chk_yday||0 : +x.chk_today||0;
        const R = St.map(x => { const [v,w] = dv(x); return { x, v, w, p:pct(v,w), c:ck(x) }; });
        const mx = Math.max(1, ...R.map(r => Math.max(r.v, r.w))), all = T0[0] || 0;
        const rank = new Map([...R].sort((a,b) => b.v-a.v).map((r,i) => [r.x.id, i]));
        const gi = new Map(groups.map(([k],i) => [k, i])), gOf = x => g==='city' ? city(x) : (BRAND[x.brand]||x.brand);
        const sn = x => g==='brand' ? street(x.address) : stShort(x);
        // итоги дня: лидер, лучший рост, кто отстаёт (рост считаем только у магазинов с заметной базой)
        const G2 = R.filter(r => r.p!=null && r.w >= mx*0.05).sort((a,b) => b.p-a.p), lead = [...R].sort((a,b)=>b.v-a.v)[0], up = G2[0], dn = G2[G2.length-1];
        const hl = [lead && lead.v>0 ? ['🏆', 'Лидер', sn(lead.x), fmt(lead.v)] : null,
          up && up.p>0 ? ['🚀', 'Лучший рост', sn(up.x), '+'+up.p+'%'] : null,
          dn && dn.p<0 && dn!==up ? ['🐢', 'Отстаёт', sn(dn.x), dn.p+'%'] : null].filter(Boolean);
        const hlH = false ? `<div class="sr-hl">${hl.map(([e,t,n,v]) => `<span class="sr-hlc" title="${t}">${e} <b>${esc(n)}</b> <span class="num">${v}</span></span>`).join('')}</div>` : '';
        // одна полоса — вся сеть: какой магазин сколько принёс
        const segs = groups.flatMap(([k,L]) => [...L].sort((a,b) => a.id-b.id).map((x,j) => ({ x, k, j, v:dv(x)[0] }))).filter(s => s.v>0);
        const share = all>0 ? `<div class="sr-share" role="img" aria-label="Доли магазинов в выручке">${segs.map(s => { const w = s.v/all*100;
          return `<i class="st-c${gi.get(s.k)%4}" style="width:${w}%;opacity:${Math.max(.45, 1-s.j*.18)}" title="${esc(sn(s.x))}: ${fmt(s.v)} · ${Math.round(w)}% сети">${w>=11&&!isPhone()?`<span>${esc(sn(s.x))} ${Math.round(w)}%</span>`:w>=5?`<span>${Math.round(w)}%</span>`:''}</i>`; }).join('')}</div>` : '';
        const dcol = (v, ly) => `<span class="sr-dy" title="${ly==null?'для периода не считается':`этот же день прошлого года${yd?'':' к этому же часу'}: ${fmt(ly)}`}">${ly==null?'<span class="meta">—</span>':chip(pct(v,ly))}</span>`;
        const mcols = (m, mp, ly, big) => `<span class="num sr-m meta">${big?'<b>'+mln(m)+'</b>':mln(m)}</span><span class="sr-pm" title="к тем же дням прошлого месяца: ${mln(mp)}">${chip(pct(m,mp))}</span><span class="sr-py" title="к тем же дням прошлого года: ${mln(ly)}">${chip(pct(m,ly))}</span>`;
        const capRow = isPhone() ? '' : `<div class="sr sr-cap meta"><span class="sr-rk"></span><span class="sr-n"></span><span class="sr-bar sr-nob"></span><span class="num sr-v">${colT}</span><span class="sr-p">к неделе</span><span class="sr-dy">к году</span><span class="num sr-m">Месяц</span><span class="sr-pm">к месяцу</span><span class="sr-py">к году</span></div>`;
        const medal = i => '';  // магазины всегда в одном порядке, без мест и медалей
        const row = r => `<div class="sr" title="${r.c?`чеков ${r.c.toLocaleString('ru-RU')} · средний ${fmt(Math.round(r.v/r.c))} · `:''}неделю назад ${fmt(r.w)}"><span class="sr-rk">${medal(rank.get(r.x.id))}</span><span class="sr-n">${nm(r.x)}</span>
          <span class="sr-bar"><i style="width:${r.v/mx*100}%"></i>${r.w>0?`<u style="left:${Math.min(100, r.w/mx*100)}%"></u>`:''}</span>
          <b class="num sr-v">${fmt(r.v)}</b><span class="sr-p">${chip(r.p)}</span>${dcol(r.v, dly(r.x))}${mcols(+r.x.mtd, +r.x.mtd_prev, +r.x.mtd_ly)}</div>`;
        const card = ([k,L], i) => { const d = tot(L), Rs = L.map(x => R.find(r => r.x===x)).sort((a,b) => a.x.id-b.x.id);
          return `<div class="st-card sr-card st-c${i%4}"><div class="sr sr-gh"><span class="sr-rk"></span><span class="sr-n"><b>${esc(k)}</b> <span class="meta">${all>0?Math.round(d[0]/all*100)+'% сети':''}</span></span><span class="sr-bar sr-nob"></span><b class="num sr-v">${fmt(d[0])}</b><span class="sr-p">${chip(pct(d[0],d[1]))}</span>${dcol(d[0], pm?null:d[6])}${mcols(d[2],d[3],d[5],true)}</div>${Rs.map(row).join('')}</div>`; };
        return seg + hlH + share + `<div class="meta sr-leg"><span class="sr-k1"></span> ${colT.toLowerCase()} · <span class="sr-k2"></span> неделю назад${pm?' (для периода — такой же период до него)':''} </div>`
          + capRow + `<div class="st-cards">${groups.map(card).join('')}<div class="st-card st-tot sr-card"><div class="sr sr-gh"><span class="sr-rk"></span><span class="sr-n"><b>Вся сеть</b></span><span class="sr-bar sr-nob"></span><b class="num sr-v">${fmt(T0[0])}</b><span class="sr-p">${chip(pct(T0[0],T0[1]))}</span>${dcol(T0[0], pm?null:T0[6])}${mcols(T0[2],T0[3],T0[5],true)}</div></div></div>` + cashFold;
      }
      if(g==='old'){ // прежний вид карточками (оставлен на случай отката)
        const ph = isPhone(), ch = v => ph ? '' : ' '+chip(v);
        const cell = (v, w, m, mp, big) => `<span class="num st-v">${big?'<b>'+fmt(v)+'</b>':fmt(v)}${ch(pct(v,w))}</span><span class="num st-m">${big?'<b>'+mln(m)+'</b>':mln(m)}${ch(pct(+m,+mp))}</span>`;
        const card = ([k,L], i) => { const d = tot(L);
          return `<div class="st-card st-c${i%4}"><div class="st-r st-h"><span class="st-n">${esc(k)} <span class="meta">${L.length} маг.</span></span>${cell(d[0],d[1],d[2],d[3],true)}</div>${L.map(x => { const [v,w] = dv(x); return `<div class="st-r"><span class="st-n">${nm(x)}</span>${cell(v,w,x.mtd,x.mtd_prev)}</div>`; }).join('')}</div>`; };
        const head = `<div class="st-r st-cap meta"><span>Магазин</span><span class="num">${colT}</span><span class="num">Месяц</span></div>`;
        return seg + `<div class="st-cards">${head}${groups.map(card).join('')}<div class="st-card st-tot"><div class="st-r st-h"><span class="st-n">Итого по сети</span>${cell(T0[0],T0[1],T0[2],T0[3],true)}</div></div></div>` + cashFold;
      }
      if(isPhone()){
        const G = 'display:grid;grid-template-columns:minmax(0,1fr) auto 84px;gap:10px;align-items:baseline;padding:8px 0;border-top:1px solid var(--line)';
        const pr = (name, v, m, bold) => `<div style="${G}"><span>${name}</span><b class="num">${fmt(v)}</b><span class="num" style="text-align:right;${bold?'font-weight:600':''}">${mln(m)}</span></div>`;
        const head = `<div style="${G};border-top:0;padding:0 0 4px" class="meta"><span>Магазин</span><span>${colT}</span><span style="text-align:right">Месяц</span></div>`;
        return seg + `<div>${head}${groups.map(([k,L]) => { const d = tot(L); return (k?pr('<b>'+esc(k)+'</b>', d[0], d[2], true):'') + L.map(x => pr(nm(x), dv(x)[0], x.mtd)).join(''); }).join('')}${pr('<b>Итого по сети</b>', T0[0], T0[2], true)}</div>` + cashFold;
      }
      const row = x => { const [v,w] = dv(x); return `<tr><td>${nm(x)}</td><td class="num"><b style="font-size:16px">${fmt(v)}</b> ${chip(pct(v,w))}</td><td class="num">${mln(x.mtd)} ${chip(pct(+x.mtd,+x.mtd_prev))}</td></tr>`; };
      const trow = (t, d, cls) => `<tr class="${cls}"><td><b>${esc(t)}</b></td><td class="num"><b style="font-size:16px">${fmt(d[0])}</b> ${chip(pct(d[0],d[1]))}</td><td class="num"><b>${mln(d[2])}</b> ${chip(pct(d[2],d[3]))}</td></tr>`;
      return seg + `<div class="scroll"><table class="st-sum"><thead><tr><th>Магазин</th><th>${colT} <span class="meta">к прошл. неделе</span></th><th>С начала месяца <span class="meta">к прошл. месяцу</span></th></tr></thead><tbody>
        ${groups.map(([k,L]) => (k?trow(k, tot(L), 'st-grp'):'') + L.map(row).join('')).join('')}${trow('Итого по сети', T0, 'st-total')}</tbody></table></div>` + cashFold; })()}`;
}
function pulseHtml(P){
  if(!P) return '<div class="empty">Собираем картину по сети…</div>';
  const St = P.stores || [], sum = k => St.reduce((a,x)=>a+(+x[k]||0),0), pct = (a,b) => b>0 ? Math.round((a-b)/b*100) : null;
  const chip = v => v==null ? '<span class="meta">—</span>' : `<span class="chip ${v>=0?'ok':'zero'}">${v>0?'+':''}${v}%</span>`;
  const T = sum('today'), W = sum('week_ago'), M = sum('mtd'), MP = sum('mtd_prev'), C = sum('chk_today');
  const yd = DAY.pday==='y' && St.some(x => 'yday' in x);
  const fresh = t => { if(!t) return '<span class="chip zero">нет</span>'; const h = (Date.now()-new Date(t))/36e5; return `<span class="chip ${h>3?'warn':'ok'}">${h<1?'<1 ч':Math.round(h)+' ч'} назад</span>`; };
  // владельцу — только просрочки и то, что не входит ни в чей список; обычные дела менеджера и закупа не дублируем
  const k = P.stuck || {}, stuck = [
    [k.transit_old, 'Просрочено у менеджера: товар в пути не принят дольше 4 дней', 'wh'], [k.transfers_old, 'Просрочено у менеджера: перемещения не приняты дольше 3 дней', 'wh'],
    [k.writeoffs_old, 'Ваше решение: списания ждут дольше 2 дней', 'wh'], [k.negative, 'Отрицательные остатки — проверить пересортицу (ни в чьём списке)', 'wh:stock'] ].filter(x => +x[0] > 0);
  const tile = (t, v, sub) => `<div class="card" style="flex:1;min-width:170px;padding:10px 12px"><div class="meta">${t}</div><div style="font-size:22px;font-weight:700" class="num">${v}</div><div class="meta">${sub}</div></div>`;
  return `${storesHtml(P)}${todoHtml(stuck)}<div class="row ptiles" style="gap:8px;flex-wrap:wrap;align-items:stretch">
      ${tile('Выручка сегодня', fmt(T), `${chip(pct(T,W))} к прошлой неделе на это время`)}
      ${tile('Чеков сегодня', C.toLocaleString('ru-RU'), T&&C?'средний чек '+fmt(Math.round(T/C)):'')}
      ${tile('С начала месяца', fmt(M), `${chip(pct(M,MP))} к тому же периоду прошлого месяца${(()=>{ const Y = (P.stores||[]).filter(x=>+x.mtd_ly>0); if(!Y.length) return ''; const a = Y.reduce((q,x)=>q+(+x.mtd||0),0), b = Y.reduce((q,x)=>q+(+x.mtd_ly||0),0); return `<br>${chip(pct(a,b))} к тому же периоду прошлого года${Y.length<(P.stores||[]).length?` · по ${Y.length} из ${(P.stores||[]).length} магазинов, у остальных нет продаж за прошлый год`:''}`; })()}`)}${aiTile(P)}</div>

    ${(()=>{ const C = []; if(!C.length) return '';   // блок «Наличные в кассах» убран с главной — считал неверно
      const k = C.reduce((a,c)=>a+(+c.est_kzt||0),0), u = C.reduce((a,c)=>a+(+c.snap_usd||0),0);
      return dayFold('cash', 'Наличные в кассах Алматы', '≈ '+fmt(k)+(u?' и $'+u.toLocaleString('ru-RU'):''), `<div style="margin-top:6px">${C.map(c=>`<div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap;padding:4px 0;border-bottom:1px solid var(--line)"><span style="min-width:170px">${esc(storeName(c.store))}</span><b class="num" style="min-width:110px">${fmt(c.est_kzt)}</b>${S.me&&S.me.role==='owner'?`<input type="number" inputmode="numeric" min="0" placeholder="факт сейчас, ₸" data-cashfact="${c.store}" style="width:140px;height:30px"><button class="btn small" data-cashset="${c.store}">Сверить</button>`:''}</div>`).join('')}</div>${S.me&&S.me.role==='owner'?'<p class="meta" style="margin:6px 0 0">После инкассации или пересчёта впишите, сколько сейчас фактически в кассе, и нажмите «Сверить» — расчёт начнётся заново с этой суммы.</p>':''}<p class="meta" style="margin:6px 0 0">Наличные в кассе = остаток по последней странице тетради + наличные продажи Wipon после неё − расходы и сдача денег, внесённые в Silver. Расходы учтены, только если внесены в Silver, — реальная сумма может быть меньше. По магазинам — в блоке «Магазины».</p>`); })()}
`;
}
/* сворачиваемый блок «Моего дня»: заголовок + одна цифра, детали по нажатию (состояние помним до перезагрузки) */
function dayFold(k, title, num, body){ const o = (DAY.fold ||= {})[k];
  return `<details class="card" data-dayfold="${k}" style="margin:10px 0 0;padding:10px 12px" ${o?'open':''}><summary class="row" style="cursor:pointer;list-style:none;gap:8px"><b style="flex:1">${o?'▾':'▸'} ${title}</b><b class="num">${num}</b></summary><div style="margin-top:8px">${body}</div></details>`; }
document.addEventListener('toggle', e => { const d = e.target; if(d && d.dataset && d.dataset.dayfold){ (DAY.fold ||= {})[d.dataset.dayfold] = d.open; const b = d.querySelector('summary b'); if(b) b.textContent = (d.open?'▾':'▸') + b.textContent.slice(1); } }, true);
/* «Что сделать сегодня» для владельца: просрочки + товарные дела (уценка, перемещение залежей, дозаказ, упущенные продажи) */
async function loadTodo(){ const { data, error } = await sb.rpc('owner_todo'); if(error || !data) return; DAY.todo = data; if(S.view==='day') render(); }
function todoHtml(stuck){ const T = DAY.todo || {}, n = v => (+v||0).toLocaleString('ru-RU');
  const rows = stuck.map(([c,t,v]) => ({ t, n:c, lvl:'bad', btn:`data-pulsego="${v}"` }));
  if(+T.buy) rows.push({ t:'Дозаказать ходовые товары', h:'продаются хорошо, а запаса меньше чем на 3 недели', n:T.buy, btn:'data-todo="buy"' });
  if(+T.move) rows.push({ t:'Переместить залежи туда, где они продаются', h:'в одном магазине лежит больше 90 дней, в соседнем продаётся', n:T.move, btn:'data-todo="move"' });
  if(+T.md) rows.push({ t:'Уценить залежи', h:'не продаются больше 90 дней · в рознице на '+fmt(T.md_sum), n:T.md, btn:'data-todo="md"' });
  if(+T.lost) rows.push({ t:'Посмотреть упущенные продажи', h:'товара не было, а спрос был · за 30 дней −'+fmt(T.lost_sum), n:T.lost, btn:'data-todo="lost"' });
  return `<h3 style="margin:4px 0 6px">Что сделать сегодня</h3>${rows.length ? `<div class="stack todo3" style="gap:6px;margin-bottom:12px">${rows.map(r=>`<div class="card row" style="flex-wrap:wrap;gap:8px;padding:8px 12px;border-left:4px solid ${r.lvl==='bad'?'var(--bad)':'var(--warn,#d90)'}"><span style="flex:1;min-width:200px"><b>${r.t}</b>${r.h?`<br><span class="meta">${r.h}</span>`:''}</span><span class="chip ${r.lvl==='bad'?'zero':'warn'}">${n(r.n)}</span><button class="btn small primary" ${r.btn}>Открыть →</button></div>`).join('')}</div>` : `<div class="card" style="margin-bottom:12px">${DAY.todo?'✅ На сегодня всё сделано':'<span class="meta">Собираем дела…</span>'}</div>`}`; }
document.addEventListener('click', async e => { const t = e.target.closest('button[data-todo]'); if(!t || S.view!=='day') return; const k = t.dataset.todo;
  const v = k==='buy' ? 'po' : k==='move' ? 'wh' : 'analytics'; if(!(S.tabs||[]).some(x=>x[0]===v)) return toast('Нет доступа к этой вкладке');
  if(k==='buy'){ PO.mode = 'suggest'; PO.list = null; } else if(k==='move'){ S.wmode = 'transfer'; TC.on = true; } else { S.anMode = 'inv'; INV.mdOpen = k==='md'; INV.lostOpen = k==='lost'; }
  S.view = v; (S.lastView ||= {})[groupOf(S.view)[0]] = S.view; render(); scrollTo(0,0); await loadView(); });
document.addEventListener('click', async e => { const t = e.target.closest('button[data-pulsego]'); if(!t || S.view!=='day') return; const [v, m] = t.dataset.pulsego.split(':');
  if(!(S.tabs||[]).some(x=>x[0]===v)) return toast('Нет доступа к этой вкладке'); if(v==='po'){ PO.mode = m || 'orders'; PO.list = null; } if(v==='wh' && m) S.wmode = m;
  S.view = v; (S.lastView ||= {})[groupOf(v)[0]] = v; render(); scrollTo(0,0); await loadView(); });
async function loadDaySug(){ if(DAY.sug) return; DAY.sug = 'wait';
  const { data, error } = await sb.rpc('po_suggest', { p_days:30 }); if(error){ DAY.sug = null; return toast(errText(error)); }
  const L = (data||[]).filter(p => +p.need > 0); DAY.sug = { n:L.length, units:L.reduce((a,p)=>a+(+p.need||0),0) }; if(S.view==='day') render(); }
/* ---------- инструкции для команды: кнопка «📖 Инструкции» в «Моём дне» ---------- */
const HELP = {
  mgr: { t:'Менеджер', who:'Менеджер магазинов своего города (Алматы или Астана)', b:[
    ['☀️ Каждое утро, до 11:00', [
      'Откройте «Мой день». Всё красное и жёлтое — сделать сегодня. Кнопка «Открыть» ведёт прямо туда, где это делается.',
      'Проверьте, что во всех магазинах открыта смена. Если есть «Магазины, где сегодня не открыта смена» — позвоните продавцу.',
      '«Не закрыта смена с прошлых дней» — выясните у продавца и закройте смену, сверьте кассу.']],
    ['🕐 В течение дня', [
      'Пришёл товар → «Товары → Склад → Приёмка»: пересчитайте, впишите количество, подтвердите. Не совпало с накладной — сразу напишите закупу.',
      '«Принять перемещения» — товар из другого магазина: пересчитайте и примите.',
      'Запросы продавцов (оприходовать, списать) — решите в тот же день: принять или отклонить с причиной. Дорогие списания ждут решения директора.',
      '«Товары в наличии без цены» — касса их не продаст. Поставьте цену или напишите закупу.']],
    ['📅 Раз в неделю (понедельник)', [
      '«Склад → Перемещение → Сравнить остатки магазинов»: переложите товар туда, где он продаётся. Только внутри своего города и своего бренда (MOON → MOON, Sunshine → Sunshine).',
      'Подтвердите часы консультантов за неделю («Команда»).',
      '«Аналитика»: какой магазин просел и почему. Придумайте одно действие: выкладка, акция, пост, обучение продавца.']],
    ['🗓 Раз в месяц', [
      'Пересчёт: «Склад → На пересчёт», закройте ревизию до конца месяца.',
      'До 1-го числа проверьте табель и зарплату консультантов.']],
    ['⚠️ Если что-то случилось', [
      'Касса не сходится — продавец фотографирует отчёт смены в чат магазина, вы пишете владельцу.',
      'Брак или поломка — запрос на списание с фото.',
      'Клиент вернул товар — «Чеки → Чеки и возвраты», найдите чек и оформите возврат. Пробитый чек менять нельзя.']]]},
  buy: { t:'Закуп', who:'Закупщик: что заказать, у кого, и чтобы товар был в базе правильно', b:[
    ['☀️ Каждый день', [
      'Откройте «Мой день» (вид «Закуп») и сделайте всё красное и жёлтое.',
      '«Дозаказать — товар заканчивается» — посмотрите и включите в ближайший заказ.',
      '«Поставщик не отправил дольше 5 дней» — напишите поставщику. «В пути дольше 45 дней» — проверьте, пришёл ли заказ, и закройте его.',
      'У каждого нового товара должны быть: розничная цена, закупочная цена, категория, ссылка на поставщика и фото. Без розничной цены касса его не продаст.']],
    ['📦 Когда пришёл заказ', [
      'Убедитесь, что магазин принял товар (приёмка). Если количество не совпало — сразу пишите поставщику.',
      'Новые товары сфотографируйте (вкладка «Фотосессия») и проверьте карточку в «Номенклатуре».']],
    ['📅 Раз в неделю', [
      '«Закуп → Что дозаказать»: выберите бренд и период. Обычно 30 дней, для сезонного товара — 60–90 дней.',
      '«Закуп → Все остатки»: фильтры «Закончились, но продаются» и «Хватит < 30 дн.» — дозаказ. «Лежат без продаж» и «Запас > 120 дн.» — не заказывать, предложить акцию или перемещение.',
      'В «Все остатки» выберите «Поставщик» — увидите всё, что у него заканчивается. Удобно собирать заказ сразу на одного поставщика.',
      'Загрузите новые заказы из Китая (Excel): «Закуп → Загрузить заказы». Проверьте, что все позиции связаны с товаром в базе.',
      '«Товары → Сайт → Проверить»: подтвердите связи «сайт ↔ база» — «Верно» или выберите другой товар.']],
    ['🗓 Раз в месяц и к сезону', [
      '«Закуп → ✨ Тренды»: что растёт и падает по категориям и ценам. Кнопка «Собрать идеи» стоит денег (~$0,25) — согласуйте с владельцем.',
      'К праздникам заказывайте за 6–8 недель. К 8 марта — до начала февраля: перед китайским Новым годом фабрики закрыты около месяца.',
      '«Закуп → Поставщики»: дайте поставщикам понятные имена («Как называем у себя») и проверьте ссылки на магазины.']],
    ['✋ Правила закупа', [
      'Не заказываем мировые бренды и узнаваемые копии (клевер, гвозди, пантера и т. п.) — их нельзя показывать в Instagram.',
      'Качество важнее цены: нержавеющая сталь 316L, серебро 925 с пробой, покрытие не темнеет.',
      'MOON — серебро, муассанит, студия; Sunshine — доступная сталь, шармы, заколки, подарки. Не путаем ассортимент.']]]},
  sell: { t:'Продавец', who:'Продавец-консультант в магазине', b:[
    ['☀️ Начало дня', ['Откройте смену: посчитайте наличные в кассе и впишите сумму.', 'Проверьте витрину и ценники.']],
    ['🛍 В течение дня', ['Каждая продажа — через кассу. Найдите товар по штрихкоду или названию.', 'Спросите телефон клиента — начислим бонусы.', 'Брак, недостача, лишний товар — отправьте запрос менеджеру (оприходование или списание).']],
    ['🌙 Конец дня', ['Закройте смену: пересчитайте наличные, впишите расходы за день.', 'Сфотографируйте отчёт смены и отправьте в чат своего магазина.']]]}
};
function helpHtml(k){ const H = HELP[k] || HELP.mgr;
  return `<div class="row" style="gap:8px;flex-wrap:wrap"><b style="flex:1;font-size:17px">📖 Инструкции</b><button class="btn small" id="help-close">Закрыть</button></div>
    <div class="seg" style="display:inline-flex;align-self:flex-start">${Object.entries(HELP).map(([x,h])=>`<button data-help="${x}" aria-pressed="${x===k}">${h.t}</button>`).join('')}</div>
    <p class="meta" style="margin:0">${esc(H.who)}</p>
    ${H.b.map(([t,L])=>`<div><div style="font-weight:700;margin:6px 0 4px">${t}</div><ol style="margin:0;padding-left:20px;line-height:1.5">${L.map(x=>`<li style="margin-bottom:4px">${esc(x)}</li>`).join('')}</ol></div>`).join('')}
    <p class="meta" style="margin:4px 0 0">Если что-то непонятно или кнопка не работает — напишите владельцу.</p>`; }
function helpOpen(k){ modal(helpHtml(k)); const d = document.querySelector('#modal .dialog'); if(d) d.style.maxWidth = '640px'; }
const helpDef = () => { const r = S.me && S.me.role; return r==='purchaser' ? 'buy' : r==='consultant' ? 'sell' : (DAY.role==='buy' ? 'buy' : DAY.role==='sell' ? 'sell' : 'mgr'); };
document.addEventListener('click', e => { const t = e.target.closest('#help-open,#help-close,[data-help]'); if(!t) return;
  if(t.id==='help-open') helpOpen(helpDef()); else if(t.id==='help-close') closeModal(); else helpOpen(t.dataset.help); });
function renderDay(){
  const asc = !!S.asCons, D = DAY.data, own = S.me.role==='owner' && !asc, r = asc ? 'sell' : own ? (DAY.role || 'own') : (DAY.role || dayDefRole()), st = DAY.store || S.store;
  const roleBar = own ? `<div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap;margin:10px 0"><span class="meta">Посмотреть как:</span><div class="seg" style="display:inline-flex">${DAY_ROLES.map(([k,t])=>`<button data-dayrole="${k}" aria-pressed="${k===r}">${t}</button>`).join('')}</div>` : '';
  const today = new Date().toLocaleDateString('ru-RU',{timeZone:'Asia/Almaty',weekday:'long',day:'numeric',month:'long'});
  if(r==='own'){ $('#main').innerHTML = `<div class="row" style="flex-wrap:wrap;gap:8px;justify-content:flex-start"><h2 style="margin:0">Мой день</h2><span class="meta">${today}</span><span style="flex:1"></span><button class="btn small" id="day-ref" title="Обновить всё: Wipon, Китай, Alibaba, рабочую базу, сайты и цифры на этой странице">${SYNC.busy?'⏳ Обновляем…':'🔄 Обновить всё'}</button></div>
    ${roleBar?roleBar+'</div>':''}${pulseHtml(DAY.pulse)}${(()=>{ const w = wuState(); return w && !w.ok ? `<div class="card row" style="flex-wrap:wrap;gap:8px;margin-top:10px;border-left:4px solid var(--bad)"><span style="flex:1;min-width:200px"><b>Продажи из Wipon не приходят</b><br><span class="meta">${esc(w.why[0]||'')}</span></span></div>` : ''; })()}${dataHtml()}<div class="adv"><div class="row" style="justify-content:flex-start;margin-top:8px"><button class="btn small" data-goview="analytics" data-an="sales">📈 Выручка по дням → Аналитика</button></div><div style="height:12px"></div></div>${DAY.pulse?bkRemind():''}`; DAY.items = []; return; }
  let items = D ? [...(D[r]||[])] : [];
  if(r==='buy'){ const sg = DAY.sug && DAY.sug!=='wait' ? DAY.sug : null;
    items.unshift({ k:'sug', t:'Дозаказать — товар заканчивается', n: sg ? sg.n : 1, wait: !sg, h: sg ? (sg.n ? `Всего ${sg.units.toLocaleString('ru-RU')} шт. Удобно формировать заказ сразу по поставщику.` : '') : 'Считаем…', go:'po', mode:'suggest', lvl:'warn' }); }
  const has = v => (S.tabs||[]).some(t => t[0]===v);
  items = items.filter(i => own || has(i.go==='stock' ? 'wh' : i.go==='attn' ? 'day' : i.go));
  const ord = { bad:0, warn:1, '':2 }, col = { bad:'var(--bad)', warn:'var(--warn,#d90)', '':'var(--accent)' };
  const todo = items.filter(i => i.wait || +i.n > 0).sort((a,b) => ord[a.lvl] - ord[b.lvl]), done = items.filter(i => !i.wait && !(+i.n > 0));
  DAY.items = items;
  $('#main').innerHTML = `<div class="row" style="flex-wrap:wrap;gap:8px;justify-content:flex-start"><h2 style="margin:0">Мой день</h2><span class="meta">${today}</span><span style="flex:1"></span><button class="btn small" id="day-ref" title="Обновить всё: Wipon, Китай, Alibaba, рабочую базу, сайты и цифры на этой странице">${SYNC.busy?'⏳ Обновляем…':'🔄 Обновить всё'}</button></div>
    ${own||asc?`<div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap;margin:10px 0">${own?roleBar.replace(/^<div[^>]*>/,''):'<span class="meta">Режим консультанта · магазин:</span>'}
      ${r==='sell'?`<select id="day-store" aria-label="Магазин">${(S.stores||[]).map(s=>`<option value="${s.id}" ${s.id===st?'selected':''}>${esc(stShort(s))}</option>`).join('')}</select>`:''}</div>`:''}
    ${r!=='sell'?dataHtml():''}
    <p class="meta" style="margin:4px 0 12px">${r==='sell'?'Дела по магазину '+esc(storeName(st)):r==='buy'?'Дела по закупу, по всем магазинам':'Дела по вашим магазинам'}. Нажмите «Открыть» — попадёте сразу туда, где это делается. Сделанное уходит вниз само.</p>
    ${!D?'<div class="empty">Собираем дела…</div>':`${todo.length?`<div class="stack" style="gap:8px">${todo.map(i=>`<div class="card row" style="flex-wrap:wrap;gap:10px;border-left:4px solid ${col[i.lvl]||col['']}"><div style="flex:1;min-width:220px"><b>${esc(i.t)}</b>${i.wait||i.k==='open'||i.k==='close'?'':` <span class="chip ${i.lvl==='bad'?'zero':'warn'}">${(+i.n).toLocaleString('ru-RU')}</span>`}${i.h?`<br><span class="meta">${esc(i.h)}</span>`:''}</div><button class="btn small primary" data-daygo="${esc(i.k)}" ${i.wait?'disabled':''}>Открыть →</button></div>`).join('')}</div>`
      :'<div class="card" style="text-align:center;padding:24px">✅ На сегодня всё сделано</div>'}
    ${done.length?`<details style="margin-top:14px"><summary class="meta" style="cursor:pointer">Сделано: ${done.length}</summary><div class="stack" style="gap:4px;margin-top:6px">${done.map(i=>`<div class="meta">✓ ${esc(i.t)}</div>`).join('')}</div></details>`:''}`}
    ${r!=='sell' && DAY.spulse ? storesHtml(DAY.spulse, true) : r!=='sell' && DAY.spulseWait ? '<div class="empty">Собираем продажи…</div>' : ''}
    ${S.canAttn && r!=='sell' ? attnHtml(true, r) : ''}
`;
}
document.addEventListener('click', async e => { if(S.view!=='day') return; const t = e.target.closest('button'); if(!t) return;
  if(t.id==='day-ref'){ if(SYNC.busy) return; await syncAll(false); DAY.data = null; DAY.sug = null; DAY.pulse = null; DAY.ai = null; S.attn = null; render(); await loadDay(); render(); const st = wuState(); if(st && !st.ok) toast('Wipon: '+st.why[0]); }
  else if(t.dataset.dayrole){ DAY.role = t.dataset.dayrole; render(); if(DAY.role==='buy') loadDaySug(); if(DAY.role==='own' && !DAY.pulse) loadPulse(); if(['mgr','buy'].includes(DAY.role) && !DAY.spulse) loadSPulse(); }
  else if(t.dataset.daygo){ const i0 = (DAY.items||[]).find(x => x.k===t.dataset.daygo); if(!i0) return;
    const i = i0.go==='stock' ? { ...i0, go:'wh', mode:'stock' } : i0.go==='attn' ? { ...i0, go:'day' } : i0;
    if(!(S.tabs||[]).some(x => x[0]===i.go)) return toast('У вас нет доступа к этой вкладке');
    if(i.go==='wh' && i.mode) S.wmode = i.mode;
    if(i.go==='po'){ PO.mode = i.mode || 'orders'; if(!i.mode) PO.filter = 'open'; PO.list = null; if(i.stage){ PB.stage = i.stage; PB.f = 'all'; PB.list = null; PO.osub = 'board'; } }
    if(i.go==='nom'){ Object.assign(S.nm, { flag:i.flag||null, off:0, q:'', cat:'', data:null }); }
    S.view = i.go; (S.lastView ||= {})[groupOf(S.view)[0]] = S.view; render(); scrollTo(0,0); await loadView(); }
});
document.addEventListener('change', async e => { if(S.view==='day' && e.target.id==='day-store'){ DAY.store = +e.target.value; DAY.data = null; render(); await loadDay(); render(); } });

/* ---------- доступ к вкладкам по ролям ---------- */
const ALL_TABS = [['pos','Продажа'],['analytics','Аналитика'],['shifts','Смены'],['cash','Расходы'],['sales','Чеки и возвраты'],['stock','Остатки (в «Складе»)'],['wh','Склад'],['certs','Сертификаты'],['bonus','Бонусные карты'],['nom','Номенклатура'],['site','Сайт'],['emps','Сотрудники']];
const EXTRA_TABS = [['day','Мой день'],['attn','Требует внимания (в «Моём дне»)'],['photo','Фотосессия'],['pay','Зарплата'],['cons','Консультанты'],['po','Закуп'],['promo','Акции'],['content','Контент'],['flow','Оборот'],['profit','Рентабельность'],['bot','Бот']];
const EXTRA_DEF = { day:['manager','purchaser','consultant','viewer','accountant'], attn:['manager','purchaser','viewer','accountant'], photo:['manager','purchaser'], pay:['manager','purchaser','viewer','accountant'], cons:['manager'], po:['manager','purchaser','viewer','accountant'], promo:['manager','purchaser','viewer','accountant'], content:['manager','purchaser','viewer'], flow:['manager','viewer','accountant'], profit:['viewer'], bot:['manager'] };
ALL_TABS.push(...EXTRA_TABS);
const BOSS_ONLY = ['analytics','bonus','nom','site','emps'];
function defaultTabs(role){ const boss = ['manager','viewer','accountant'].includes(role);
  return ALL_TABS.map(([v])=>v).filter(v => EXTRA_DEF[v] ? EXTRA_DEF[v].includes(role) : (boss || !BOSS_ONLY.includes(v)) && !(['viewer','accountant'].includes(role) && v==='pos') && !(role==='viewer' && v==='emps')); }
function canEditTab(v){ if(!S.me || S.me.role==='owner') return true; const E=(S.tabEdit||{})[S.me.role]; return Array.isArray(E) ? E.includes(v) : true; }
function accessHtml(){
  if(S.me.role!=='owner') return '';
  const roles = ['manager','purchaser','viewer','accountant'], A = S.tabAccess || {};
  const has = (r,v) => Array.isArray(A[r]) ? A[r].includes(v) : defaultTabs(r).includes(v);
  const E = S.tabEdit || {}, can = (r,v) => has(r,v) && r!=='viewer' && (Array.isArray(E[r]) ? E[r].includes(v) : true);
  return `<div class="stack" style="margin-top:8px">
    <p class="meta" style="margin:0">Владелец видит и меняет всё. В каждой ячейке две галочки: 👁 — вкладка видна (только смотреть), ✎ — можно и менять (кнопки сохранения, проведения и т.п.). Данные защищены и в базе: например, консультант не увидит выручку и закупочные цены, даже если открыть ему «Аналитику».</p>
    <div class="scroll"><table><thead><tr><th>Вкладка</th>${roles.map(r=>`<th>${ROLE[r]}<br><span class="meta">👁 смотреть · ✎ менять</span></th>`).join('')}</tr></thead><tbody>
    ${ALL_TABS.map(([v,t])=>`<tr><td>${t}</td>${roles.map(r=>`<td style="white-space:nowrap"><label title="Видит"><input type="checkbox" data-acc="${r}:${v}" ${has(r,v)?'checked':''} aria-label="${ROLE[r]}: ${t} — видит"> 👁</label>
      <label title="Может менять" style="margin-left:8px"><input type="checkbox" data-accedit="${r}:${v}" ${can(r,v)?'checked':''} ${has(r,v)&&r!=='viewer'?'':'disabled'} aria-label="${ROLE[r]}: ${t} — может менять"> ✎</label></td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="meta" style="margin:0">«Административный штат» всегда видите только вы. Консультанты в программу не входят — им доступен только Telegram-бот.</p>
    <div class="row"><button class="btn small" id="acc-reset">Вернуть по умолчанию</button><span class="meta">Изменения сохраняются сразу; сотрудник увидит их после обновления страницы.</span></div></div>`;
}

async function loadEmps(){ const { data } = await sb.from('employees').select('*').order('created_at'); S.emps = data || []; }
function renderEmps(){
  const list = S.emps.filter(e => e.role!=='consultant').sort((a,b)=>(b.active-a.active) || String(a.full_name).localeCompare(String(b.full_name),'ru'));
  if(!document.getElementById('emp-css')){ const st = document.createElement('style'); st.id = 'emp-css'; st.textContent = `.emp-tbl td,.emp-tbl th{padding:5px 8px;vertical-align:middle}.emp-tbl td{white-space:nowrap}.emp-tbl input,.emp-tbl select{padding:4px 6px;font-size:13px}.emp-tbl details.dd summary{padding:4px 8px;font-size:13px}.emp-tbl tr.off td{opacity:.5}.emp-add>summary,.emp-acc>summary{cursor:pointer;font-weight:600;list-style:none}.emp-add>summary::-webkit-details-marker,.emp-acc>summary::-webkit-details-marker{display:none}`; document.head.append(st); }
  $('#main').innerHTML = `<div class="row" style="flex-wrap:wrap"><h2 style="margin:0">Сотрудники с доступом к Silver <span class="meta">${list.filter(e=>e.active).length}</span></h2></div>
    <p class="meta" style="margin:4px 0 10px">Консультанты здесь не показываются — они в «Зарплате» и работают через Telegram-бота.</p>
    <details class="card emp-add" style="margin-bottom:10px"><summary>+ Добавить сотрудника</summary>
      <div class="stack" style="margin-top:8px;gap:6px"><div class="row" style="flex-wrap:wrap;justify-content:flex-start">
        <input id="ne-phone" placeholder="+7 7__ ___ __ __" inputmode="tel"><input id="ne-name" placeholder="Имя и фамилия" style="flex:1;min-width:160px">
        <select id="ne-role">${Object.entries(ROLE).filter(([k])=>k!=='consultant'&&(k!=='owner'||S.me.role==='owner')).map(([k,v])=>`<option value="${k}" ${k==='manager'?'selected':''}>${v}</option>`).join('')}</select>
        ${storesDD([], id=>`class="ne-store" value="${id}"`)}<button class="btn primary small" id="ne-add">Добавить</button></div>
      <span class="meta">Сотрудник входит кнопкой «Войти через Telegram» и делится этим же номером в боте — пароль не нужен.</span></div></details>
    <div class="scroll"><table class="emp-tbl"><thead><tr><th>Имя</th><th>Телефон</th><th>Роль</th><th>Магазины</th><th title="Может входить">Вкл.</th><th title="Официально трудоустроен">Офиц.</th>${S.me.role==='owner'?'<th>Вход</th>':''}</tr></thead><tbody>
    ${list.map(e=>`<tr class="${e.active?'':'off'}"><td><b>${esc(e.full_name)}</b> <span class="meta" title="${e.telegram_id?'Telegram привязан':'Telegram не привязан'}${!e.auth_user_id?' · ещё не входил':''}">${e.telegram_id?'✈':''}${!e.auth_user_id?' · не входил':''}</span></td>
      <td><input data-ephone="${e.id}" value="${esc(e.phone||'')}" placeholder="нет телефона" inputmode="tel" style="width:135px"></td>
      <td><select data-erole="${e.id}">${Object.entries(ROLE).filter(([k])=>k!=='consultant').map(([k,v])=>`<option value="${k}" ${e.role===k?'selected':''}>${v}</option>`).join('')}</select></td>
      <td>${['owner','viewer'].includes(e.role)?'<span class="meta">все</span>':(()=>{ const ids=e.store_ids||(e.home_store_id?[e.home_store_id]:[]); return storesDD(ids, id=>`data-estores="${e.id}:${id}"`); })()+(e.role==='manager'?' <span class="meta" title="Менеджер видит все магазины; отмеченные — подтверждает перемещения">ⓘ</span>':'')}</td>
      <td style="text-align:center"><input type="checkbox" data-eact="${e.id}" ${e.active?'checked':''} aria-label="включён"></td>
      <td style="text-align:center"><input type="checkbox" data-eoff="${e.id}" ${e.official?'checked':''} aria-label="официально"></td>
      ${S.me.role==='owner'?`<td><button class="btn small" data-epass="${e.id}" title="Задать логин и пароль для входа без Telegram">🔑 Логин</button></td>`:''}</tr>`).join('')}</tbody></table></div>
    ${S.me.role==='owner'?`<details class="card emp-acc" style="margin-top:12px"><summary>⚙ Какие вкладки видит каждая роль</summary>${accessHtml()}</details>`:''}`;
}
async function updEmp(id, patch){ const { error } = await sb.from('employees').update(patch).eq('id', id); if(error) toast(errText(error)); else toast('Сохранено'); }

/* ---------- модальное окно ---------- */
function modal(html){ $('#modal').innerHTML = `<div class="overlay"><div class="dialog" role="dialog" aria-modal="true">${html}</div></div>`; }
function closeModal(){ $('#modal').innerHTML = ''; }

/* ---------- события ---------- */
let searchTimer;
document.addEventListener('click', async e => {
  if(e.target.closest('button')) return;
  const tr = e.target.closest('[data-sakey]'); if(!tr) return;
  const k = tr.dataset.sakey; S.saKey=k; S.saItems=null; render();
  const { data, error } = await sb.rpc('stock_group_items', { p_stores: selStores(), p_group: S.saGroup, p_key: k, p_filter: S.saFilter, p_limit: 100 });
  if(error) toast(errText(error)); S.saItems = data || []; render();
  const h = document.querySelector('#main h2:last-of-type'); h && h.scrollIntoView({behavior:'smooth'});
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button,input[type=checkbox]'); if(!t) return;
  const d = t.dataset;
  if('close' in d) return closeModal();
  if(d.view) return;
  if(d.add){ const p = S.found.find(x=>x.id===d.add); addToCart(p); S.q=''; S.found=[]; render(); $('#q') && $('#q').focus(); }
  else if(t.id==='q-add'){ const r = searchCatalog(S.q); if(r.length===1 || (r[0] && (r[0].barcode===S.q.trim()))){ addToCart(r[0]); S.q=''; S.found=[]; render(); } else doSearch(); }
  else if(d.inc){ S.cart[+d.inc].qty++; syncPays(); render(); }
  else if(d.dec){ const l=S.cart[+d.dec]; if(l.qty>1) l.qty--; syncPays(); render(); }
  else if(d.del){ S.cart.splice(+d.del,1); syncPays(); render(); }
  else if(d.dt){ S.discType=d.dt; syncPays(); render(); }
  else if(d.pay==='certificate' && !('certificate' in S.pays)){ S.pays.certificate=0; S.cert=null; S.certCode=''; S.certQ=''; render(); await loadCertList(); render(); }
  else if(d.pay){ const k=d.pay; if(k in S.pays){ delete S.pays[k]; if(k==='certificate'){ S.cert=null; S.certCode=''; } } else S.pays[k] = k==='bonus' ? Math.min(maxBonus(), Math.max(0, totals().total-paid())) : Math.max(0, totals().total-paid()); syncPays(); render(); }
  else if(t.id==='cust-find') lookupCustomer();
  else if(t.id==='cust-clear'){ S.cust=null; S.phone=''; S.custMsg=''; delete S.pays.bonus; syncPays(); render(); }
  else if(t.id==='cust-create'){
    const p = normPhone(S.phone); const { error } = await sb.rpc('customer_upsert', { p_phone:p, p_name:$('#new-name').value, p_birthday:$('#new-bd').value||null });
    if(error) return toast(errText(error)); toast('Клиент создан'); lookupCustomer();
  }
  else if(d.ldt){ const [i,v]=d.ldt.split(':'); S.cart[+i].dt=v; syncPays(); render(); }
  else if(d.certpick){ const c=(S.certList||[]).find(x=>x.code===d.certpick); if(c){ S.cert=c; S.certCode=c.code; const other=Object.entries(S.pays).filter(([k])=>k!=='certificate').reduce((a,[,v])=>a+(+v||0),0); S.pays.certificate=Math.max(0,Math.min(+c.balance, totals().total-other)); syncPays(); render(); } }
  else if(t.id==='cert-change'){ S.cert=null; S.certCode=''; S.pays.certificate=0; syncPays(); render(); }
  else if(t.id==='clear'){ S.cart=[]; S.disc=0; S.pays={}; S.certCode=''; S.cert=null; S.certQ=''; render(); }
  else if(t.id==='checkout') checkout();
  else if(t.id==='sq-go'){ (S.sf ||= {lim:100}).lim = 100; await loadSales(); render(); }
  else if(t.id==='sf-more'){ S.sf.lim += 100; t.disabled = true; await loadSales(); render(); }
  else if(t.id==='sf-reset'){ S.sf = { from:'', to:'', kind:'', lim:100 }; S.salesQ = ''; await loadSales(); render(); }
  else if(d.ret) openReturn(d.ret);
  else if(t.id==='stq-go'){ await loadStockView(); render(); }
  else if(t.id==='stf-clear'){ S.stockF={}; await loadStockView(); render(); }
  else if(d.hist) openHistory(d.hist);
  else if(t.id==='cc-go'){ const v=$('#cc').value.trim(); if(v) checkCert(v); }
  else if(d.ck){ document.querySelectorAll('#ck-kind button').forEach(b=>b.setAttribute('aria-pressed', b===t)); }
  else if(t.id==='c-sell') sellCert(t);
  else if(t.id==='c-open'){ const sh = S.posShift && S.posShift[S.store]; if(sh===false) return toast('Сначала откройте смену'); modal(certSellHtml()); setTimeout(()=>$('#c-code')&&$('#c-code').focus(), 50); }
  else if(d.cpay){ document.querySelectorAll('#c-pay button').forEach(b=>b.setAttribute('aria-pressed', b===t)); }
  else if(d.eact){ updEmp(d.eact, { active:t.checked }); }
  else if(d.eoff){ updEmp(d.eoff, { official:t.checked }); }
  else if(d.estores){ const [eid, sid] = d.estores.split(':'); const e = S.emps.find(x=>x.id===eid); if(e){ const cur = new Set(e.store_ids||(e.home_store_id?[e.home_store_id]:[])); t.checked ? cur.add(+sid) : cur.delete(+sid); e.store_ids=[...cur].sort((a,b)=>a-b); updEmp(eid, { store_ids: e.store_ids }); const sm=t.closest('details.dd'); if(sm) sm.querySelector('summary').textContent=ddSummary(e.store_ids); } }
  else if(d.sbtn){ const id=+d.sbtn, cur = selStores(), wasAll = cur.length===S.stores.length; S.sel = wasAll ? [id] : cur.includes(id) ? cur.filter(x=>x!==id) : [...cur, id]; if(!S.sel.length) S.sel = S.stores.map(s=>s.id); onSelChange(); }
  else if(d.sgroup){ const g=d.sgroup; S.sel = S.stores.filter(st => g==='all' || st.brand===g || st.city===g).map(st=>st.id); onSelChange(); }
  else if(d.sone){ const id=+d.sone; const wasAll = selStores().length === S.stores.length; // были выбраны все — нажатие на магазин оставляет только его; дальше нажатия добавляют/убирают
    S.sel = wasAll ? [id] : t.checked ? [...new Set([...S.sel, id])] : S.sel.filter(x=>x!==id); if(!S.sel.length) S.sel=[id]; onSelChange(); }
  else if(t.id==='nm-new'){ nmOpen({}); }
  else if(d.nmsort){ const f = S.nm, k = d.nmsort; if(f.sort===k) f.desc = !f.desc; else { f.sort = k; f.desc = ['cost','price','stock','site'].includes(k); } f.off = 0; render(); await loadNom(); render(); }
  else if(t.id==='nm-close') nmClose();
  else if(t.id==='nm-save'){ t.disabled=true; await nmSave(); }
  else if(d.nmopen){ const p=(S.nm.data&&S.nm.data.rows||[]).find(r=>r.id===d.nmopen); if(p) nmOpen(p); }
  else if(d.nmpage){ S.nm.off=Math.max(0,(+d.nmpage-1)*(S.nm.lim||50)); render(); await loadNom(); render(); scrollTo(0,0); }
  else if(d.nmlink||d.nmunlink){ const key=d.nmlink||d.nmunlink, [site,uid]=key.split(':');
    const { error } = await sb.rpc('site_link_set', { p_site:site, p_uid:+uid, p_product: d.nmlink?S.nm.ed.id:null, p_status: d.nmlink?'confirmed':'rejected' });
    if(error) toast(errText(error)); else { toast(d.nmlink?'Связано с сайтом':'Отвязано'); S.nm.sq=''; S.nm.sfound=[]; await loadNom(); const fr=S.nm.data.rows.find(r=>r.id===S.nm.ed.id); if(fr) nmOpen(fr); else render(); } }
  else if(d.wook||d.wono){ t.disabled=true; const { data, error } = await sb.rpc('decide_writeoff', { p_id:d.wook||d.wono, p_approve:!!d.wook, p_note:null }); if(error){ toast(errText(error)); t.disabled=false; return; } toast(data); await loadWhSide(); render(); }
  else if(d.posub){ PO.osub=d.posub; render(); await loadPo(); render(); }
  else if(d.pomode){ PO.mode=d.pomode; if(S.view!=='po') S.view='po'; render(); await loadPo(); render(); }
  else if(d.nattrok){ const p = {}; document.querySelectorAll('[data-nattr]').forEach(x => { const k = x.dataset.nattr; p[k] = k==='hypo' ? (x.value===''?null:x.value==='true') : x.value.trim(); });
    t.disabled = true; const { data, error } = await sb.rpc('product_attrs_ok', { p_id:d.nattrok, p_attrs:p }); if(error){ t.disabled=false; return toast(errText(error)); }
    toast(String(data||'Сохранено')); (S.nm.attrs||{})[d.nattrok] = undefined; render(); }
  else if(d.pomfind){ PO.mfind = PO.mfind===d.pomfind ? null : d.pomfind; PO.mq=''; if(!S.catalog) loadCatalog().then(()=>{ const r=document.getElementById('po-mq-res'); if(r) r.innerHTML=poMqRes(PO.mfind); }); render(); const el=document.getElementById('po-mq'); if(el) el.focus(); }
  else if(d.pomneed){ PO.mneed=d.pomneed; PO.plist=null; PO.clist=null; render(); await loadPo(); render(); }
  else if(d.chbok||d.chbno){ const [ref, poi] = (d.chbok||d.chbno).split(':'); t.disabled = true; const { error } = await sb.rpc('charm_buy_decide', { p_ref:ref, p_poi: d.chbok ? poi : null });
    if(error){ t.disabled=false; return toast(errText(error)); } toast(d.chbok?'Связано с закупом':'Убрано');
    if(S.view==='site' && CHN2.open && CHN2.need!=='charms'){ const r = (CHN2.rows||[]).find(x=>x.id===CHN2.open); if(r && d.chbok) r.models_buy = (r.models_buy||0) + 1; await loadGroup(CHN2.open); return render(); }
    await loadPo(); render(); }
  else if(d.pmsfind){ if(PO.sfind===d.pmsfind){ PO.sfind = null; return render(); } PO.sfind = d.pmsfind; PO.sq = (d.name||'').split(' ').slice(0,2).join(' '); PO.sfound = []; render();
    const { data } = await sb.rpc('site_search', { p_q: PO.sq }); PO.sfound = data || []; render(); const el = $('#pm-sq'); if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
  else if(d.pmslink){ const [st, uid, pid] = d.pmslink.split(':'); t.disabled = true; const { error } = await sb.rpc('site_link_set', { p_site:st, p_uid:+uid, p_product:pid, p_status:'confirmed' });
    if(error){ t.disabled=false; return toast(errText(error)); } toast('Связано с сайтом'); PO.sfind = null; await loadPo(); render(); }
  else if(d.pmsok){ const [st, uid, pid] = d.pmsok.split(':'); t.disabled = true; const { error } = await sb.rpc('site_link_set', { p_site:st, p_uid:+uid, p_product:pid, p_status:'confirmed' });
    if(error){ t.disabled=false; return toast(errText(error)); } toast('Подтверждено'); await loadPo(); render(); }
  else if(d.pmun){ const a = d.pmun.split(':'); t.disabled = true;
    const { error } = a[0]==='s' ? await sb.rpc('site_link_set', { p_site:a[1], p_uid:+a[2], p_product:null, p_status:'rejected' }) : await (async () => { let r = {}; for(const id of a[1].split(',')){ r = await sb.rpc('po_unlink_item', { p_item:id }); if(r.error) break; } return r; })();
    if(error){ t.disabled=false; return toast(errText(error)); } toast('Отвязано'); await loadPo(); render(); }
  else if(d.pmok||d.pmno){ const [k, ref, pid] = (d.pmok||d.pmno).split(':'); t.disabled = true;
    let data, error;
    for(const r1 of ref.split(',')){ ({ data, error } = k==='s' ? await sb.rpc('site_match_decide', { p_ref:r1, p_action:d.pmok?'link':'skip', p_product:pid||null }) : await sb.rpc('po_match_decide', { p_poi:r1, p_action:d.pmok?'link':'skip', p_product:pid||null })); if(error) break; }
    if(error){ t.disabled=false; return toast(errText(error)); } toast(d.pmok?'Связано':'Подсказка убрана'); if(S.view==='site'){ await loadChain(); } else await loadPo(); render(); }
  else if(d.pomscope){ PO.mscope=d.pomscope; PO.mlist=null; render(); await loadPo(); render(); }
  else if(d.pomatch){ const [poi, act, pid] = d.pomatch.split(':'); t.disabled = true;
    const { data, error } = PO.mscope==='site' ? await sb.rpc('site_match_decide', { p_ref:poi, p_action:act, p_product:pid||null }) : await sb.rpc('po_match_decide', { p_poi:poi, p_action:act, p_product:pid||null }); if(error){ t.disabled=false; return toast(errText(error)); }
    toast(act==='new'?'Отмечено как новый товар — создадите карточку при приёмке':String(data||'Готово')); PO.mlist = (PO.mlist||[]).filter(x=>x.poi_id!==poi); render(); }

  else if(d.pofilter){ PO.filter=d.pofilter; PO.list=null; render(); await loadPo(); render(); }
  else if(d.poper){ PO.anPer=d.poper; PO.an=null; render(); await loadPo(); render(); }
  else if(d.poadd){ const p = PO.found.find(x=>x.id===d.poadd); const dd = PO.d || (PO.d=poNew()); if(p){ const ex = dd.items.find(i=>i.pid===p.id); if(ex) ex.qty++; else dd.items.push({ pid:p.id, name:p.name, barcode:p.barcode, qty:1, cost:'' }); } PO.q=''; PO.found=[]; render(); }
  else if(d.podel!=null){ PO.d.items.splice(+d.podel,1); render(); }
  else if(d.posgrpby){ PO.sgrp = d.posgrpby; render(); }
  else if(d.posupall){ const ps = (PO.sug||[]).filter(x=>x.sup===d.posupall && poNd(x) >= Math.max(1,+PO.smin||1) && (!PO.scat || x.cat===PO.scat)); const dd = PO.d = poNew();
    dd.supplier = d.posupall;
    ps.forEach(p => dd.items.push({ pid:p.id, name:p.name, barcode:p.barcode, qty:Math.max(1,poNd(p)||1), cost:p.cost??'' }));
    PO.mode = 'new'; render(); scrollTo(0,0); toast(`Новый заказ: ${ps.length} поз. — проверьте количество и оформите`); }
  else if(d.posug){ t.disabled=true; const { data, error } = await sb.rpc('buy_list_set', { p_product:d.posug, p_qty:Math.max(1,+d.need||1) }); if(error){ t.disabled=false; return toast(errText(error)); } PO.blist = null; t.textContent='✓ В списке'; toast('Добавлено в «К заказу» ('+data+' поз.)'); }
  else if(d.bldel){ const { error } = await sb.rpc('buy_list_set', { p_product:d.bldel, p_qty:0 }); if(error) return toast(errText(error)); PO.blist = (PO.blist||[]).filter(x=>x.id!==d.bldel); render(); }
  else if(t.id==='bl-clear'){ if(t.dataset.sure!=='1'){ t.dataset.sure='1'; t.textContent='Точно очистить весь список?'; return; } const { error } = await sb.rpc('buy_list_clear'); if(error) return toast(errText(error)); PO.blist = []; render(); }
  else if(t.id==='po-save'){ const dd = PO.d; t.disabled=true;
    const { data, error } = await sb.rpc('po_save', { p:{ supplier:dd.supplier, store_id:+dd.store, eta:dd.eta, cargo_cost:dd.cargo, note:dd.note, currency:dd.cur, rate:dd.cur==='KZT'?1:poRate(dd), delivery_pct:dd.pct, items:dd.items.map(i=>({ product_id:i.pid, qty:+i.qty, price_cur:i.cost===''?null:+i.cost })) } });
    if(error){ toast(errText(error)); t.disabled=false; return; } toast('Заказ оформлен'); PO.d=null; PO.mode='orders'; PO.filter='open'; await loadPo(); render(); }
  else if(d.postatus){ const [id, st] = d.postatus.split(':'); const { error } = await sb.rpc('po_set_status', { p_id:id, p_status:st }); if(error) return toast(errText(error)); toast(st==='transit'?'Отмечено: в пути':'Заказ отменён'); await loadPo(); render(); }
  else if(d.poreceive){ const o = (PO.list||[]).find(x=>x.id===d.poreceive); PO.rcv = { id:d.poreceive, rate: o && o.currency!=='KZT' ? (+o.rate_now||+o.rate||'') : 1, qty:{} }; render(); await poAllocHint(); }
  else if(t.id==='po-rcv-cancel'){ PO.rcv = null; render(); }
  else if(t.id==='po-rcv-hint' && PO.rcv){ t.disabled = true; await poAllocHint(); }
  else if(t.id==='po-tr'){ translate1688(); }
  else if(t.id==='po-more'){ PO.lim = (PO.lim||40) + 40; render(); }
  else if(t.id==='po-sel-all'){ const q = (PO.oq||'').trim().toLowerCase(); PO.sel = PO.sel || {}; document.querySelectorAll('[data-posel]').forEach(c=>{ PO.sel[c.dataset.posel] = true; }); render(); }
  else if(t.id==='po-arch-go'){ let ids = Object.entries(PO.sel||{}).filter(([,v])=>v).map(([k])=>k);
    if(!ids.length && PO.archDate) ids = (PO.list||[]).filter(o=>['ordered','transit'].includes(o.status) && o.created_at.slice(0,10) <= PO.archDate).map(o=>o.id);
    if(!ids.length) return toast('Нечего отмечать');
    if(t.dataset.sure!=='1'){ t.dataset.sure='1'; t.textContent=`Точно отметить ${ids.length} заказ(ов) как уже принятые?`; return; }
    t.disabled = true; const { data, error } = await sb.rpc('po_close_archive_many', { p_ids:ids }); if(error){ t.disabled=false; return toast(errText(error)); }
    toast(`Отмечено как уже принятые: ${data}`); PO.sel = {}; PO.archDate = ''; await loadPo(); render(); }
  else if(d.pocreate){ const o = (PO.list||[]).find(x=>(x.items||[]).some(i=>i.item_id===d.pocreate)), i = o.items.find(x=>x.item_id===d.pocreate);
    if(!PO.cats){ const { data } = await sb.from('categories').select('id,name').eq('hidden',false).order('name'); PO.cats = data||[]; }
    const landed = poLanded(i.price_cur!=null?i.price_cur:(i.unit_cost||0)/(+o.rate||1), +o.rate_now||+o.rate||1, o.delivery_pct??10, o.cargo, (o.items||[]).reduce((a,x)=>a+x.qty,0));
    const gc = catGuess([i.title_ru, i.supplier_title, i.spec].filter(Boolean).join(' '));
    PO.mk = { item:i.item_id, name:(i.title_ru||'').replace(/цвет:.*$/i,'').slice(0,70).trim(), color:colorRu(i.spec||i.title_ru||''), brand:'', cat:gc||'', catAuto:!!gc, price:'', landed:Math.round(landed) }; PO.lnk = null; render();
    if(i.spec && /[\u4e00-\u9fff]/.test(i.spec)) trZh(i.spec).then(ru => { if(ru && PO.mk && PO.mk.item===i.item_id){ PO.mk.specRu = ru; if(!PO.mk.color) PO.mk.color = colorRu(ru); render(); } }); }
  else if(t.id==='po-mk-cancel'){ PO.mk = null; render(); }
  else if(t.id==='po-mk-save'){ const m = PO.mk, o = (PO.list||[]).find(x=>(x.items||[]).some(i=>i.item_id===m.item)), i = o.items.find(x=>x.item_id===m.item);
    m.name = $('#po-mk-name').value.trim(); m.price = $('#po-mk-price').value; m.cat = $('#po-mk-cat').value; m.color = $('#po-mk-color').value.trim(); m.brand = $('#po-mk-brand').value;
    if(!m.brand) return toast('Отметьте бренд: MOON, Sunshine или оба'); if(/[\u4e00-\u9fff]/.test(m.color)) return toast('Цвет напишите по-русски'); t.disabled = true;
    if(!m.name || /[\u4e00-\u9fff]/.test(m.name)) m.name = 'Без названия';  // название позже даст Анна — товар попадёт в её список дел
    const { data, error } = await sb.rpc('product_save', { p:{ name:m.name, price:+m.price||0, brand:m.brand, category_id:m.cat||null, color:m.color||null, photo_url:i.supplier_photo||null, purchase_url:i.supplier_url||null, supplier:o.supplier||null } });
    if(error){ t.disabled=false; return toast(errText(error)); }
    const l = await sb.rpc('po_link_item', { p_item:i.item_id, p_product:data.id }); if(l.error){ t.disabled=false; return toast(errText(l.error)); }
    S.catalog.push([data.id, data.barcode, '', m.name, +m.price, i.supplier_photo||'', m.cat?+m.cat:null]);
    toast('Товар создан, штрихкод '+data.barcode+(+m.price>0?'':' · розничную цену поставит Анна')); PO.mk = null; await loadPo(); render(); }
  else if(d.poarch){ if(t.dataset.sure!=='1'){ t.dataset.sure='1'; t.textContent='Закрыть без приёмки?'; return; } const { error } = await sb.rpc('po_close_archive', { p_id:d.poarch }); if(error) return toast(errText(error)); toast('Заказ закрыт без оприходования'); await loadPo(); render(); }
  else if(t.id==='po-rcv-ok'){ const r = PO.rcv, o = (PO.list||[]).find(x=>x.id===r.id); t.disabled=true;
    const main = +(r.store||o.store||S.store);
    const items = (o.items||[]).map(i=>{ const A = (r.al||{})[i.item_id] || { [main]: i.qty }; return { item_id:i.item_id, alloc: Object.entries(A).filter(([,v])=>+v>0).map(([s,v])=>({ store:+s, qty:+v })) }; });
    const { error } = await sb.rpc('po_receive', { p_id:r.id, p_items:items, p_rate: o.currency==='KZT' ? 1 : +r.rate, p_store: main });
    if(error){ toast(errText(error)); t.disabled=false; return; } PO.rcv = null; toast('Товар принят, себестоимость пересчитана'); await loadPo(); render(); }
  else if(d.polink){ const [item, pid] = d.polink.split(':'); const { error } = await sb.rpc('po_link_item', { p_item:item, p_product:pid||null }); if(error) return toast(errText(error)); PO.lnk = null; toast(pid?'Связано с товаром базы':'Связь снята'); if(TRK.open && TRK.items){ const r2 = await sb.rpc('cargo_po_items', { p_po:TRK.open }); if(!r2.error) TRK.items[TRK.open] = r2.data||{items:[]}; } await loadPo(); render(); }
  else if(d.polinkopen){ PO.lnk = { item:d.polinkopen, q:'', found:[] }; render(); const el = document.getElementById('po-lnk-q'); if(el) el.focus(); }
  else if(d.pfper){ PF.per=d.pfper; await loadProfit(); render(); }
  else if(t.id==='pf-add'){ const a = PF.add; a.store = a.store || (S.allStores[0]||{}).id; if(!(+a.amount>0)) return toast('Укажите сумму');
    const { error } = await sb.rpc('store_cost_add', { p_store:+a.store, p_month:a.month+'-01', p_category:a.cat, p_amount:+a.amount, p_note:a.note });
    if(error) return toast(errText(error)); toast('Расход добавлен'); a.amount=''; a.note=''; await loadProfit(); render(); }
  else if(d.pfdel){ const { error } = await sb.rpc('store_cost_del', { p_id:d.pfdel }); if(error) return toast(errText(error)); await loadProfit(); render(); }
  else if(d.trg){ S.trG=d.trg; S.trend=null; render(); loadTrends(); }
  else if(d.paadd){ const id=d.paadd, amt=+($('#pa-amt-'+id)||{}).value; if(!(amt>0)) return toast('Укажите сумму');
    const { error } = await sb.rpc('pay_adj_add', { p_employee:id, p_month:PY.month+'-01', p_kind:$('#pa-kind-'+id).value, p_amount:amt, p_note:$('#pa-note-'+id).value });
    if(error) return toast(errText(error)); toast('Добавлено'); PY.open=id; await loadPay(); render(); }
  else if(d.papayall){ const { error } = await sb.rpc('pay_adj_add', { p_employee:d.papayall, p_month:PY.month+'-01', p_kind:d.kind||'paid', p_amount:+d.rest, p_note:'остаток' });
    if(error) return toast(errText(error)); toast('Отмечено как выплачено'); PY.open=d.papayall; await loadPay(); render(); }
  else if(d.padel){ const { error } = await sb.rpc('pay_adj_del', { p_id:d.padel }); if(error) return toast(errText(error)); await loadPay(); render(); }
  else if(d.pyopen){ PY.open = PY.open===d.pyopen ? null : d.pyopen; render(); }
  else if(d.pydel){ const [emp,kind]=d.pydel.split(':'); const { error } = await sb.rpc('work_hours_set', { p_store:+PY.store, p_day:PY.day, p_employee:emp, p_hours:0, p_kind:kind }); if(error) toast(errText(error)); else { await loadPay(); render(); } }
  else if(t.id==='py-add'){ if(!PY.add.emp || !(+PY.add.hours>0)) return toast('Выберите сотрудника и часы');
    const { error } = await sb.rpc('work_hours_set', { p_store:+PY.store, p_day:PY.day, p_employee:PY.add.emp, p_hours:+PY.add.hours, p_kind:PY.add.kind });
    if(error) return toast(errText(error)); PY.add = { emp:'', hours:'', kind:'sale' }; toast('Добавлено в табель'); await loadPay(); render(); }
  else if(d.csdir){ CS.dir=d.csdir; CS.cat=''; render(); }
  else if(d.cscat!=null){ CS.cat=d.cscat; render(); }
  else if(d.csdays){ CS.days=+d.csdays; await loadCash(); render(); }
  else if(d.csph){ openCashPhoto(d.csph); }
  else if(d.csok||d.csno){ const { error } = await sb.rpc('cash_move_confirm', { p_id:d.csok||d.csno, p_ok:!!d.csok }); if(error) toast(errText(error)); else { toast(d.csok?'Подтверждено':'Отмечено: не получено'); await loadCash(); render(); } }
  else if(t.id==='cs-save'){ t.disabled=true;
    const { error } = await sb.rpc('cash_move_add', { p_store:S.store, p_direction:CS.dir, p_category:CS.cat, p_amount:+CS.amount, p_comment:CS.comment, p_collector:CS.collector, p_photo:CS.photo });
    if(error){ toast(errText(error)); t.disabled=false; return; }
    toast(CS.dir==='in'?'Внесение записано':'Расход записан'); Object.assign(CS, { cat:'', amount:'', comment:'', collector:'', photo:null, photoUrl:'', cats:null }); await loadCash(); render(); }
  else if(t.id==='go-shift'){ S.view='shifts'; render(); await loadShifts(); render(); }
  else if(d.bkbrand){ BK.brand=d.bkbrand; BK.off=0; BK.cur=null; BK.card=null; render(); await loadBonus(); render(); }
  else if(d.bkopen){ await openBonusClient(d.bkopen); }
  else if(d.bkpage){ BK.off=Math.max(0,BK.off+50*(+d.bkpage)); render(); await loadBonus(); render(); }
  else if(t.id==='bk-save'){ const { error } = await sb.rpc('customer_edit', { p_customer:BK.cur, p_name:$('#bk-name').value, p_birthday:$('#bk-bd').value||null }); if(error) toast(errText(error)); else { toast('Сохранено'); await openBonusClient(BK.cur); } }
  else if(t.id==='bk-adj'){ const amt=+$('#bk-amt').value; t.disabled=true;
    const { error } = await sb.rpc('bonus_adjust', { p_customer:BK.cur, p_brand:BK.brand, p_amount:amt, p_reason:$('#bk-reason').value, p_ttl_days:+$('#bk-ttl').value||91 });
    if(error){ toast(errText(error)); t.disabled=false; } else { toast('Бонусы скорректированы'); await openBonusClient(BK.cur); loadBonus().then(render); } }
  else if(t.id==='acc-reset'){ const [a,b] = await Promise.all([sb.rpc('set_tab_access', { p:{} }), sb.rpc('set_tab_edit', { p:{} })]); if(a.error||b.error) toast(errText(a.error||b.error)); else { S.tabAccess={}; S.tabEdit={}; toast('Доступы по умолчанию'); render(); } }
  else if(t.id==='nc-add'){ const ids=[...document.querySelectorAll('.nc-store:checked')].map(x=>+x.value); PY.consOpen = true;
    const { error } = await sb.rpc('employee_add', { p_phone:$('#nc-phone').value, p_name:$('#nc-name').value, p_role:'consultant', p_store_ids:ids });
    if(error) toast(errText(error)); else { toast('Консультант добавлен'); await loadEmps(); render(); } }
  else if(t.id==='ne-add'){ const ids=[...document.querySelectorAll('.ne-store:checked')].map(x=>+x.value);
    const { error } = await sb.rpc('employee_add', { p_phone:$('#ne-phone').value, p_name:$('#ne-name').value, p_role:$('#ne-role').value, p_store_ids:ids });
    if(error) toast(errText(error)); else { toast('Сотрудник добавлен'); await loadEmps(); render(); } }
  else if(d.reqcap!=null){ const l=S.cart[+d.reqcap]; if(!l) return; t.disabled=true;
    const { error } = await sb.rpc('request_capitalize', { p_store:S.store, p_product:l.pid, p_qty:+d.need||1, p_note:'Пробивали на кассе' });
    if(error) { toast(errText(error)); t.disabled=false; } else { (S.reqSent ||= {})[l.pid+':'+S.store]=true; toast('Запрос отправлен менеджеру'); render(); } }
  else if(d.reqst){ S.reqSt=d.reqst; await loadReqs(); render(); }
  else if(d.reqok||d.reqno){ const id=d.reqok||d.reqno; const q=+(document.getElementById('rq-'+id)||{}).value||null;
    const { error } = await sb.rpc('decide_request', { p_id:id, p_approve:!!d.reqok, p_qty:q, p_note:null });
    if(error) toast(errText(error)); else { toast(d.reqok?'Оприходовано':'Отклонено'); S.stock={}; await loadReqs(); render(); } }
  else if(d.bmode){ if(d.bmode==='spend'){ S.pays.bonus = Math.min(maxBonus(), totals().total); } else { delete S.pays.bonus; } syncPays(); render(); }
  else if(d.cfst){ S.cf.st=d.cfst; render(); await loadCerts(); render(); }
  else if(t.id==='st-grp'){ t.disabled = true; const { data, error } = await sb.rpc('site_group_match', { p_site:S.st.site, p_apply:false }); t.disabled = false; if(error) return toast(errText(error));
    modal(`<h2>Общие штрихкоды · ${esc(SITE_NAME[S.st.site]||S.st.site)}</h2>
      <p>Несвязанные карточки сайта, для которых в базе есть ровно один общий штрихкод того же типа и цены (например, «Серьги Веер» за 3 500 ₸ → «Серьги 3500»): <b>${data.n}</b>.</p>
      ${data.examples.length?`<ul class="meta">${data.examples.map(x=>`<li>${esc(x.title)} · ${fmt(x.price)} → ${esc(x.to)}</li>`).join('')}</ul>`:''}
      ${data.ambiguous?`<p class="meta">Ещё ${data.ambiguous} карточек подходят сразу к нескольким одинаковым общим штрихкодам — их свяжите вручную: при открытии карточки они будут первыми в списке.</p>`:''}
      <p class="meta">Связи можно поправить потом по одной — они попадут в статус «авто».</p>
      <div class="row"><button class="btn" data-close>Отмена</button>${data.n?`<button class="btn primary" id="st-grp-go">Связать ${data.n}</button>`:''}</div>`); }
  else if(t.id==='st-grp-go'){ t.disabled = true; const { data, error } = await sb.rpc('site_group_match', { p_site:S.st.site, p_apply:true }); closeModal(); if(error) return toast(errText(error)); toast('Связано: '+data.n); S.st.off=0; await loadSite(); render(); }
  else if(t.id==='st-part-save'){ const r = await sb.rpc('site_part_name_set', { p_part:S.st.part, p_name:$('#st-part-name').value }); if(r.error) return toast(errText(r.error)); toast('Название раздела сохранено'); S.st.parts=null; await loadSite(); render(); }
  else if(d.stsite){ S.st.site=d.stsite; S.st.off=0; S.st.open=null; render(); await loadSite(); render(); }
  else if('stsort' in d){ const k = d.stsort; if(!k){ S.st.sort = null; S.st.desc = false; } else if(S.st.sort===k) S.st.desc = !S.st.desc; else { S.st.sort = k; S.st.desc = ['price','stock'].includes(k); } S.st.off = 0; render(); await loadSite(); render(); }
  else if(d.ststatus){ S.st.status=d.ststatus; S.st.off=0; S.st.open=null; render(); await loadSite(); render(); }
  else if(d.stpage){ S.st.off=Math.max(0,S.st.off+50*(+d.stpage)); S.st.open=null; render(); await loadSite(); render(); window.scrollTo(0,0); }
  else if(d.stok){ await siteSet(d.stok, d.pid, 'confirmed'); }
  else if(d.stpick){ await siteSet(d.stpick, d.pid, 'confirmed'); }
  else if(d.stno){ await siteSet(d.stno, null, 'rejected'); }
  else if(d.stopen){ if(S.st.open===d.stopen){ S.st.open=null; render(); } else { S.st.open=d.stopen; S.st.cands=null; S.st.cq=''; S.st.cfound=[]; render();
      const [site,uid]=d.stopen.split(':'); const { data } = await sb.rpc('site_candidates', { p_site:site, p_uid:+uid }); S.st.cands=data||[]; render(); } }
  else if(d.anmode){ S.anMode=d.anmode; render(); await loadAnalytics(); render(); }
  else if(d.sagroup){ S.saGroup=d.sagroup; render(); await loadStockAn(); render(); }
  else if(d.safilter!=null){ e.stopPropagation(); S.saFilter={...S.saFilter, [S.saGroup]:d.safilter}; S.saGroup = S.saGroup==='category'?'material':'category'; render(); await loadStockAn(); render(); }
  else if(d.saunf){ const f={...S.saFilter}; delete f[d.saunf]; S.saFilter=f; render(); await loadStockAn(); render(); }
  else if(d.wmode){ S.wmode=d.wmode; S.dq=''; S.dfound=[]; await loadWhSide(); render(); }
  else if(d.dadd){ const p=S.dfound.find(x=>x.id===d.dadd); if(p) docAdd(p); }
  else if(t.id==='dq-add'){ const r=searchCatalog(S.dq); if(r.length===1 || (r[0]&&r[0].barcode===S.dq.trim())) docAdd(r[0]); else { S.dfound=r; render(); } }
  else if(d.ddel){ S.doc.items.splice(+d.ddel,1); render(); }
  else if(t.id==='d-post'){ t.disabled=true; await postDoc(); }
  else if(d.trok || d.trno){ const note = d.trno ? (prompt('Причина отказа (необязательно)')||'') : null; const { error } = await sb.rpc('transfer_decide', { p_transfer:d.trok||d.trno, p_approve:!!d.trok, p_note:note }); if(error) toast(errText(error)); else { toast(d.trok?'Перемещение подтверждено, товар списан с отправителя':'Перемещение отклонено'); await loadWhSide(); render(); } }
  else if(d.trrecv){ const { error } = await sb.rpc('receive_transfer', { p_transfer:d.trrecv }); if(error) toast(errText(error)); else { toast('Перемещение принято'); await loadWhSide(); render(); } }
  else if(d.labels){ printLabels(JSON.parse(d.labels)); }
  else if(t.id==='au-start'){ const { error } = await sb.rpc('audit_start', { p_store:S.auStore||S.store }); if(error) toast(errText(error)); await loadAudit(); render(); }
  else if(t.id==='au-close'||t.id==='au-close-full'){ const full=t.id==='au-close-full';
    modal(`<h2>Закрыть ревизию?</h2><p>${full?'Все товары, которые не посчитали, будут обнулены в этом магазине.':'Остатки поправятся только по посчитанным товарам.'}</p>
      <div class="row"><button class="btn" data-close>Отмена</button><button class="btn primary" data-auclose="${full?1:0}">Закрыть ревизию</button></div>`); }
  else if(d.auclose!=null){ const { error } = await sb.rpc('close_audit', { p_audit:S.audit.id, p_full:d.auclose==='1' }); closeModal(); if(error) toast(errText(error)); else { toast('Ревизия закрыта, остатки поправлены'); await loadAudit(); render(); } }
  else if(d.ssort){ if(String(S.stockSort)===d.ssort) S.stockDir = S.stockDir==='desc'?'asc':'desc'; else { S.stockSort = d.ssort; S.stockDir = 'desc'; } await loadStockView(); render(); }
  else if(d.period){ S.period=d.period; if(d.period!=='custom'){ S.an=null; render(); await loadAnalytics(); } render(); }
  else if(t.id==='an-go'){ S.from=$('#an-from').value; S.to=$('#an-to').value; S.an=null; render(); await loadAnalytics(); render(); }
});
document.addEventListener('change', async e => {
  const t = e.target, d = t.dataset;
  if(t.id==='st-part'){ S.st.part=t.value||null; S.st.off=0; S.st.open=null; render(); await loadSite(); render(); return; }
  if(d.erole) updEmp(d.erole, { role:t.value });
  if(d.ephone){ const p = normPhone(t.value); if(t.value.trim() && !p) return toast('Телефон: 10 цифр после +7'); if(p && S.emps.some(x=>x.id!==d.ephone && x.phone===p)) return toast('Этот телефон уже у другого сотрудника'); t.value = p||''; const e2 = S.emps.find(x=>x.id===d.ephone); if(e2) e2.phone = p; updEmp(d.ephone, { phone: p }); }
  if(d.stf){ (S.stockF ||= {})[d.stf]=t.value; await loadStockView(); render(); }
  if(d.accedit){ const [r,v]=d.accedit.split(':'); const E={...(S.tabEdit||{})}; const vis=Array.isArray((S.tabAccess||{})[r])?S.tabAccess[r]:defaultTabs(r);
    const cur=new Set(Array.isArray(E[r])?E[r]:vis); t.checked?cur.add(v):cur.delete(v); E[r]=ALL_TABS.map(([x])=>x).filter(x=>cur.has(x));
    const { error } = await sb.rpc('set_tab_edit', { p:E }); if(error){ toast(errText(error)); t.checked=!t.checked; } else { S.tabEdit=E; toast(t.checked?'Может менять':'Только смотреть'); } }
  if(d.acc){ const [r,v]=d.acc.split(':'); const A={...(S.tabAccess||{})}; const cur=new Set(Array.isArray(A[r])?A[r]:defaultTabs(r)); t.checked?cur.add(v):cur.delete(v);
    A[r]=ALL_TABS.map(([x])=>x).filter(x=>cur.has(x)); const { error } = await sb.rpc('set_tab_access', { p:A }); if(error){ toast(errText(error)); t.checked=!t.checked; } else { S.tabAccess=A; toast('Сохранено'); } }
  if(t.id==='cs-photo'){ cashPhoto(t.files[0]); }
  if(t.id==='sg-import' && t.files[0]){ sagiImport(t.files[0]); }
  if(t.id==='pf-from'){ PF.from=t.value; await loadProfit(); render(); } if(t.id==='pf-to'){ PF.to=t.value; await loadProfit(); render(); }
  if(t.id==='pf-store'){ PF.add.store=t.value; } if(t.id==='pf-month'){ PF.add.month=t.value; } if(t.id==='pf-cat'){ PF.add.cat=t.value; }
  if(t.classList && t.classList.contains('nc-store')){ const ids=[...document.querySelectorAll('.nc-store:checked')].map(x=>+x.value); const sm=t.closest('details.dd'); if(sm) sm.querySelector('summary').textContent=ddSummary(ids); }
  if(t.classList && t.classList.contains('ne-store')){ const ids=[...document.querySelectorAll('.ne-store:checked')].map(x=>+x.value); const sm=t.closest('details.dd'); if(sm) sm.querySelector('summary').textContent=ddSummary(ids); }
  if(t.id==='po-store' && PO.d){ PO.d.store=+t.value; } if(t.id==='po-eta' && PO.d){ PO.d.eta=t.value; }
  if(t.dataset && t.dataset.poqty!=null && PO.d){ PO.d.items[+t.dataset.poqty].qty = Math.max(1, +t.value||1); render(); }
  if(t.dataset && t.dataset.pocost!=null && PO.d){ PO.d.items[+t.dataset.pocost].cost = t.value; render(); }
  if(t.id==='po-cur' && PO.d){ PO.d.cur = t.value; PO.d.rate = ''; render(); } if(t.id==='po-rate' && PO.d){ PO.d.rate = t.value; render(); } if(t.id==='po-pct' && PO.d){ PO.d.pct = t.value; render(); }
  if(t.id==='po-rcv-rate' && PO.rcv){ PO.rcv.rate = t.value; render(); }
  if(t.dataset && t.dataset.posel){ PO.sel = PO.sel || {}; PO.sel[t.dataset.posel] = t.checked; render(); }
  if(t.id==='po-arch-date'){ PO.archDate = t.value; render(); }
  if(t.id==='po-rcv-store' && PO.rcv){ PO.rcv.store = +t.value; PO.rcv.al = {}; render(); poAllocHint(); }   // раскладку по бренду не теряем
  if(t.dataset && t.dataset.poal && PO.rcv){ const [it, st] = t.dataset.poal.split(':'); const o = (PO.list||[]).find(x=>x.id===PO.rcv.id), i = o && (o.items||[]).find(x=>x.item_id===it);
    const main = +(PO.rcv.store||o.store||S.store); PO.rcv.al = PO.rcv.al || {}; const A = PO.rcv.al[it] || (PO.rcv.al[it] = { [main]: i ? i.qty : 0 });
    A[st] = Math.max(0, +t.value||0);
    // если меняют не основной магазин — остаток автоматически остаётся в основном
    if(+st !== main && i){ const others = Object.entries(A).filter(([s])=>+s!==main).reduce((a,[,v])=>a+(+v||0),0); A[main] = Math.max(0, i.qty - others); }
    render(); }
  if(t.id==='po-1688' && t.files[0]){ import1688(t.files[0]); t.value=''; }
  if(t.id==='trk-sent' && t.files.length){ trkUpload([...t.files], 'sent'); t.value=''; }
  if(t.id==='trk-arr' && t.files.length){ trkUpload([...t.files], 'arr'); t.value=''; }
  if(t.dataset && t.dataset.porcvqty && PO.rcv){ PO.rcv.qty[t.dataset.porcvqty] = Math.max(0, +t.value||0); render(); }
  if(t.id==='py-official'){ PYF.official = t.checked; render(); }
  if(t.id==='py-month'){ PY.month = t.value || PY.month; PY.open=null; await loadPay(); render(); }
  if(t.id==='py-store'){ PY.store = +t.value; await loadPay(); render(); }
  if(t.id==='py-day'){ PY.day = t.value; await loadPay(); render(); }
  if(t.id==='py-emp'){ PY.add.emp = t.value; } if(t.id==='py-kind'){ PY.add.kind = t.value; }
  if(t.dataset && t.dataset.pyh){ const [emp,kind]=t.dataset.pyh.split(':'); const { error } = await sb.rpc('work_hours_set', { p_store:+PY.store, p_day:PY.day, p_employee:emp, p_hours:+t.value, p_kind:kind }); if(error) toast(errText(error)); else { toast('Часы сохранены'); await loadPay(); render(); } }
  if(t.id==='bk-filter'){ BK.filter=t.value; BK.off=0; render(); await loadBonus(); render(); }
  if(t.id==='bk-sort'){ BK.sort=t.value; BK.off=0; render(); await loadBonus(); render(); }
  if(t.id==='cf-store'){ S.cf.store=t.value; await loadCerts(); render(); }
  if(t.id==='nm-cat'){ S.nm.cat=t.value; S.nm.off=0; render(); await loadNom(); render(); }
  if(t.id==='nm-arch'){ S.nm.arch=t.checked; S.nm.off=0; render(); await loadNom(); render(); }
  if(t.id==='nm-photo'){ nmPhoto(t.files[0]); }
  if(d.nf && (t.type==='checkbox' || t.tagName==='SELECT')){ S.nm.ed[d.nf] = t.type==='checkbox' ? t.checked : t.value; }
  if(t.id==='d-store'){ S.doc.store=+t.value; }
  if(t.id==='d-to'){ S.doc.to=+t.value; }
  if(t.id==='au-store'){ S.auStore = +t.value; S.audit = null; S.auditRows = []; render(); await loadAudit(); render(); }
  if(t.id==='stsort'){ S.stockSort = t.value; S.stockDir='desc'; loadStockView().then(render); }
});
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if(t.id==='q'){ S.q = t.value; clearTimeout(searchTimer); searchTimer = setTimeout(doSearch, 200); }
  else if(d.ldisc!=null){ S.cart[+d.ldisc].dv = Math.max(0,+t.value||0); syncPays(); render(); }
  else if(t.id==='disc'){ S.disc = Math.max(0,+t.value||0); syncPays(); render(); }
  else if(t.id==='phone'){ S.phone = t.value; if(normPhone(t.value) && t.value.replace(/\D/g,'').length>=10){ clearTimeout(searchTimer); searchTimer=setTimeout(lookupCustomer, 300); } }
  else if(d.pamt){ S.pays[d.pamt] = Math.max(0,+t.value||0); if(d.pamt==='bonus') S.pays.bonus = Math.min(S.pays.bonus, maxBonus()); render(); }
  else if(t.id==='cert-code'){ S.certCode = t.value; }
  else if(t.id==='cert-q'){ S.certQ = t.value; clearTimeout(searchTimer); searchTimer = setTimeout(render, 200); }
  else if(t.id==='cs-cat'){ CS.cat=t.value; }
  else if(t.id==='py-hours'){ PY.add.hours=t.value; }
  else if(t.id==='po-q'){ PO.q=t.value; clearTimeout(searchTimer); searchTimer = setTimeout(()=>{ PO.found = searchCatalog(PO.q); render(); }, 200); }
  else if(t.id==='po-supplier' && PO.d){ PO.d.supplier=t.value; } else if(t.id==='po-cargo' && PO.d){ PO.d.cargo=t.value; } else if(t.id==='po-note' && PO.d){ PO.d.note=t.value; }
  else if(t.id==='pf-amount'){ PF.add.amount=t.value; } else if(t.id==='pf-note'){ PF.add.note=t.value; }
  else if(t.id==='cs-amount'){ CS.amount=t.value; } else if(t.id==='cs-comment'){ CS.comment=t.value; } else if(t.id==='cs-collector'){ CS.collector=t.value; }
  else if(t.id==='bk-q'){ BK.q=t.value; clearTimeout(searchTimer); searchTimer=setTimeout(async()=>{ BK.off=0; await loadBonus(); render(); }, 400); }
  else if(t.id==='cf-q'){ S.cf.q=t.value; clearTimeout(searchTimer); searchTimer=setTimeout(async()=>{ await loadCerts(); render(); }, 400); }
  else if(t.id==='nm-q'){ S.nm.q=t.value; clearTimeout(searchTimer); searchTimer=setTimeout(async()=>{ S.nm.off=0; await loadNom(); render(); }, 400); }
  else if(d.nf && t.type!=='checkbox' && t.tagName!=='SELECT'){ S.nm.ed[d.nf]=t.value; }
  else if(t.id==='nm-sq'){ S.nm.sq=t.value; clearTimeout(searchTimer); searchTimer=setTimeout(async()=>{ if(S.nm.sq.trim().length<2){ S.nm.sfound=[]; return render(); } const { data } = await sb.rpc('site_search', { p_q:S.nm.sq.trim() }); S.nm.sfound=data||[]; render(); }, 400); }
  else if(t.id==='st-q'){ S.st.q=t.value; clearTimeout(searchTimer); searchTimer=setTimeout(async()=>{ S.st.off=0; await loadSite(); render(); }, 400); }
  else if(t.id==='st-cq'){ S.st.cq=t.value; clearTimeout(searchTimer); searchTimer = setTimeout(()=>{ S.st.cfound=searchCatalog(S.st.cq); render(); }, 200); }
  else if(t.id==='dq'){ S.dq=t.value; clearTimeout(searchTimer); searchTimer=setTimeout(()=>{ S.dfound=searchCatalog(S.dq); render(); }, 200); }
  else if(d.dqty!=null){ S.doc.items[+d.dqty].qty = Math.max(1,+t.value||1); }
  else if(d.dcost!=null){ S.doc.items[+d.dcost].cost = t.value===''?null:Math.max(0,+t.value); }
  else if(t.id==='d-supplier'){ S.doc.supplier=t.value; } else if(t.id==='d-reason'){ S.doc.reason=t.value; } else if(t.id==='d-note'){ S.doc.note=t.value; }
  else if(t.id==='sq'){ S.salesQ = t.value; }
  else if(t.id==='stq'){ S.stockQ = t.value; clearTimeout(searchTimer); searchTimer = setTimeout(async()=>{ await loadStockView(); render(); }, 300); }
});
document.addEventListener('keydown', e => {
  if(e.key!=='Enter') return;
  if(e.target.id==='q'){ e.preventDefault(); $('#q-add').click(); }
  if(e.target.id==='dq'){ e.preventDefault(); if(S.view==='wh' && S.wmode==='audit' && auScan(e.target)) return; $('#dq-add').click(); }
  if(e.target.id==='phone'){ e.preventDefault(); lookupCustomer(); }
  if(e.target.id==='sq'){ e.preventDefault(); $('#sq-go').click(); }
  if(e.target.id==='cc'){ e.preventDefault(); $('#cc-go').click(); }
});
// при переключении вкладок подгружаем данные
document.addEventListener('click', async e => {
  if(e.target.closest('[data-moreclose]')){ S.moreOpen = false; renderNav(); return; }
  const b = e.target.closest('nav.tabs button, nav.subtabs button'); if(!b) return;
  if(b.dataset.more){ S.moreOpen = !S.moreOpen; renderNav(); return; }
  S.moreOpen = false;
  if(b.dataset.group){ const g = GROUPS.find(x=>x[0]===b.dataset.group), av = g[3].filter(v => (S.tabs||[]).some(t=>t[0]===v)).filter(v => !tabChild(v) || (S.lastView||{})[g[0]]===v); const last = (S.lastView||{})[g[0]]; S.view = av.includes(last) ? last : av[0]; }
  else S.view = b.dataset.view;
  render(); scrollTo(0,0); await loadView();
});
// данные для открытой вкладки (при переходе и после обновления страницы)
/* на телефоне тяжёлые отчёты грузятся только по кнопке */
const LAZY_VIEWS = ['analytics','profit','flow'];
const isPhone = () => matchMedia('(max-width: 760px)').matches;
const lazyPending = v => isPhone() && LAZY_VIEWS.includes(v) && !(S.lazyOk||{})[v];
document.addEventListener('click', async e => { const t = e.target.closest('button[data-lazyload]'); if(!t) return; (S.lazyOk ||= {})[t.dataset.lazyload] = true; render(); await loadView(); });
/* кэш вкладок: вернулись на вкладку в течение минуты — показываем уже загруженное, без запроса.
   Любое действие (кнопка, ссылка, поле), кроме переходов по меню, сбрасывает кэш — после записи данные всегда свежие. */
const VC = {}, VC_TTL = 60e3;
const VC_OK = { sales:() => Array.isArray(S.sales), day:() => !!DAY.data && (DAY.role!=='own' || !!DAY.pulse), nom:() => !!(S.nm && S.nm.data),
  site:() => !!(S.st && S.st.data), analytics:() => S.anMode==='stock' ? !!S.sa : S.anMode==='inv' ? !!INV.data : !!S.an, profit:() => !!PF.data, flow:() => !!FL.data, content:() => !!CT.list };
const vcKey = () => JSON.stringify([S.view, selStores(), S.store, S.anMode, DAY.role, DAY.store, CT.brand]);
const vcDrop = () => { for(const k in VC) delete VC[k]; };
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('button, a, input, label, select, [role=button]'); if(!t) return;
  if(t.closest('nav.tabs, nav.subtabs, [data-pcard], [data-more], [data-moreclose]')) return; vcDrop(); }, true);
document.addEventListener('change', vcDrop, true); document.addEventListener('submit', vcDrop, true);
async function loadView(){
  viewAlias();
  if(lazyPending(S.view)){ render(); return; }
  const v = S.view, c = VC[v];
  if(VC_OK[v] && c && c.k===vcKey() && Date.now()-c.t < VC_TTL && VC_OK[v]()){ render(); return; }
  await loadView0();
  if(VC_OK[v] && S.view===v) VC[v] = { k:vcKey(), t:Date.now() };
}
async function loadView0(){
  viewAlias();
  if(S.view==='shifts'){ await loadShifts(); render(); }
  if(S.view==='sales'){ await loadSales(); render(); }
  if(S.view==='certs'){ await loadCerts(); render(); }
  if(S.view==='emps'){ await loadEmps(); render(); }
  if(S.view==='cons'){ render(); await loadEmps(); render(); }
  if(S.view==='day'){ render(); await loadDay(); render(); }
  if(S.view==='photo'){ render(); await loadPhoto(); render(); }
  if(S.view==='pay'){ render(); await loadPay(); render(); }
  if(S.view==='profit'){ render(); await loadProfit(); render(); }
  if(S.view==='po'){ render(); await loadPo(); render(); }
  if(S.view==='promo'){ render(); await loadPromos(); render(); }
  if(S.view==='content'){ render(); await loadContent(); render(); }
  if(S.view==='me'){ render(); await loadMe(); render(); }
  if(S.view==='adm'){ render(); await loadAdm(); render(); }
  if(S.view==='audit'){ render(); await loadAudit(); render(); }
  if(S.view==='bot'){ render(); await loadBot(); render(); }
  if(S.view==='flow'){ render(); await loadFlow(); render(); }
  if(S.view==='wh'){ if(!S.wmode) S.wmode=whModes()[0][0]; await loadWhSide(); render(); }
  if(S.view==='site'){ render(); await loadChain(); render(); }
  if(S.view==='nom'){ render(); await loadNom(); render(); }
  if(S.view==='bonus'){ render(); await loadBonus(); render(); }
  if(S.view==='cash'){ render(); await loadCash(); render(); }
  if(S.view==='analytics'){ S.an=null; INV.data=null; render(); await loadAnalytics(); render(); }
}

sb.auth.onAuthStateChange((ev) => { if(ev==='SIGNED_OUT') renderLogin(); });
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
boot();


/* ---------- акции ---------- */
const PR = { list:null, cats:null, edit:null };
const todayAlm = () => new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Almaty'});
async function loadPromos(){
  const [a, c] = await Promise.all([sb.from('promotions').select('*').order('created_at',{ascending:false}), PR.cats ? null : sb.from('categories').select('id,name').eq('hidden',false).order('name')]);
  if(a.error){ PR.list = PR.list||[]; return; } PR.list = a.data || []; if(c) PR.cats = c.data || [];
}
const promoLive = (p, store) => { const d = todayAlm(); return p.active && (!p.starts || p.starts <= d) && (!p.ends || p.ends >= d) && (!p.stores || !p.stores.length || p.stores.includes(store)); };
const catName = id => ((PR.cats||[]).find(c=>c.id===id)||{}).name || ('категория '+id);
function promoBase(p, t){
  if(!p.category_ids || !p.category_ids.length) return t.total;
  const k = t.sub ? t.total / Math.max(1, t.sub - t.lineDisc) : 1;
  return Math.round(S.cart.filter(l => p.category_ids.includes(l.cat)).reduce((a,l)=>a + (l.price*l.qty - (l.disc||0)), 0) * k);
}
function promoHintHtml(t){
  if(!S.cart.length || !PR.list) return '';
  const L = PR.list.filter(p => promoLive(p, S.store)); if(!L.length) return '';
  const out = L.map(p => { const b = promoBase(p, t), need = (+p.min_total||0) - b;
    if(need <= 0 && (b > 0 || !p.min_total)) return `<div class="promo-hit">🎁 <b>${esc(p.title)}</b>${p.gift?' — '+esc(p.gift):''}<br><span class="meta">Условие выполнено — не забудьте предложить клиенту</span></div>`;
    if(need > 0 && need <= Math.max(+p.min_total*0.6, 5000)) return `<div class="promo-near">✨ До акции «${esc(p.title)}» не хватает <b class="num">${fmt(need)}</b>${p.category_ids&&p.category_ids.length?' в категории '+esc(p.category_ids.map(catName).join(', ')):''}${p.gift?' · '+esc(p.gift):''}</div>`;
    return ''; }).join('');
  return out ? `<div class="stack" style="gap:6px">${out}</div>` : '';
}
const promoCanEdit = () => S.me && ['owner','manager'].includes(S.me.role);
function promoCond(p){ return [p.min_total>0?'чек от '+fmt(p.min_total):'любая покупка', p.category_ids&&p.category_ids.length?'в категории '+p.category_ids.map(catName).join(', '):'', p.stores&&p.stores.length?ddSummary(p.stores):'все магазины',
  p.starts||p.ends?`${p.starts?'с '+new Date(p.starts).toLocaleDateString('ru-RU'):''} ${p.ends?'по '+new Date(p.ends).toLocaleDateString('ru-RU'):''}`.trim():'без срока'].filter(Boolean).join(' · '); }
function renderPromo(){
  const L = PR.list, e = PR.edit, ed = promoCanEdit();
  const live = (L||[]).filter(p => promoLive(p, S.store)), other = (L||[]).filter(p => !live.includes(p));
  const card = p => `<div class="card stack" style="gap:4px;margin-bottom:8px;${promoLive(p,S.store)?'':'opacity:.65'}"><div class="row"><b>🎁 ${esc(p.title)}</b>${p.active?'':'<span class="chip zero">выключена</span>'}</div>
    ${p.gift?`<div>Что даём: <b>${esc(p.gift)}</b></div>`:''}<div class="meta">${esc(promoCond(p))}</div>${p.description?`<div>${esc(p.description)}</div>`:''}
    ${ed?`<div class="row" style="justify-content:flex-start"><button class="btn small" data-predit="${p.id}">Изменить</button><button class="btn small" data-prdel="${p.id}">Удалить</button></div>`:''}</div>`;
  $('#main').innerHTML = `<div class="row"><h2>Акции</h2>${ed&&!e?'<button class="btn primary" id="pr-new">+ Новая акция</button>':''}</div>
  <p class="meta">Активные акции подсказываются прямо в чеке на кассе: когда покупка подходит — «🎁 предложите подарок», когда немного не хватает — «до акции не хватает …».</p>
  <div class="grid2"><div>${!L?'<div class="empty">Загружаем…</div>':!L.length?'<div class="empty">Акций пока нет</div>':`${live.length?`<h3>Действуют сейчас · ${esc(storeName(S.store))}</h3>${live.map(card).join('')}`:'<div class="empty">Сейчас в этом магазине акций нет</div>'}${other.length?`<h3>Другие</h3>${other.map(card).join('')}`:''}`}</div>
  <div>${e?`<div class="card stack"><b>${e.id?'Изменить акцию':'Новая акция'}</b>
    <input id="pr-title" placeholder="Название, напр. «Подарок от 30 000»" value="${esc(e.title||'')}">
    <input id="pr-gift" placeholder="Что даём: пакет-подарок, браслет, скидка 10%…" value="${esc(e.gift||'')}">
    <textarea id="pr-desc" rows="2" placeholder="Описание для консультантов (необязательно)">${esc(e.description||'')}</textarea>
    <label class="meta">Сумма чека от, ₸ <input id="pr-min" type="number" min="0" inputmode="numeric" value="${e.min_total||''}" style="width:140px"></label>
    <div class="meta">Только на товары категорий (если пусто — весь чек):</div>
    <details class="dd"><summary>${e.cats.length?esc(e.cats.map(catName).join(', ')):'все категории'}</summary><div class="dd-panel">${(PR.cats||[]).map(c=>`<label><input type="checkbox" data-prcat="${c.id}" ${e.cats.includes(c.id)?'checked':''}> ${esc(c.name)}</label>`).join('')}</div></details>
    <div class="meta">Магазины (если пусто — все):</div>${storesDD(e.stores, id=>`data-prst="${id}"`)}
    <div class="row" style="justify-content:flex-start;flex-wrap:wrap"><label class="meta">С <input type="date" id="pr-from" value="${e.starts||''}"></label><label class="meta">по <input type="date" id="pr-to" value="${e.ends||''}"></label></div>
    <label><input type="checkbox" id="pr-active" ${e.active!==false?'checked':''}> акция включена</label>
    <div class="row"><button class="btn" id="pr-cancel">Отмена</button><button class="btn primary" id="pr-save">Сохранить</button></div></div>`
    :`<div class="card meta">${ed?'Нажмите «Новая акция», чтобы добавить условия и подарок.':'Акции добавляет менеджер. Подсказки появятся в чеке автоматически.'}</div>`}</div></div>`;
}
function prReadForm(){ const e = PR.edit; if(!e) return; const v = id => ($('#'+id)||{}).value;
  Object.assign(e, { title:v('pr-title'), gift:v('pr-gift'), description:v('pr-desc'), min_total:v('pr-min'), starts:v('pr-from'), ends:v('pr-to'), active:($('#pr-active')||{}).checked }); }
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if(!t || S.view!=='promo') return; const d = t.dataset;
  if(t.id==='pr-new'){ PR.edit = { cats:[], stores:[], active:true }; render(); }
  else if(t.id==='pr-cancel'){ PR.edit = null; render(); }
  else if(d.predit){ const p = PR.list.find(x=>x.id===d.predit); PR.edit = { ...p, cats:[...(p.category_ids||[])], stores:[...(p.stores||[])] }; render(); scrollTo(0,0); }
  else if(d.prdel){ if(t.dataset.sure!=='1'){ t.dataset.sure='1'; t.textContent='Точно удалить?'; return; } const { error } = await sb.rpc('promo_del', { p_id:d.prdel }); if(error) return toast(errText(error)); toast('Акция удалена'); await loadPromos(); render(); }
  else if(t.id==='pr-save'){ prReadForm(); const x = PR.edit; if(!(x.title||'').trim()) return toast('Укажите название');
    t.disabled = true; const { error } = await sb.rpc('promo_save', { p:{ id:x.id||null, title:x.title.trim(), gift:x.gift, description:x.description, min_total:x.min_total, category_ids:x.cats, stores:x.stores, starts:x.starts, ends:x.ends, active:x.active } });
    if(error){ t.disabled=false; return toast(errText(error)); } toast('Акция сохранена'); PR.edit = null; await loadPromos(); render(); }
});
document.addEventListener('change', e => {
  if(S.view!=='promo' || !PR.edit) return; const t = e.target, d = t.dataset;
  if(d.prcat||d.prst){ prReadForm(); const arr = d.prcat ? PR.edit.cats : PR.edit.stores, id = +(d.prcat||d.prst); const i = arr.indexOf(id); if(t.checked && i<0) arr.push(id); if(!t.checked && i>=0) arr.splice(i,1);
    const sum = t.closest('details').querySelector('summary'); sum.textContent = d.prcat ? (arr.length?arr.map(catName).join(', '):'все категории') : ddSummary(arr); }
});

/* ---------- праздник: лучший чек дня ---------- */
async function celebrate(saleId){
  try{
    const { data } = await sb.rpc('sale_celebrate', { p_sale: saleId }); if(!data) return;
    const k = 'kassa_rec_'+S.store+'_'+todayAlm(), seen = ls.get(k, {});
    if(data.record_day && !seen.day){ seen.day = 1; ls.set(k, seen); confetti(260); bigCheer('🔥 Рекорд дня!', `Магазин продал за сегодня ${fmt(data.day_total)} — больше, чем в любой день за 2 месяца. Команда, вы супер!`); }
    else if(data.best_check){ confetti(160); bigCheer('🏆 Лучший чек дня!', `${fmt(data.total)} — самый большой чек в магазине сегодня. Так держать!`); }
  }catch(_){}
}
function bigCheer(title, text){
  const el = document.createElement('div'); el.className = 'cheer'; el.innerHTML = `<b>${esc(title)}</b><span>${esc(text)}</span>`;
  el.onclick = () => el.remove(); document.body.append(el); setTimeout(() => el.remove(), 5500);
}
function confetti(n){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'); c.className = 'confetti'; document.body.append(c);
  const W = c.width = innerWidth, H = c.height = innerHeight, x = c.getContext('2d');
  const col = ['#f2c94c','#eb5757','#6fcf97','#56ccf2','#bb6bd9','#f2994a','#ffffff'];
  const P = Array.from({length:n}, () => ({ x: W/2 + (Math.random()-.5)*W*0.3, y: H*0.35, vx:(Math.random()-.5)*14, vy: -Math.random()*14-4, r: Math.random()*6+4, a: Math.random()*6, va:(Math.random()-.5)*.3, c: col[Math.random()*col.length|0] }));
  let f = 0; (function tick(){ x.clearRect(0,0,W,H); P.forEach(p => { p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va; x.save(); x.translate(p.x,p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.r/2,-p.r/4,p.r,p.r/2); x.restore(); });
    if(++f < 170) requestAnimationFrame(tick); else c.remove(); })();
}

/* ---------- мой кабинет (командные продажи в мои смены) ---------- */
const ME = { month: new Date().toISOString().slice(0,7), data:null, pay:null };
async function loadMe(){
  ME.data = null; const from = ME.month+'-01', [y,m] = ME.month.split('-').map(Number), to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0,10);
  const [c, p, a] = await Promise.all([sb.rpc('my_cabinet', { p_month: from }), sb.rpc('payroll', { p_from:from, p_to:to, p_stores:null }), sb.rpc('pay_adj_list', { p_month: from })]);
  if(c.error) toast(errText(c.error)); ME.data = c.data || { days:[], prev:{}, records:[] };
  const mine = (p.data||[]).find(e => e.employee===S.me.id) || { employee:S.me.id, total:0, hours:0, days:[] };
  const A = (a.data||[]).filter(x => x.employee===S.me.id), by = k => A.filter(x=>x.kind===k).reduce((s,x)=>s+ +x.amount,0);
  const plus = by('bonus')+by('audit')+by('carry_in'), minus = by('fine')+by('overpay'), due = mine.total + plus - minus, paid = by('advance')+by('paid')+by('card');
  ME.pay = { total:mine.total, A, plus, minus, due, paid, rest: due - paid, card: by('card') };
}
function renderMe(){
  const D = ME.data, P = ME.pay;
  const sum = (D&&D.days||[]).reduce((a,d)=>({ total:a.total+ +d.total, checks:a.checks+ +d.checks, hours:a.hours+ +d.hours }), { total:0, checks:0, hours:0 });
  const pv = (D&&D.prev)||{}, avg = sum.checks ? sum.total/sum.checks : 0, pavg = pv.checks ? pv.total/pv.checks : 0;
  const perShift = D&&D.days.length ? sum.total/D.days.length : 0, pPerShift = pv.days ? pv.total/pv.days : 0;
  const delta = (a,b) => b ? `<span class="meta" style="color:${a>=b?'var(--ok)':'var(--bad)'}">${a>=b?'▲':'▼'} ${Math.abs(Math.round((a/b-1)*100))}% к прошлому месяцу</span>` : '<span class="meta">в прошлом месяце смен не было</span>';
  const tile = (t,v,sub) => `<div class="card stack" style="gap:2px"><span class="meta">${t}</span><b class="num" style="font-size:22px">${v}</b>${sub||''}</div>`;
  const dd = d => new Date(d+'T00:00').toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit',weekday:'short'});
  $('#main').innerHTML = `<div class="row"><h2>Мой кабинет · ${esc(S.me.full_name)}</h2><label class="meta">Месяц <input type="month" id="me-month" value="${ME.month}"></label></div>
  <p class="meta">У нас командная работа, поэтому здесь — продажи всего магазина в те дни, когда вы были на смене.</p>
  ${!D?'<div class="empty">Считаем…</div>':`<div class="kpis" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:14px">
    ${tile('Смен в этом месяце', D.days.length, `<span class="meta">${sum.hours} ч</span>`)}
    ${tile('Продажи команды в мои смены', fmt(sum.total), delta(perShift, pPerShift).replace('к прошлому','за смену к прошлому'))}
    ${tile('Средний чек в мои смены', fmt(avg), delta(avg, pavg))}
    ${P?tile('Моя зарплата: остаток к выплате', fmt(Math.max(P.rest,0)), `<span class="meta">начислено ${fmt(P.due)} · выплачено ${fmt(P.paid)}</span>`):''}
  </div>
  <div class="grid2"><div>
    <h3>Мои смены</h3>${D.days.length?`<div class="scroll"><table><thead><tr><th>День</th><th>Магазин</th><th>Часы</th><th>Продажи</th><th>Чеков</th><th>Лучший чек</th></tr></thead><tbody>
      ${D.days.map(d=>`<tr><td class="num">${dd(d.day)}</td><td>${esc(storeName(d.store_id))}${d.team?'<br><span class="meta">с вами: '+esc(d.team)+'</span>':''}</td><td class="num">${+d.hours}</td><td class="num"><b>${fmt(d.total)}</b></td><td class="num">${d.checks}</td><td class="num">${fmt(d.best)}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">В этом месяце смен в табеле нет</div>'}
  </div><div class="stack">
    ${P?`<div class="card stack" style="gap:6px"><b>Моя зарплата за месяц</b>
      <div class="row"><span>Начислено по продажам</span><span class="num">${fmt(P.total)}</span></div>
      ${P.A.map(a=>`<div class="row"><span>${PADJ[a.kind][0]}${a.note?' <span class="meta">— '+esc(a.note)+'</span>':''}</span><span class="num">${PADJ[a.kind][1]>0?'+':'−'}${fmt(a.amount)}</span></div>`).join('')}
      <div class="row" style="border-top:1px solid var(--line);padding-top:6px"><b>${P.rest<0?'Переплата':'Остаток к выплате'}</b><b class="num">${fmt(Math.abs(P.rest))}</b></div>
      ${P.card?`<div class="meta">из них на карту: ${fmt(P.card)}</div>`:''}
      ${S.payOn?'<button class="btn small" id="me-pay" style="align-self:flex-start">Подробный расчёт по дням →</button>':''}</div>`:''}
    <div class="card stack" style="gap:6px"><b>🏆 Рекорды магазинов за месяц</b>
      ${(D.records||[]).filter(r=>r.best_check||r.best_day).map(r=>`<div><b>${esc(storeName(r.store_id))}</b><br><span class="meta">лучший чек ${fmt(r.best_check)} · лучший день ${fmt(r.best_day)}</span></div>`).join('') || '<span class="meta">Пока нет продаж</span>'}
      <span class="meta">Побейте рекорд — на кассе будет салют 🎉</span></div>
  </div></div>`}`;
}
document.addEventListener('click', async e => { if(S.view==='me' && e.target.id==='me-pay'){ S.view='pay'; PY.month = ME.month; render(); await loadPay(); render(); } });
document.addEventListener('change', async e => { if(S.view==='me' && e.target.id==='me-month'){ ME.month = e.target.value || ME.month; render(); await loadMe(); render(); } });


/* ---------- административный штат (видит только владелец) ---------- */
const AD = { month: new Date().toISOString().slice(0,7), list:null };
const AD_F = [['bonus','Премия'],['paid_cash','Выплачено наличными'],['paid_card','Выплачено на карту']];
async function loadAdm(){ AD.list = null; const { data, error } = await sb.rpc('admin_pay_list', { p_month: AD.month+'-01' }); if(error) toast(errText(error)); AD.list = data || []; }
const adCalc = a => { const due = (+a.accrued||0) + (+a.bonus||0) - (+a.deduction||0), card = a.all_card ? due : (+a.official_card||0), paid = (+a.paid_cash||0) + (+a.paid_card||0);
  return { due, card, cash: due - card, paid, rest: due - paid, cost: due + (+a.tax||0) }; };
/* ---------- журнал действий (только владелец): кто и что менял ---------- */
const AU = { ent:'', actor:'', q:'', rows:null, more:false, busy:false };
const AU_GROUPS = [['','Всё'],['product,cost','Цены и товары'],['employee','Сотрудники и права'],['stock','Склад'],['sales','Возвраты'],['settings,secret','Настройки и ключи'],['instagram,content','Instagram'],['certificate,bonus','Сертификаты и бонусы']];
const AU_ENT = { product:'Товар', cost:'Себестоимость', employee:'Сотрудник', settings:'Настройка', secret:'Ключ', instagram:'Instagram', sales:'Чек', certificate:'Сертификат', content:'Пост', bonus:'Бонусы вручную', stock:'Склад' };
const AU_ACT = { insert:'добавлено', update:'изменено', delete:'удалено' };
const AU_F = { price:'Цена', cost:'Себестоимость', name:'Название', barcode:'Штрихкод', sku:'Артикул', brand:'Бренд', category_id:'Категория', archived:'В архиве', is_group:'Общий штрихкод', is_service:'Услуга',
  supplier_id:'Поставщик', purchase_url:'Ссылка на закуп', merged_into:'Объединён с', full_name:'Имя', phone:'Телефон', role:'Роль', active:'Работает', home_store_id:'Основной магазин', store_ids:'Магазины',
  official:'Официально', auth_user_id:'Вход в Silver', value:'Значение', status:'Статус', nominal:'Номинал', balance:'Остаток', expires_at:'Действует до', posted_url:'Ссылка на пост', amount:'Бонусы', reason:'Причина',
  connected:'Подключён', username:'Аккаунт', type:'Операция', store:'Магазин', items:'Позиций', qty:'Штук', number:'Номер', kind:'Тип', total:'Сумма', original_sale_id:'Исходный чек', wipon_id:'Wipon', customer_id:'Клиент', product:'Товар' };
const AU_SET = { tab_access:'Какие вкладки видит каждая роль', tab_edit:'Где роль может менять данные', pos_enabled:'Касса Silver', backup_downloaded_at:'Резервная копия скачана', writeoff_approvers:'Кто подтверждает списания', pay_rules:'Правила зарплаты', tax_rate:'Налог' };
const AU_MOVE = { receipt:'Приёмка', writeoff:'Списание', audit:'Ревизия', capitalize:'Оприходование', transfer_out:'Перемещение' };
function auVal(f, v, a){
  if(v===null || v===undefined || v==='') return '—';
  if(['price','cost','nominal','balance','total'].includes(f)) return fmt(+v);
  if(typeof v==='boolean') return f==='connected' ? (v?'да':'нет') : (v?'да':'нет');
  if(f==='auth_user_id') return 'есть';
  if(f==='role') return ROLE[v] || v;
  if(f==='store' || f==='home_store_id') return storeName(+v);
  if(f==='store_ids') return Array.isArray(v) ? v.map(x=>storeName(+x)).join(', ') : String(v);
  if(f==='type' && a.entity==='stock') return AU_MOVE[v] || v;
  if(f==='expires_at') return new Date(v).toLocaleDateString('ru-RU');
  const t = typeof v==='object' ? JSON.stringify(v) : String(v);
  return t.length > 140 ? `<details><summary class="meta" style="cursor:pointer">${esc(t.slice(0,60))}…</summary><span style="overflow-wrap:anywhere;font-size:12px">${esc(t)}</span></details>` : esc(t);
}
function auChanges(a){
  const C = a.changes || {}, keys = Object.keys(C).filter(k => !(a.entity==='stock' && k==='product') && !(a.entity==='bonus' && k==='customer_id'));
  if(a.entity==='stock'){ const g = k => (C[k]||[])[1]; return `${esc(AU_MOVE[g('type')]||g('type')||'')} · ${esc(storeName(+g('store')))} · позиций ${g('items')||0}, штук ${(+g('qty')>0?'+':'')+(g('qty')||0)}`; }
  if(a.entity==='secret') return 'значение ключа заменено (само значение не хранится)';
  return keys.map(k => { const [o, n] = C[k] || []; const f = a.entity==='settings' ? 'value' : k;
    return `<div><span class="meta">${esc(AU_F[k]||k)}:</span> ${a.action==='insert' ? auVal(f, n, a) : a.action==='delete' ? auVal(f, o, a) : auVal(f, o, a)+' → <b>'+auVal(f, n, a)+'</b>'}</div>`; }).join('') || '<span class="meta">—</span>';
}
function auWhat(a){
  const e = AU_ENT[a.entity] || a.entity, lbl = a.entity==='settings' ? (AU_SET[a.entity_id] || a.entity_id) : a.entity==='secret' ? a.entity_id : a.entity==='instagram' ? (a.entity_id==='moon' ? 'MOON' : 'Sunshine') : (a.label || '');
  return `<b>${esc(e)}</b>${lbl?`: ${a.entity==='stock'||a.entity==='product'||a.entity==='cost' ? pcl(a.entity==='stock' ? ((a.changes||{}).product||[])[1] : a.entity_id, esc(lbl)) : esc(lbl)}`:''} <span class="meta">— ${a.note ? esc(a.note) : AU_ACT[a.action]||a.action}</span>`;
}
const AU_SYS = '00000000-0000-0000-0000-000000000000';  // «Система»: записи автоматики, без сотрудника
async function loadAudit(more){
  if(AU.busy) return; AU.busy = true;
  if(!AU.people){ const { data:pp } = await sb.rpc('audit_actors'); AU.people = (pp||[]).filter(p => p && p.id); }
  const before = more && AU.rows && AU.rows.length ? AU.rows[AU.rows.length-1].at : null;
  const { data, error } = await sb.rpc('audit_list', { p_entity:AU.ent||null, p_actor:AU.actor||null, p_q:AU.q||null, p_limit:100, p_before:before });
  AU.busy = false; if(error){ toast(errText(error)); AU.rows = AU.rows || []; return; }
  AU.rows = more ? [...(AU.rows||[]), ...(data||[])] : (data||[]); AU.more = (data||[]).length === 100;
  if(!more) AU.actors = AU.actors || {}; (data||[]).forEach(a => { if(a.actor) (AU.actors ||= {})[a.actor] = a.actor_name; });
}
function renderAudit(){
  const L = AU.rows, A = AU.actors || {};
  $('#main').innerHTML = `<h2>Журнал действий</h2>
  <p class="meta" style="margin:2px 0 10px">Кто и что менял: цены и себестоимость, сотрудников и права, склад вручную (приёмка, списание, ревизия, оприходование, перемещение), возвраты, настройки, ключи, Instagram. Загрузки из Wipon не пишутся. Хранится 400 дней${S.me.role==='owner' ? ', видите только вы' : ' — только просмотр, в пределах вашего доступа'}.</p>
  <div class="filters">${AU_GROUPS.filter(([k]) => S.me.role==='owner' || !/employee|settings|instagram/.test(k) && (S.me.role==='manager' || !/sales|certificate/.test(k))).map(([k,v])=>`<button class="btn small ${AU.ent===k?'primary':''}" data-auent="${k}">${v}</button>`).join('')}</div>
  <div class="filters"><span class="meta" style="align-self:center">Кто:</span>${[['','Все'], ...(AU.people||Object.entries(A).map(([id,name])=>({id,name}))).map(p=>[p.id, p.name===(S.me&&S.me.full_name)?'Я':String(p.name||'—').split(' ')[0]]), [AU_SYS,'Система']].map(([id,n])=>`<button class="btn small ${(AU.actor||'')===id?'primary':''}" data-auactor="${esc(id)}">${esc(n)}</button>`).join('')}</div>
  <div class="filters"><input id="au-q" placeholder="Поиск: товар, сотрудник, значение" value="${esc(AU.q)}" style="flex:1;min-width:180px" inputmode="search"></div>
  ${!L?'<div class="empty">Загружаем…</div>':!L.length?'<div class="empty">Записей пока нет — журнал ведётся с 20.11.2026</div>':`<div class="scroll"><table class="mc"><thead><tr><th>Когда</th><th>Кто</th><th>Что</th><th>Было → стало</th></tr></thead><tbody>
    ${L.map(a=>`<tr><td class="num" data-l="Когда" style="white-space:nowrap">${new Date(a.at).toLocaleString('ru-RU',{timeZone:'Asia/Almaty',day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'})}</td>
      <td data-l="Кто">${esc(a.actor_name||'—')}</td><td class="mc-t">${auWhat(a)}</td><td data-l="Изменения" style="min-width:220px">${auChanges(a)}</td></tr>`).join('')}</tbody></table></div>
    ${AU.more?`<button class="btn" id="au-more" style="width:100%;margin-top:8px">${AU.busy?'Загружаем…':'Показать ещё'}</button>`:''}`}`;
}
let auTimer;
document.addEventListener('click', async e => { if(S.view!=='audit') return; const t = e.target.closest('button'); if(!t) return;
  if(t.dataset.auent!==undefined){ AU.ent = t.dataset.auent; AU.rows = null; render(); await loadAudit(); render(); }
  else if(t.dataset.auactor!==undefined){ AU.actor = t.dataset.auactor; AU.rows = null; render(); await loadAudit(); render(); }
  else if(t.id==='au-more'){ await loadAudit(true); render(); } });
document.addEventListener('change', async e => { if(S.view!=='audit' || e.target.id!=='au-actor') return; AU.actor = e.target.value; AU.rows = null; render(); await loadAudit(); render(); });
document.addEventListener('input', e => { if(S.view!=='audit' || e.target.id!=='au-q') return; AU.q = e.target.value; clearTimeout(auTimer);
  auTimer = setTimeout(async () => { await loadAudit(); render(); }, 350); });

/* ---------- Бот: сообщения и напоминалки консультантам (менеджер — только своим магазинам) ---------- */
const BT = { st:null, busy:false, sel:null, target:'group', when:'now', at:'', text:'' };
const BT_DAYS = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const BT_TGT = { group:'В группу магазина', staff:'Лично консультантам', both:'В группу и лично' };
const BT_TPL = ['Девочки, не забудьте отметить приход в боте 🟢','Перед закрытием пересчитайте кассу и сфотографируйте отчёт 🧾','Протрите витрины и зеркала перед открытием ✨','Сегодня новая выкладка — фото витрины пришлите в группу 📸','Спасибо за работу сегодня! 💛'];
async function loadBot(){ const { data, error } = await sb.rpc('bot_state'); if(error){ toast(errText(error)); BT.st = { err:errText(error) }; return; }
  BT.st = data; if(!BT.sel){ const sc = data.scope || []; BT.sel = sc.includes(S.store) && sc.length > 1 && !isBoss() ? [S.store] : [...sc]; } }
async function botFn(body){ const { data, error } = await sb.functions.invoke('bot', { body }); if(error){ let m = errText(error); try{ const j = await error.context.json(); if(j && j.error) m = j.error; }catch(_){} throw new Error(m); } if(data && data.error) throw new Error(data.error); return data; }
const btTime = d => d ? new Date(d).toLocaleString('ru-RU',{ timeZone:'Asia/Almaty', day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) : '';
const btStores = ids => (ids||[]).length === ((BT.st&&BT.st.scope)||[]).length && ids.length > 1 ? 'все мои магазины' : (ids||[]).map(id => esc(storeName(id))).join(', ');
function btReach(ids, target){ const S2 = ((BT.st&&BT.st.stores)||[]).filter(s => (ids||[]).includes(s.id));
  const g = S2.filter(s => s.chat).length, p = S2.reduce((a,s)=>a+(+s.staff_tg||0),0), all = S2.reduce((a,s)=>a+(+s.staff||0),0);
  const parts = []; if(target!=='staff') parts.push(`групп: ${g} из ${S2.length}`); if(target!=='group') parts.push(`лично: ${p} из ${all} консультантов`);
  return { txt: parts.join(' · '), none: (target==='staff' ? p : target==='group' ? g : g+p) === 0 }; }
function renderBot(){
  const D = BT.st;
  if(!D){ $('#main').innerHTML = '<h2>Бот для консультантов</h2><div class="empty">Загружаем…</div>'; return; }
  if(D.err){ $('#main').innerHTML = `<h2>Бот для консультантов</h2><div class="empty">${esc(D.err)}</div>`; return; }
  const ST = D.stores || [], R = D.reminders || [], M = D.msgs || [], reach = btReach(BT.sel, BT.target);
  const noTg = ST.reduce((a,s)=>a+(+s.staff||0)-(+s.staff_tg||0),0);
  const chip = (id, on) => `<label class="chip ${on?'ok':''}" style="cursor:pointer;padding:4px 10px"><input type="checkbox" data-btst="${id}" ${on?'checked':''} style="margin-right:4px">${esc(storeName(id))}</label>`;
  const stLbl = { scheduled:'⏳ запланировано', sending:'… отправляется', sent:'✅ отправлено', error:'⚠️ не отправлено', cancelled:'отменено' };
  $('#main').innerHTML = `<h2>Бот для консультантов</h2>
  <p class="meta" style="margin:2px 0 10px">Сообщения уходят от бота Silver в Telegram: в группу магазина и/или лично консультантам. ${noTg?`Лично пока получат не все: Telegram подключили не все консультанты (не подключено: ${noTg}). Консультанту нужно открыть бота и нажать «Старт» — номер телефона должен совпадать с номером в «Сотрудниках».`:''}</p>
  <div class="card" style="margin-bottom:12px"><h3 style="margin-top:0">✉️ Написать</h3>
    <div class="filters">${ST.map(s => chip(s.id, (BT.sel||[]).includes(s.id))).join('')}</div>
    <div class="filters"><select id="bt-target" aria-label="Куда">${Object.entries(BT_TGT).map(([k,v])=>`<option value="${k}" ${BT.target===k?'selected':''}>${v}</option>`).join('')}</select>
      <select id="bt-when" aria-label="Когда"><option value="now" ${BT.when==='now'?'selected':''}>Отправить сейчас</option><option value="later" ${BT.when==='later'?'selected':''}>Отправить позже</option></select>
      ${BT.when==='later'?`<input type="datetime-local" id="bt-at" value="${esc(BT.at)}" aria-label="Дата и время">`:''}</div>
    <textarea id="bt-text" rows="4" maxlength="3500" placeholder="Текст сообщения консультантам" style="width:100%;box-sizing:border-box">${esc(BT.text)}</textarea>
    <div class="filters" style="margin-top:6px"><span class="meta">Быстрые:</span>${BT_TPL.map((t,i)=>`<button class="btn small" data-bttpl="${i}">${esc(t.length>34?t.slice(0,32)+'…':t)}</button>`).join('')}</div>
    <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:8px"><button class="btn primary" id="bt-send" ${BT.busy?'disabled':''}>${BT.busy?'Отправляем…':BT.when==='later'?'Запланировать':'Отправить'}</button>
      <span class="meta" style="${reach.none?'color:var(--bad)':''}">${reach.none?'Некому отправить — выберите другой способ':'Получат: '+reach.txt}</span></div></div>
  <div class="card" style="margin-bottom:12px"><div class="row" style="flex-wrap:wrap"><h3 style="margin:0">⏰ Напоминалки</h3><button class="btn small" id="bt-radd">+ Добавить</button></div>
    <p class="meta" style="margin:4px 0 8px">Бот сам отправляет их в выбранные дни и время (по Алматы/Астане).</p>
    ${!R.length?'<div class="empty">Напоминалок пока нет. Например: «10:00 — отметьте приход», «21:45 — пересчитайте кассу».</div>':R.map(r=>`<div class="row" style="border-top:1px solid var(--line);padding:8px 0;flex-wrap:wrap;gap:8px;align-items:flex-start;${r.active?'':'opacity:.55'}">
      <div style="min-width:64px"><b style="font-size:18px">${esc(String(r.at_time).slice(0,5))}</b><br><span class="meta">${(r.days||[]).length===7?'каждый день':(r.days||[]).map(d=>BT_DAYS[d-1]).join(' ')}</span></div>
      <div style="flex:1;min-width:180px">${r.title?`<b>${esc(r.title)}</b><br>`:''}<span style="white-space:pre-wrap">${esc(r.text)}</span><br><span class="meta">${btStores(r.store_ids)} · ${BT_TGT[r.target]}${r.author?' · '+esc(r.author):''}</span></div>
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn small" data-brtog="${r.id}">${r.active?'Выключить':'Включить'}</button><button class="btn small" data-bred="${r.id}">Изменить</button><button class="btn small" data-brtest="${r.id}" title="Прислать пробу себе в Telegram">Проба мне</button><button class="btn small" data-brdel="${r.id}">Удалить</button></div></div>`).join('')}</div>
  <div class="card" style="margin-bottom:12px"><h3 style="margin-top:0">📜 Отправленные и запланированные</h3>
    ${!M.length?'<div class="empty">Сообщений пока не было</div>':M.map(m=>`<div style="border-top:1px solid var(--line);padding:8px 0">
      <div class="meta">${stLbl[m.status]||esc(m.status)} · ${btTime(m.status==='scheduled'?m.send_at:(m.sent_at||m.created_at))}${m.reminder_id?' · напоминалка':''}${m.author?' · '+esc(m.author):''} · ${btStores(m.store_ids)} · ${BT_TGT[m.target]}${m.status==='sent'?' · доставлено: '+(m.sent||[]).length:''}${m.edited_at?' · исправлено':''}</div>
      <div style="white-space:pre-wrap;margin:4px 0">${esc(m.text)}</div>${m.error?`<div class="meta" style="color:var(--bad)">${esc(m.error)}</div>`:''}
      ${['scheduled','sent'].includes(m.status)?`<div class="row" style="gap:6px"><button class="btn small" data-bmed="${m.id}">Исправить</button><button class="btn small" data-bmdel="${m.id}">${m.status==='scheduled'?'Отменить':'Удалить из чатов'}</button></div>`:''}</div>`).join('')}</div>
  <div class="card" style="margin-bottom:12px"><h3 style="margin-top:0">🤖 Бот присылает сам</h3><ul class="meta" style="margin:0;padding-left:18px;line-height:1.6">
    <li>Отчёт о закрытии смены — владельцу, менеджерам и в группу отчётов.</li><li>Часы консультантов за день — менеджеру вечером, с кнопкой «Подтвердить».</li>
    <li>Консультантам — кнопки «Пришла / Ушла со смены», «Отметить часы», «Моя зарплата».</li><li>Заявки, списания и расходы — руководителям.</li></ul></div>`;
}
function btRemModal(r){ r = r || { store_ids:[...(BT.sel||[])], title:'', text:'', at_time:'10:00', days:[1,2,3,4,5,6,7], target:'group', active:true };
  const ST = (BT.st&&BT.st.stores)||[];
  modal(`<h3 style="margin-top:0">${r.id?'Изменить':'Новая'} напоминалка</h3>
  <label class="meta">Время <input type="time" id="br-time" value="${esc(String(r.at_time).slice(0,5))}"></label>
  <div class="filters" style="margin-top:8px">${BT_DAYS.map((d,i)=>`<label class="chip" style="cursor:pointer;padding:4px 8px"><input type="checkbox" data-brday="${i+1}" ${(r.days||[]).includes(i+1)?'checked':''}> ${d}</label>`).join('')}</div>
  <div class="filters">${ST.map(s=>`<label class="chip" style="cursor:pointer;padding:4px 8px"><input type="checkbox" data-brst="${s.id}" ${(r.store_ids||[]).includes(s.id)?'checked':''}> ${esc(storeName(s.id))}</label>`).join('')}</div>
  <select id="br-target" style="margin-bottom:8px">${Object.entries(BT_TGT).map(([k,v])=>`<option value="${k}" ${r.target===k?'selected':''}>${v}</option>`).join('')}</select>
  <input id="br-title" placeholder="Название (необязательно), например «Приход»" value="${esc(r.title)}" style="width:100%;box-sizing:border-box;margin-bottom:8px">
  <textarea id="br-text" rows="4" maxlength="3500" placeholder="Текст напоминания" style="width:100%;box-sizing:border-box">${esc(r.text)}</textarea>
  <div class="row" style="margin-top:10px;gap:8px;justify-content:flex-end"><button class="btn" data-close="1">Отмена</button><button class="btn primary" id="br-save" data-id="${r.id||''}" data-active="${r.active!==false}">Сохранить</button></div>`); }
function btAsk(text, okTxt, run){ modal(`<p style="margin-top:0">${text}</p><div class="row" style="gap:8px;justify-content:flex-end"><button class="btn" data-close="1">Нет</button><button class="btn primary" id="bt-ok">${okTxt}</button></div>`); BT.ask = run; }
function btEditModal(m){ modal(`<h3 style="margin-top:0">Исправить сообщение</h3>${m.status==='sent'?'<p class="meta">Текст поменяется прямо в Telegram, с пометкой «исправлено».</p>':''}
  <textarea id="bm-text" rows="5" maxlength="3500" style="width:100%;box-sizing:border-box">${esc(m.text)}</textarea>
  <div class="row" style="margin-top:10px;gap:8px;justify-content:flex-end"><button class="btn" data-close="1">Отмена</button><button class="btn primary" id="bm-save" data-id="${m.id}">Сохранить</button></div>`); }
const btClose = () => { $('#modal').innerHTML = ''; };
async function btReload(){ await loadBot(); if(S.view==='bot') render(); }
document.addEventListener('click', async e => { if(S.view!=='bot') return; const t = e.target.closest('button'); if(!t) return; const D = BT.st || {};
  const rem = id => (D.reminders||[]).find(r => r.id===id), msg = id => (D.msgs||[]).find(m => m.id===id);
  try{
    if(t.dataset.close){ btClose(); }
    else if(t.dataset.bttpl!==undefined){ BT.text = BT_TPL[+t.dataset.bttpl]; render(); }
    else if(t.id==='bt-send'){ BT.text = $('#bt-text').value; const text = BT.text.trim();
      if(!text) return toast('Напишите текст'); if(!(BT.sel||[]).length) return toast('Выберите магазин');
      let send_at = null; if(BT.when==='later'){ if(!BT.at) return toast('Укажите дату и время'); send_at = new Date(BT.at).toISOString(); }
      BT.busy = true; render(); const r = await botFn({ action:'send', store_ids:BT.sel, target:BT.target, text, send_at }); BT.busy = false;
      toast(r.scheduled ? 'Запланировано' : r.status==='sent' ? `Отправлено: ${r.sent}` : (r.error || 'Не отправлено')); BT.text = ''; await btReload(); }
    else if(t.id==='bt-radd'){ btRemModal(); }
    else if(t.dataset.bred){ btRemModal(rem(t.dataset.bred)); }
    else if(t.id==='br-save'){ const days = [...document.querySelectorAll('[data-brday]:checked')].map(x=>+x.dataset.brday), st = [...document.querySelectorAll('[data-brst]:checked')].map(x=>+x.dataset.brst);
      if(!days.length) return toast('Выберите дни'); if(!st.length) return toast('Выберите магазин'); if(!$('#br-text').value.trim()) return toast('Напишите текст');
      const p = { store_ids:st, days, at_time:$('#br-time').value || '10:00', target:$('#br-target').value, title:$('#br-title').value.trim(), text:$('#br-text').value.trim(), active:t.dataset.active!=='false' };
      if(t.dataset.id) p.id = t.dataset.id; t.disabled = true;
      const { error } = await sb.rpc('bot_rem_save', { p }); if(error) { t.disabled = false; return toast(errText(error)); } btClose(); toast('Сохранено'); await btReload(); }
    else if(t.dataset.brtog){ const r = rem(t.dataset.brtog); const { error } = await sb.rpc('bot_rem_save', { p:{ ...r, active:!r.active } }); if(error) return toast(errText(error)); await btReload(); }
    else if(t.dataset.brtest){ t.disabled = true; const r = await botFn({ action:'test_reminder', id:t.dataset.brtest }); t.disabled = false; toast(r.ok ? 'Проба отправлена вам в Telegram' : 'Не получилось отправить'); }
    else if(t.dataset.brdel){ const id = t.dataset.brdel; btAsk('Удалить эту напоминалку?', 'Удалить', async () => { const { error } = await sb.rpc('bot_rem_del', { p_id:id }); if(error) return toast(errText(error)); btClose(); await btReload(); }); }
    else if(t.dataset.bmed){ btEditModal(msg(t.dataset.bmed)); }
    else if(t.id==='bm-save'){ t.disabled = true; const r = await botFn({ action:'edit', id:t.dataset.id, text:$('#bm-text').value }); btClose(); toast(r.failed ? `Исправлено: ${r.edited||0}, не получилось: ${r.failed}` : 'Исправлено'); await btReload(); }
    else if(t.dataset.bmdel){ const m = msg(t.dataset.bmdel); btAsk(m.status==='scheduled' ? 'Отменить отправку?' : 'Удалить это сообщение из чатов Telegram? Telegram позволяет удалять только сообщения младше 48 часов.', m.status==='scheduled' ? 'Отменить' : 'Удалить', async () => {
        const r = await botFn({ action:'delete', id:m.id }); btClose(); toast(r.note || 'Готово'); await btReload(); }); }
    else if(t.id==='bt-ok'){ const f = BT.ask; BT.ask = null; t.disabled = true; if(f) await f(); }
  }catch(err){ BT.busy = false; toast(err.message || String(err)); render(); }
});
document.addEventListener('change', e => { if(S.view!=='bot') return; const t = e.target;
  if(t.dataset.btst){ const id = +t.dataset.btst; BT.sel = t.checked ? [...new Set([...(BT.sel||[]), id])] : (BT.sel||[]).filter(x => x!==id); BT.text = ($('#bt-text')||{}).value ?? BT.text; render(); }
  else if(t.id==='bt-target'){ BT.target = t.value; BT.text = $('#bt-text').value; render(); }
  else if(t.id==='bt-when'){ BT.when = t.value; BT.text = $('#bt-text').value; render(); }
  else if(t.id==='bt-at'){ BT.at = t.value; } });
document.addEventListener('input', e => { if(S.view==='bot' && e.target.id==='bt-text') BT.text = e.target.value; });

/* ---------- функции: владелец включает и выключает разделы ---------- */
const FEATS = [['pay_enabled','Расчёт зарплаты','Вкладка «Зарплата» с расчётом по дням.', () => !!S.payOn],
  ['cons_enabled','Консультанты','Вкладка «Консультанты»: список и добавление новых.', () => !!S.consOn],
  ['bot_enabled','Бот для консультантов','Вкладка «Бот»: сообщения и напоминания в Telegram.', () => S.botOn!==false],
  ['pos_enabled','Продажи (касса Silver)','Вкладки «Продажа» и «Смены»: пробивать чеки в Silver вместо Wipon.', () => !!S.posOn]];
function renderFeat(){
  if(S.me.role!=='owner'){ $('#main').innerHTML = '<div class="empty">Нет доступа</div>'; return; }
  $('#main').innerHTML = `<h2>Функции</h2><p class="meta" style="margin:4px 0 10px">Выключенный раздел пропадает из меню у всех сотрудников. Данные не удаляются — включите обратно, и всё вернётся.</p>
    <div class="stack">${FEATS.map(([k,t,d,on])=>`<label class="card" style="display:flex;gap:12px;align-items:center;justify-content:space-between;cursor:pointer"><span><b>${t}</b><br><span class="meta">${d}</span></span><input type="checkbox" data-feat="${k}" ${on()?'checked':''} style="width:22px;height:22px" aria-label="${t}"></label>`).join('')}</div>`;
}
document.addEventListener('change', async e => { const t = e.target; if(S.view!=='feat' || !t.dataset || !t.dataset.feat) return;
  if(S.me.role!=='owner') return; t.disabled = true;
  const { error } = await sb.from('settings').upsert({ key:t.dataset.feat, value: t.checked ? 'true' : 'false' }, { onConflict:'key' });
  if(error){ t.checked = !t.checked; t.disabled = false; return toast(errText(error)); }
  toast(t.checked ? 'Включено' : 'Выключено'); setTimeout(() => location.reload(), 700); });

function renderAdm(){
  if(S.me.role!=='owner'){ $('#main').innerHTML = '<div class="empty">Нет доступа</div>'; return; }
  const L = AD.list, C = (L||[]).map(adCalc), sum = k => C.reduce((t,c)=>t+c[k],0), ep = L&&L[0] ? +L[0].ep_rate : 24.8, taxes = (L||[]).reduce((t,a)=>t+(+a.tax||0),0);
  if(!document.getElementById('adm-css')){ const st = document.createElement('style'); st.id = 'adm-css'; st.textContent = `.adm-tbl td,.adm-tbl th{padding:6px 8px;vertical-align:middle;white-space:nowrap}.adm-tbl th{font-size:12px}.adm-tbl input{padding:4px 6px;font-size:13px;width:95px}.adm-tbl tfoot td{border-top:2px solid var(--line);font-weight:600}.adm-add>summary{cursor:pointer;font-weight:600;list-style:none}.adm-add>summary::-webkit-details-marker{display:none}`; document.head.append(st); }
  const num = (a,k) => `<input type="number" min="0" inputmode="numeric" value="${+a[k]||''}" placeholder="0" data-adf="${a.id}:${k}">`;
  const how = a => a.rule==='pct' ? `${+a.pct||0}% от продаж ${fmt(a.sales)}` : 'оклад';
  $('#main').innerHTML = `<div class="row" style="flex-wrap:wrap"><h2 style="margin:0">Административный штат</h2><label class="meta">Месяц <input type="month" id="ad-month" value="${AD.month}"></label></div>
  <p class="meta" style="margin:6px 0 10px">🔒 Видите только вы · 💰 ${advanceText(AD.month)} · Вводите премию и выплаты — сохраняется сразу.</p>
  ${!L?'<div class="empty">Загружаем…</div>':`<div class="scroll"><table class="adm-tbl"><thead><tr><th>Сотрудник</th><th>Начислено</th><th>Премия</th><th>К выплате</th><th>На карту</th><th>Наличными</th><th>Выплачено нал.</th><th>Выплачено на карту</th><th>Остаток</th><th></th></tr></thead><tbody>
    ${L.map((a,n)=>{ const c = C[n]; return `<tr><td><b>${esc(a.name)}</b>${a.position?`<br><span class="meta">${esc(a.position)}</span>`:''}</td>
      <td class="num">${fmt(a.accrued)}<br><span class="meta">${how(a)}</span></td><td>${num(a,'bonus')}</td><td class="num"><b>${fmt(c.due)}</b></td>
      <td class="num">${fmt(c.card)}</td><td class="num">${fmt(c.cash)}</td><td>${num(a,'paid_cash')}</td><td>${num(a,'paid_card')}</td>
      <td class="num" style="color:${c.rest<0?'var(--bad)':c.rest>0?'inherit':'var(--ok)'}"><b>${c.rest<0?'переплата '+fmt(-c.rest):c.rest===0?'✓ выплачено':fmt(c.rest)}</b></td>
      <td><button class="btn small" data-adedit="${a.id}" title="Оклад, процент, официальная ставка">✎</button></td></tr>`; }).join('') || `<tr><td colspan="10" class="meta">В этом месяце пока никого нет — нажмите «Перенести с прошлого месяца»</td></tr>`}</tbody>
    ${L.length>1?`<tfoot><tr><td>Итого</td><td class="num">${fmt(L.reduce((t,a)=>t+(+a.accrued||0),0))}</td><td></td><td class="num">${fmt(sum('due'))}</td><td class="num">${fmt(sum('card'))}</td><td class="num">${fmt(sum('cash'))}</td><td></td><td></td><td class="num">${fmt(sum('rest'))}</td><td></td></tr></tfoot>`:''}</table></div>
  <p class="meta">Расход компании за месяц: <b>${fmt(sum('cost'))}</b> — выплаты ${fmt(sum('due'))} + налоги ЕП ${fmt(taxes)} (${ep}% от официальной ставки; на карту — ставка минус удержания, остальное наличными).</p>`}
  <div class="row" style="justify-content:flex-start;gap:8px;margin-top:10px;flex-wrap:wrap">
    <button class="btn small" id="ad-copy" title="Перенести людей, оклады и правила с прошлого месяца">Перенести с прошлого месяца</button>
    <details class="adm-add"><summary class="btn small">+ Добавить сотрудника</summary>
      <div class="row card" style="flex-wrap:wrap;justify-content:flex-start;gap:6px;margin-top:6px"><input id="ad-name" placeholder="Имя и фамилия"><input id="ad-pos" placeholder="Должность"><input id="ad-sal" type="number" min="0" inputmode="numeric" placeholder="оклад, ₸" style="width:120px"><button class="btn primary small" id="ad-add">Добавить</button></div></details></div>`;
}
function admEditHtml(a){
  return `<div class="row"><h3 style="margin:0">${esc(a.name)}</h3><button class="btn small" data-close>✕</button></div>
  <div class="stack" style="gap:8px;margin-top:10px">
    <label class="stack" style="gap:2px"><span class="label">Имя</span><input id="ae-name" value="${esc(a.name)}"></label>
    <label class="stack" style="gap:2px"><span class="label">Должность</span><input id="ae-pos" value="${esc(a.position||'')}"></label>
    <label class="stack" style="gap:2px"><span class="label">Как считается</span><select id="ae-rule"><option value="fixed" ${a.rule!=='pct'?'selected':''}>Оклад</option><option value="pct" ${a.rule==='pct'?'selected':''}>% от продаж</option></select></label>
    <div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap"><label class="meta">Оклад, ₸ <input id="ae-sal" type="number" min="0" value="${+a.salary||''}" style="width:120px"></label><label class="meta">Процент <input id="ae-pct" type="number" min="0" step="0.1" value="${+a.pct||''}" style="width:70px"></label></div>
    <div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap"><label class="meta">Официальная ставка, ₸ <input id="ae-off" type="number" min="0" value="${+a.official_base||''}" style="width:120px"></label><label class="meta"><input type="checkbox" id="ae-allcard" ${a.all_card?'checked':''}> всё на карту</label></div>
    <div class="row"><button class="btn small" data-addel="${a.id}">Удалить из месяца</button><button class="btn primary" id="ae-save" data-id="${a.id}">Сохранить</button></div></div>`;
}
document.addEventListener('click', async e => {
  if(S.view!=='adm') return; const t = e.target.closest('button'); if(!t) return;
  if(t.id==='ad-add'){ const name = $('#ad-name').value.trim(); if(!name) return toast('Укажите имя');
    const { error } = await sb.rpc('admin_pay_save', { p:{ month:AD.month+'-01', name, position:$('#ad-pos').value.trim(), salary:$('#ad-sal').value } }); if(error) return toast(errText(error)); await loadAdm(); render(); }
  else if(t.id==='ad-copy'){ const { data, error } = await sb.rpc('admin_pay_copy', { p_month:AD.month+'-01' }); if(error) return toast(errText(error)); toast(data ? 'Перенесено: '+data : 'Нечего переносить'); await loadAdm(); render(); }
  else if(t.dataset.adedit){ const a = (AD.list||[]).find(x=>x.id===t.dataset.adedit); if(a) modal(admEditHtml(a)); }
  else if(t.id==='ae-save'){ const a = (AD.list||[]).find(x=>x.id===t.dataset.id); if(!a) return;
    const p = { ...a, name:$('#ae-name').value.trim()||a.name, position:$('#ae-pos').value.trim(), rule:$('#ae-rule').value, salary:$('#ae-sal').value, pct:$('#ae-pct').value, official_base:$('#ae-off').value, all_card:$('#ae-allcard').checked };
    const { error } = await sb.rpc('admin_pay_save', { p }); if(error) return toast(errText(error)); closeModal(); toast('Сохранено'); await loadAdm(); render(); }
  else if(t.dataset.addel){ if(t.dataset.sure!=='1'){ t.dataset.sure='1'; t.textContent='Точно удалить?'; return; } const { error } = await sb.rpc('admin_pay_del', { p_id:t.dataset.addel }); if(error) return toast(errText(error)); closeModal(); await loadAdm(); render(); }
});
document.addEventListener('change', async e => {
  if(S.view!=='adm') return; const t = e.target;
  if(t.id==='ad-month'){ AD.month = t.value || AD.month; render(); await loadAdm(); render(); return; }
  if(!t.dataset.adf) return; const [id, k] = t.dataset.adf.split(':'), a = (AD.list||[]).find(x=>x.id===id); if(!a) return;
  a[k] = t.type==='checkbox' ? t.checked : t.value;
  const { error } = await sb.rpc('admin_pay_save', { p:{ ...a } }); if(error){ toast(errText(error)); return; }
  await loadAdm(); render(); toast('Сохранено');
});


/* ---------- путь товара: инфографика цепочки и что где застряло ---------- */
/* ---------- тёмная тема: включается сама после заката и выключается на рассвете ---------- */
function sunDark(now){
  let lat = 43.24, lng = 76.89;  // Алматы; если выбран магазин Астаны — считаем по Астане
  try{ if(typeof S!=='undefined' && [4,5,7].includes(+S.store)){ lat = 51.13; lng = 71.43; } }catch(_){}
  const R = Math.PI/180, n0 = Math.round(now/864e5 + 2440587.5 - 2451545 + lng/360), ev = [];
  for(const n of [n0-1, n0, n0+1]){
    const js = n - lng/360, M = (357.5291 + 0.98560028*js) % 360, C = 1.9148*Math.sin(M*R) + 0.02*Math.sin(2*M*R) + 0.0003*Math.sin(3*M*R);
    const lam = (M + C + 180 + 102.9372) % 360, jt = 2451545 + js + 0.0053*Math.sin(M*R) - 0.0069*Math.sin(2*lam*R);
    const dec = Math.asin(Math.sin(lam*R)*Math.sin(23.44*R)), cw = (Math.sin(-0.833*R) - Math.sin(lat*R)*Math.sin(dec)) / (Math.cos(lat*R)*Math.cos(dec));
    if(cw > 1 || cw < -1) continue; const w = Math.acos(cw)/R/360, ms = j => (j - 2440587.5)*864e5;
    ev.push([ms(jt - w), false], [ms(jt + w), true]);
  }
  const past = ev.filter(e => e[0] <= now).sort((a,b) => b[0]-a[0])[0];
  return past ? past[1] : false;
}
function applyTheme(){
  try{ const dark = false, el = document.documentElement;  // светлая тема всегда: девочкам так удобнее
    if(dark === (el.dataset.theme==='dark')) return;
    if(dark) el.dataset.theme = 'dark'; else delete el.dataset.theme;
    const m = document.querySelector('meta[name="theme-color"]'); if(m) m.content = dark ? '#121316' : '#F2F2F7';
  }catch(_){}
}
applyTheme(); setInterval(applyTheme, 600000);
document.addEventListener('visibilitychange', () => { if(!document.hidden) applyTheme(); });

const FL = { days:30, data:null, mc:null, tb:null, target:90, open:'' };
/* «Оборот»: за сколько дней оборачивается товар в каждом магазине, сколько нужно продавать и что сделать */
async function loadTurn(){ const { data, error } = await sb.rpc('turnover_board', { p_target:FL.target }); if(error){ FL.tb = { err:errText(error) }; return; } FL.tb = data || { err:'нет доступа' }; }
function turnHtml(){
  const T = FL.tb; if(!T) return '<div class="card" style="margin-top:10px"><div class="meta">Считаем оборот…</div></div>'; if(T.err) return '';
  const mm = v => (+v||0) >= 1e6 ? ((+v)/1e6).toLocaleString('ru-RU',{maximumFractionDigits:1})+' млн' : nf(v);
  const col = d => d==null ? '' : d <= T.target ? 'color:var(--ok,#2f855a)' : d <= T.target*2 ? 'color:var(--warn,#b7791f)' : 'color:var(--bad,#c0392b)';
  const rows = (T.stores||[]).map(x => `<tr style="${x.id===0?'font-weight:700;background:var(--soft,rgba(127,127,127,.08))':''}"><td style="text-align:left">${esc(x.name)}</td><td class="num">${mm(x.stock)}</td><td class="num">${mm(x.cogs_m)}</td>
      <td class="num" style="${col(x.days)}"><b>${x.days!=null?nf(x.days)+' дн.':'—'}</b></td><td class="num">${x.days?(365/x.days).toLocaleString('ru-RU',{maximumFractionDigits:1}):'—'}</td>
      <td class="num">${mm(x.rev_m)}</td><td class="num"><b>${x.need_rev!=null?mm(x.need_rev):'—'}</b>${x.need_rev&&x.rev_m?` <span class="meta">×${(x.need_rev/x.rev_m).toLocaleString('ru-RU',{maximumFractionDigits:1})}</span>`:''}</td>
      <td class="num">${x.stock>x.need_stock?'−'+mm(x.stock-x.need_stock):'в норме'}</td></tr>`).join('');
  const item = (p, extra) => `<div class="prod" style="grid-template-columns:44px minmax(0,1fr) auto">${thumb(p)}<span><b>${pcl(p.id, esc(p.name))}</b><br><span class="meta num">в наличии ${nf(p.bal)} · продано за 30 дн. ${nf(p.sold30)}${p.cover!=null?' · запаса на '+nf(p.cover)+' дн.':''}${p.idle>=90?' · без продаж '+nf(p.idle)+' дн.':''}${p.sup?' · '+esc(p.sup):''}</span></span><span style="text-align:right">${extra(p)}</span></div>`;
  const sec = (k, ico, title, n, sub, L, extra) => `<details class="card" style="margin-top:8px" ${FL.open===k?'open':''} data-tbopen="${k}"><summary style="cursor:pointer"><b>${ico} ${title}: ${nf(n)}</b> <span class="meta">${sub}</span></summary>
      <div class="list" style="margin-top:8px;max-height:520px;overflow:auto">${(L||[]).map(p=>item(p, extra)).join('') || '<div class="meta">Нет</div>'}</div>${n>(L||[]).length?`<div class="meta" style="margin-top:6px">Показаны первые ${(L||[]).length} — самые важные.</div>`:''}</details>`;
  const N = (T.stores||[]).find(x=>x.id===0) || {};
  return `<div class="card" style="margin-top:10px"><div class="row" style="flex-wrap:wrap;gap:8px"><b style="font-size:17px">Оборот товара</b><span class="meta" style="flex:1">сейчас сеть оборачивается за <b style="${col(N.days)}">${N.days!=null?nf(N.days):'—'} дн.</b></span>
      <label class="meta">Цель: <select id="tb-target">${[60,90,120,150,180].map(d=>`<option value="${d}" ${FL.target===d?'selected':''}>${d} дней</option>`).join('')}</select></label></div>
    <div class="scroll" style="margin-top:8px"><table class="mc" style="width:100%"><thead><tr><th style="text-align:left">Магазин</th><th>Товара, ₸</th><th>Продаётся в мес., ₸</th><th>Оборот</th><th>Раз в год</th><th>Выручка в мес. сейчас</th><th title="Сколько надо продавать в месяц в розничных ценах, чтобы весь нынешний запас уходил за выбранное число дней">Чтобы успеть к цели: выручка в мес.</th><th title="На сколько (по себестоимости) запас больше, чем нужно при нынешних продажах">Лишний запас, ₸</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${tabHas('analytics')?'<button class="btn small" data-goview="analytics" data-an="inv" style="margin-top:8px">Запасы подробно: ABC, упущенные продажи, уценка</button>':''}
    <div class="meta" style="margin-top:6px">«Товара» и «продаётся» — по себестоимости, среднее за 3 месяца. «Нужно выручки» — сколько продавать в месяц, чтобы при нынешнем запасе товар оборачивался за ${T.target} дней. «Или убрать» — на сколько сократить запас при нынешних продажах.</div></div>
  ${sec('reorder','🛒','Дозаказать', T.reorder_n, 'ходовые, запаса меньше месяца, в пути ничего нет', T.reorder, p => p.has_buy ? (p.purchase_url?`<a class="btn small primary" href="${esc(p.purchase_url)}" target="_blank" rel="noopener" style="text-decoration:none">К поставщику</a>`:`<span class="chip ok">${esc(p.sup||'есть в заказах')}</span>`) : '<span class="chip warn">нет закупа</span>')}
  ${sec('over','🧊','Не дозаказывать, распродать', T.over_n, `запас больше чем на 6 месяцев · лишнего на ${mm(T.over_sum)} ₸`, T.over, p => `<b class="num">${mm(p.extra)} ₸</b><br><span class="meta">лишнего</span>`)}
  ${sec('stale','🕸','Залежи', T.stale_n, `не продавались 90 дней · ${mm(T.stale_sum)} ₸`, T.stale, p => `<b class="num">${mm(p.extra)} ₸</b><br><span class="meta">лежит</span>`)}`;
}
document.addEventListener('change', async e => { if(S.view!=='flow' || e.target.id!=='tb-target') return; FL.target = +e.target.value; await loadTurn(); render(); });
document.addEventListener('toggle', e => { const d = e.target; if(S.view==='flow' && d.dataset && d.dataset.tbopen){ if(d.open) FL.open = d.dataset.tbopen; else if(FL.open===d.dataset.tbopen) FL.open = ''; } }, true);
async function loadFlow(){ FL.data = null; loadTurn().then(() => { if(S.view==='flow') render(); }); const [a, b] = await Promise.all([sb.rpc('product_flow', { p_days:FL.days, p_stores:selStores() }), sb.rpc('money_cycle', { p_stores:selStores() })]);
  if(a.error) toast(errText(a.error)); FL.data = a.data || null; FL.mc = b.error ? null : (b.data || null); }
function cycleHtml(M){
  if(!M) return '';
  const mm = v => (+v||0) >= 1e6 ? ((+v)/1e6).toLocaleString('ru-RU',{maximumFractionDigits:1})+' млн ₸' : fmt(v);
  const O = M.order||{}, T = M.stock||{}, Sa = M.sales||{}, L = M.lost||{}, can = go => (S.tabs||[]).some(x=>x[0]===go);
  const full = (+O.days||0) + (+T.days||0);
  const box = (t, v, sub, hot) => `<div class="card" style="padding:12px;${hot?'border:2px solid var(--warn)':''}"><div class="label">${t}</div><div class="total num" style="font-size:20px">${v}</div><div class="meta">${sub}</div></div>`;
  const act = (n, t, why, go, btn, an) => `<div style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:10px 0;border-top:1px solid var(--line)"><div style="min-width:0;flex:1 1 240px"><b>${n}. ${t}</b><div class="meta">${why}</div></div>${can(go)?`<button class="btn small" data-flgo="${go}"${an?` data-flan="${an}"`:''}>${btn}</button>`:''}</div>`;
  const A = []; let i = 1;
  if(+M.move_n > 0) A.push(act(i++, 'Переместить между магазинами', `${nf(M.move_n)} товаров в одном магазине лежат без движения, а в другом закончились.`, 'wh', 'К перемещениям'));
  if(+O.old_n > 0) A.push(act(i++, 'Закрыть старые заказы', `${nf(O.old_n)} заказов на ${mm(O.old_c)} числятся «в пути» больше 30 дней. Принять, если уже пришли.`, 'po', 'К закупу'));
  return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:10px">
    ${box('1. Заказ в пути', mm(O.cost), O.n ? `в среднем ${nf(O.days)} дн. · ${nf(O.n)} заказов` : 'заказов нет')}
    ${box('2. В магазинах', mm(T.cost), T.days!=null ? `запас на ${nf(T.days)} дн. продаж` : 'по себестоимости', true)}
    ${box('3. Продажа', Sa.rev_m==null ? '—' : mm(Sa.rev_m), Sa.rev_m==null ? 'выручка для этой роли скрыта' : `в месяц · маржа ${mm(Sa.margin_m)}`)}
    ${box('4. Отдача', M.gmroi!=null ? String(M.gmroi).replace('.', ',')+' ₸' : '—', 'маржи в год на 1 ₸ в товаре')}
  </div>
  <div class="meta" style="margin:6px 0 0">Деньги идут по кругу: заказ → магазин → продажа → новый заказ.${full?` Сейчас полный круг занимает около ${nf(full)} дней.`:''} Суммы — по себестоимости, продажи — в среднем за 3 месяца.</div>
  <div class="card" style="margin-top:12px;border-left:4px solid var(--warn);border-radius:0"><b>Где деньги стоят дольше всего: в магазинах</b>
    <div class="meta" style="margin:2px 0 6px">Чем быстрее товар уходит с полки, тем чаще те же деньги приносят прибыль.</div>${A.join('') || '<div class="meta">Сейчас действий нет.</div>'}</div>`;
}
const nf = n => Math.round(+n||0).toLocaleString('ru-RU');
function flowIdeas(D){
  const I = [], pct = (a,b) => b ? Math.round(a/b*100) : 0, inst = D.instock.pos || 0;
  if(!D.ordered.pos && !D.transit.pos) I.push(['warn','Закупы не заведены в Silver','Заказы поставщикам пока не видны — не видно, что едет и когда придёт.','Заводите каждый заказ во вкладке «Закуп»: тогда здесь будет видно товар в пути, а приёмка подтянет его в один клик.','po']);
  if(D.to_astana && D.to_astana.docs && D.to_astana.oldest && (Date.now()-new Date(D.to_astana.oldest))/864e5 > 4) I.push(['bad','Застряло в пути в Астану',`${nf(D.to_astana.units)} шт. отправлены из Алматы больше 4 дней назад и ещё не приняты в Астане.`,'Айжан: пересчитать и принять перемещение во вкладке «Склад» → «Перемещения». Пока товар не принят, его нельзя продать в Астане.','wh']);
  if(!D.received.pos) I.push(['warn',`Нет приёмок в Silver за ${D.days} дней`,'Новые поступления проходят мимо программы, поэтому не видно, какие новинки ещё не сфотографированы и не на сайте.','Проводите приёмку новых товаров во вкладке «Склад» — после этого они сразу попадут в этот контроль.','wh']);
  if((D.hot_no_site||[]).length) I.push(['bad','Продаются, но нет на сайте',`${(D.hot_no_site||[]).length} ходовых товаров за ${D.days} дней не найдены на сайтах — теряем онлайн-заказы.`,'Добавить их на сайт в первую очередь (список ниже). Позже — автоматически из карточки товара.','site']);
  if(D.photo.no) I.push([pct(D.photo.no,inst)>30?'bad':'warn','Нет фото',`${nf(D.photo.no)} из ${nf(inst)} позиций в наличии (${pct(D.photo.no,inst)}%) без фото.`,'Начать с ходовых и с залежавшихся дорогих — им фото нужнее всего. Следующий этап: загрузка фото с линейкой и красивое фото для сайта через ИИ.','nom']);
  if(D.card.no) I.push(['warn','Карточка не заполнена',`${nf(D.card.no)} позиций без категории или материала — их не найти фильтром и не проанализировать.`,'Дозаполнить в «Номенклатуре». Следующий этап: ИИ сам предложит категорию и характеристики по фото.','nom']);
  if(D.stale.pos) I.push(['bad','Залежи 90+ дней',`${nf(D.stale.pos)} позиций (${nf(D.stale.units)} шт.) не продавались 90 дней — это ${fmt(D.stale.retail)} в рознице. Из них ${nf(D.stale.no_photo)} без фото и ${nf(D.stale.no_site)} не на сайте.`,'Идеи: 1) перевести в магазин, где такой товар продаётся; 2) сделать подборку «последний шанс» в сторис; 3) акция в «Акциях» — подарок или −20% к чеку; 4) сфотографировать и выложить на сайт — часть не продаётся просто потому, что её не видно.','analytics']);
  return I;
}
/* «Оборот» простым языком: по каждой категории — сколько денег лежит в товаре, за сколько дней он уходит, что дозаказать и что уценить */
const flCatKey = () => { const sel = selStores(); return sel.length===S.stores.length ? '' : [...sel].sort((a,b)=>a-b).join(','); };
async function flCatLoad(){ const k = flCatKey(); FL.catKey = k; const { data, error } = await sb.rpc('turnover_by_cat_st', { p_stores: k ? k.split(',').map(Number) : null }); if(FL.catKey!==k) return; if(error){ toast(errText(error)); FL.cat = []; } else FL.cat = data||[]; if(S.view==='flow') render(); }
function flCatHtml(){
  if(FL.cat===undefined || (FL.cat!==null && FL.catKey!==flCatKey())){ FL.cat = null; flCatLoad(); }
  const L = FL.cat; if(!L) return '<h2>Оборот</h2><div class="empty">Считаем…</div>';
  const sum = k => L.reduce((a,x)=>a+(+x[k]||0),0), stock = sum('stock_cost'), cogs = sum('cogs30'), days = cogs>0 ? Math.round(stock/(cogs/30)) : null;
  const dcol = d => d==null ? '' : d<=90 ? 'color:var(--ok)' : d<=180 ? 'color:var(--warn,#c80)' : 'color:var(--bad)';
  const card = (t, v, sub, st) => `<div class="card"><div class="label">${t}</div><div class="total num" style="font-size:20px;${st||''}">${v}</div><div class="meta">${sub}</div></div>`;
  const rf = sum('reorder_n'), dn = sum('dead_n');
  const mx = Math.max(1, ...L.map(x=>+x.stock_cost||0)), gz = d => d==null?'#999':d<=90?'var(--ok,#2a8)':d<=180?'#e0a020':'var(--bad,#d44)';
  const pos = d => Math.min(100, Math.round((d||0)/365*100));
  const gauge = d => `<div style="position:relative;height:14px;border-radius:7px;background:linear-gradient(90deg,var(--ok,#2a8) 0 24.6%,#e0a020 24.6% 49.3%,var(--bad,#d44) 49.3% 100%);opacity:.85"><div title="${d??'—'} дн." style="position:absolute;top:-4px;left:calc(${pos(d)}% - 3px);width:6px;height:22px;border-radius:3px;background:var(--ink,#111);box-shadow:0 0 0 2px var(--surface,#fff)"></div></div><div class="meta" style="display:flex;justify-content:space-between;font-size:11px;margin-top:2px"><span>0</span><span>90 дн.</span><span>180</span><span>год</span></div>`;
  const tile = (ico, t, v, sub, st, tip) => `<div class="card" title="${esc(tip||'')}" style="cursor:help"><div class="meta">${ico} ${t}</div><div class="total num" style="font-size:22px;${st||''}">${v}</div><div class="meta">${sub}</div></div>`;
  return `<div class="row" style="flex-wrap:wrap"><h2>Оборот</h2><span class="meta" style="flex:1">как быстро деньги, вложенные в товар, возвращаются продажами · наведите или нажмите для подробностей</span></div>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;margin-bottom:12px">
    ${tile('💰','Деньги в товаре', shortNum(stock)+' ₸', 'по себестоимости', '', 'Сколько денег сейчас лежит в остатках всех магазинов, по закупочной цене')}
    ${tile('🛍','Продаётся за 30 дней', shortNum(cogs)+' ₸', 'по себестоимости', '', 'Сколько товара (по закупочной цене) продано за последние 30 дней')}
    ${tile('⏳','Весь товар уйдёт за', days!=null?days+' дн.':'—', 'цель — до 90 дней', 'color:'+gz(days), 'При нынешних продажах весь остаток продастся за столько дней. Меньше — лучше: деньги быстрее возвращаются')}
    ${tile('🧊','Залежи', shortNum(sum('dead_cost'))+' ₸', dn+' товаров 90+ дней без продаж', 'color:var(--bad,#d44)', 'Товар, который не продаётся больше 90 дней: уценить, переместить в другой магазин или выставить на сайт')}
  </div>
  <div class="card" style="margin-bottom:12px"><b>⏳ Скорость оборота сети: ${days??'—'} дн.</b><div style="margin-top:8px">${gauge(days)}</div></div>
  <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:12px"><button class="btn primary" data-flgo="po" data-flpo="suggest">🛒 Дозаказать ходовые (${rf})</button><button class="btn" data-flgo="analytics" data-flan="inv">🏷 Уценить или переместить залежи (${dn})</button></div>
  <h3 style="margin:6px 0">Где лежат деньги — по категориям</h3><div class="meta" style="margin-bottom:6px">длина полоски — сколько денег в товаре, цвет — как быстро уходит: 🟢 до 90 дней, 🟡 до 180, 🔴 дольше. Нажмите на категорию.</div>
  <div class="stack" style="gap:6px">${L.map(x=>{ const w = Math.max(2, Math.round((+x.stock_cost||0)/mx*100)), dz = Math.round((+x.dead_cost||0)/Math.max(1,+x.stock_cost||0)*100);
    return `<details class="card" style="padding:8px 10px"><summary style="cursor:pointer;list-style:none" title="${esc(x.cat)}: ${fmt(x.stock_cost)} в товаре, уйдёт за ${x.days??'—'} дн.">
      <div class="row" style="justify-content:space-between;gap:8px"><b>${esc(x.cat)}</b><span class="num" style="font-weight:700;color:${gz(x.days)}">${x.days!=null?x.days+' дн.':'не продаётся'}</span></div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:4px"><div style="flex:1;height:12px;border-radius:6px;background:var(--soft,rgba(127,127,127,.12));overflow:hidden"><div style="width:${w}%;height:100%;background:${gz(x.days)};display:flex;justify-content:flex-end"><div title="залежи ${dz}%" style="width:${dz}%;height:100%;background:repeating-linear-gradient(45deg,rgba(0,0,0,.25) 0 4px,transparent 4px 8px)"></div></div></div><span class="num meta" style="min-width:70px;text-align:right">${shortNum(+x.stock_cost||0)} ₸</span></div>
      <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start;margin-top:4px">${x.reorder_n?`<span class="chip warn">🛒 дозаказать ${x.reorder_n}</span>`:''}${x.dead_n?`<span class="chip zero">🧊 залежи ${x.dead_n}</span>`:''}</div></summary>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-top:8px">
        <div><div class="meta">В товаре</div><b class="num">${fmt(x.stock_cost)}</b><div class="meta">в рознице ${fmt(x.stock_retail)} · ${(+x.units).toLocaleString('ru-RU')} шт.</div></div>
        <div><div class="meta">Продано за 30 дн.</div><b class="num">${fmt(x.cogs30)}</b><div class="meta">${(+x.sold30).toLocaleString('ru-RU')} шт. · в рознице ${fmt(x.rev30)}</div></div>
        <div><div class="meta">Залежи</div><b class="num">${fmt(x.dead_cost)}</b><div class="meta">${x.dead_n} товаров · в рознице ${fmt(x.dead_retail)}</div></div>
        <div><div class="meta">Дозаказать</div><b class="num">${x.reorder_n} тов.</b><div class="meta">ходовые, осталось меньше чем на 3 недели</div></div></div>
      <div style="margin-top:8px">${gauge(x.days)}</div></details>`; }).join('')}</div>`;
}
function renderFlow(){
  const D = FL.data;
  const step = (ico, t, main, sub, state, soon, tip, go) => `<div class="fl-step ${soon?'soon':state||''}" tabindex="0"${go&&(S.tabs||[]).some(x=>x[0]===go)?` data-flgo="${go}" role="button"`:''}><div class="fl-ico">${ico}</div><b>${t}</b><div class="fl-num">${main}</div><div class="meta">${sub}</div>${soon?'<span class="chip">скоро</span>':''}${tip?`<span class="fl-q" aria-hidden="true">?</span><div class="fl-tip" role="tooltip">${tip}</div>`:''}</div>`;
  const TIP = {
    ord:'<b>Что это:</b> товар, который мы уже заказали у поставщика, но он ещё не отправлен.<br><b>Откуда цифра:</b> заказы во вкладке «Закуп» со статусом «заказано».<br><b>Хорошо:</b> здесь всегда что-то есть — значит, ассортимент пополняется.<br><b>Что делать:</b> если поставщик не отправил больше 5 дней — написать ему.',
    tr:'<b>Что это:</b> товар уже едет из Китая к нам.<br><b>Откуда цифра:</b> заказы со статусом «в пути».<br><b>Что делать:</b> если едет дольше 45 дней — проверить у карго и закрыть заказ, когда пришёл.',
    rcv:'<b>Что это:</b> товар, который магазины пересчитали и приняли на склад за выбранный период.<br><b>Откуда цифра:</b> приёмки во вкладке «Склад».<br><b>Почему важно:</b> пока товар не принят, касса не видит остаток, а мы не видим себестоимость.',
    ast:'<b>Что это:</b> товар, отправленный из Алматы в Астану и ещё не принятый там.<br><b>Красный:</b> едет дольше 4 дней — скорее всего, пришёл, но забыли принять.<br><b>Что делать:</b> менеджер Астаны — «Склад → Перемещения → принять».',
    ph:'<b>Что это:</b> сколько товаров в наличии имеют фото в Silver.<br><b>Полоска:</b> доля готовых. Зелёный — от 85%, жёлтый — от 50%, красный — меньше.<br><b>Почему важно:</b> без фото товар нельзя показать на сайте, в посте и продавцу в кассе.<br><b>Что делать:</b> «Фотосессия» — начать с ходовых.',
    card:'<b>Что это:</b> у товара заполнены категория и материал.<br><b>Почему важно:</b> без этого товар не найти фильтром, его не видно в аналитике по категориям и в «Идеях к заказу».<br><b>Что делать:</b> «Номенклатура» → выделить товары → указать категорию.',
    site:'<b>Что это:</b> товар из наличия есть на сайте MOON или Sunshine (связан с карточкой сайта).<br><b>Почему важно:</b> нет на сайте — нет онлайн-заказов.<br><b>Что делать:</b> «Товары → Сайт» — проверить связи и добавить ходовые.',
    post:'<b>Что это:</b> будущий этап — сколько товаров попало в посты и контент-план.<br>Пока в разработке.',
    sold:'<b>Что это:</b> сколько штук продано за выбранный период и сколько было чеков.<br><b>Откуда:</b> продажи из Wipon и кассы Silver.',
    stale:'<b>Что это:</b> товар в наличии, который не продавался 90 дней и больше.<br><b>Сумма:</b> сколько это стоит в розничных ценах — деньги, замороженные на полке.<br><b>Что делать:</b> переложить туда, где продаётся, сделать подборку или акцию, не дозаказывать.'
  };
  const stage = (n, t, c, body) => `<div class="fl-stage fl-s${c}"><div class="fl-stage-h"><span class="fl-stage-n">${n}</span>${t}</div><div class="fl-row">${body}</div></div>`;
  const bar = (ok, no) => { const p = ok+no ? Math.round(ok/(ok+no)*100) : 0; return `<div class="fl-bar"><span style="width:${p}%"></span></div><div class="meta">${p}% готово · не хватает у ${nf(no)}</div>`; };
  const st = (ok,no) => { const p = ok+no ? ok/(ok+no) : 1; return p>=.85?'ok':p>=.5?'warn':'bad'; };
  const list = (L, cols) => `<div class="list" style="margin-top:6px">${L.map(p=>`<div class="prod" style="grid-template-columns:44px minmax(0,1fr) auto">${thumb(p)}<span><b>${pcl(p.id||p.product_id, esc(p.name))}</b><br><span class="meta num">${esc(p.barcode||'')} · в наличии ${nf(p.qty)}${p.units?' · продано '+nf(p.units):''}</span><br>${p.no_photo?'<span class="chip zero">нет фото</span>':''}${p.no_card?'<span class="chip warn">карточка</span>':''}${p.no_site?'<span class="chip warn">нет на сайте</span>':''}</span><span class="price num">${cols==='retail'?fmt(p.retail):fmt(p.price)}</span></div>`).join('')}</div>`;
  $('#main').innerHTML = flCatHtml();
}
document.addEventListener('click', async e => {
  if(S.view!=='flow') return; const t = e.target.closest('button,.fl-step[data-flgo]'); if(!t) return;
  if(t.classList.contains('fl-step') && matchMedia('(hover: none)').matches && !t.dataset.tap){ document.querySelectorAll('.fl-step[data-tap]').forEach(x=>delete x.dataset.tap); t.dataset.tap = '1'; t.focus(); return; } // на телефоне: 1-е нажатие — подсказка, 2-е — переход
  if(t.dataset.flpo) PO.mode = t.dataset.flpo;
  if(t.dataset.fldays){ FL.days = +t.dataset.fldays; render(); await loadFlow(); render(); }
  else if(t.dataset.flgo){ const b = document.querySelector(`nav button[data-view="${t.dataset.flgo}"]`); if(t.dataset.flan) S.anMode = t.dataset.flan; S.view = t.dataset.flgo; const g = groupOf(S.view); (S.lastView ||= {})[g[0]] = S.view; render(); scrollTo(0,0);
    if(S.view==='po'){ await loadPo(); render(); } else if(S.view==='wh'){ if(!S.wmode) S.wmode=whModes()[0][0]; await loadWhSide(); render(); } else if(S.view==='site'){ await loadSite(); render(); } else if(S.view==='nom'){ await loadNom(); render(); } else if(S.view==='analytics'){ if(S.anMode==='inv'){ await loadInvAn(); } else { S.an=null; await loadAnalytics(); } render(); } }
});


/* ---------- закуп: позиции, привязка к базе, приёмка с пересчётом себестоимости ---------- */
const noZh = t => t && !/[\u4e00-\u9fff]/.test(t) ? t : '';
const poSpec = i => { const sp = i.spec||''; if(!sp) return ''; if(!/[\u4e00-\u9fff]/.test(sp)) return sp; const c = colorRu(sp), n = (sp.match(/\d+(\.\d+)?\s*(号|cm|mm|码)?/)||[])[0]; return [c, n&&n.replace('号',' размер').replace('码',' размер')].filter(Boolean).join(', '); };
const poSupplier = o => noZh(o.supplier_ru) || noZh(o.supplier) || (o.source==='1688' ? 'Китай' : o.source==='alibaba' ? 'Alibaba' : 'поставщик не указан');
function poItemRow(o, i){
  const cur = CUR[o.currency||'KZT'] || '₸', open = ['ordered','transit'].includes(o.status), canLink = (open || o.status==='received') && (poEdit() || (isBoss() && !isViewer()));
  const lnk = PO.lnk && PO.lnk.item===i.item_id;
  const cands = !i.product_id && canLink ? (i.candidates||[]) : [];
  return `<tr><td data-l="">${thumb(i)}</td><td class="mc-t">${i.product_id?`<b>${esc(i.name)}</b><br><span class="meta num">${esc(i.barcode||'')}</span>`:`<span class="chip zero">не связан</span> <b>${esc(noZh(i.title_ru)||'товар из Китая')}</b>`}
      ${cands.length?`<div class="meta" style="margin-top:4px">По этой же ссылке в базе ${cands.length===1?'есть товар':'есть товары'} — выберите нужный вариант:</div><div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:4px">${cands.map(p=>`<button class="btn small" data-polink="${i.item_id}:${p.id}" style="display:flex;gap:6px;align-items:center">${thumb(p)}<span style="text-align:left">${esc(p.name)}<br><span class="meta num">${esc(p.barcode)}</span></span></button>`).join('')}</div>`:''}
      ${poSpec(i)?`<br><span class="meta">${esc(poSpec(i))}</span>`:''}${i.purchase_url?` · <a href="${esc(i.purchase_url)}" target="_blank" rel="noopener" class="meta">у поставщика</a>`:''}
      ${canLink&&!i.product_id&&i.suggest?`<br><button class="btn small primary" data-polink="${i.item_id}:${i.suggest.id}">Связать с «${esc(i.suggest.name)}»</button>`:''}
      ${canLink&&!lnk&&!(PO.mk&&PO.mk.item===i.item_id)?`<br><span class="row" style="gap:6px;justify-content:flex-start">${i.product_id?`<button class="btn small" data-polink="${i.item_id}:" title="Связь ошибочная — снять">✕ Отменить связь</button>`:`<button class="btn small" data-polinkopen="${i.item_id}">Найти в базе</button>${poEdit()||isBoss()&&!isViewer()?`<button class="btn small" data-pocreate="${i.item_id}">+ Создать товар</button>`:''}`}</span>`:''}
      ${PO.mk&&PO.mk.item===i.item_id?poCreateHtml(o,i):''}
      ${lnk?`<div class="stack" style="gap:4px;margin-top:6px"><input id="po-lnk-q" placeholder="Штрихкод, артикул или название в нашей базе" value="${esc(PO.lnk.q)}" autocomplete="off">
        ${PO.lnk.found.slice(0,8).map(p=>`<button class="prod" data-polink="${i.item_id}:${p.id}">${thumb(p)}<span><b>${esc(p.name)}</b><br><span class="meta num">${esc(p.barcode)}</span></span><span class="price num">${fmt(p.price)}</span></button>`).join('')}</div>`:''}</td>
    <td class="num" data-l="Кол-во">${i.qty} шт.${i.received_qty!=null&&i.received_qty!==i.qty?'<br><span class="meta">получено '+i.received_qty+'</span>':''}</td>
    <td class="num" data-l="Цена">${i.price_cur!=null?(+i.price_cur).toLocaleString('ru-RU')+' '+cur:'—'}${i.unit_cost!=null&&o.currency!=='KZT'?'<br><span class="meta">≈ '+fmt(i.unit_cost)+'</span>':''}</td>
    <td class="num" data-l="Себест.">${i.landed_cost!=null?'<b>'+fmt(i.landed_cost)+'</b><br><span class="meta">себестоимость</span>':''}</td></tr>`;
}
/* подсказка раскладки приёмки по магазинам: куда товара не хватает с учётом продаж */
function allocSplit(Q, w){   // целые штуки пропорционально весам (метод наибольших остатков)
  const ks = Object.keys(w), W = ks.reduce((a,k)=>a+w[k],0); if(!Q || !W) return {};
  const raw = ks.map(k => [k, Q*w[k]/W]), out = {}; let left = Q;
  raw.forEach(([k,v]) => { out[k] = Math.floor(v); left -= out[k]; });
  raw.sort((a,b) => (b[1]-Math.floor(b[1])) - (a[1]-Math.floor(a[1]))).slice(0, left).forEach(([k]) => out[k]++);
  return out;
}
async function poAllocHint(){
  const r = PO.rcv, o = (PO.list||[]).find(x=>x.id===r.id); if(!o) return;
  const pids = [...new Set((o.items||[]).map(i=>i.product_id).filter(Boolean))];
  const { data, error } = await sb.rpc('po_alloc_hint', { p_products:pids });
  if(error || !data){ r.hintMsg = error ? errText(error) : 'Нет доступа'; return render(); }
  r.al = {}; let byHist = 0, byStore = 0;
  (o.items||[]).forEach(i => {
    const P = i.product_id && data.products[i.product_id]; const br = P && P.brand;
    const el = S.stores.filter(st => !br || br==='both' || st.brand===br); if(!el.length) return;
    const st = (P && P.st) || {}, bal = id => Math.max(0, +((st[id]||[])[0])||0);
    const dem = id => { const v = st[id]||[]; return (+v[1]||0) + (+v[2]||0)/2; };
    const hasHist = el.some(x => dem(x.id) > 0);
    // вес магазина: спрос на этот товар, а если товар новый — общие продажи магазина
    const w = {}; el.forEach(x => { w[x.id] = hasHist ? dem(x.id) + 0.5 : Math.max(1, +data.stores[x.id]||0); });
    if(hasHist) byHist++; else byStore++;
    // сначала добиваем до справедливой доли тем, у кого меньше всего остатка
    const W = Object.values(w).reduce((a,v)=>a+v,0), total = i.qty + el.reduce((a,x)=>a+bal(x.id),0);
    const need = {}; el.forEach(x => { need[x.id] = Math.max(0, total*w[x.id]/W - bal(x.id)); });
    const A = allocSplit(i.qty, Object.values(need).some(v=>v>0) ? need : w);
    r.al[i.item_id] = Object.fromEntries(Object.entries(A).map(([k,v]) => [+k, v]));
  });
  r.hintMsg = `Разложено: ${byHist} поз. по продажам и остаткам${byStore?`, ${byStore} новых — по общим продажам магазинов`:''}. Проверьте и поправьте, если нужно.`;
  render();
}
function poRcvHtml(o){
  const r = PO.rcv, isK = (o.currency||'KZT')==='KZT', rt = isK ? 1 : (+r.rate||0), main = +(r.store||o.store||S.store);
  const al = i => (r.al||{})[i.item_id] || { [main]: i.qty };   // сколько каждой позиции в какой магазин
  const q = i => Object.values(al(i)).reduce((a,v)=>a+(+v||0),0);
  const units = (o.items||[]).reduce((a,i)=>a+q(i),0), unlinked = (o.items||[]).filter(i=>!i.product_id && q(i)>0).length;
  const stores = S.stores;
  return `<div class="cust stack" style="margin-top:8px"><b>Приёмка заказа №${o.number} на склад</b>
    <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:8px">
      <label class="meta" title="Сюда идут позиции, у которых не определён бренд или нет связи с базой">Магазин для остального <select id="po-rcv-store">${stores.map(st=>`<option value="${st.id}" ${main===st.id?'selected':''}>${esc(storeName(st.id))}</option>`).join('')}</select></label>
      ${isK?'':`<label class="meta">Курс ${o.currency} на сегодня <input id="po-rcv-rate" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(r.rate)}" style="width:100px"></label>
        <span class="meta">Нацбанк ${(+o.rate_now||0).toFixed(2)} · при заказе ${(+o.rate).toFixed(2)}</span>`}</div>
    <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:8px"><button class="btn small" id="po-rcv-hint" title="Разложить заново: бренд → магазины этого бренда → по остаткам и продажам">✨ Разложить заново</button>
      <span class="meta">${r.hintMsg?esc(r.hintMsg):'Раскладываем по бренду (MOON — в MOON, Sunshine — в Sunshine), остаткам и продажам за 30–60 дней…'}</span></div>
    <span class="meta">Общий заказ можно разложить по магазинам: впишите, сколько штук идёт в каждый. Пусто или 0 — в этот магазин не идёт.</span>
    <div class="scroll"><table><thead><tr><th>Товар</th><th>Заказано</th>${stores.map(st=>`<th style="font-size:12px">${esc(stShort(st))}</th>`).join('')}<th>Себестоимость шт.</th></tr></thead><tbody>
      ${(o.items||[]).map(i=>{ const A = al(i), tot = q(i); return `<tr><td>${esc(i.name)}${i.product_id?'':' <span class="chip zero">свяжите с базой</span>'}</td>
        <td class="num">${i.qty}${tot!==i.qty?`<br><span class="meta" style="color:var(--bad)">разложено ${tot}</span>`:''}</td>
        ${stores.map(st=>`<td><input class="small" type="number" min="0" data-poal="${i.item_id}:${st.id}" value="${+A[st.id]||''}" inputmode="numeric" style="width:58px"></td>`).join('')}
        <td class="num">${fmt(poLanded(i.price_cur!=null?i.price_cur:(i.unit_cost||0)/(+o.rate||1), rt, o.delivery_pct??10, o.cargo, units))}</td></tr>`; }).join('')}</tbody></table></div>
    <span class="meta">Себестоимость = цена × курс + ${o.delivery_pct??10}% доставка до Казахстана${+o.cargo?` + доставка по Китаю ${fmt(o.cargo*rt)} ÷ ${units} шт. = ${fmt(units?o.cargo*rt/units:0)} на каждую единицу`:''}. Одинаковая для всех магазинов.</span>
    ${unlinked?`<div class="warn">Свяжите с базой товаров ещё ${unlinked} поз. — без этого приёмку не провести.</div>`:''}
    <div class="row" style="justify-content:flex-start"><button class="btn" id="po-rcv-cancel">Отмена</button><button class="btn primary" id="po-rcv-ok" ${unlinked||(!isK&&!(rt>0))||!units?'disabled':''}>Принять на склад</button></div></div>`;
}
document.addEventListener('input', e => { if(S.view!=='po' || e.target.id!=='po-smin') return; clearTimeout(PO.sminT); const v = e.target.value;
  PO.sminT = setTimeout(()=>{ PO.smin = Math.max(1, parseInt(v)||1); render(); const el = document.getElementById('po-smin'); if(el) el.focus(); }, 600); });
document.addEventListener('input', e => {
  if(S.view!=='po' || e.target.id!=='po-lnk-q' || !PO.lnk) return;
  PO.lnk.q = e.target.value; clearTimeout(PO.lnkT); PO.lnkT = setTimeout(()=>{ PO.lnk.found = searchCatalog(PO.lnk.q); render(); }, 250);
});


/* ---------- загрузка заказов из выгрузки 1688 (已买到的货品 → 导出) ---------- */
const ST1688 = { '等待卖家发货':'ждёт отправки продавцом', '等待买家确认收货':'отправлен, ждёт подтверждения получения', '已收货':'получен', '交易成功':'сделка завершена', '交易关闭':'закрыт' };
async function import1688(file){
  PO.imp = 'Читаем файл заказов…'; render();
  try{
    await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
    const wb = XLSX.read(await file.arrayBuffer(), { type:'array' });
    const A = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header:1, raw:false, defval:null });
    const h = (A[0]||[]).map(x=>String(x||'').trim()), c = name => h.indexOf(name);
    if(h.includes('Order No') && h.includes('Product')) return await importAlibaba(A, h);
    const K = { no:c('订单编号'), seller:c('卖家公司名'), login:c('卖家会员名'), ship:c('运费(元)'), adj:c('涨价或折扣(元)'), status:c('订单状态'), created:c('订单创建时间'), track:c('运单号'),
      title:c('货品标题'), price:c('单价(元)'), qty:c('数量'), unit:c('单位'), art:c('货号'), offer:c('Offer ID'), sku:c('SKU ID'), skuArt:c('单品货号') };
    if(K.no<0 || K.title<0 || K.price<0) throw new Error('Это не файл заказов из Китая: нет колонок 订单编号 / 货品标题 / 单价');
    const num = v => +String(v??'').replace(/[^\d.\-]/g,'') || 0, str = v => v==null ? null : String(v).trim() || null;
    const orders = []; let cur = null;
    for(const r of A.slice(1)){
      if(str(r[K.no])){ cur = { no:str(r[K.no]), seller:str(r[K.seller]), seller_login:str(r[K.login]), ship:num(r[K.ship]), adj:num(r[K.adj]), status:str(r[K.status]), created:str(r[K.created]), track:str(r[K.track]), items:[] }; orders.push(cur); }
      if(!cur || !str(r[K.title])) continue;
      cur.items.push({ title:str(r[K.title]), price:num(r[K.price]), qty:num(r[K.qty]), unit:str(r[K.unit]), art:str(r[K.art]), offer:str(r[K.offer]), sku:str(r[K.sku]), sku_art:str(r[K.skuArt]) });
    }
    const tot = { new:0, updated:0, items:0, linked:0 };
    for(let i=0; i<orders.length; i+=80){
      PO.imp = `Загружаем заказы: ${i} из ${orders.length}…`; render();
      const { data, error } = await sb.rpc('po_import_1688', { p: orders.slice(i, i+80) });
      if(error) throw error; for(const k in tot) tot[k] += +(data||{})[k]||0;
    }
    CHN.last = null; PO.imp = `Готово: новых заказов ${tot.new}, обновлено ${tot.updated}. Позиций ${tot.items}, из них сразу связано с базой ${tot.linked}. Остальные свяжите при приёмке — Silver запомнит связь для следующих заказов.`;
    PO.mode = 'orders'; PO.filter = 'open'; PO.list = null; await loadPo(); render();
    if('Translator' in self) translate1688();   // сразу переводим новые названия на русский
  }catch(e){ PO.imp = 'Не загрузилось: '+errText(e); render(); }
}
/* ---------- заказы Alibaba.com: файл-выгрузка (Order No, Supplier, Product, Variant, Unit price USD, Qty …) ---------- */
async function importAlibaba(A, h){
  const c = name => h.indexOf(name), num = v => +String(v??'').replace(/[^\d.\-]/g,'') || 0, str = v => v==null ? null : String(v).trim() || null;
  const K = { no:c('Order No'), seller:c('Supplier'), created:c('Order date'), status:c('Status'), track:c('Tracking'), ship:c('Shipping USD'), fee:c('Fee USD'), discount:c('Discount USD'),
    title:c('Product'), spec:c('Variant'), price:c('Unit price USD'), qty:c('Qty'), unit:c('Unit'), offer:c('Product ID'), sku:c('SKU ID'), photo:c('Photo') };
  const orders = []; let cur = null;
  for(const r of A.slice(1)){ const no = str(r[K.no]); if(!no) continue;
    if(!cur || cur.no !== no){ cur = { no, seller:str(r[K.seller]), created:str(r[K.created]), status:str(r[K.status]), track:str(r[K.track]), ship:num(r[K.ship]), fee:num(r[K.fee]), discount:num(r[K.discount]), items:[] }; orders.push(cur); }
    if(str(r[K.title])) cur.items.push({ title:str(r[K.title]), spec:str(r[K.spec]), price:num(r[K.price]), qty:num(r[K.qty]), unit:str(r[K.unit]), offer:str(r[K.offer]), sku:str(r[K.sku]), photo:str(r[K.photo]) }); }
  const tot = { new:0, updated:0, items:0, linked:0 };
  for(let i=0; i<orders.length; i+=10){ PO.imp = `Загружаем заказы Alibaba: ${i} из ${orders.length}…`; render();
    const { data, error } = await sb.rpc('po_import_alibaba', { p: orders.slice(i, i+10) }); if(error) throw error; for(const k in tot) tot[k] += +(data||{})[k]||0; }
  CHN.last = null; PO.imp = `Alibaba: новых заказов ${tot.new}, обновлено ${tot.updated}. Позиций ${tot.items}, сразу связано с базой ${tot.linked}. Остальные свяжите при приёмке — Silver запомнит связь.`;
  PO.mode = 'orders'; PO.filter = 'open'; PO.list = null; await loadPo(); render();
}
// перевод китайских названий на русский — встроенным переводчиком Chrome (бесплатно, прямо на компьютере)
async function translate1688(quiet){
  const titles = [...new Set([...(PO.list||[]).filter(o=>o.supplier&&/[\u4e00-\u9fff]/.test(o.supplier)&&!o.supplier_ru).map(o=>o.supplier), ...(PO.list||[]).flatMap(o=>(o.items||[]).filter(i=>i.supplier_title&&!i.title_ru).map(i=>i.supplier_title))])];
  if(!titles.length) return quiet ? null : toast('Все названия уже переведены');
  if(!('Translator' in self)){ if(quiet) return; PO.imp = 'Перевод работает в браузере Google Chrome на компьютере. Откройте Silver в Chrome и нажмите кнопку ещё раз.'; return render(); }
  try{
    PO.imp = 'Готовим переводчик Chrome (первый раз скачивается языковой пакет)…'; render();
    const tr = await Translator.create({ sourceLanguage:'zh', targetLanguage:'ru', monitor(m){ m.addEventListener('downloadprogress', e => { PO.imp = `Скачиваем переводчик: ${Math.round(e.loaded*100)}%`; render(); }); } });
    let buf = [], done = 0;
    for(const t of titles){
      let ru = ''; try{ ru = await tr.translate(t.replace(/^[A-Za-z]{0,3}\d{3,}[A-Za-z0-9-]*\s*/,'')); }catch(_){}
      if(ru) buf.push({ title:t, ru: ru.replace(/\s+/g,' ').trim() }); done++;
      if(buf.length>=40 || done===titles.length){ await sb.rpc('po_titles_ru', { p: buf }); buf = []; PO.imp = `Переводим названия: ${done} из ${titles.length}…`; render(); }
    }
    PO.imp = quiet ? '' : `Переведено названий: ${done}.`; PO.list = null; await loadPo(); render();
  }catch(e){ PO.imp = quiet ? '' : 'Перевод не получился: '+errText(e); render(); }
}


/* ---------- фото позиций из кабинета 1688 (передаются ссылкой после сбора на странице заказов 1688) ---------- */
async function importPhotos1688(raw){
  try{
    const data = JSON.parse(decodeURIComponent(raw)); // [[номер заказа, offer, [фото...]], ...]
    const rows = data.map(([o,f,i,sk])=>({ o, f, i: i.map(u => u.startsWith('http') ? u : 'https://'+u), ...(sk ? { s: sk } : {}) }));
    let n = 0;
    for(let k=0; k<rows.length; k+=150){ const { data:d, error } = await sb.rpc('po_photos_set', { p: rows.slice(k, k+150) }); if(error) throw error; n += +d||0; }
    toast(`Фото добавлены к ${n} позициям заказов`); PO.list = null; if(S.view==='po'){ await loadPo(); render(); }
  }catch(e){ toast('Фото не загрузились: '+errText(e)); }
}


/* аванс выдаётся 15-го; если 15-е выпадает на субботу или воскресенье — в пятницу перед ними */
function advanceDate(month){ const [y,m] = month.split('-').map(Number), d = new Date(y, m-1, 15), w = d.getDay(); if(w===6) d.setDate(14); if(w===0) d.setDate(13); return d; }
function advanceText(month){ const d = advanceDate(month), today = new Date(); today.setHours(0,0,0,0);
  const s = d.toLocaleDateString('ru-RU',{ day:'numeric', month:'long', weekday:'long' }), diff = Math.round((d - today)/864e5);
  return `Аванс в этом месяце: <b>${s}</b>${diff>0?` — через ${diff} дн.`:diff===0?' — <b>сегодня</b>':' — уже прошёл'} (обычно 15-го, если выпадает на выходные — в пятницу перед ними).`; }

const COLORS_RU = ['золото','серебро','цветной','черный','белый','розовое золото'];
/* категория по названию позиции у поставщика (китайский или русский перевод): заколка → «Для волос» и т.п. */
const CAT_RULES = [['Для волос', /发夹|发卡|抓夹|鲨鱼夹|边夹|刘海夹|BB夹|发箍|头箍|发圈|发绳|头绳|头饰|发饰|发簪|簪|заколк|краб|ободок|ободк|резинк|для волос|невидимк|hair ?(clip|pin|band|claw)|scrunchie/i],
  ['Шармы', /charm|шарм|串珠|diy配件|手链配件|模块/i], ['Брелоки и значки', /钥匙扣|钥匙链|挂件|挂饰|包挂|брелок|keychain|key ?ring/i], ['Броши и значки', /胸针|徽章|брош|значок|brooch|badge/i],
  ['Серьги', /耳环|耳钉|耳夹|耳坠|耳饰|耳骨|耳圈|耳线|серьг|кафф|пусет|earring|ear ?cuff|stud/i], ['Кольца', /戒指|指环|尾戒|кольц|\bring\b/i],
  ['Браслеты', /手链|手镯|手环|手串|脚链|браслет|bracelet|bangle|anklet/i], ['Подвески и колье', /项链|吊坠|锁骨链|颈链|毛衣链|колье|подвеск|цепочк|кулон|чокер|necklace|pendant|choker/i],
  ['Шкатулки', /首饰盒|收纳盒|шкатул|jewelry box/i]];
function catGuess(t){ t = String(t||''); if(!t) return ''; const C = PO.cats || [];
  for(const [name, re] of CAT_RULES) if(re.test(t)){ const c = C.find(x => x.name===name); if(c) return String(c.id); }
  return ''; }
function colorRu(t){ t = String(t||'').toLowerCase();
  if(/玫瑰金|rose gold|розов\S* золот/.test(t)) return 'розовое золото';
  if(/金|gold|золот/.test(t)) return 'золото'; if(/银|silver|серебр|白金|钢色/.test(t)) return 'серебро';
  if(/黑|black|черн/.test(t)) return 'черный'; if(/白|white|бел/.test(t)) return 'белый';
  if(/彩|多色|红|蓝|绿|粉|紫|黄|color|цвет\S*|красн|син|зел|роз/.test(t)) return 'цветной'; return ''; }
async function trZh(text){ try{ if(!('Translator' in self)) return ''; const tr = await Translator.create({ sourceLanguage:'zh', targetLanguage:'ru' }); return await tr.translate(text); }catch(e){ return ''; } }
function poCreateHtml(o, i){
  const m = PO.mk;
  return `<div class="cust stack" style="gap:6px;margin-top:6px"><b>Новый товар в базу</b>
    <input id="po-mk-name" value="${esc(m.name)}" placeholder="Название — можно оставить пустым, его даст Анна">
    <div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:6px">
      <select id="po-mk-cat" title="${m.catAuto?'Предложено по названию у поставщика — проверьте':''}"><option value="">Категория…</option>${(PO.cats||[]).map(c=>`<option value="${c.id}" ${String(m.cat)===String(c.id)?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
      <select id="po-mk-brand" aria-label="Бренд">${[['','Бренд…'],['moon','MOON'],['sunshine','Sunshine'],['both','MOON и Sunshine']].map(([k,v])=>`<option value="${k}" ${m.brand===k?'selected':''}>${v}</option>`).join('')}</select>
      <input id="po-mk-color" value="${esc(m.color)}" placeholder="цвет по-русски" list="po-colors" style="width:130px"><datalist id="po-colors">${COLORS_RU.map(c=>`<option value="${c}">`).join('')}</datalist>
      <label class="meta">Розничная цена, ₸ <input id="po-mk-price" type="number" min="0" inputmode="numeric" value="${esc(m.price)}" placeholder="можно позже" style="width:110px"></label>
      <span class="meta">себестоимость ≈ ${fmt(m.landed)}</span></div>
    ${(m.specRu||poSpec(i))?`<span class="meta">Вариант: ${esc(noZh(m.specRu)||poSpec(i))}</span>`:''}
    ${m.catAuto?'<span class="meta">Категория подставлена по названию у поставщика — поменяйте, если не так.</span>':''}
    <span class="meta">Название и розничную цену можно оставить пустыми — их поставит Анна (товар появится в её списке дел). Фото и ссылка на поставщика сохранятся в карточке, штрихкод создастся автоматически.</span>
    <div class="row" style="justify-content:flex-start"><button class="btn small" id="po-mk-cancel">Отмена</button><button class="btn small primary" id="po-mk-save">Создать и связать</button></div></div>`;
}

document.addEventListener('change', async e => { const q = e.target.dataset && e.target.dataset.blqty; if(!q) return; const v = Math.max(0, Math.floor(+e.target.value||0));
  const { error } = await sb.rpc('buy_list_set', { p_product:q, p_qty:v }); if(error) return toast(errText(error)); if(!v){ PO.blist = (PO.blist||[]).filter(x=>x.id!==q); render(); } else { const x = (PO.blist||[]).find(y=>y.id===q); if(x) x.qty = v; toast('Сохранено'); } });
document.addEventListener('input', e => { if(e.target.id==='pm-sq'){ PO.sq = e.target.value; clearTimeout(PO.sqT); PO.sqT = setTimeout(async()=>{ if(PO.sq.trim().length<2) return; const { data } = await sb.rpc('site_search', { p_q: PO.sq.trim() }); PO.sfound = data || []; render(); const el = $('#pm-sq'); if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 350); return; } if(e.target.id==='pm-q'){ PO.mq = e.target.value; clearTimeout(PO.mqT); PO.mqT = setTimeout(async()=>{ PO.plist = null; await loadPo(); render(); }, 400); return; } if(S.view==='po' && e.target.id==='po-oq'){ PO.oq = e.target.value; PO.lim = 40; clearTimeout(PO.oqT); PO.oqT = setTimeout(render, 250); } });

const poBulkOk = () => S.me && ['owner','manager','purchaser'].includes(S.me.role);  // приёмку заказов проводят владелец, менеджер и закуп

/* ---------- Liquid Glass: «капля» выделения перетекает к выбранному пункту во всех переключателях ---------- */
const LG = { prev: {}, t: 0, enter: false };
const lgHosts = () => document.querySelectorAll('nav.tabs, nav.subtabs, .seg');
const lgSel = h => h.querySelector(':scope > button[aria-pressed="true"], :scope > button[aria-selected="true"]');
const lgKey = h => h.matches('nav.tabs') ? 'tabs' : h.matches('nav.subtabs') ? 'sub' : (h.getAttribute('aria-label') || '') + '|' + [...(h.querySelector(':scope > button')||{attributes:[]}).attributes].map(a => a.name).filter(n => n.startsWith('data-')).join(',');
const lgGeo = b => ({ l: b.offsetLeft, t: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight });
document.addEventListener('pointerdown', e => { const b = e.target.closest && e.target.closest('nav.tabs > button, nav.subtabs > button, .seg > button'); if(!b) return;
  const h = b.parentElement, s = lgSel(h); if(s && s !== b){ LG.prev[lgKey(h)] = lgGeo(s); LG.t = Date.now(); }
  if(h.matches('nav.tabs, nav.subtabs')) LG.enter = true; }, true);
function lgSync(){
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for(const h of lgHosts()){
    const s = lgSel(h); let blob = h.querySelector(':scope > .lg-blob');
    if(!s){ if(blob) blob.style.opacity = '0'; continue; }
    if(!blob){ blob = document.createElement('i'); blob.className = 'lg-blob'; blob.setAttribute('aria-hidden', 'true'); h.prepend(blob); }
    h.classList.add('lg-on'); blob.style.opacity = '1';
    const n = lgGeo(s), k = lgKey(h), p = LG.prev[k], cur = blob.dataset.g;
    const g = n.l + ',' + n.t + ',' + n.w + ',' + n.h; if(cur === g && !p) continue;
    Object.assign(blob.style, { left: n.l + 'px', top: n.t + 'px', width: n.w + 'px', height: n.h + 'px' }); blob.dataset.g = g;
    if(p && Date.now() - LG.t < 1500 && !rm && (p.l !== n.l || p.t !== n.t)){
      delete LG.prev[k];
      const mw = (p.w + n.w) / 2 * 1.45, ml = (p.l + p.w / 2 + n.l + n.w / 2) / 2 - mw / 2;
      blob.animate([
        { left: p.l + 'px', top: p.t + 'px', width: p.w + 'px', height: p.h + 'px', transform: 'scaleY(1)' },
        { offset: .42, left: ml + 'px', width: mw + 'px', transform: 'scaleY(.78)', filter: 'brightness(1.08)' },
        { offset: .78, left: (n.l - 3) + 'px', width: (n.w + 6) + 'px', transform: 'scaleY(1.06)' },
        { left: n.l + 'px', top: n.t + 'px', width: n.w + 'px', height: n.h + 'px', transform: 'scaleY(1)' }
      ], { duration: 560, easing: 'cubic-bezier(.25,.9,.3,1)' });
    }
  }
  if(LG.enter){ LG.enter = false; const m = document.getElementById('main'); if(m && !rm){ m.animate([{ opacity: 0, transform: 'translateY(8px) scale(.995)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' }); } }
}
let lgQ = 0;
new MutationObserver(() => { if(!lgQ) lgQ = requestAnimationFrame(() => { lgQ = 0; lgSync(); }); }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-selected'] });
let lgW = innerWidth; addEventListener('resize', () => { if(innerWidth === lgW) return; lgW = innerWidth; for(const b of document.querySelectorAll('.lg-blob')) delete b.dataset.g; lgSync(); }); // высота меняется при прокрутке на телефоне (панель браузера) — каплю не трогаем

/* увеличение фото товара: мышка — наведение; палец — нажать на фото (повторное нажатие или касание в другом месте закрывает) */
(() => { const pv = document.createElement('img'); pv.id = 'thumb-pv'; pv.alt = ''; document.body.appendChild(pv); let down = null, open = false;
  const isZ = t => t && t.tagName === 'IMG' && t.src && t.id !== 'thumb-pv' && (t.classList.contains('thumb') || t.hasAttribute('data-zoom') || (t.closest('#main, .dialog, #modal') && t.clientWidth > 0 && t.clientWidth <= 160));
  const src = t => t.dataset.full || t.currentSrc || t.src;
  const show = (t, x, y, center) => { pv.src = src(t); pv.style.display = 'block'; open = true; const w = center ? Math.min(420, innerWidth*0.86) : Math.min(320, innerWidth*0.7), h = Math.min(w, innerHeight*0.7);
    pv.style.width = w + 'px'; let L, T;
    if(center){ L = (innerWidth - w)/2; T = Math.max(8, (innerHeight - h)/2); }
    else { L = x + 16; T = y - h/2; if(L + w > innerWidth - 8) L = x - w - 16; if(L < 8) L = Math.max(8, (innerWidth - w)/2); T = Math.max(8, Math.min(T, innerHeight - h - 8)); }
    pv.style.left = L + 'px'; pv.style.top = T + 'px'; };
  const hide = () => { pv.style.display = 'none'; open = false; };
  document.addEventListener('pointerover', e => { if(e.pointerType === 'mouse' && isZ(e.target)) show(e.target, e.clientX, e.clientY); });
  document.addEventListener('pointermove', e => { if(e.pointerType === 'mouse' && open && isZ(e.target)) show(e.target, e.clientX, e.clientY); });
  document.addEventListener('pointerout', e => { if(e.pointerType === 'mouse' && isZ(e.target)) hide(); });
  document.addEventListener('pointerdown', e => { if(e.pointerType === 'mouse') return; if(open){ hide(); down = null; e.preventDefault && 0; return; } down = isZ(e.target) && !e.target.closest('a,button,label') ? { t:e.target, x:e.clientX, y:e.clientY, at:Date.now() } : null; }, true);
  document.addEventListener('pointerup', e => { if(e.pointerType === 'mouse' || !down) return; const d = down; down = null;
    if(e.target === d.t && Math.abs(e.clientX-d.x) < 10 && Math.abs(e.clientY-d.y) < 10 && Date.now()-d.at < 600) show(d.t, 0, 0, true); }, true);
  document.addEventListener('scroll', () => { if(open) hide(); }, true);
  document.addEventListener('contextmenu', e => { if(isZ(e.target)) e.preventDefault(); });
})();

/* ---------- боковое меню: три полоски, свайп от левого края, на компьютере — наведение к левому краю ---------- */
(() => {
  const body = document.body, open = v => body.classList.toggle('nav-open', v), isOpen = () => body.classList.contains('nav-open');
  const edge = document.createElement('div'); edge.className = 'nav-edge'; body.appendChild(edge);
  const bg = document.createElement('div'); bg.className = 'nav-bg'; body.appendChild(bg);
  const fb = document.createElement('button'); fb.className = 'burger burger-fix'; fb.id = 'nav-burger-fix'; fb.setAttribute('aria-label','Меню'); fb.title = 'Меню'; fb.innerHTML = '<i></i><i></i><i></i>'; body.appendChild(fb);
  let pinned = false;
  document.addEventListener('click', e => {
    if(e.target.closest('#nav-burger, #nav-burger-fix')){ pinned = !isOpen(); open(pinned); return; }
    if(e.target.closest('.nav-bg')){ pinned = false; open(false); return; }
  });
  // закрываем сразу при выборе раздела (ловим клик до перерисовки меню)
  document.addEventListener('click', e => { if(e.target.closest && e.target.closest('#mainnav [data-group]')){ pinned = false; open(false); } }, true);
  addEventListener('keydown', e => { if(e.key === 'Escape' && isOpen()){ pinned = false; open(false); } });
  // мышка: подвести к левому краю — меню выезжает, увести — прячется (если не открыто кнопкой)
  const hover = matchMedia('(hover: hover) and (pointer: fine)');
  edge.addEventListener('mouseenter', () => { if(hover.matches) open(true); });
  document.addEventListener('mouseover', e => { if(!hover.matches || pinned || !isOpen()) return;
    if(!e.target.closest('#mainnav, .nav-edge, #nav-burger, #nav-burger-fix')) open(false); });
  // палец: свайп вправо от левого края — открыть, свайп влево — закрыть
  let sx = null, sy = 0, from = false;
  addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; from = !isOpen() && sx < 28; }, { passive: true });
  addEventListener('touchend', e => { if(sx === null) return; const t = e.changedTouches[0], dx = t.clientX - sx, dy = Math.abs(t.clientY - sy); sx = null;
    if(dy > 60 || Math.abs(dx) < 50) return;
    if(dx > 0 && from){ pinned = true; open(true); } else if(dx < 0 && isOpen()){ pinned = false; open(false); } }, { passive: true });
})();
