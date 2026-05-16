# SSN Backend MVP

This backend converts the School Sports Network app from single-browser `localStorage` sync to a shared multi-device system.

## What it does

- Stores shared site and live-game state in SQLite
- Serves a bootstrap API for the public site and operator tools
- Accepts live snapshot updates from the Unified Dashboard
- Broadcasts realtime update events over WebSockets
- Persists box scores, play-by-play, shot data, and game state across refreshes and devices

## Run

```bash
cd "/Users/oliver/Documents/School EPSN/backend"
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload --host 0.0.0.0 --port 8000
```

## Optional write protection

Set an environment variable before starting the server:

```bash
export SSN_WRITE_TOKEN="your-shared-operator-token"
```

If set, write endpoints require the browser to send `x-ssn-write-token`. For this MVP, the frontend reads the token from `localStorage.ssnWriteToken` if you want to use it.
