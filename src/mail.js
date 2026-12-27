// Sends one plain e-mail. Never throws.
// 'sent': accepted for delivery. 'bad': this address cannot get mail. 'off': sending is not set up, or failed for now.
export async function sendMail(env, to, subject, text) {
  if (!env.EMAIL || !String(env.MAIL_FROM || '').includes('@')) return 'off';
  try { await env.EMAIL.send({ to, from: { email: env.MAIL_FROM, name: 'Tivlin Expense Tracker' }, ...(env.MAIL_REPLY ? { replyTo: env.MAIL_REPLY } : {}), subject, text }); return 'sent'; }
  catch (e) { console.warn('E-mail not sent:', e?.code || e?.message); return e?.code === 'E_RECIPIENT_SUPPRESSED' ? 'bad' : 'off'; }
}
