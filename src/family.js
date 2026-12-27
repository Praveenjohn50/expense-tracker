// Everything one family has saved. Each family is its own object with its own SQLite
// database, so no query can ever reach another customer's rows.
import { DurableObject } from 'cloudflare:workers';
import { Bad, need, str, isId, isDate, int } from './util.js';

// This version is for accounts in India only: every account, budget and setting is in rupees.
const CUR = /^INR$/, ONLY = 'Only accounts in India, in rupees, can be added for now.', flag = v => v ? 1 : 0, id = r => { need(r && isId(r.id), 'A row has no id.'); return r.id; };
const T = {
  tx: { cols: ['id', 'account', 'date', 'booked', 'text', 'amount', 'balance', 'category', 'essential', 'recurring', 'who', 'note', 'src', 'import_id'], row: r => { need(isId(r.account) && isDate(r.date) && (r.booked == null || isDate(r.booked)), 'A row has a date or account that cannot be read.'); return { id: id(r), account: r.account, date: r.date, booked: r.booked ?? null, text: str(r.text, 200) || 'No text', amount: int(r.amount), balance: r.balance == null ? null : int(r.balance), category: str(r.category, 40), essential: flag(r.essential), recurring: flag(r.recurring), who: isId(r.who) ? r.who : null, note: str(r.note, 300), src: str(r.src, 260), import_id: isId(r.import_id) ? r.import_id : null }; } },
  accounts: { cols: ['id', 'name', 'currency', 'who', 'digits', 'layout'], row: r => { need(CUR.test(r.currency), ONLY); need(r.digits == null || /^\d{4}$/.test(r.digits), 'Only the last four digits are kept.'); return { id: id(r), name: str(r.name, 60) || 'Account', currency: r.currency, who: isId(r.who) ? r.who : null, digits: r.digits ?? null, layout: str(r.layout, 1000) }; } },
  people: { cols: ['id', 'name', 'seq'], row: r => ({ id: id(r), name: str(r.name, 40) || 'Person', seq: int(r.seq || 0) }) },
  cats: { cols: ['id', 'name', 'grp'], row: r => { need(['spend', 'save'].includes(r.grp), 'Unknown kind of category.'); return { id: id(r), name: str(r.name, 40) || 'Category', grp: r.grp }; } },
  budgets: { cols: ['id', 'category', 'currency', 'amount'], row: r => { need(CUR.test(r.currency), ONLY); need(int(r.amount) >= 0, 'The budget is not a number.'); return { id: id(r), category: str(r.category, 40), currency: r.currency, amount: r.amount }; } },
  rules: { cols: ['id', 'category', 'essential', 'recurring'], row: r => { need(str(r.id, 80), 'The rule needs a shop.'); return { id: str(r.id, 80), category: str(r.category, 40), essential: flag(r.essential), recurring: flag(r.recurring) }; } }
};
const LIMIT = 60000;
const SCHEMA = `
CREATE TABLE IF NOT EXISTS tx (id TEXT PRIMARY KEY, account TEXT NOT NULL, date TEXT NOT NULL, booked TEXT, text TEXT NOT NULL, amount INTEGER NOT NULL, balance INTEGER, category TEXT, essential INTEGER NOT NULL, recurring INTEGER NOT NULL, who TEXT, note TEXT, src TEXT, import_id TEXT, by_name TEXT, at INTEGER, deleted_at INTEGER);
CREATE INDEX IF NOT EXISTS tx_import ON tx (import_id);
CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, currency TEXT NOT NULL, who TEXT, digits TEXT, layout TEXT, by_name TEXT, at INTEGER, deleted_at INTEGER);
CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, name TEXT NOT NULL, seq INTEGER NOT NULL, by_name TEXT, at INTEGER, deleted_at INTEGER);
CREATE TABLE IF NOT EXISTS cats (id TEXT PRIMARY KEY, name TEXT NOT NULL, grp TEXT NOT NULL, by_name TEXT, at INTEGER, deleted_at INTEGER);
CREATE TABLE IF NOT EXISTS budgets (id TEXT PRIMARY KEY, category TEXT NOT NULL, currency TEXT NOT NULL, amount INTEGER NOT NULL, by_name TEXT, at INTEGER, deleted_at INTEGER);
CREATE TABLE IF NOT EXISTS rules (id TEXT PRIMARY KEY, category TEXT, essential INTEGER, recurring INTEGER, by_name TEXT, at INTEGER, deleted_at INTEGER);
CREATE TABLE IF NOT EXISTS imports (id TEXT PRIMARY KEY, at INTEGER NOT NULL, by_name TEXT, label TEXT, added INTEGER, skipped INTEGER, undone_at INTEGER);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);`;

