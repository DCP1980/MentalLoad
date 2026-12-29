# This week

Private household week board for two people. It answers one question: who is holding what this week?

Each item has one named owner. A date is optional. The screen is built for a phone and for fast updates: add a title, tap who is holding it, pass it to the other person, or mark it done.

This is the first version only. It does not include an inbox, look-ahead, check-in, or other later layers.

## Run locally

```bash
npm install
env -u DATABASE_URL npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Local data lives in `.pglite/`.

The week starts on Monday in Australia/Perth.
