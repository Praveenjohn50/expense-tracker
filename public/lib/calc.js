// Amounts are whole cents, öre or paise until they are shown. Money out is below zero.
export const CATS = [['House', 'Housing', 'spend', 1], ['Travel', 'Travel', 'spend', 0], ['Grocery', 'Groceries', 'spend', 1], ['Shopping', 'Shopping', 'spend', 0], ['Eatout', 'Eating out', 'spend', 0], ['Transport', 'Car and transport', 'spend', 1], ['Bills', 'Bills and phone', 'spend', 1], ['Health', 'Health', 'spend', 1],
  ['Subs', 'Streaming and apps', 'spend', 0], ['Children', 'Children', 'spend', 1], ['Loan', 'Loan payments', 'spend', 1], ['Insurance', 'Insurance', 'spend', 1], ['Fun', 'Leisure', 'spend', 0], ['Gifts', 'Gifts and family', 'spend', 0], ['Cash', 'Cash withdrawals', 'spend', 0], ['Fees', 'Bank charges', 'spend', 0], ['Tax', 'Tax', 'spend', 1], ['Other', 'Other', 'spend', 0],
  ['Savings', 'Savings', 'save', 1], ['Invest', 'Investments', 'save', 1], ['Home', 'Sent to another country', 'sent', 0],
  ['Salary', 'Salary', 'in', 0], ['Benefit', 'Benefits and allowances', 'in', 0], ['Interest', 'Interest', 'in', 0], ['OtherIn', 'Other income', 'in', 0], ['Own', 'Between own accounts', 'own', 0]].map(([id, name, grp, essential]) => ({ id, name, grp, essential }));
