# School Sports Network

Static ESPN-style school sports app with live-ops tools.

## Vercel deployment

This project can be deployed to Vercel as a static site. There is no build step.

Before deploying:

1. Open [`supabase-config.js`](./supabase-config.js)
2. Replace the placeholder values with your real Supabase project URL and anon key
3. Confirm the Supabase migration has already created `public.ssn_documents`
4. Confirm your operator account exists in Supabase Auth

Deploy steps:

1. Push this folder to GitHub
2. In Vercel, click **Add New Project**
3. Import the repository
4. Set the project root to the repository root
5. Leave the framework preset as **Other**
6. Leave **Build Command** empty
7. Leave **Output Directory** empty
8. Deploy

After deploy, test:

1. Public homepage loads
2. `#/admin` prompts for operator login on production
3. `ops-live.html` prompts for operator login on production
4. A live update in `ops-live.html` appears on the public site and persists after refresh

## Operator access

On localhost, operator pages still work normally for development.

On non-localhost deployments with Supabase configured:

- `#/admin` requires an authenticated Supabase operator session
- `ops-live.html` requires an authenticated Supabase operator session
- `ops-stats.html` requires an authenticated Supabase operator session
- `ops-scoreboard.html` requires an authenticated Supabase operator session

Writes still require authenticated users as enforced by Supabase row-level security.

## Backend MVP

The app now has an optional FastAPI + SQLite backend in [`backend/`](./backend) for shared multi-device sync.

Run the backend:

```bash
cd "/Users/oliver/Documents/School EPSN/backend"
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload --host 0.0.0.0 --port 8000
```

Once the backend is running, the main site, Unified Live Dashboard, and legacy stats sheet will prefer the shared API/WebSocket flow over `localStorage`.

## Core app

Run:

```bash
cd "/Users/oliver/Documents/School EPSN"
python3 -m http.server 5173
```

Open:
- Main site: `http://localhost:5173`
- Admin panel: `http://localhost:5173/#/admin`

## New live sync systems

You now have two separate input systems synced via `localStorage`.

### 1) Stats Sheet (Excel/CSV-style)

Open:
- `http://localhost:5173/ops-stats.html`

Features:
- Select game
- Paste CSV or upload CSV file
- Edit table rows like a spreadsheet
- Save player box score stats and advanced metrics to website

CSV header format:

`playerId,player,teamId,min,pts,reb,ast,stl,blk,tov,pf,plusMinus,fgPct,threePct,ftPct,tsPct,usg`

### 2) Scoreboard Dashboard

Open:
- `http://localhost:5173/ops-scoreboard.html`

Features:
- Select game
- Control status (`Scheduled`/`Live`/`Final`)
- Edit time remaining
- Edit points, fouls, and timeouts
- Quick +/- buttons for scores
- Start/Pause countdown clock
- Save to website instantly

## Sync behavior

- Main app listens for `storage` changes on:
  - `schoolSportsAdminData`
  - `gameState`
- If Stats Sheet or Scoreboard updates data in another tab, the main site auto-syncs.
- Admin page no longer auto-resets while you type.

## Storage keys used

- `schoolSportsAdminData`: admin overrides (games, boxScores, gameMetrics, etc.)
- `gameState`: live session state (status, clock, scores, fouls, timeouts)

## Notes

- Keep IDs consistent (`game.id`, `player.id`, `team.id`).
- For game-day operations, keep these tabs open:
  1. Main site (`#/game/...` or `#/games`)
  2. `ops-scoreboard.html`
  3. `ops-stats.html`
