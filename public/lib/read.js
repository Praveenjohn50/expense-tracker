// Reads a bank's file on the device: finds the table, works out the columns, and leaves a clean list.
import { readXlsx } from './xlsx.js';
import { streams, unlock, readXls } from './ole.js';
import { clean, stem, daysBetween, learner, hint, isRef } from './calc.js';
export const uid = () => crypto.randomUUID();
const M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec', 'maj', 'okt'], p2 = n => String(n).padStart(2, '0');
export function toDate(v, monthFirst) {
  if (typeof v === 'number') return v > 30000 && v < 80000 ? new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10) : v > 19900101 && v < 21000101 ? toDate(String(v)) : null;
  const s = String(v ?? '').replace(/^="?|"$/g, '').trim(); let m, d;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)) || (m = s.match(/^(\d{4})(\d\d)(\d\d)$/))) d = [m[1], +m[2], +m[3]];
  else if ((m = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})\b/))) d = monthFirst ? [m[3], +m[1], +m[2]] : [m[3], +m[2], +m[1]];
  else if ((m = s.match(/^(\d{1,2})[-/. ]?([a-z]{3})[a-z]*[-/., ]*(\d{4}|\d{2})\b/i))) { const i = M.indexOf(m[2].toLowerCase()); d = [m[3], i === 12 ? 5 : i === 13 ? 10 : i + 1, +m[1]]; }
  if (!d) return null; const iso = `${d[0].length === 2 ? '20' + d[0] : d[0]}-${p2(d[1])}-${p2(d[2])}`, t = new Date(iso + 'T00:00:00Z');
  return isNaN(t) || t.toISOString().slice(0, 10) !== iso ? null : iso;
}
export function toCents(v) {
  if (typeof v === 'number') return Math.round(v * 100);
  let s = String(v ?? '').replace(/^="?|"$/g, '').replace(/[\s\u00a0\u202f']/g, '').replace(/[\u2212\u2013]/g, '-').replace(/^([-+]?)(inr|rs\.?|sek|₹|€|£|\$)/i, '$1').replace(/(kr|sek|inr|eur|:-)$/i, ''), neg = false; if (!s || /^-+$/.test(s)) return null;
  if (/\(?dr\.?\)?$/i.test(s)) { neg = true; s = s.replace(/\(?dr\.?\)?$/i, ''); } s = s.replace(/\(?cr\.?\)?$/i, ''); if (/^\(.*\)$/.test(s) || /\d-$/.test(s)) { neg = true; s = s.replace(/[()]|-$/g, ''); }
  // The last separator is the decimal one when 1 or 2 digits follow it.
  const m = s.match(/[.,](\d{1,2})$/); s = m ? s.slice(0, m.index).replace(/[.,]/g, '') + '.' + m[1] : s.replace(/[.,]/g, '');
  return /^[-+]?\d+(\.\d+)?$/.test(s) ? Math.round(Number(s) * 100) * (neg ? -1 : 1) : null;
}
function csv(text) {
  const lines = text.split('\n').slice(0, 60), cells = c => Math.max(...lines.map(l => l.split(c).length)), sep = ['\t', ';', '|', ','].find(c => cells(c) > 3) || [';', ',', '\t'].find(c => cells(c) > 2) || ','; const out = []; let row = [], c = '', q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"') q = true; else if (ch === sep) { row.push(c.trim()); c = ''; } else if (ch === '\n') { row.push(c.trim()); out.push(row); row = []; c = ''; } else if (ch !== '\r') c += ch; }
  if (c || row.length) { row.push(c.trim()); out.push(row); } return out;
}
export async function readFile(file, password) {
  const buf = await file.arrayBuffer(), u = new Uint8Array(buf);
  try { if (u[0] === 0x50 && u[1] === 0x4b) return await readXlsx(buf); if (u[0] === 0xd0 && u[1] === 0xcf) return streams(buf).has('EncryptedPackage') ? await readXlsx(await unlock(buf, password)) : readXls(buf); }
  catch (e) { if (e.needPassword) throw e; throw new Error(`${file.name} could not be read as an Excel file.`); }
  if (u[0] === 0x25 && u[1] === 0x50) throw new Error(`${file.name} is a PDF. Download the statement as Excel or CSV instead.`);
  let t = new TextDecoder().decode(buf); if (t.includes('\ufffd')) t = new TextDecoder('windows-1252').decode(buf);
  if (/<table/i.test(t)) return [{ name: '', rows: [...new DOMParser().parseFromString(t, 'text/html').querySelectorAll('tr')].map(r => [...r.children].map(c => c.textContent.trim())) }];
  return [{ name: '', rows: csv(t.replace(/^\ufeff/, '')) }];
}
export const FIELDS = [['date', 'Date'], ['booked', 'Booking date'], ['text', 'Text'], ['amount', 'Amount'], ['out', 'Money out'], ['in', 'Money in'], ['type', 'Dr or Cr'], ['balance', 'Balance']];
const HEAD = { booked: /^(ledger date|reskontradatum|bokf[öo]rings(da(g|tum))|bokf[öo]rt|bokf[öo]ringsdatum|booking date|value date|value dt|post(ing|ed)? date|valutadatum)/, date: /^(transaction date|transaktionsda(g|tum)|txn date|tran\.? date|trans\.? date|date|datum|k[öo]pdatum|completed date|started date)/, type: /^(dr ?\/? ?cr|cr ?\/? ?dr|debit ?\/ ?credit|type$)/, out: /^(debit|withdrawal|withdrawals|paid out|money out|uttag|dr\b)/, in: /^(credit|deposit|deposits|paid in|money in|ins[äa]ttning|cr\b)/, balance: /^(closing |running |available |booked )?(balance|saldo)|^bokf[öo]rt saldo/, amount: /^(amount|belopp|transaction amount|sum\b|summa)/, text: /^(text|description|beskrivning|narration|remarks|particulars|transaction (details|remarks|description)|details|r[öo]relse|specifikation|meddelande|referens|merchant|payee|name)/ };
const BANKS = ['State Bank of India', 'SBI', 'ICICI', 'HDFC', 'Axis', 'Kotak', 'Canara', 'Federal Bank', 'South Indian Bank', 'Indian Overseas Bank', 'Indian Bank', 'Bank of Baroda', 'Bank of India', 'Punjab National Bank', 'PNB', 'Union Bank', 'IDBI', 'IDFC', 'IndusInd', 'Yes Bank', 'Karur Vysya', 'Tamilnad Mercantile', 'City Union Bank', 'Bandhan', 'AU Small Finance'];
const low = v => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
function guess(row) { const cols = {}; Array.from(row, low).forEach((c, i) => { if (!c) return; for (const k in HEAD) if (cols[k] == null && HEAD[k].test(c)) { cols[k] = i; break; } }); if (cols.date == null && cols.booked != null) { cols.date = cols.booked; delete cols.booked; } return cols; }
export const usable = c => c.date != null && c.text != null && (c.amount != null || c.out != null || c.in != null);
// Returns the sheet with the best-looking heading row. Columns can then be corrected by hand.
export function find(file, sheets) {
  let best = null; for (const sh of sheets) sh.rows.slice(0, 60).forEach((r, at) => { const cols = guess(r), n = Object.keys(cols).length + (usable(cols) ? 10 : 0); if (!best || n > best.n) best = { n, at, cols, rows: sh.rows, sheet: sh.name }; });
  if (!best || !best.rows.length) throw new Error(`${file.name} has no table in it.`);
  const above = best.rows.slice(0, best.at).flat().filter(x => x != null && x !== '').map(String).join(' | '), all = `${file.name} | ${best.sheet} | ${above}`, head = Array.from(best.rows[best.at], x => String(x ?? '').trim());
  const digits = (above.match(/(?:account|konto|a\/c)[^0-9x*|]{0,20}([\dx* -]*\d{4})\b/i)?.[1] || above.match(/\b\d{9,18}\b/)?.[0] || '').replace(/\D/g, '').slice(-4) || null;
  const joined = head.join(' ').toLowerCase(), named = all.toLowerCase(), bank = BANKS.find(b => new RegExp(`(^|[^a-z])${b.toLowerCase()}`).test(named)) || null;
  // Only banks in India for now. A sign of India always wins, so a transfer to or an address in another country never blocks a file.
  const india = bank || /\binr\b|₹|\bifsc\b|\bmicr\b|rupee/i.test(all + ' ' + joined), foreign = !india && (/\b(handelsbanken|swedbank|seb|nordea|danske bank|ica banken|länsförsäkringar|revolut|transferwise)\b/i.test(all) || /\b(sek|belopp|saldo|bokf[öo]\p{L}*|reskontradatum|transaktionsda\p{L}*|kontonummer)\b/iu.test(all + ' ' + joined) || /\b(currency|ccy|valuta)\b\W{0,4}(sek|eur|usd|gbp|nok|dkk|aed|sgd|cad|aud|chf)\b/i.test(all) || /\((sek|eur|usd|gbp|nok|dkk|aed|sgd|€|\$|£)\)/i.test(joined));
  return { name: file.name, rows: best.rows, at: best.at, head, cols: best.cols, digits: digits?.length === 4 ? digits : null, bank, foreign: !!foreign, flip: false, monthFirst: false };
}
// Turns the table into payments, once every column is known.
export function extract(f) {
  const { cols } = f, out = []; let bad = 0, prel = 0;
  for (const r of f.rows.slice(f.at + 1)) {
    const booked = cols.booked == null ? null : toDate(r[cols.booked], f.monthFirst), date = toDate(r[cols.date], f.monthFirst) || booked, text = String(r[cols.text] ?? '').replace(/\s+/g, ' ').trim(); let amount = null;
    if (cols.out != null || cols.in != null) { const o = Math.abs(toCents(r[cols.out]) || 0), i = Math.abs(toCents(r[cols.in]) || 0); amount = o || i ? i - o : null; } else { amount = toCents(r[cols.amount]); if (amount != null && cols.type != null) { const t = low(r[cols.type]); if (/^(dr|debit)/.test(t)) amount = -Math.abs(amount); else if (/^(cr|credit)/.test(t)) amount = Math.abs(amount); } }
    if (!date) { if (amount) bad++; continue; } if (amount == null) { bad += text ? 1 : 0; continue; } if (!amount) continue;
    // Payments the bank has not settled yet come back later under their final text, so they wait until then.
    if (/^prel\b/i.test(text)) { prel++; continue; }
    out.push({ date, booked, text: text || 'No text', amount: f.flip ? -amount : amount, balance: cols.balance == null ? null : toCents(r[cols.balance]) });
  }
  return { rows: out, bad, prel };
}
export const srcOf = r => [r.date, r.amount, r.balance ?? '', stem(r.text)].join('|');
// New rows only, with a category from earlier choices, the shop's name, or a question.
export function plan(files, data, essentialOf) {
  const have = new Map(), key = (a, s) => a + '|' + s, count = (k, n = 1) => have.set(k, (have.get(k) || 0) + n); let dup = 0; const rows = [], learn = learner(data.tx, data.rules);
  for (const r of [...data.tx, ...data.gone]) if (r.src) count(key(r.account, r.src));
  for (const f of files) for (const s of f.out.rows) { const src = srcOf(s), k = key(f.account.id, src); if (have.get(k)) { count(k, -1); dup++; continue; } rows.push({ id: uid(), account: f.account.id, ...s, category: null, essential: 0, recurring: 0, who: f.account.who || null, note: null, src }); }
  // The same amount leaving one of the family's accounts and reaching another within three days is not spending.
  const cur = Object.fromEntries([...data.accounts, ...files.map(f => f.account)].map(a => [a.id, a.currency])), pool = [...rows, ...data.tx.filter(r => !r.category)].filter(r => r.amount > 0), moved = [];
  for (const r of rows.filter(r => r.amount < 0)) { const gap = c => Math.abs(daysBetween(c.date, r.date)), c = pool.filter(c => c.account !== r.account && cur[c.account] === cur[r.account] && c.amount === -r.amount && gap(c) <= 3).sort((a, b) => gap(a) - gap(b))[0]; if (!c) continue; pool.splice(pool.indexOf(c), 1); r.category = 'Own'; if (rows.includes(c)) c.category = 'Own'; else moved.push({ ...c, category: 'Own' }); }
  for (const r of rows) {
    if (r.category) continue; const g = learn(r.text, r.amount), h = g ? null : hint(r.text, r.amount);
    if (g) { Object.assign(r, { category: g.category, essential: g.essential, recurring: g.recurring }); if (!g.sure) r.ask = 'Not always this category. Check it.'; }
    else if (h) { r.category = h; r.essential = essentialOf(h); r.ask = 'A guess from the name.'; r.guess = true; }
    else r.ask = isRef(r.text) ? 'Only a reference number.' : r.amount > 0 ? 'Where did this money come from?' : 'New name.';
  }
  return { rows, moved, dup };
}
