# This week

Private household week board for two people. It answers one question: who is holding what this week?

Each held item can have one named owner, or sit unassigned until someone takes it. A date is optional. The screen is built for a phone and for fast updates: add a title, tap who is holding it, pass it to the other person, or mark it done.

Unfinished items from earlier weeks stay on the current board, keep their owner, and are marked as carried over. A date from a past week stays visible as overdue. Done items from earlier weeks stay off the current board. When the page comes back into view, the board reloads so the other phone's changes appear.

Household mail is read from the dedicated household Gmail and turned into proposals. A person confirms, edits, or dismisses a proposal before it becomes held work. The inbox is not a third place either person has to watch.

This version does not include standing responsibilities, handovers, calendar look-ahead, a weekly planning prompt, or wellbeing features.

## Household unlock key

Every page and API route stays closed until a shared household phrase is set. Both adults use the same phrase. A successful unlock stays on that phone. There are no separate logins.

The published app reads `HOUSEHOLD_UNLOCK_KEY`. Do not commit the real value.

For local development, `HOUSEHOLD_PASSPHRASE` still works as a fallback if `HOUSEHOLD_UNLOCK_KEY` is unset:

```bash
export HOUSEHOLD_UNLOCK_KEY='choose-a-shared-phrase'
```

You can also put the same variable in `.env.local`, which is gitignored.

If neither `HOUSEHOLD_UNLOCK_KEY` nor `HOUSEHOLD_PASSPHRASE` is set, the board fails closed: pages do not show household data, and API routes refuse reads and changes.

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

Create the refresh token for the household Gmail account, with offline access and the read-only Gmail scope only.

## Run locally

```bash
npm install
export HOUSEHOLD_UNLOCK_KEY='choose-a-shared-phrase'
env -u DATABASE_URL npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Local data lives in `.pglite/`.

The week starts on Monday in Australia/Perth.

```bash
npm test
npm run build
```
