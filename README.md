# This week

Private household week board for two people. It answers one question: who is holding what this week?

Each held item can have one named owner, or sit unassigned until someone takes it. A date is optional. The screen is built for a phone and for fast updates: add a title, tap who is holding it, pass it to the other person, or mark it done.

Unfinished items from earlier weeks stay on the current board, keep their owner, and are marked as carried over. A date from a past week stays visible as overdue. Done items from earlier weeks stay off the current board. When the page comes back into view, the board reloads so the other phone's changes appear.

Household mail is read from the dedicated household Gmail and turned into proposals. A person confirms, edits, or dismisses a proposal before it becomes held work. The inbox is not a third place either person has to watch.

When a quote arrives with a PDF, the app keeps that PDF with the quote. Either person can open it from the quote proposal or the quote log on a phone, without going back to Gmail. Quotes stay notes for manual action.

This version does not include standing responsibilities, handovers, calendar look-ahead, a weekly planning prompt, or wellbeing features.

## Google sign-in

Every page and API route stays closed until an allowed Google account signs in. Only the Google accounts listed in `ALLOWED_GOOGLE_EMAILS` can get in. Anyone else who signs in with Google is refused and sees no household data. After a successful sign-in, that account reaches the board directly.

A successful Google sign-in stays on that phone, so the same phone is not asked every time. Sign-in uses the identity scopes `openid email profile` only. It does not request Gmail access.

Set these environment variables. Do not commit the real values, and do not put the allowed email addresses in source:

```bash
export GOOGLE_CLIENT_ID='your-google-oauth-web-client-id'
export GOOGLE_CLIENT_SECRET='your-google-oauth-web-client-secret'
export AUTH_SECRET='choose-a-long-random-session-secret'
export ALLOWED_GOOGLE_EMAILS='first-allowed-google-account,second-allowed-google-account'
```

`ALLOWED_GOOGLE_EMAILS` is a comma-separated list. Matching ignores surrounding spaces and letter case.

Optional: `GOOGLE_REDIRECT_URI` if the callback URL cannot be derived from the request. It must match an authorized redirect URI on the Google OAuth web client, for example `https://your-app-host/api/auth/google/callback`. Local development can use `http://localhost:3000/api/auth/google/callback`.

Use a Google OAuth **web** client for sign-in. The household Gmail variables below stay separate and remain read-only.

If `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET`, or `ALLOWED_GOOGLE_EMAILS` is unset, the board fails closed: pages do not show household data, and API routes refuse reads and changes.

You can put the same variables in `.env.local`, which is gitignored.

### Published app visibility

The live app is currently private on Grok Build, so Grok Build still asks each visitor to sign in with Cursor/Grok Bot before this app loads. That Cursor/Grok Bot sign-in goes away only if the published app is later made public. This change does not republish the app and does not change its visibility.

## Household Gmail

The app reads the dedicated household Gmail. It never sends, replies, forwards, labels, archives, or deletes mail, and it never writes back to a vendor. Intake state lives in the app database.

Mail access uses a Google OAuth client with the read-only scope `https://www.googleapis.com/auth/gmail.readonly`. Set these environment variables; do not commit them:

```bash
export GMAIL_CLIENT_ID='your-google-oauth-client-id'
export GMAIL_CLIENT_SECRET='your-google-oauth-client-secret'
export GMAIL_REFRESH_TOKEN='refresh-token-for-the-household-gmail'
```

Optional: `SCHOOL_SENDERS` as a comma-separated list of school or club sender fragments.

If those Gmail variables are unset, the mail screen shows a clear not-connected state and refuses to invent a live connection. Checking mail then fails closed.

Quote PDFs are stored in the app database with the quote. Only a signed-in allowed Google account can open a stored PDF. Checking household mail also looks again at quotes that were logged before the PDF was kept, and stores the PDF if the original Gmail message and attachment can still be read. Opening a quote PDF does the same lookup if the file is not stored yet. Mail already stored is not ingested a second time.

Create the refresh token for the household Gmail account, with offline access and the read-only Gmail scope only.

## Run locally

```bash
npm install
export GOOGLE_CLIENT_ID='your-google-oauth-web-client-id'
export GOOGLE_CLIENT_SECRET='your-google-oauth-web-client-secret'
export AUTH_SECRET='choose-a-long-random-session-secret'
export ALLOWED_GOOGLE_EMAILS='first-allowed-google-account,second-allowed-google-account'
env -u DATABASE_URL npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Local data lives in `.pglite/`.

The week starts on Monday in Australia/Perth.

```bash
npm test
npm run build
```
