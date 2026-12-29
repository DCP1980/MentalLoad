# This week

Private household week board for two people. It answers one question: who is holding what this week?

Each item has one named owner. A date is optional. The screen is built for a phone and for fast updates: add a title, tap who is holding it, pass it to the other person, or mark it done.

Unfinished items from earlier weeks stay on the current board, keep their owner, and are marked as carried over. A date from a past week stays visible as overdue. Done items from earlier weeks stay off the current board. When the page comes back into view, the board reloads so the other phone's changes appear.

This version does not include standing responsibilities, handovers, an inbox, look-ahead, check-in, or other later layers.

## Household passphrase

Every page and API route stays closed until a shared household passphrase is set. Both adults use the same passphrase. A successful unlock stays on that phone. There are no separate logins.

Set `HOUSEHOLD_PASSPHRASE` in the environment. Do not commit the real value.

```bash
export HOUSEHOLD_PASSPHRASE='choose-a-shared-phrase'
```

For local development you can also put the same variable in `.env.local`, which is gitignored.

If `HOUSEHOLD_PASSPHRASE` is unset, the board fails closed: pages do not show household data, and API routes refuse reads and changes.

## Run locally

```bash
npm install
export HOUSEHOLD_PASSPHRASE='choose-a-shared-phrase'
env -u DATABASE_URL npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Local data lives in `.pglite/`.

The week starts on Monday in Australia/Perth.
