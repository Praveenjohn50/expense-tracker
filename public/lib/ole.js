// Opens old .xls files and password-protected .xlsx files, on this device only.
const le = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
const join = (...a) => { const o = new Uint8Array(a.reduce((t, x) => t + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
export class NeedPassword extends Error { constructor(wrong) { super(wrong ? 'wrong-password' : 'password'); this.needPassword = true; this.wrong = wrong; } }

export function streams(buf) {
  const v = new DataView(buf), u = new Uint8Array(buf), ss = 1 << v.getUint16(30, true), ms = 1 << v.getUint16(32, true), cut = v.getUint32(56, true);
  const at = s => (s + 1) * ss, END = 0xfffffffa, fat = [], limit = Math.ceil(u.length / ss) + 1;
  const difat = []; for (let i = 0; i < 109; i++) difat.push(v.getUint32(76 + i * 4, true));
  for (let s = v.getUint32(68, true), g = 0; s < END && g < limit; g++) { for (let i = 0; i < ss / 4 - 1; i++) difat.push(v.getUint32(at(s) + i * 4, true)); s = v.getUint32(at(s) + ss - 4, true); }
  for (const s of difat) if (s < END) for (let i = 0; i < ss / 4; i++) fat.push(at(s) + i * 4 + 4 <= u.length ? v.getUint32(at(s) + i * 4, true) : 0xffffffff);
  const chain = (s, table, size, offset, src) => { const out = []; for (let g = 0; s < END && g <= table.length; g++) { out.push(src.subarray(offset(s), offset(s) + size)); s = table[s]; } return join(...out); };
  const dir = chain(v.getUint32(48, true), fat, ss, at, u), d = new DataView(dir.buffer), items = [];
  for (let p = 0; p + 128 <= dir.length; p += 128) { const n = d.getUint16(p + 64, true); if (!n || n > 64) continue; items.push({ name: new TextDecoder('utf-16le').decode(dir.subarray(p, p + n - 2)), type: dir[p + 66], start: d.getUint32(p + 116, true), size: d.getUint32(p + 120, true) }); }
  const root = items.find(i => i.type === 5), mini = root && root.size ? chain(root.start, fat, ss, at, u) : new Uint8Array(), mf = v.getUint32(64, true) ? chain(v.getUint32(60, true), fat, ss, at, u) : new Uint8Array(), mv = new DataView(mf.buffer), mfat = Array.from({ length: mf.length >> 2 }, (_, i) => mv.getUint32(i * 4, true));
  return { has: n => items.some(i => i.type === 2 && i.name === n), get: n => { const i = items.find(i => i.type === 2 && i.name === n); if (!i) return null; return (i.size < cut ? chain(i.start, mfat, ms, s => s * ms, mini) : chain(i.start, fat, ss, at, u)).slice(0, i.size); } };
}

/* ---------- password-protected .xlsx (ECMA-376 agile encryption) ---------- */
// The password is hashed 100,000 times; a plain SHA-1 here is far quicker than 100,000 browser calls.
function sha1(m) {
  const n = m.length, w = new Uint32Array(80), b = new Uint8Array(((n + 8 >> 6) + 1) * 64), v = new DataView(b.buffer); b.set(m); b[n] = 0x80; v.setUint32(b.length - 4, n * 8);
  let a = 0x67452301, c = 0xefcdab89, d = 0x98badcfe, e = 0x10325476, f = 0xc3d2e1f0;
  for (let p = 0; p < b.length; p += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getUint32(p + i * 4);
    for (let i = 16; i < 80; i++) { const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = x << 1 | x >>> 31; }
    let A = a, B = c, C = d, D = e, E = f;
    for (let i = 0; i < 80; i++) { const k = i < 20 ? (B & C | ~B & D) + 0x5a827999 : i < 40 ? (B ^ C ^ D) + 0x6ed9eba1 : i < 60 ? (B & C | B & D | C & D) + 0x8f1bbcdc : (B ^ C ^ D) + 0xca62c1d6, t = (A << 5 | A >>> 27) + k + E + w[i] | 0; E = D; D = C; C = B << 30 | B >>> 2; B = A; A = t; }
    a = a + A | 0; c = c + B | 0; d = d + C | 0; e = e + D | 0; f = f + E | 0;
  }
  const o = new DataView(new ArrayBuffer(20)); [a, c, d, e, f].forEach((x, i) => o.setInt32(i * 4, x)); return new Uint8Array(o.buffer);
}
const ALG = { SHA1: null, SHA256: 'SHA-256', SHA384: 'SHA-384', SHA512: 'SHA-512' };
async function aes(key, iv, data) {
  // The file uses no padding but the browser insists on it, so a valid padding block is added first.
  const k = await crypto.subtle.importKey('raw', key, 'AES-CBC', false, ['encrypt', 'decrypt']), last = data.slice(-16);
  const pad = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: last }, k, new Uint8Array()));
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, k, join(data, pad)));
}
export async function unlock(buf, password) {
  const o = streams(buf), info = o.get('EncryptionInfo'), pack = o.get('EncryptedPackage'), v = new DataView(info.buffer, info.byteOffset);
  if (v.getUint16(0, true) !== 4 || v.getUint16(2, true) !== 4) throw new Error('uses an older kind of password protection. Open it, save a copy without the password, and upload that');
  if (!password) throw new NeedPassword(false);
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(info.subarray(8)), 'application/xml'), el = n => doc.getElementsByTagNameNS('*', n)[0], kd = el('keyData'), ek = el('encryptedKey');
  const b = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), at = (e, n) => b(e.getAttribute(n)), num = (e, n) => Number(e.getAttribute(n));
  const hasher = e => { const a = e.getAttribute('hashAlgorithm').replace('-', ''); if (!(a in ALG)) throw new Error('uses a kind of protection this app cannot open'); return ALG[a] ? async m => new Uint8Array(await crypto.subtle.digest(ALG[a], m)) : sha1; };
  const fit = (h, n) => { const r = new Uint8Array(n).fill(0x36); r.set(h.subarray(0, n)); return r; };
  const H = hasher(ek), utf = new Uint8Array(password.length * 2), uv = new DataView(utf.buffer); for (let i = 0; i < password.length; i++) uv.setUint16(i * 2, password.charCodeAt(i), true);
  const salt = at(ek, 'saltValue'), spin = num(ek, 'spinCount'); if (spin > 2e6) throw new Error('uses a kind of protection this app cannot open');
  let h = H === sha1 ? sha1(join(salt, utf)) : await H(join(salt, utf));
  if (H === sha1) { const m = new Uint8Array(24), mv = new DataView(m.buffer); for (let i = 0; i < spin; i++) { mv.setUint32(0, i, true); m.set(h, 4); h = sha1(m); } } else for (let i = 0; i < spin; i++) h = await H(join(le(i), h));
  const part = async (block, name) => aes(fit(await H(join(h, Uint8Array.from(block))), num(ek, 'keyBits') / 8), fit(salt, 16), at(ek, name));
  const input = await part([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79], 'encryptedVerifierHashInput'), want = await part([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e], 'encryptedVerifierHashValue');
  const got = await H(input.slice(0, num(ek, 'saltSize'))); if (got.some((x, i) => x !== want[i])) throw new NeedPassword(true);
  const key = (await part([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6], 'encryptedKeyValue')).slice(0, num(kd, 'keyBits') / 8), K = hasher(kd), ks = at(kd, 'saltValue');
  const size = new DataView(pack.buffer, pack.byteOffset).getUint32(0, true), out = [];
  for (let i = 0, p = 8; p < pack.length; i++, p += 4096) { let seg = pack.slice(p, p + 4096); if (seg.length % 16) seg = seg.slice(0, seg.length - seg.length % 16); if (seg.length) out.push(await aes(key, fit(await K(join(ks, le(i))), 16), seg)); }
  return join(...out).slice(0, size).buffer;
}

