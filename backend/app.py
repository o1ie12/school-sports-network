from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware


BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = Path(__file__).resolve().parent / "ssn.db"
WRITE_TOKEN = os.getenv("SSN_WRITE_TOKEN", "").strip()

DOCUMENT_DEFAULTS = {
    "gameMetrics": {},
    "gameShots": {},
}

SEED_FILES = {
    "teams": DATA_DIR / "teams.json",
    "players": DATA_DIR / "players.json",
    "games": DATA_DIR / "games.json",
    "gamecast": DATA_DIR / "gamecast.json",
    "boxScores": DATA_DIR / "boxscores.json",
    "articles": DATA_DIR / "articles.json",
    "trending": DATA_DIR / "trending.json",
}


app = FastAPI(title="School Sports Network Backend", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class ConnectionManager:
    def __init__(self) -> None:
        self.connections: list[WebSocket] = []

    async def connect(self, socket: WebSocket) -> None:
        await socket.accept()
        self.connections.append(socket)

    def disconnect(self, socket: WebSocket) -> None:
        if socket in self.connections:
            self.connections.remove(socket)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        stale: list[WebSocket] = []
        for socket in self.connections:
            try:
                await socket.send_json(payload)
            except Exception:
                stale.append(socket)

        for socket in stale:
            self.disconnect(socket)


manager = ConnectionManager()


@contextmanager
def db() -> sqlite3.Connection:
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    try:
        yield connection
        connection.commit()
    finally:
        connection.close()


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def init_db() -> None:
    with db() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS documents (
              key TEXT PRIMARY KEY,
              payload TEXT NOT NULL,
              updated_at TEXT NOT NULL
            )
            """
        )

        count = connection.execute("SELECT COUNT(*) AS total FROM documents").fetchone()["total"]
        if count == 0:
            for key, path in SEED_FILES.items():
                payload = json.loads(path.read_text(encoding="utf-8"))
                write_document(connection, key, payload)

            for key, payload in DOCUMENT_DEFAULTS.items():
                write_document(connection, key, payload)


def write_document(connection: sqlite3.Connection, key: str, payload: Any) -> None:
    connection.execute(
        """
        INSERT INTO documents (key, payload, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          payload = excluded.payload,
          updated_at = excluded.updated_at
        """,
        (key, json.dumps(payload), utc_now()),
    )


def read_document(connection: sqlite3.Connection, key: str, fallback: Any) -> Any:
    row = connection.execute("SELECT payload FROM documents WHERE key = ?", (key,)).fetchone()
    if not row:
        return fallback
    return json.loads(row["payload"])


def require_write_token(token: str | None) -> None:
    if not WRITE_TOKEN:
        return

    if token != WRITE_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid write token.")


def compute_bootstrap(connection: sqlite3.Connection) -> dict[str, Any]:
    payload: dict[str, Any] = {}
    for key in [*SEED_FILES.keys(), *DOCUMENT_DEFAULTS.keys()]:
        fallback = [] if key in {"teams", "players", "games", "articles", "trending"} else {}
        payload[key] = read_document(connection, key, fallback)
    return payload


@app.on_event("startup")
def startup() -> None:
    init_db()


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "mode": "sqlite",
        "dbPath": str(DB_PATH),
        "writeProtected": bool(WRITE_TOKEN),
    }


@app.get("/api/bootstrap")
def bootstrap() -> dict[str, Any]:
    with db() as connection:
        return compute_bootstrap(connection)


@app.post("/api/live/snapshot")
async def save_live_snapshot(
    payload: dict[str, Any],
    x_ssn_write_token: str | None = Header(default=None),
) -> dict[str, Any]:
    require_write_token(x_ssn_write_token)

    with db() as connection:
        for key in ["games", "boxScores", "gamecast", "gameShots", "gameMetrics"]:
            if key in payload:
                write_document(connection, key, payload[key])

        data = compute_bootstrap(connection)

    await manager.broadcast({"type": "state_changed", "scope": "live"})
    return {"ok": True, "data": data}


@app.post("/api/boxscores/{game_id}")
async def save_box_scores(
    game_id: str,
    payload: dict[str, Any],
    x_ssn_write_token: str | None = Header(default=None),
) -> dict[str, Any]:
    require_write_token(x_ssn_write_token)
    rows = payload.get("rows", [])

    with db() as connection:
        box_scores = read_document(connection, "boxScores", {})
        games = read_document(connection, "games", [])
        box_scores[game_id] = rows

        if isinstance(games, list):
            updated_games = []
            for game in games:
                if game.get("id") != game_id:
                    updated_games.append(game)
                    continue

                sorted_pts = sorted(rows, key=lambda row: row.get("pts", 0), reverse=True)
                sorted_reb = sorted(rows, key=lambda row: row.get("reb", 0), reverse=True)
                leaders = game.get("leaders", "")
                if sorted_pts and sorted_reb:
                    leaders = f"{sorted_pts[0].get('player') or sorted_pts[0].get('playerId')} {sorted_pts[0].get('pts', 0)} PTS, {sorted_reb[0].get('player') or sorted_reb[0].get('playerId')} {sorted_reb[0].get('reb', 0)} REB"
                updated_games.append({**game, "leaders": leaders})
            games = updated_games

        write_document(connection, "boxScores", box_scores)
        write_document(connection, "games", games)

    await manager.broadcast({"type": "state_changed", "scope": "boxScores", "gameId": game_id})
    return {"ok": True}


@app.post("/api/admin/content")
async def save_admin_content(
    payload: dict[str, Any],
    x_ssn_write_token: str | None = Header(default=None),
) -> dict[str, Any]:
    require_write_token(x_ssn_write_token)

    allowed = {"teams", "players", "gamecast", "articles", "trending", "games", "boxScores", "gameMetrics", "gameShots"}
    with db() as connection:
        for key, value in payload.items():
            if key in allowed:
                write_document(connection, key, value)

    await manager.broadcast({"type": "state_changed", "scope": "admin"})
    return {"ok": True}


@app.websocket("/ws/live")
async def live_updates(socket: WebSocket) -> None:
    await manager.connect(socket)
    try:
        await socket.send_json({"type": "connected", "at": utc_now()})
        while True:
            await socket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(socket)
    except Exception:
        manager.disconnect(socket)
