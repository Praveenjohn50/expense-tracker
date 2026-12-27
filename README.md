# Tivlin Expense Tracker (the version for customers)

Separate from the private `household-expenses` app: own code, own databases, no shared data.

Accounts in India only, in rupees (for now): enforced in `src/family.js`; `public/lib/read.js` turns away statements from banks outside India.

- `src/worker.js`: sign-up, logins, trial and paid dates, customer list for the seller. Uses the D1 database (no figures in it).
- `src/family.js`: one Durable Object with its own SQLite database per family. All figures live here.
- `public/`: product page (`index.html`), app (`app.html`, `app.js`). No build step.
- `public/lib/read.js`: reads any Indian bank's Excel or CSV in the browser. Unknown layouts are matched by hand once and remembered on the account.
- Run: `npm install`, `npx wrangler d1 migrations apply expense-tracker-accounts --local`, `npx wrangler dev --local-protocol https --port 8799 --var ADMIN_EMAILS:admin@example.com`, then `python3 test/e2e.py`.
- `ADMIN_EMAILS` see the Customers page. A login with that e-mail must be opened by the owner before the address is made public, because e-mails are not verified yet.

Not built yet: online payment, e-mail verification and sending, terms and privacy pages.
