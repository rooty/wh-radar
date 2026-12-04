#!/usr/bin/env python3
"""Poll a Philips Air Performer / AirPurifier via local CoAP (UDP 5683) and push telemetry to wh-radar.

Requirements:
  pip install aioairctrl
  (or run via: uv run --with aioairctrl scripts/philips-collector.py ...)

Examples:
  WH_RADAR_SECRET=... python3 scripts/philips-collector.py --host 192.168.0.101 --once
  WH_RADAR_SECRET_FILE=/etc/wh-radar/secret python3 scripts/philips-collector.py --host 192.168.0.101 --interval 300
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any


async def fetch_philips_status(host: str, timeout: float = 12.0) -> dict[str, Any]:
    from aioairctrl import CoAPClient

    client = await asyncio.wait_for(CoAPClient.create(host), timeout=timeout)
    try:
        try:
            status, _max_age = await asyncio.wait_for(client.get_status(), timeout=timeout)
            if isinstance(status, dict) and status:
                return status
        except asyncio.TimeoutError:
            pass

        # Некоторые ревизии прошивок игнорируют unobserved GET и отдают статус только через Observe
        async def first_observe() -> dict[str, Any]:
            async for status in client.observe_status():
                if isinstance(status, dict) and status:
                    return status
            raise RuntimeError("Empty observe stream")

        return await asyncio.wait_for(first_observe(), timeout=timeout)
    finally:
        shutdown = getattr(client, "shutdown", None)
        if callable(shutdown):
            res = shutdown()
            if asyncio.iscoroutine(res):
                await res


def post_to_wh_radar(url: str, secret: str, payload: dict[str, Any], timeout: float = 15.0) -> dict[str, Any]:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Cron-Secret": secret,
            "User-Agent": "wh-radar-philips-collector/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        body = resp.read().decode("utf-8")
        return json.loads(body) if body else {"ok": True}


def resolve_secret(args: argparse.Namespace) -> str:
    if args.secret:
        return args.secret.strip()
    env_secret = os.environ.get("WH_RADAR_SECRET", "").strip()
    if env_secret:
        return env_secret
    secret_file = args.secret_file or os.environ.get("WH_RADAR_SECRET_FILE", "")
    if secret_file:
        text = Path(secret_file).read_text(encoding="utf-8")
        lines = [
            line.strip()
            for line in text.splitlines()
            if line.strip() and not line.strip().startswith("#")
        ]
        # Сначала ищем строку вида `header = "X-Cron-Secret: ..."` в curl config
        for line in lines:
            if "x-cron-secret:" in line.lower():
                idx = line.lower().index("x-cron-secret:") + len("x-cron-secret:")
                return line[idx:].strip().strip('"').strip("'")
        if len(lines) == 1:
            return lines[0]
        raise SystemExit(f"Could not find X-Cron-Secret in {secret_file}")
    raise SystemExit("Missing WH_RADAR_SECRET / --secret / --secret-file")


async def run_once(host: str, url: str, secret: str, timeout: float, dry_run: bool) -> int:
    status = await fetch_philips_status(host, timeout=timeout)
    if dry_run:
        print(json.dumps(status, ensure_ascii=False, indent=2))
        return 0
    result = post_to_wh_radar(url, secret, status, timeout=timeout)
    reading = result.get("reading", {})
    print(
        f"ok room={reading.get('roomName')} model={reading.get('model')} "
        f"temp={reading.get('temperature')}C hum={reading.get('humidity')}% "
        f"pm25={reading.get('pm25')} iai={reading.get('allergenIndex')}"
    )
    return 0


async def main_async(args: argparse.Namespace) -> int:
    secret = "" if args.dry_run else resolve_secret(args)
    if args.once or args.dry_run:
        return await run_once(args.host, args.url, secret, args.timeout, args.dry_run)

    while True:
        try:
            await run_once(args.host, args.url, secret, args.timeout, False)
        except (OSError, urllib.error.URLError, asyncio.TimeoutError, RuntimeError) as exc:
            print(f"[warn] collector error: {exc}", file=sys.stderr)
        await asyncio.sleep(max(30, args.interval))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Push Philips Air Performer local CoAP metrics to wh-radar")
    parser.add_argument(
        "--host",
        default=os.environ.get("PHILIPS_HOST", "192.168.0.101"),
        help="Philips Air Performer LAN IP (default: env PHILIPS_HOST or 192.168.0.101)",
    )
    parser.add_argument(
        "--url",
        default=os.environ.get("WH_RADAR_URL", "https://wh-radar.blackrooty.workers.dev/api/indoor"),
        help="Target wh-radar /api/indoor URL",
    )
    parser.add_argument("--secret", help="X-Cron-Secret value")
    parser.add_argument("--secret-file", help="File containing secret or curl header line")
    parser.add_argument("--interval", type=int, default=300, help="Polling interval in seconds (default: 300)")
    parser.add_argument("--timeout", type=float, default=12.0, help="CoAP/HTTP timeout in seconds")
    parser.add_argument("--once", action="store_true", help="Fetch and push once, then exit")
    parser.add_argument("--dry-run", action="store_true", help="Print Philips JSON without posting")
    return parser.parse_args()


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main_async(parse_args())))
