import assert from 'node:assert'; import { sendMail } from '../src/mail.js';
const env = code => ({ MAIL_FROM: 'a@b.in', EMAIL: { send: async m => { assert(m.from.email === 'a@b.in' && m.to && m.text); if (code) throw Object.assign(new Error(code), { code }); return { messageId: '1' }; } } });
assert.equal(await sendMail(env(), 'x@y.in', 's', 't'), 'sent'); assert.equal(await sendMail(env('E_RECIPIENT_SUPPRESSED'), 'x@y.in', 's', 't'), 'bad');
for (const c of ['E_SENDER_DOMAIN_NOT_CONFIGURED', 'E_RECIPIENT_PLAN_RESTRICTED', 'E_EMAIL_SENDING_NOT_READY', 'E_ANYTHING']) assert.equal(await sendMail(env(c), 'x@y.in', 's', 't'), 'off');
assert.equal(await sendMail({}, 'x@y.in', 's', 't'), 'off'); console.log('mail ok');