// Eight categories have a colour of their own, in an order that keeps neighbours apart for colour-blind eyes.
export const HUES = ['House', 'Travel', 'Grocery', 'Shopping', 'Eatout', 'Transport', 'Bills', 'Health'];
export const hue = k => HUES.includes(k) ? `var(--k${HUES.indexOf(k) + 1})` : 'var(--k0)';
const pad = n => String(n).padStart(2, '0');
export const shift = (c, n) => { const [y, m] = c.split('-').map(Number), i = y * 12 + m - 1 + n; return `${Math.floor(i / 12)}-${pad(i % 12 + 1)}`; };
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
// A month that starts on the 27th is named after the month it ends in.
export const cycleOf = (d, start) => start > 1 && Number(d.slice(8)) >= start ? shift(d.slice(0, 7), 1) : d.slice(0, 7);
export const span = (c, start) => start > 1 ? [`${shift(c, -1)}-${pad(start)}`, `${c}-${pad(start - 1)}`] : [`${c}-01`, addDays(shift(c, 1) + '-01', -1)];
export function stats(rows, grp) {
  const s = { n: 0, cats: {}, spend: 0, essential: 0, save: 0, sent: 0, income: 0, recurring: 0, who: {}, days: {}, open: 0 };
  for (const r of rows) {
    const g = r.category ? grp(r.category) : r.amount < 0 ? 'spend' : 'in', v = g === 'in' ? r.amount : -r.amount; if (g === 'own') continue;
    s.n++; if (!r.category) s.open++; const k = r.category || (g === 'in' ? 'NoneIn' : 'None'); s.cats[k] = (s.cats[k] || 0) + v;
    if (g === 'in') s.income += v; else if (g === 'save') s.save += v; else if (g === 'sent') s.sent += v;
    else { s.spend += v; if (r.essential) s.essential += v; if (r.recurring) s.recurring += v; s.who[r.who || ''] = (s.who[r.who || ''] || 0) + v; s.days[r.date] = (s.days[r.date] || 0) + v; }
  }
  return s;
}
const bare = t => t.normalize('NFD').replace(/\p{M}/gu, '');
export const clean = t => String(t || '').replace(/^\s*prel\s+/i, '').replace(/^k\*\s*/i, '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// The name of who was paid, out of texts such as "UPI/name/address/purpose/bank/reference".
export function payee(text) {
  const t = text.trim().replace(/^(wdl|dep) tfr\s+/i, ''), p = t.split(/[/]/).map(x => x.trim()); let m;
  if (/^upi$/i.test(p[0]) && p[1]) return /^(dr|cr)$/i.test(p[1]) ? p[3] || p[1] : /^\d+$/.test(p[1]) ? p[3] || p[2] || p[1] : p[1];
  if ((m = t.match(/UPI\/(?:DR|CR)\/\d+\/([^/]+)/i)) || (m = t.match(/^UPI-([^-]+)-/i))) return m[1];
  if ((m = t.match(/^(?:IMPS|NEFT|RTGS)[-/ ].*?[-/ ]([a-z][a-z .]{3,})/i))) return m[1].trim();
  return t.replace(/^k\*\s*/i, '');
}
export const isRef = t => /^\d{6,}\b/.test(clean(t));
export const stem = t => bare(clean(payee(t))).replace(/ /g, '').replace(/\d{4,}/g, '').slice(0, 9);
const HINTS = [['Salary', '(^| )(lon|salary|payroll)( |$)|loneutbet', 1], ['Interest', '(^| )(ranta|interest|int pd)( |$)', 1], ['Benefit', 'forsakringskassan|barnbidrag', 1], ['Fees', 'chrg|chgs|charges|mabch|annual fee|kortavgift', -1], ['Home', '(^| )(wise|remitly|transferwise)', -1], ['Own', '(^| )(wise|transferwise|remitly)|inward rem', 1], ['Tax', 'income tax|(^| )tds( |$)|skatteverket', -1], ['Loan', '(^| )(emi|nach|ach d)( |$)|loan', -1], ['Cash', '(^| )(atm|bankomat|nfs)( |$)|cash w|kontantuttag', -1],
  ['Grocery', '(^| )(ica|coop)( |$)|willys|lidl|hemkop|city gross|bigbasket|blinkit|zepto|dmart|supermarket|super market|grocer|jiomart'], ['Eatout', 'restaurang|restaurant|pizz|burger|mcdonald|sushi|(^| )cafe|espresso|bakery|kebab|foodora|(^| )wolt|swiggy|zomato|dominos'], ['Transport', 'vasttrafik|(^| )(sl|sj|ola|taxi|uber|bolt|voi)( |$)|parker|easypark|aimo|circle k|okq8|preem|ingo|petrol|fuel|fastag|rapido'], ['Travel', 'airbnb|booking|hotel|ryanair|norwegian|irctc|indigo|makemytrip|redbus|air india'],
  ['Health', 'apotek|vardcentral|tandl|folktandv|hospital|pharma|medical|clinic|apollo'], ['Subs', 'netflix|spotify|disney|(^| )hbo|viaplay|youtube|google|apple com|hotstar|prime video'], ['House', '(^| )hyra|(^| )rent( |$)|fastighet|bostad'], ['Bills', 'vattenfall|elnat|energi|tele2|telia|telenor|comviq|bredband|airtel|(^| )jio( |$)|vodafone|bsnl|recharge|electric|kseb|tneb|bescom|gas bill|water bill'], ['Insurance', 'insurance|forsakring|(^| )lic( |$)|hemforsakr'],
  ['Invest', 'zerodha|groww|mutual fund|(^| )(sip|nps|ppf)( |$)|avanza|nordnet'], ['Shopping', 'ikea|jysk|(^| )zara|kappahl|lindex|elgiganten|clas ohlson|rusta|dollarstore|amazon|zalando|flipkart|myntra|ajio|meesho|croma|temu']].map(([c, re, sign]) => [c, new RegExp(re), sign]);
export const hint = (t, amount) => { const s = bare(clean(t)); return HINTS.find(([, re, sign]) => (sign ? sign === Math.sign(amount) : amount < 0) && re.test(s))?.[0] || null; };
// Learns from what the family chose before, newest first.
export function learner(tx, rules) {
  const by = new Map(), fixed = new Map(rules.map(r => [r.id, r]));
  for (const r of tx.slice().sort((a, b) => b.date.localeCompare(a.date))) if (r.category && !isRef(r.text)) { const k = stem(r.text) + Math.sign(r.amount); if (k.length > 3) (by.get(k) || by.set(k, []).get(k)).push(r); }
  return (text, amount) => {
    const f = fixed.get(stem(text)); if (f) return { ...f, sure: true };
    const hits = (by.get(stem(text) + Math.sign(amount)) || []).slice(0, 7); if (!hits.length) return null;
    const n = {}; hits.forEach(r => { n[r.category] = (n[r.category] || 0) + 1; }); const category = Object.entries(n).sort((a, b) => b[1] - a[1])[0][0], same = hits.filter(r => r.category === category), most = k => same.filter(r => r[k]).length * 2 >= same.length;
    return { category, essential: +most('essential'), recurring: +most('recurring'), sure: same.length / hits.length >= 0.7 };
  };
}
