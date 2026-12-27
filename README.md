# Tivlin Expense Tracker (the version for customers)

Separate from the private `household-expenses` app: own code, own databases, no shared data.

Accounts in India only, in rupees (for now): enforced in `src/family.js`; `public/lib/read.js` turns away statements from banks outside India.

- `src/worker.js`: sign-up, logins, trial and paid dates, customer list for the seller. Uses the D1 database (no figures in it).
- `src/family.js`: one Durable Object with its own SQLite database per family. All figures live here.
- `public/`: product page (`index.html`), app (`app.html`, `app.js`). No build step.
- `public/lib/read.js`: reads any Indian bank's Excel or CSV in the browser. Unknown layouts are matched by hand once and remembered on the account.
- `src/mail.js`: sends the confirmation codes through Cloudflare Email Sending, from `MAIL_FROM`.
- `public/terms.html`, `public/privacy.html`: their date must match `TERMS` in `src/worker.js`; each login stores the version it agreed to. If the app starts saving or sharing something new, change the privacy page too.
- Run: `npm install`, `npx wrangler d1 migrations apply expense-tracker-accounts --local`, then `npx wrangler dev --local-protocol https --port 8799 --var ADMIN_EMAILS:admin@example.com > /tmp/dev.log` and `python3 test/confirm.py /tmp/dev.log`. Start it again with `--var MAIL_FROM:off` and run `python3 test/e2e.py`. Also `node test/mail.mjs`.
- `ADMIN_EMAILS` see the Customers page, but only after that address has been confirmed with a code.

## E-mail confirmation

Until sending works, sign-ups are open without the check. As soon as a code can be sent, new logins must confirm first, and older ones are asked the next time they open the app. To switch it on, in Cloudflare:

1. Compute > Email Service > Email Sending > Onboard Domain, and choose the subdomain `expensetracker.tivlin.com` (not `tivlin.com`, so the company's own e-mail records are not touched).
2. Workers Paid plan, needed to send to customers. On the free plan only verified destination addresses get mail.

Not built yet: online payment, getting back in by e-mail.
