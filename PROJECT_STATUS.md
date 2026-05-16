# School Sports Network Project Status

Last updated: 2026-05-16

## Project Path

Main project:

```text
/Users/oliver/Documents/School EPSN
```

In the current Codex workspace, this may also be reachable through:

```text
/Users/oliver/Documents/New project/school-espn
```

That path is a symlink to the real `School EPSN` folder.

## What This Is

School Sports Network is a static ESPN-style athletics site for MAT Broncos basketball.

The app currently uses plain HTML/CSS/JavaScript:

- `index.html`
- `script.js`
- `styles.css`
- `ops-live.html`
- `ops-stats.html`
- `ops-scoreboard.html`
- `data/*.json`

It is not a React app. Do not confuse it with `/Users/oliver/Documents/New project`, which is a separate Next.js project.

## Current Feature Set

Public site:

- Homepage with major stories, games, and player performance highlights
- Top live games score strip
- Game summary pages
- Gamecast pages with play-by-play and shot chart
- Box score pages
- Player pages with bio, teammates, articles, and auto-calculated season averages
- Team pages with roster and related games
- Articles and trending topic pages
- Stats leaders page with PTS, REB, AST, plus advanced toggle for BLK, STL, TOV
- Followed players and followed teams
- Profile dialog with name, favorite player, and favorite team

Operator tools:

- `ops-live.html` is the main Unified Live Dashboard
- `ops-stats.html` is the spreadsheet/CSV-style stat sheet
- `ops-scoreboard.html` is the older scoreboard-only tool
- `#/admin` is now a tools/config page, not the primary live-game editor

## Live Dashboard Behavior

`ops-live.html` supports:

- Game selection and editable game label
- Score, status, clock, quarter length, fouls, and timeouts
- Q1/Q2/Q3/Q4 start buttons
- Start/pause timer
- Action-first workflow: action -> player -> shot location
- Home player actions for points, rebounds, assists, steals, blocks, turnovers, fouls, timeouts
- Away team quick actions without away player selection
- Tap-to-place shot chart with make/miss markers
- Play-by-play updates
- Undo
- Quarter shot reset

## Data Sync History

The original app syncs with browser `localStorage` keys:

- `schoolSportsAdminData`
- `gameState`
- `schoolProfile`
- `followedPlayers`
- `followedTeams`

This made the prototype fast to build, but it is fragile for real games because it only works reliably on one browser/device.

The current strategic priority is:

```text
Convert SSN from a single-machine prototype into a networked multi-user system.
```

The director demo goal is:

```text
One operator laptop inputs live stats -> every connected device updates in real time.
```

## Backend MVP Work Added

A FastAPI + SQLite backend MVP has been added:

- `backend/app.py`
- `backend/requirements.txt`
- `backend/README.md`

It provides:

- Persistent shared state in SQLite
- `GET /health`
- `GET /api/bootstrap`
- `POST /api/live/snapshot`
- `POST /api/boxscores/{game_id}`
- `POST /api/admin/content`
- `WebSocket /ws/live`

This backend is useful for local multi-device testing.

Run backend:

```bash
cd "/Users/oliver/Documents/School EPSN/backend"
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload --host 0.0.0.0 --port 8000
```

Run static site:

```bash
cd "/Users/oliver/Documents/School EPSN"
python3 -m http.server 5173
```

Open:

```text
http://localhost:5173
http://localhost:5173/ops-live.html
http://localhost:5173/ops-stats.html
http://localhost:5173/#/admin
```

## Supabase Work Added

A Supabase migration has been added:

```text
supabase/migrations/202605160001_ssn_documents.sql
```

It creates:

```text
public.ssn_documents
```

This is a compact JSON document table storing:

- `teams`
- `players`
- `games`
- `gamecast`
- `boxScores`
- `articles`
- `trending`
- `gameMetrics`
- `gameShots`

Realtime is enabled on that table through the migration.

Supabase setup docs:

```text
supabase/README.md
```

Config example:

```text
supabase-config.example.js
```

## Frontend Backend Sync

`backend-sync.js` now supports two backend modes:

- Supabase, if configured
- FastAPI local backend, if running on `localhost:8000`

The pages loading it:

- `index.html`
- `ops-live.html`
- `ops-stats.html`

Supabase local browser config:

```js
localStorage.setItem("ssnSupabaseUrl", "https://YOUR_PROJECT_REF.supabase.co");
localStorage.setItem("ssnSupabaseAnonKey", "YOUR_SUPABASE_ANON_KEY");
```

For deployment, create:

```text
supabase-config.js
```

using:

```text
supabase-config.example.js
```

and include it before `backend-sync.js` in `index.html`, `ops-live.html`, and `ops-stats.html`.

## Important Current Limitation

The Supabase migration has been written locally but has not yet been applied to a real Supabase project because the project ref was not available in the workspace.

To apply it:

1. Create a Supabase project.
2. Open SQL Editor.
3. Paste and run `supabase/migrations/202605160001_ssn_documents.sql`.
4. Create one Supabase Auth operator user.
5. Configure the browser/site with the Supabase URL and anon key.
6. Test the laptop-dashboard-to-phone-public-site live workflow.

## Best Next Steps

1. Apply the Supabase migration to a real project.
2. Configure Supabase URL and anon key.
3. Create one operator user in Supabase Auth.
4. Seed current JSON data into Supabase.
5. Test multi-device realtime flow:
   - phone opens public site
   - laptop opens `ops-live.html`
   - start quarter
   - enter basket
   - confirm score, play-by-play, box score, shot chart update everywhere
   - refresh phone and confirm data persists
6. Deploy static site to Vercel, Netlify, or GitHub Pages.

## Pitch Positioning

Do not pitch this as "ESPN for schools" as the primary framing.

Better framing:

```text
A centralized athletics information and live game system for MAT.
```

Recommended pilot framing:

```text
Pilot the platform with varsity basketball for one tournament or season.
```

Key concerns to prepare for:

- reliability during games
- maintenance ownership
- student safety/privacy
- continuity after Oliver graduates
- adoption by students, parents, coaches, and staff