/* ---------- old .xls (BIFF8) ---------- */
export function readXls(buf) {
  const o = streams(buf), s = o.get('Workbook') || o.get('Book'); if (!s) throw new Error('is not an Excel file');
  const v = new DataView(s.buffer, s.byteOffset, s.length), recs = [];
  for (let p = 0; p + 4 <= s.length;) { const t = v.getUint16(p, true), n = v.getUint16(p + 2, true); recs.push([t, p + 4, n, p]); p += 4 + n; }
  if (recs.some(r => r[0] === 0x2f)) throw new Error('has a password in the old Excel format. Open it, save a copy without the password, and upload that');
  const latin = new TextDecoder('windows-1252'), wide = new TextDecoder('utf-16le');
  const plain = (p, n, w) => w ? wide.decode(s.subarray(p, p + n * 2)) : latin.decode(s.subarray(p, p + n));
  // Shared strings may run over several records, and each new one repeats the letter size.
  const strings = [], i0 = recs.findIndex(r => r[0] === 0xfc);
  if (i0 >= 0) {
    const parts = [recs[i0]]; for (let i = i0 + 1; recs[i]?.[0] === 0x3c; i++) parts.push(recs[i]);
    let k = 0, p = parts[0][1] + 8, end = parts[0][1] + parts[0][2]; const total = v.getUint32(parts[0][1] + 4, true);
    const next = () => { if (++k >= parts.length) return false; p = parts[k][1]; end = p + parts[k][2]; return true; };
    const skip = n => { while (n > 0) { if (p >= end && !next()) return; const t = Math.min(n, end - p); p += t; n -= t; } };
    for (let i = 0; i < total; i++) {
      if (p >= end && !next()) break;
      let left = v.getUint16(p, true), f = s[p + 2], text = ''; p += 3;
      const runs = f & 8 ? (p += 2, v.getUint16(p - 2, true)) : 0, ext = f & 4 ? (p += 4, v.getUint32(p - 4, true)) : 0;
      while (left > 0) { if (p >= end) { if (!next()) break; f = f & ~1 | s[p++] & 1; } const w = f & 1, t = Math.min(left, w ? end - p >> 1 : end - p); if (!t) { p = end; continue; } text += plain(p, t, w); p += w ? t * 2 : t; left -= t; }
      skip(runs * 4 + ext); strings.push(text);
    }
  }
  const names = recs.filter(r => r[0] === 0x85).map(r => ({ at: v.getUint32(r[1], true), name: plain(r[1] + 8, s[r[1] + 6], s[r[1] + 7] & 1) }));
  const rk = x => { let n = x & 2 ? x >> 2 : (() => { const d = new DataView(new ArrayBuffer(8)); d.setInt32(4, x & ~3, true); return d.getFloat64(0, true); })(); return x & 1 ? n / 100 : n; };
  return names.map(({ at, name }) => {
    const rows = [], set = (r, c, x) => { (rows[r] ||= [])[c] = x; };
    for (let i = recs.findIndex(r => r[3] === at) + 1; i > 0 && i < recs.length && recs[i][0] !== 0x0a; i++) {
      const [t, p, n] = recs[i], r = n >= 4 ? v.getUint16(p, true) : 0, c = n >= 4 ? v.getUint16(p + 2, true) : 0;
      if (t === 0xfd) set(r, c, strings[v.getUint32(p + 6, true)] ?? null);
      else if (t === 0x203) set(r, c, v.getFloat64(p + 6, true));
      else if (t === 0x27e) set(r, c, rk(v.getInt32(p + 6, true)));
      else if (t === 0xbd) for (let j = 0; j < (n - 6) / 6; j++) set(r, c + j, rk(v.getInt32(p + 6 + j * 6, true)));
      else if (t === 0x204) set(r, c, plain(p + 9, v.getUint16(p + 6, true), s[p + 8] & 1));
      else if (t === 0x06 && v.getUint16(p + 12, true) !== 0xffff) set(r, c, v.getFloat64(p + 6, true));
    }
    return { name, rows: Array.from(rows, r => r || []) };
  });
}
