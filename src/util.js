export class Bad extends Error { constructor(m, status = 400) { super(m); this.status = status; } }
export const need = (ok, m, status) => { if (!ok) throw new Bad(m, status); };
export const str = (s, n) => s == null || s === '' ? null : String(s).slice(0, n);
export const isId = s => typeof s === 'string' && /^[\w-]{1,64}$/.test(s);
export const isDate = d => typeof d === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d);
export const int = v => { need(Number.isSafeInteger(v), 'An amount is not a number.'); return v; };
