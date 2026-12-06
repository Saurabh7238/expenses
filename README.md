# Ledger

Private personal-finance and transaction management application built with Next.js, Auth.js, MongoDB, Mongoose, Zod, Tailwind CSS, Recharts, Lucide, and Nodemailer.

## Implemented foundation

- Auth.js credentials authentication
- Registration and login
- Password reset request and reset flow
- Server-derived user ownership
- MongoDB Atlas connection with connection caching
- Mongoose user, transaction, contact, category, and audit models
- Transaction creation, listing, soft deletion, duplicate idempotency, and audit logs
- Real MongoDB dashboard totals
- Contact grouping and user-scoped duplicate detection
- Contact-specific transaction histories with receipts saved to the selected person
- Category creation
- CSV transaction export
- WhatsApp click-to-chat links
- Configurable SMTP email endpoint
- Responsive dashboard and mobile navigation
- Browser-side English/Hindi receipt OCR
- GridFS receipt storage linked to transactions
- Monthly reports and category budgets
- Recurring transaction schedules that generate pending entries for review
- CSV transaction import with preview, duplicate checks, batch undo, and a template
- Contact editing, archiving, and transaction-preserving merge
- Recipient autocomplete using saved contacts and recent transaction details
- Recipient mobile/email updates from Transactions, propagated to all matching records
- Dashboard reminders for due recurring entries and budgets approaching their limit
- Custom date-range reports with contact/payment breakdowns and browser print-to-PDF
- Optional authenticator-app two-factor sign-in with one-time recovery codes
- Passphrase-encrypted browser-side backups and merge restore
- Installable PWA with a privacy-preserving offline page

Receipt images are validated and stored in MongoDB GridFS, separately from transaction documents. The transaction stores a user-owned receipt reference; receipt downloads require authentication and ownership verification.

## Backups and recurring transactions

The Settings page exports transactions, contacts, categories, budgets, and recurring schedules to a versioned JSON backup, then encrypts it in the browser with AES-256-GCM and a PBKDF2-derived key. The passphrase is never sent to the server; use at least 12 characters and keep it separately because it cannot be recovered. Restore decrypts in the browser, validates the backup, merges without deleting existing data, and avoids re-importing the same transactions or recurring schedules. Legacy plaintext JSON backups remain restorable. Account credentials and receipt image bytes are not included; existing receipt files remain stored separately.

The Reports page supports calendar-year reports and custom ranges up to 366 days, with CSV export and browser print-to-PDF. The Dashboard shows reminders for active recurring schedules due within the next week and budgets that have reached at least 80% of their monthly limit.

Authenticator-based two-factor authentication is optional and configured in Settings. Enrollment requires the current password and an authenticator code; recovery codes are shown once and stored only as hashes. The encrypted TOTP secret uses `AUTH_SECRET` as its key source, so keep that deployment secret stable and protected.

The transaction form suggests saved recipients and reuses their contact details and most recent transaction category/payment defaults. Updating a recipient's mobile number or email from Transactions updates the saved contact and every matching transaction record; new transactions linked to that recipient use those saved details. The PWA can be installed from supported browsers and caches only its static shell/assets and offline message. It does not cache private transaction pages or API responses; financial data requires a network connection.

On Android with Chrome, install Ledger from its production HTTPS site to add it to the system share sheet. From a UPI app, share a JPEG, PNG, or WEBP receipt image and choose Ledger; the image opens as an uncommitted draft in Scan, where you can review the extracted details before saving.

Recurring schedules do not initiate payments. Use **Create due entries** to add due occurrences as pending transactions, then review and update their status yourself. Schedule generation is idempotent so repeating the action does not duplicate an occurrence.

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and configure:

   ```text
   MONGODB_URI
   AUTH_SECRET
   AUTH_URL
   ```

3. Start MongoDB locally or create a MongoDB Atlas database.

4. Run the application:

   ```bash
   npm run dev
   ```

5. Open `http://localhost:3000`.

The install prompt and service worker are enabled for production builds (and localhost). In development, use the browser's normal page reload; private pages are intentionally not available offline.

For a database-free preview during local development, open `/demo` from the home or sign-in page. It uses fixed synthetic sample data, makes no database/API requests, and returns not found outside development. Real account routes still require authentication.

## SMTP

Optional SMTP variables:

```text
SMTP_HOST
SMTP_PORT
SMTP_USER
SMTP_PASSWORD
SMTP_FROM
```

When SMTP is missing, email requests return a clear configuration error. Password reset links are not sent unless SMTP is configured.

## Security notes

- Use `AUTH_SECRET` as a cryptographically random value.
- Never expose MongoDB or SMTP credentials to browser code.
- Every financial, contact, category, receipt, report, and export query must use the authenticated user ID.
- Transaction deletion is soft deletion with an audit record.
- Monetary amounts use Mongoose `Decimal128`.
- UTR uniqueness is scoped by user.
- Receipt uploads accept verified JPEG, PNG, and WEBP files up to 4 MB and use the configured MongoDB database without extra storage credentials.
- Backup restore is authenticated, same-origin, size-limited, strict-schema validated, and does not delete existing records.
- TOTP secrets are encrypted at rest; recovery codes are one-time and stored as hashes. Keep `AUTH_SECRET` stable so enrolled authenticators remain usable.
- Encrypted backup passphrases are processed in the browser only; losing the passphrase makes that backup unrecoverable.
- Recurring schedules only create pending records; they never execute or initiate payments.

## Validation

```bash
npm run lint
npm run build
```

The dashboard and API routes are user-scoped. Cross-user access should be verified through integration and end-to-end tests before deployment.

## Deployment

1. Create a MongoDB Atlas cluster and database user.
2. Configure environment variables in Vercel.
3. Set `AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the production domain.
4. Configure SMTP variables if email sending is required.
5. Deploy with `npm run build`.
