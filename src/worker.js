// Sign-in, trials and routing. Customers' figures live only in src/family.js.
import { Bad, need, str } from './util.js';
import { sendMail } from './mail.js';
export { Family } from './family.js';
const DAY = 86400000, SESSION_DAYS = 60, COOKIE = '__Host-session', enc = new TextEncoder();
// The date shown on public/terms.html and public/privacy.html. Change all three together.
const TERMS = '2026-12-27';
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''), sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s))), rand = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const json = (d, status = 200, headers = {}) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const isKey = k => typeof k === 'string' && /^[0-9a-f]{64}$/.test(k), email = v => { const e = String(v || '').trim().toLowerCase(); need(/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120, 'Write a full e-mail address.'); return e; };
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789', code = () => [...crypto.getRandomValues(new Uint8Array(16))].map(x => ABC[x % ABC.length]).join('').match(/.{4}/g).join('-'), plain = c => String(c || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const cookieFor = (t, age) => `${COOKIE}=${t}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`, cookie = req => (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
// The seller's page opens only for a listed address that has been confirmed.
const isAdmin = (env, me) => !!me.verified_at && String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean).includes(me.email);

async function session(req, db) {
  const t = cookie(req); if (!t || !/^[0-9a-f]{64}$/.test(t)) return null;
  return db.prepare('SELECT u.id, u.email, u.name, u.owner, u.family_id, u.verified_at, u.check_at, s.hash AS sid, f.trial_ends, f.paid_until FROM sessions s JOIN users u ON u.id = s.user_id JOIN families f ON f.id = u.family_id WHERE s.hash = ? AND s.expires_at > ?').bind(await sha(t), Date.now()).first();
}
async function signIn(db, userId, data = {}) {
  const t = rand(32), now = Date.now();
  await db.batch([...['sessions WHERE expires_at', 'codes WHERE expires_at', 'invites WHERE expires_at', 'attempts WHERE reset_at'].map(t => db.prepare(`DELETE FROM ${t} < ?`).bind(now)), db.prepare('INSERT INTO sessions (hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha(t), userId, now + SESSION_DAYS * DAY)]);
  return json({ ok: true, ...data }, 200, { 'set-cookie': cookieFor(t, SESSION_DAYS * 86400) });
}
// Counts the try before checking it, so parallel guesses cannot slip through.
async function throttle(db, k, max, minutes = 15) {
  const now = Date.now(), r = await db.prepare('INSERT INTO attempts (k, n, reset_at) VALUES (?1, 1, ?2) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN reset_at < ?3 THEN 1 ELSE n + 1 END, reset_at = CASE WHEN reset_at < ?3 THEN ?2 ELSE reset_at END RETURNING n').bind(k, now + minutes * 60000, now).first();
  need(r.n <= max, 'Too many tries. Wait a while, then try again.', 429);
}
// Mails a six-digit code. Once a code has gone out, the login stays closed until it is confirmed.
async function sendCode({ db, env, ip }, u) {
  await throttle(db, 'mail:' + u.email, 5, 60); await throttle(db, 'mailip:' + ip, 20, 60); await throttle(db, 'mail:all', 500, 1440);
  const c = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0'), now = Date.now();
  const r = await sendMail(env, u.email, `${c} is your Tivlin Expense Tracker code`, `Your code is ${c}\n\nType it in the app to confirm your e-mail address. It works for 30 minutes.\n\nIf you did not ask for this, you can ignore this e-mail.\n\nTivlin Expense Tracker\nhttps://expensetracker.tivlin.com`);
  if (r === 'off') return r;
  await db.batch([db.prepare('UPDATE users SET check_at = ? WHERE id = ? AND verified_at IS NULL').bind(now, u.id), r === 'sent' ? db.prepare('INSERT INTO codes (user_id, hash, expires_at, tries) VALUES (?1, ?2, ?3, 0) ON CONFLICT(user_id) DO UPDATE SET hash = ?2, expires_at = ?3, tries = 0').bind(u.id, await sha([u.id, u.email, c].join('|')), now + 30 * 60000) : db.prepare('DELETE FROM codes WHERE user_id = ?').bind(u.id)]);
  return r;
}
// At sign-up, sign-in and opening the app: tries once a day until sending works, and never stands in the way.
async function autoCheck(ctx, u) { if (u.verified_at || u.check_at) return; try { await throttle(ctx.db, 'auto:' + u.id, 1, 1440); await sendCode(ctx, u); } catch (e) { if (!(e instanceof Bad)) console.error(e.stack || e); } }
async function newUser(db, body, familyId, owner) {
  need(body.agree === true, 'Tick the box to agree to the terms and the privacy policy.');
  const e = email(body.email), name = str(String(body.name || '').trim(), 40); need(name, 'Write your name.'); need(isKey(body.key), 'The password could not be read.');
  need(!await db.prepare('SELECT 1 FROM users WHERE email = ?').bind(e).first(), 'There is already a login with that e-mail. Sign in instead.', 409);
  const id = rand(12), salt = rand(16), rec = code();
  return { id, email: e, name, rec, insert: db.prepare('INSERT INTO users (id, email, name, family_id, owner, salt, hash, recovery, created_at, agreed_at, agreed_terms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, e, name, familyId, owner, salt, await sha(salt + body.key), await sha(plain(rec)), Date.now(), Date.now(), TERMS) };
}
const family = (env, id) => env.FAMILY.get(env.FAMILY.idFromName(id));
async function ask(env, me, op, arg) { const r = await family(env, me.family_id).call(op, arg, me.name); if (r.error) throw new Bad(r.error, r.status); return r.ok; }
const ends = me => Math.max(me.trial_ends, me.paid_until || 0), mine = (env, me) => ({ name: me.name, email: me.email, owner: !!me.owner, verified: !!me.verified_at, admin: isAdmin(env, me), paid: !!me.paid_until && me.paid_until > Date.now(), ends: ends(me), active: ends(me) > Date.now() });

const open = {
  'GET /api/me': async ctx => {
    const { db, env, req } = ctx, me = await session(req, db); if (!me) return json({ me: null }); await autoCheck(ctx, me);
    await db.prepare('UPDATE sessions SET expires_at = ? WHERE hash = ? AND expires_at < ?').bind(Date.now() + SESSION_DAYS * DAY, me.sid, Date.now() + SESSION_DAYS * DAY / 2).run();
    return json({ me: mine(env, me) }, 200, { 'set-cookie': cookieFor(cookie(req), SESSION_DAYS * 86400) });
  },
  'POST /api/signup': async ctx => {
    const { db, env, body, ip } = ctx;
    await throttle(db, 'signup:' + ip, 10, 60);
    const fid = rand(16), u = await newUser(db, body, fid, 1), now = Date.now(), people = (Array.isArray(body.people) ? body.people : []).map(n => str(String(n).trim(), 40)).filter(Boolean).slice(0, 8);
    const r = await family(env, fid).call('start', { settings: { country: 'IN', currency: 'INR', startDay: body.startDay }, people: [u.name, ...people].map((name, seq) => ({ id: 'p' + rand(4), name, seq })) }, u.name); if (r.error) throw new Bad(r.error, r.status);
    await db.batch([db.prepare('INSERT INTO families (id, created_at, trial_ends) VALUES (?, ?, ?)').bind(fid, now, now + Number(env.TRIAL_DAYS || 30) * DAY), u.insert]);
    await autoCheck(ctx, u); return signIn(db, u.id, { recovery: u.rec });
  },
  'POST /api/join': async ctx => {
    const { db, body, ip } = ctx;
    await throttle(db, 'join:' + ip, 10);
    const h = await sha(plain(body.code)), inv = await db.prepare('SELECT family_id FROM invites WHERE hash = ? AND expires_at > ?').bind(h, Date.now()).first(); need(inv, 'That invitation code is wrong, used or expired.', 403);
    const u = await newUser(db, body, inv.family_id, 0);
    // The delete makes the code single use even if two people send it at once.
    need(await db.prepare('DELETE FROM invites WHERE hash = ? RETURNING hash').bind(h).first(), 'That invitation code is wrong, used or expired.', 403);
    await u.insert.run(); await autoCheck(ctx, u); return signIn(db, u.id, { recovery: u.rec });
  },
  'POST /api/login': async ctx => {
    const { db, body, ip } = ctx, e = email(body.email); await throttle(db, 'login:' + ip, 20); await throttle(db, 'name:' + e, 40);
    const u = await db.prepare('SELECT id, email, salt, hash, verified_at, check_at FROM users WHERE email = ?').bind(e).first(), given = await sha((u?.salt || 'none') + (isKey(body.key) ? body.key : ''));
    need(u && same(given, u.hash), 'The e-mail or password is wrong.', 401); await autoCheck(ctx, u); return signIn(db, u.id);
  },
  'POST /api/recover': async ({ db, body, ip }) => {
    const e = email(body.email); await throttle(db, 'rec:' + ip, 8, 60); await throttle(db, 'rec:' + e, 8, 60); need(isKey(body.key), 'The password could not be read.');
    const u = await db.prepare('SELECT id, recovery FROM users WHERE email = ?').bind(e).first(); need(u && same(await sha(plain(body.code)), u.recovery), 'The e-mail or recovery code is wrong.', 403);
    const salt = rand(16), rec = code();
    await db.batch([db.prepare('UPDATE users SET salt = ?, hash = ?, recovery = ? WHERE id = ?').bind(salt, await sha(salt + body.key), await sha(plain(rec)), u.id), db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id)]);
    return signIn(db, u.id, { recovery: rec });
  }
};
const checkPw = async (db, me, key) => { await throttle(db, 'pw:' + me.id, 10); const u = await db.prepare('SELECT salt, hash FROM users WHERE id = ?').bind(me.id).first(); need(isKey(key) && same(await sha(u.salt + key), u.hash), 'The current password is wrong.', 403); };
// What a login that still has to confirm its address may do.
const waiting = ['POST /api/confirm', 'POST /api/confirm/send', 'POST /api/email', 'POST /api/logout', 'POST /api/close'];
const sendNow = async (ctx, u) => { const r = await sendCode(ctx, u); need(r !== 'bad', 'That address cannot receive our e-mails. Use another address.'); need(r !== 'off', u.check_at ? 'The code could not be sent just now. Try again in a little while.' : 'We cannot send codes yet. You do not need to do anything now.', 503); return json({ ok: true }); };
const writes = ['save', 'delete', 'setting', 'import', 'undo'];
const closed = {
  'GET /api/data': async ({ db, env, me }) => { const members = (await db.prepare('SELECT name, email, owner FROM users WHERE family_id = ?').bind(me.family_id).all()).results; return json({ me: mine(env, me), members, ...await ask(env, me, 'data') }); },
  'POST /api/logout': async ({ db, me }) => { await db.prepare('DELETE FROM sessions WHERE hash = ?').bind(me.sid).run(); return json({ ok: true }, 200, { 'set-cookie': cookieFor('', 0) }); },
  'POST /api/confirm': async ({ db, me, body }) => {
    if (me.verified_at) return json({ ok: true }); await throttle(db, 'conf:' + me.id, 20, 60);
    // The try is counted before the code is compared: five per code.
    const c = await db.prepare('UPDATE codes SET tries = tries + 1 WHERE user_id = ? AND expires_at > ? AND tries < 5 RETURNING hash').bind(me.id, Date.now()).first();
    need(c, 'That code has run out. Ask for a new one.', 403); need(same(await sha([me.id, me.email, String(body.code || '').replace(/\D/g, '')].join('|')), c.hash), 'That code is not right. Look for the newest e-mail from us.', 403);
    await db.batch([db.prepare('UPDATE users SET verified_at = ? WHERE id = ? AND email = ?').bind(Date.now(), me.id, me.email), db.prepare('DELETE FROM codes WHERE user_id = ?').bind(me.id)]); return json({ ok: true });
  },
  'POST /api/confirm/send': async ctx => { need(!ctx.me.verified_at, 'Your e-mail is already confirmed.'); return sendNow(ctx, ctx.me); },
  // Corrects a mistyped address before it is confirmed. The password key depends on the address, so both change together.
  'POST /api/email': async ctx => {
    const { db, me, body } = ctx, e = email(body.email); need(!me.verified_at, 'Your e-mail is already confirmed.'); need(isKey(body.newKey), 'The password could not be read.'); await checkPw(db, me, body.oldKey);
    need(!await db.prepare('SELECT 1 FROM users WHERE email = ?').bind(e).first(), 'There is already a login with that e-mail.', 409);
    const salt = rand(16); await db.batch([db.prepare('UPDATE users SET email = ?, salt = ?, hash = ? WHERE id = ? AND verified_at IS NULL').bind(e, salt, await sha(salt + body.newKey), me.id), db.prepare('DELETE FROM codes WHERE user_id = ?').bind(me.id)]);
    return sendNow(ctx, { ...me, email: e });
  },
  'POST /api/password': async ({ db, me, body }) => { need(isKey(body.newKey), 'The password could not be read.'); await checkPw(db, me, body.oldKey); const salt = rand(16); await db.batch([db.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').bind(salt, await sha(salt + body.newKey), me.id), db.prepare('DELETE FROM sessions WHERE user_id = ? AND hash <> ?').bind(me.id, me.sid)]); return json({ ok: true }); },
  'POST /api/invite': async ({ db, me }) => {
    need(me.owner, 'Only the person who opened the account can invite others.', 403); need((await db.prepare('SELECT COUNT(*) AS n FROM users WHERE family_id = ?').bind(me.family_id).first()).n < 6, 'A family can have six logins.');
    const c = code(); await db.batch([db.prepare('DELETE FROM invites WHERE family_id = ?').bind(me.family_id), db.prepare('INSERT INTO invites (hash, family_id, expires_at) VALUES (?, ?, ?)').bind(await sha(plain(c)), me.family_id, Date.now() + 7 * DAY)]); return json({ code: c });
  },
  // Deletes everything the family has, at once.
  'POST /api/close': async ({ db, env, me, body }) => {
    need(me.owner, 'Only the person who opened the account can delete it.', 403); await checkPw(db, me, body.key); await family(env, me.family_id).wipe();
    await db.batch([...['sessions', 'codes'].map(t => db.prepare(`DELETE FROM ${t} WHERE user_id IN (SELECT id FROM users WHERE family_id = ?)`).bind(me.family_id)), ...['users WHERE family_id', 'invites WHERE family_id', 'payments WHERE family_id', 'families WHERE id'].map(t => db.prepare(`DELETE FROM ${t} = ?`).bind(me.family_id))]);
    return json({ ok: true }, 200, { 'set-cookie': cookieFor('', 0) });
  },
  // For the seller: who has an account and until when. No figures.
  'GET /api/admin': async ({ db, env, me }) => { need(isAdmin(env, me), 'Not found.', 404); return json({ families: (await db.prepare('SELECT f.id, f.created_at, f.trial_ends, f.paid_until, u.email, u.name, (SELECT COUNT(*) FROM users x WHERE x.family_id = f.id) AS logins FROM families f JOIN users u ON u.family_id = f.id AND u.owner = 1 ORDER BY f.created_at DESC LIMIT 500').all()).results }); },
  'POST /api/admin/paid': async ({ db, env, me, body }) => {
    need(isAdmin(env, me), 'Not found.', 404); const f = await db.prepare('SELECT id, trial_ends, paid_until FROM families WHERE id = ?').bind(String(body.id)).first(); need(f, 'Unknown customer.');
    const from = new Date(Math.max(Date.now(), f.trial_ends, f.paid_until || 0)); from.setUTCFullYear(from.getUTCFullYear() + 1);
    await db.batch([db.prepare('UPDATE families SET paid_until = ? WHERE id = ?').bind(+from, f.id), db.prepare('INSERT INTO payments (id, family_id, at, by_email, paid_until, note) VALUES (?, ?, ?, ?, ?, ?)').bind(rand(8), f.id, Date.now(), me.email, +from, str(body.note, 200))]); return json({ paid_until: +from });
  },
  // After the trial everything can still be read and downloaded, but not changed.
  ...Object.fromEntries(writes.map(op => ['POST /api/' + op, async ({ env, me, body }) => { need(ends(me) > Date.now(), 'Your trial has ended. You can still see and download everything. Renew to add or change rows.', 402); await ask(env, me, op, body); return json({ ok: true }); }]))
};
export default {
  async fetch(req, env) {
    const url = new URL(req.url); if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      const db = env.DB, route = `${req.method} ${url.pathname}`; let body = {};
      if (req.method !== 'GET') { need(req.headers.get('origin') === url.origin && (req.headers.get('content-type') || '').startsWith('application/json'), 'Request refused.', 403); body = await req.json().catch(() => null); need(body && typeof body === 'object', 'The request could not be read.'); }
      const ctx = { db, env, req, body, ip: req.headers.get('cf-connecting-ip') || 'local' };
      if (Object.hasOwn(open, route)) return await open[route](ctx);
      const me = await session(req, db); if (!me) return json({ error: 'Sign in first.' }, 401);
      need(Object.hasOwn(closed, route), 'Not found.', 404); need(me.verified_at || !me.check_at || waiting.includes(route), 'Confirm your e-mail address first.', 428); return await closed[route]({ ...ctx, me });
    } catch (e) { if (e instanceof Bad) return json({ error: e.message }, e.status); console.error(e.stack || e); return json({ error: 'The server could not finish that. Nothing was saved.' }, 500); }
  }
};
