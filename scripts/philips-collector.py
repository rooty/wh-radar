#!/usr/bin/env python3
"""Poll a Philips Air Performer / AirPurifier via local CoAP (UDP 5683), push telemetry
to wh-radar, and optionally execute queued remote control commands from /api/indoor/commands.

Requirements:
  pip install aioairctrl

Examples:
  WH_RADAR_SECRET=... python3 scripts/philips-collector.py --host 192.168.0.101 --once
  python3 scripts/philips-collector.py --host 192.168.0.101 --secret-file ~/.secret --poll-commands
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import shutil
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any


def read_host_health() -> dict[str, Any] | None:
    cpu_temp: float | None = None
    uptime_sec: int | None = None
    disk_free_pct: int | None = None
    load_1m: float | None = None

    thermal = Path("/sys/class/thermal/thermal_zone0/temp")
    try:
        if thermal.exists():
            raw = float(thermal.read_text(encoding="utf-8").strip())
            cpu_temp = round(raw / 1000.0 if raw > 200 else raw, 1)
    except (OSError, ValueError):
        pass

    uptime_path = Path("/proc/uptime")
    try:
        if uptime_path.exists():
            first = uptime_path.read_text(encoding="utf-8").split()[0]
            uptime_sec = max(0, int(float(first)))
    except (OSError, ValueError, IndexError):
        pass

    try:
        if hasattr(os, "getloadavg"):
            load_1m = round(os.getloadavg()[0], 2)
    except OSError:
        pass

    try:
        usage = shutil.disk_usage("/")
        if usage.total > 0:
            disk_free_pct = max(0, min(100, round((usage.free / usage.total) * 100)))
    except OSError:
        pass

    data = {
        k: v
        for k, v in (
            ("cpuTempC", cpu_temp),
            ("uptimeSec", uptime_sec),
            ("diskFreePct", disk_free_pct),
            ("load1m", load_1m),
        )
        if v is not None
    }
    return data or None


async def _shutdown_client(client: Any) -> None:
    shutdown = getattr(client, "shutdown", None)
    if callable(shutdown):
        res = shutdown()
        if asyncio.iscoroutine(res):
            await res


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
        await _shutdown_client(client)


async def send_philips_control(host: str, values: dict[str, Any], timeout: float = 12.0) -> bool:
    from aioairctrl import CoAPClient

    client = await asyncio.wait_for(CoAPClient.create(host), timeout=timeout)
    try:
        return bool(await asyncio.wait_for(client.set_control_values(data=values), timeout=timeout))
    finally:
        await _shutdown_client(client)


def http_json(
    url: str,
    secret: str,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
    timeout: float = 15.0,
) -> dict[str, Any]:
    data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {
        "X-Cron-Secret": secret,
        "User-Agent": "wh-radar-philips-collector/1.1",
    }
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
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


async def push_telemetry(host: str, url: str, secret: str, timeout: float, dry_run: bool) -> str | None:
    status = await fetch_philips_status(host, timeout=timeout)
    host_health = read_host_health()
    if host_health:
        status = {**status, "hostHealth": host_health}
    if dry_run:
        print(json.dumps(status, ensure_ascii=False, indent=2))
        return None
    result = await asyncio.to_thread(http_json, url, secret, "POST", status, timeout)
    reading = result.get("reading", {})
    print(
        f"ok room={reading.get('roomName')} model={reading.get('model')} "
        f"power={reading.get('powerOn')} fn={reading.get('functionMode')} fan={reading.get('fanMode')} "
        f"temp={reading.get('temperature')}C hum={reading.get('humidity')}% "
        f"pm25={reading.get('pm25')} iai={reading.get('allergenIndex')}",
        flush=True,
    )
    device_id = reading.get("deviceId")
    return str(device_id) if device_id else None


async def process_pending_commands(
    host: str,
    base_url: str,
    secret: str,
    timeout: float,
    device_id: str | None = None,
) -> bool:
    cmd_url = f"{base_url.rstrip('/')}/commands"
    if device_id:
        cmd_url = f"{cmd_url}?deviceId={device_id}"
    res = await asyncio.to_thread(http_json, cmd_url, secret, "GET", None, timeout)
    commands = res.get("commands") or []
    if not commands:
        return False

    applied_any = False
    for cmd in commands:
        cmd_id = cmd.get("id")
        payload = cmd.get("payload")
        action = cmd.get("action")
        if not isinstance(cmd_id, int) or not isinstance(payload, dict):
            continue

        ok = False
        err_msg: str | None = None
        try:
            ok = await send_philips_control(host, payload, timeout=timeout)
            if not ok:
                err_msg = "coap_rejected"
        except Exception as exc:  # noqa: BLE001
            err_msg = str(exc)[:180]

        ack_url = f"{base_url.rstrip('/')}/commands/{cmd_id}/ack"
        await asyncio.to_thread(
            http_json,
            ack_url,
            secret,
            "POST",
            {"status": "done" if ok else "failed", "error": err_msg},
            timeout,
        )
        print(
            f"[cmd] id={cmd_id} action={action} ok={ok}" + (f" err={err_msg}" if err_msg else ""),
            flush=True,
        )
        if ok:
            applied_any = True

    return applied_any


async def main_async(args: argparse.Namespace) -> int:
    secret = "" if args.dry_run else resolve_secret(args)
    if args.once or args.dry_run:
        await push_telemetry(args.host, args.url, secret, args.timeout, args.dry_run)
        return 0

    telemetry_interval = max(30, args.interval)
    cmd_interval = max(5, args.command_interval)
    last_push = 0.0
    known_device_id: str | None = None

    while True:
        now = time.monotonic()
        should_push = (now - last_push) >= telemetry_interval

        if args.poll_commands:
            try:
                applied = await process_pending_commands(
                    args.host, args.url, secret, args.timeout, known_device_id
                )
                if applied:
                    await asyncio.sleep(1.5)
                    should_push = True
            except (OSError, urllib.error.URLError, asyncio.TimeoutError, RuntimeError) as exc:
                print(f"[warn] command poll error: {exc}", file=sys.stderr, flush=True)

        if should_push:
            try:
                pushed_id = await push_telemetry(args.host, args.url, secret, args.timeout, False)
                if pushed_id:
                    known_device_id = pushed_id
                last_push = time.monotonic()
            except (OSError, urllib.error.URLError, asyncio.TimeoutError, RuntimeError) as exc:
                print(f"[warn] collector error: {exc}", file=sys.stderr, flush=True)
                last_push = time.monotonic() - telemetry_interval + 30

        sleep_for = cmd_interval if args.poll_commands else telemetry_interval
        await asyncio.sleep(sleep_for)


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
    parser.add_argument("--interval", type=int, default=300, help="Telemetry interval in seconds (default: 300)")
    parser.add_argument(
        "--poll-commands",
        action="store_true",
        help="Poll /api/indoor/commands and execute CoAP control commands on the purifier",
    )
    parser.add_argument(
        "--command-interval",
        type=int,
        default=15,
        help="Command queue polling interval in seconds when --poll-commands is enabled (default: 15)",
    )
    parser.add_argument("--timeout", type=float, default=12.0, help="CoAP/HTTP timeout in seconds")
    parser.add_argument("--once", action="store_true", help="Fetch and push once, then exit")
    parser.add_argument("--dry-run", action="store_true", help="Print Philips JSON without posting")
    return parser.parse_args()


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main_async(parse_args())))