export class Family extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.sql = ctx.storage.sql; ctx.blockConcurrencyWhile(async () => { this.sql.exec(SCHEMA); }); }
  // Errors do not keep their type on the way back to the Worker, so they travel as data.
  async call(op, arg, by) {
    try { need(Object.hasOwn(OPS, op), 'Not found.', 404); return { ok: this.ctx.storage.transactionSync(() => OPS[op](this, arg || {}, by)) ?? true }; }
    catch (e) { if (e instanceof Bad) return { error: e.message, status: e.status }; console.error(e.stack || e); return { error: 'The server could not finish that. Nothing was saved.', status: 500 }; }
  }
  // Removes the family's whole database.
  async wipe() { await this.ctx.storage.deleteAll(); this.sql.exec(SCHEMA); }
  all(q, ...b) { return this.sql.exec(q, ...b).toArray(); }
  put(t, rows, by) {
    const { cols, row } = T[t], safe = rows.map(row);
    if (safe.length) this.sql.exec(`INSERT INTO ${t} (${cols.join(', ')}, by_name, at) SELECT ${cols.map(c => `json_extract(value, '$.${c}')`).join(', ')}, ?, ? FROM json_each(?) WHERE true
      ON CONFLICT(id) DO UPDATE SET ${cols.slice(1).map(c => `${c} = excluded.${c}`).join(', ')}, by_name = excluded.by_name, at = excluded.at, deleted_at = NULL`, by, Date.now(), JSON.stringify(safe));
  }
}
const list = (v, max) => { need(Array.isArray(v) && v.length <= max, 'Too many rows in one go.'); return v; }, table = t => { need(Object.hasOwn(T, t), 'Unknown list.'); return t; };
const setting = (f, k, v) => f.sql.exec('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, JSON.stringify(v));
const SET = { startDay: v => Number.isInteger(v) && v >= 1 && v <= 28, country: v => v === 'IN', currency: v => CUR.test(v), goal: v => Number.isSafeInteger(v) && v >= 0 };
const OPS = {
  start(f, a, by) { for (const [k, v] of Object.entries(a.settings || {})) if (SET[k]?.(v)) setting(f, k, v); f.put('people', list(a.people || [], 8), by); },
  data(f) {
    const out = {}; for (const t in T) out[t] = f.all(`SELECT ${T[t].cols.join(', ')} FROM ${t} WHERE deleted_at IS NULL`);
    out.gone = f.all('SELECT account, src FROM tx t LEFT JOIN imports i ON i.id = t.import_id WHERE t.deleted_at IS NOT NULL AND t.src IS NOT NULL AND i.undone_at IS NULL');
    out.imports = f.all('SELECT * FROM imports ORDER BY at DESC LIMIT 40'); out.settings = Object.fromEntries(f.all('SELECT k, v FROM settings').map(s => [s.k, JSON.parse(s.v)]));
    return out;
  },
  save(f, a, by) { f.put(table(a.t), list(a.rows, 2000), by); },
  delete(f, a, by) {
    const t = table(a.t), ids = list(a.ids, 2000);
    if (t === 'accounts') need(!f.all('SELECT 1 FROM tx WHERE deleted_at IS NULL AND account IN (SELECT value FROM json_each(?)) LIMIT 1', JSON.stringify(ids)).length, 'This account still has rows. Delete them first.');
    f.sql.exec(`UPDATE ${t} SET deleted_at = ?, by_name = ? WHERE id IN (SELECT value FROM json_each(?))`, a.restore ? null : Date.now(), by, JSON.stringify(ids));
  },
  setting(f, a) { need(SET[a.k]?.(a.v), 'That setting could not be saved.'); setting(f, a.k, a.v); },
  import(f, a, by) {
    need(isId(a.id), 'The upload has no id.'); const rows = list(a.rows, 5000).map(r => ({ ...r, import_id: a.id }));
    need(f.all('SELECT COUNT(*) AS n FROM tx')[0].n + rows.length <= LIMIT, 'This would be more rows than one family can keep. Write to us and we will help.');
    f.put('accounts', list(a.accounts || [], 40), by); f.put('tx', rows, by);
    f.sql.exec('INSERT INTO imports (id, at, by_name, label, added, skipped) VALUES (?, ?, ?, ?, ?, ?)', a.id, Date.now(), by, str(a.label, 200), rows.length, int(a.skipped || 0));
  },
  undo(f, a, by) { need(isId(a.id), 'Unknown upload.'); f.sql.exec('UPDATE tx SET deleted_at = ?, by_name = ? WHERE import_id = ? AND deleted_at IS NULL', Date.now(), by, a.id); f.sql.exec('UPDATE imports SET undone_at = ? WHERE id = ?', Date.now(), a.id); }
};
