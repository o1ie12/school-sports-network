# Supabase Setup

This folder contains the Supabase migration for the networked SSN MVP.

## Migration

Apply:

```sql
supabase/migrations/202605160001_ssn_documents.sql
```

The migration creates `public.ssn_documents`, a compact JSON document table that stores the same shared app state the local prototype already understands:

- `teams`
- `players`
- `games`
- `gamecast`
- `boxScores`
- `articles`
- `trending`
- `gameMetrics`
- `gameShots`

Realtime is enabled for this table through the `supabase_realtime` publication.

## Browser config

For local testing, run this once in each browser profile:

```js
localStorage.setItem("ssnSupabaseUrl", "https://YOUR_PROJECT_REF.supabase.co");
localStorage.setItem("ssnSupabaseAnonKey", "YOUR_SUPABASE_ANON_KEY");
```

For deployment, create a `supabase-config.js` file beside `index.html` using `supabase-config.example.js` as the template, then include it before `backend-sync.js`.

## Operator auth

Reads are public. Writes require a signed-in Supabase Auth user. When the dashboard or stat sheet writes for the first time, the browser prompts for an operator email and password.

Create that operator user in Supabase Auth before the demo.
