#!/usr/bin/env python3
"""Sync Tauron eLicznik readings to local SQLite3 and push them to wh-radar D1 (/api/energy).

Requirements:
  pip install elicznik

Examples:
  python3 scripts/tauron-collector.py --days 5
  python3 scripts/tauron-collector.py --backfill-from-db --db ~/tauron-collector/tauron.db
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sqlite3
import time
import urllib.request
from pathlib import Path
from typing import Any, Iterable

SCHEMA_SQL = """
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS tauron_readings (
    site TEXT NOT NULL,
    ts TEXT NOT NULL,
    consumed REAL,
    produced REAL,
    consumed_net REAL,
    produced_net REAL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (site, ts)
);

CREATE INDEX IF NOT EXISTS idx_tauron_readings_ts ON tauron_readings(ts);
"""

UPSERT_SQL = """
INSERT INTO tauron_readings (site, ts, consumed, produced, consumed_net, produced_net, updated_at)
VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
ON CONFLICT(site, ts) DO UPDATE SET
    consumed = excluded.consumed,
    produced = excluded.produced,
    consumed_net = excluded.consumed_net,
    produced_net = excluded.produced_net,
    updated_at = datetime('now');
"""


def load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def resolve_secret(cli_secret: str | None, cli_secret_file: str | None) -> str:
    if cli_secret:
        return cli_secret.strip()
    env_secret = os.environ.get("WH_RADAR_SECRET", "").strip()
    if env_secret:
        return env_secret
    secret_file = cli_secret_file or os.environ.get("WH_RADAR_SECRET_FILE", "")
    if secret_file:
        text = Path(secret_file).read_text(encoding="utf-8")
        lines = [
            line.strip()
            for line in text.splitlines()
            if line.strip() and not line.strip().startswith("#")
        ]
        for line in lines:
            if "x-cron-secret:" in line.lower():
                idx = line.lower().index("x-cron-secret:") + len("x-cron-secret:")
                return line[idx:].strip().strip('"').strip("'")
        if len(lines) == 1:
            return lines[0]
        raise SystemExit(f"Could not find X-Cron-Secret in {secret_file}")
    raise SystemExit("Missing WH_RADAR_SECRET / --secret / --secret-file")


def iter_chunks(start: dt.date, end: dt.date, chunk_days: int) -> Iterable[tuple[dt.date, dt.date]]:
    cur = start
    step = dt.timedelta(days=chunk_days - 1)
    while cur <= end:
        chunk_end = min(cur + step, end)
        yield cur, chunk_end
        cur = chunk_end + dt.timedelta(days=1)


def to_iso(ts: object) -> str:
    return ts.isoformat(timespec="seconds") if hasattr(ts, "isoformat") else str(ts)


def push_batches(
    url: str,
    secret: str,
    site: str,
    rows: list[dict[str, Any]],
    batch_size: int = 500,
    timeout: float = 30.0,
) -> int:
    total = 0
    for i in range(0, len(rows), batch_size):
        chunk = rows[i : i + batch_size]
        body = json.dumps({"site": site, "rows": chunk}, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=body,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "X-Cron-Secret": secret,
                "User-Agent": "wh-radar-tauron-collector/1.0",
            },
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            res = json.loads(resp.read().decode("utf-8") or "{}")
            total += int(res.get("upserted", len(chunk)))
    return total


def backfill_from_db(conn: sqlite3.Connection, url: str, secret: str, site_filter: str | None) -> None:
    query = (
        "SELECT site, ts, consumed, produced, consumed_net, produced_net "
        "FROM tauron_readings "
        + ("WHERE site = ? " if site_filter else "")
        + "ORDER BY site, ts"
    )
    cur = conn.execute(query, (site_filter,) if site_filter else ())
    by_site: dict[str, list[dict[str, Any]]] = {}
    for site, ts, cons, prod, cons_net, prod_net in cur:
        by_site.setdefault(site, []).append(
            {
                "ts": ts,
                "consumed": cons,
                "produced": prod,
                "consumedNet": cons_net,
                "producedNet": prod_net,
            }
        )
    for site, rows in by_site.items():
        pushed = push_batches(url, secret, site, rows)
        print(f"Backfilled site={site}: {pushed} rows -> {url}")


def main() -> None:
    load_dotenv(Path(__file__).with_name(".env"))

    parser = argparse.ArgumentParser(description="Sync Tauron eLicznik readings to SQLite3 and wh-radar D1")
    parser.add_argument("--from", dest="date_from", help="Start date YYYY-MM-DD")
    parser.add_argument("--to", dest="date_to", help="End date YYYY-MM-DD (default: yesterday)")
    parser.add_argument("--days", type=int, default=5, help="Lookback days when --from is omitted (default: 5)")
    parser.add_argument("--chunk-days", type=int, default=14, help="Days per Tauron request during backfill")
    parser.add_argument("--sleep", type=float, default=2.0, help="Pause in seconds between chunks")
    parser.add_argument("--db", default=os.environ.get("TAURON_DB", "./tauron.db"), help="SQLite DB path")
    parser.add_argument(
        "--url",
        default=os.environ.get("WH_RADAR_ENERGY_URL", "https://wh-radar.blackrooty.workers.dev/api/energy"),
        help="wh-radar /api/energy URL",
    )
    parser.add_argument("--secret", help="X-Cron-Secret value")
    parser.add_argument("--secret-file", help="File containing X-Cron-Secret or curl config")
    parser.add_argument("--local-only", action="store_true", help="Skip pushing to wh-radar API")
    parser.add_argument("--backfill-from-db", action="store_true", help="Push existing SQLite rows to wh-radar D1")
    args = parser.parse_args()

    conn = sqlite3.connect(args.db)
    try:
        conn.executescript(SCHEMA_SQL)
        site = os.environ.get("TAURON_SITE") or None
        site_key = site or "default"

        if args.backfill_from_db:
            secret = resolve_secret(args.secret, args.secret_file)
            backfill_from_db(conn, args.url, secret, site)
            return

        import elicznik

        user = os.environ.get("TAURON_USER")
        password = os.environ.get("TAURON_PASSWORD")
        if not user or not password:
            raise SystemExit("Set TAURON_USER and TAURON_PASSWORD in environment or .env")

        secret = "" if args.local_only else resolve_secret(args.secret, args.secret_file)

        yesterday = dt.date.today() - dt.timedelta(days=1)
        end_date = dt.date.fromisoformat(args.date_to) if args.date_to else yesterday
        start_date = (
            dt.date.fromisoformat(args.date_from)
            if args.date_from
            else end_date - dt.timedelta(days=max(args.days - 1, 0))
        )
        if start_date > end_date:
            raise SystemExit(f"Invalid range: {start_date} > {end_date}")

        client_args = (user, password, site) if site else (user, password)
        all_remote_rows: list[dict[str, Any]] = []

        with elicznik.ELicznik(*client_args) as meter:
            chunks = list(iter_chunks(start_date, end_date, args.chunk_days))
            for i, (c_start, c_end) in enumerate(chunks, 1):
                readings = meter.get_readings(c_start, c_end)
                sqlite_rows = []
                for ts, cons, prod, cons_net, prod_net in readings:
                    iso = to_iso(ts)
                    sqlite_rows.append((site_key, iso, cons, prod, cons_net, prod_net))
                    all_remote_rows.append(
                        {
                            "ts": iso,
                            "consumed": cons,
                            "produced": prod,
                            "consumedNet": cons_net,
                            "producedNet": prod_net,
                        }
                    )
                with conn:
                    conn.executemany(UPSERT_SQL, sqlite_rows)
                print(f"[{i}/{len(chunks)}] {c_start}..{c_end}: {len(sqlite_rows)} rows")
                if i < len(chunks) and args.sleep > 0:
                    time.sleep(args.sleep)

        if not args.local_only and all_remote_rows:
            pushed = push_batches(args.url, secret, site_key, all_remote_rows)
            print(f"Pushed {pushed} rows to {args.url}")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
