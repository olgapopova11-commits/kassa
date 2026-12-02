/* Финансы — разбор банковских выписок (PDF, Excel, CSV). Работает и в браузере, и в node (для проверки). */
(function (root) {
  'use strict';
  const DATE_RE = /^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})(?:[ ,T]+\d{1,2}:\d{2}(?::\d{2})?)?$/;
  const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})/;
  const AMT_RE = /^[+\-−–]?\s*\d{1,3}(?:[   ]\d{3})*(?:[.,]\d{1,2})?\s*(?:₸|KZT|тг|\$|USD|€|EUR|₽|RUB)?$|^[+\-−–]?\s*\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?\s*(?:₸|KZT|\$|USD|€|EUR|₽)?$|^[+\-−–]?\s*\d+(?:[.,]\d{1,2})?\s*(?:₸|KZT|\$|USD|€|EUR|₽)?$/;
  const CUR_RE = /^(KZT|USD|EUR|RUB|₸|\$|€|₽)$/;

  function parseDate(s, usFirst) {
    if (s instanceof Date) return iso(s);
    if (typeof s === 'number' && s > 20000 && s < 80000) { const d = new Date(Math.round((s - 25569) * 864e5)); return iso(d); }
    s = String(s ?? '').trim();
    let m = s.match(ISO_RE); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(DATE_RE); if (!m) return null;
    let a = +m[1], b = +m[2], y = +m[3]; if (y < 100) y += 2000;
    let day = a, mon = b;
    if (s.includes('/') && (usFirst || b > 12)) { day = b; mon = a; }
    if (mon < 1 || mon > 12 || day < 1 || day > 31) return null;
    return `${y}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  function iso(d) { return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; }

  function parseAmount(s) {
    if (typeof s === 'number') return s;
    s = String(s ?? '').trim(); if (!s) return null;
    let sign = 1;
    s = s.replace(/[₸$€₽]|KZT|USD|EUR|RUB|тг/g, '').trim();
    if (/^[\-−–]/.test(s)) { sign = -1; s = s.slice(1); } else if (/^\+/.test(s)) s = s.slice(1);
    s = s.replace(/[\s  ]/g, '');
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
    const v = parseFloat(s); return isFinite(v) ? sign * v : null;
  }
  const hasSign = (s) => /^[+\-−–]/.test(String(s).trim());
  const isAmt = (s) => AMT_RE.test(String(s).trim()) && /\d/.test(s) && !/^\d{6,}$/.test(String(s).replace(/\s/g, '')) ;
  const isJunk = (s) => /^\d{1,2}:\d{2}(:\d{2})?$/.test(s) || /^KZ[0-9A-Z]{18}$/.test(s) || /^\d{5,12}$/.test(s) || /^[A-Z]{4}KZ[A-Z0-9]{2}$/.test(s) || /^\d{3}$/.test(s) || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s) || CUR_RE.test(s);

  function detectAccount(text) {
    const t = text.replace(/\s+/g, ' ');
    let m;
    const info = {};
    if (/Kaspi Gold/i.test(t) && (m = t.match(/Номер карты:\s*(\*\d{4})/))) info.ident = m[1];
    if ((m = t.match(/Лицевой счет:\s*(KZ[0-9A-Z]{18})/))) info.ident = m[1];
    if (!info.ident && (m = t.match(/(KZ[0-9A-Z]{18})/))) info.ident = m[1];
    if ((m = t.match(/Наименование клиента:\s*([^|]+?)\s{0,2}(ИИН|$)/))) info.owner = m[1].trim();
    if (/Фридом|bankffin|Freedom Bank/i.test(t)) info.bank = 'Freedom';
    else if (/По Депозиту/i.test(t)) { info.bank = 'Kaspi депозит'; if ((m = t.match(/(D\d{7,}-\d{3})/))) info.ident = m[1]; }
    else if (/по Kaspi Gold|Номер карты/i.test(t)) info.bank = 'Kaspi Gold';
    else if (/Лицевой сч[её]т/i.test(t) || /^KZ\d\d722S/.test(info.ident || '')) { info.bank = 'Kaspi Pay'; if ((m = t.match(/Валюта сч[её]та:?\s*(USD|EUR|RUB|KZT)/))) info.currency = m[1]; }
    else if (/Halyk|Народный|HSBKKZKX|Customer/i.test(t)) info.bank = 'Halyk';
    // остаток на конец выписки
    const num = (x) => parseAmount(x);
    if ((m = t.match(/Доступно на (\d{2}\.\d{2}\.\d{2}):\s*\|?\s*([+\-]?\s*[\d\s]+,\d{2})\s*₸/))) { info.closing = num(m[2]); info.closingDate = parseDate(m[1]); }
    else if ((m = t.match(/На Депозите (\d{2}\.\d{2}\.\d{2}):\s*\|?\s*([\d\s]+,\d{2})\s*₸/))) { info.closing = num(m[2]); info.closingDate = parseDate(m[1]); }
    else if ((m = t.match(/Исходящий остаток\s*\|?\s*([\d\s]+,\d{2})\s*(KZT|USD)/))) { info.closing = num(m[1]); const d = t.match(/Дата последнего движения:\s*\|?\s*(\d{2}\.\d{2}\.\d{4})/); info.closingDate = d ? parseDate(d[1]) : null; }
    else if (info.bank === 'Freedom' && (m = t.match(/(KZ[0-9A-Z]{12,18}KZT)\s*\|?\s*KZT\s*\|?\s*([\d,]+\.\d{2})\s*₸/))) { info.ident = m[1]; info.closing = parseFloat(m[2].replace(/,/g, '')); const d = t.match(/Дата:\s*\|?\s*(\d{2}\.\d{2}\.\d{4})/); info.closingDate = d ? parseDate(d[1]) : null; }
    else if ((m = t.match(/Closing balance:\s*([\d\s]+,\d{2})\s*KZT/))) { info.closing = num(m[1]); const d = t.match(/Date of statement:\s*(\d{2}\.\d{2}\.\d{4})/); info.closingDate = d ? parseDate(d[1]) : null; }
    else { const all = [...t.matchAll(/Остаток\s*\|?\s*на\s*\|?\s*(\d{2}\.\d{2}\.\d{4})\s*\|?\s*([+\-]?[\d\s,]+\.\d{2}|[+\-]?[\d\s]+,\d{2})/g)]; if (all.length) { const z = all.sort((a, b) => parseDate(b[1]).localeCompare(parseDate(a[1])))[0]; info.closing = num(z[2]); info.closingDate = parseDate(z[1]); } }
    return info;
  }

  /* lines: [{page, y, cells:[{s,x,r}]}] — строки страницы PDF сверху вниз */
  function parseLines(lines) {
    // заголовок с колонками Дебет / Кредит
    let debitX = null, creditX = null;
    for (const l of lines) {
      const d = l.cells.find((c) => /^(Дебет|Debit)/i.test(c.s)), k = l.cells.find((c) => /^(Кредит|Credit)/i.test(c.s));
      if (d && k) { debitX = (d.x + d.r) / 2; creditX = (k.x + k.r) / 2; break; }
    }
    const tx = [];
    lines.forEach((l, i) => {
      const cells = l.cells;
      const di = cells.slice(0, 3).findIndex((c) => DATE_RE.test(c.s) || ISO_RE.test(c.s));
      if (di < 0) return;
      const date = parseDate(cells[di].s); if (!date) return;
      let ai = -1;
      for (let j = di + 1; j < cells.length; j++) { const s = cells[j].s; if (DATE_RE.test(s)) continue; if (isAmt(s) && !/^\d{3}$/.test(s)) { ai = j; break; } }
      if (ai < 0) return;
      const a = cells[ai];
      let amount = parseAmount(a.s); if (amount === null) return;
      if (!hasSign(a.s) && debitX !== null) { const c = (a.x + a.r) / 2; amount = Math.abs(amount) * (Math.abs(c - creditX) < Math.abs(c - debitX) ? 1 : -1); }
      const desc = cells.filter((c, j) => j > di && j !== ai && !DATE_RE.test(c.s) && !isAmt(c.s) && !isJunk(c.s)).map((c) => c.s);
      tx.push({ date, amount, desc: [...new Set(desc)].join(' '), page: l.page, y: l.y, line: i });
    });
    // хвосты описаний на соседних строках
    const txLines = new Set(tx.map((t) => t.line));
    lines.forEach((l, i) => {
      if (txLines.has(i)) return;
      const txt = l.cells.map((c) => c.s).filter((s) => !isJunk(s) && !isAmt(s) && !DATE_RE.test(s));
      if (!txt.length || l.cells.some((c) => isAmt(c.s) && /[.,]\d\d/.test(c.s))) return;
      if (txt.filter((s) => /^(Дата|Сумма|Операция|Детали|Date|Amount)/i.test(s)).length >= 2) return;
      let best = null, bd = 1e9;
      for (const t of tx) { if (t.page !== l.page) continue; const d = Math.abs(t.y - l.y); if (d < bd) { bd = d; best = t; } }
      if (best && bd <= 14) best.desc = (best.desc + ' ' + txt.join(' ')).trim();
    });
    return tx.map(({ date, amount, desc }) => ({ date, amount: Math.round(amount * 100) / 100, desc: desc.replace(/\s+/g, ' ').trim() }));
  }

  /* rows: массив массивов значений (Excel / CSV) */
  function parseRows(rows) {
    const norm = (v) => String(v ?? '').trim().toLowerCase();
    let hi = -1, H = null;
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const r = rows[i].map(norm);
      if (r.some((c) => /^дата|^date/.test(c)) && r.some((c) => /сумма|amount|дебет|кредит|debit|credit|paid out/.test(c))) { hi = i; H = r; break; }
    }
    // финка: Дата | Сумма | Категория | Описание
    if (H && H.some((c) => /^категория/.test(c))) {
      const ci = H.findIndex((c) => /^дата/.test(c)), si = H.findIndex((c) => /^сумма/.test(c)), ki = H.findIndex((c) => /^категория/.test(c)), oi = H.findIndex((c) => /^опис/.test(c));
      const out = [];
      for (const r of rows.slice(hi + 1)) { const date = parseDate(r[ci]); const amount = parseAmount(r[si]); if (!date || !amount) continue; out.push({ date, amount, desc: oi >= 0 ? String(r[oi] ?? '').trim() : '', category: norm(r[ki]) }); }
      return { kind: 'journal', tx: out };
    }
    const col = (re) => H ? H.findIndex((c) => re.test(c)) : -1;
    const dI = H ? col(/^дата|^date/) : -1;
    const debI = col(/^дебет|^debit|^расход/), creI = col(/^кредит|^credit|^приход/);
    let amI = col(/^сумма|^amount|^paid out/); if (amI < 0) amI = col(/сумма|amount/);
    const us = H && H.some((c) => /^date$/.test(c));
    const out = [];
    for (const r of rows.slice(hi + 1)) {
      let date = dI >= 0 ? parseDate(r[dI], us) : null;
      if (!date) { for (let j = 0; j < Math.min(r.length, 3); j++) { date = parseDate(r[j], us); if (date) break; } }
      if (!date) continue;
      let amount = null;
      if (debI >= 0 && creI >= 0) amount = (parseAmount(r[creI]) || 0) - (parseAmount(r[debI]) || 0);
      else if (amI >= 0) amount = parseAmount(r[amI]);
      else { for (const v of r) { if (typeof v === 'number' || isAmt(String(v ?? ''))) { const a = parseAmount(v); if (a !== null && !(typeof v === 'number' && v > 20000 && v < 80000 && parseDate(v))) { amount = a; break; } } } }
      if (!amount) continue;
      const skip = new Set([dI, debI, creI, amI]);
      const desc = r.map((v, j) => skip.has(j) ? '' : String(v ?? '').split('\n')[0].trim()).filter((s) => s && !isJunk(s) && !isAmt(s) && !parseDate(s)).join(' ');
      out.push({ date, amount: Math.round(amount * 100) / 100, desc });
    }
    return { kind: 'bank', tx: out };
  }

  /* защита от дублей: одинаковые операции в одном файле различаются порядковым номером */
  function normDesc(s) { return String(s || '').toLowerCase().replace(/[^a-zа-яёәіңғүұқөһ0-9]+/gi, ' ').trim().slice(0, 60); }
  function keys(tx, account) {
    const seen = new Map();
    return tx.map((t) => { const k = [account, t.date, t.amount.toFixed(2), normDesc(t.desc)].join('|'); const n = (seen.get(k) || 0) + 1; seen.set(k, n); return k + '|' + n; });
  }

  root.FinParse = { parseLines, parseRows, parseDate, parseAmount, detectAccount, keys, normDesc };
})(typeof window !== 'undefined' ? window : globalThis);
