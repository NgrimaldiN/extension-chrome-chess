#!/usr/bin/python3
"""Chrome native messaging host for No Tilt Chess.

Lets the extension start a locked Cold Turkey block, so the daily lock still
holds if the extension is disabled. Messages are JSON, length-prefixed as
Chrome's native messaging protocol requires:

  {"type": "lock", "until": <epoch ms>}  start the block locked until then
  {"type": "status"}                     report whether the block is running
"""
import json
import math
import re
import struct
import subprocess
import sys
import time

COLD_TURKEY = "/Applications/Cold Turkey Blocker.app/Contents/MacOS/Cold Turkey Blocker"
BLOCK_NAME = "Chess"
ANSI_ESCAPE = re.compile(r"\x1b\[[0-9;]*m")


def read_message():
    header = sys.stdin.buffer.read(4)
    if len(header) < 4:
        return None
    (length,) = struct.unpack("=I", header)
    return json.loads(sys.stdin.buffer.read(length))


def send_message(message):
    payload = json.dumps(message).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("=I", len(payload)))
    sys.stdout.buffer.write(payload)
    sys.stdout.buffer.flush()


def cold_turkey(*args):
    result = subprocess.run(
        [COLD_TURKEY, *args],
        capture_output=True,
        text=True,
        timeout=30,
    )
    return ANSI_ESCAPE.sub("", result.stdout + result.stderr).strip()


def block_is_running():
    return cold_turkey("-status", BLOCK_NAME).startswith("Enabled")


def lock_until(until_ms):
    minutes = math.ceil((until_ms / 1000 - time.time()) / 60)
    if minutes <= 0:
        return {"ok": False, "error": "unlock time is in the past"}

    output = cold_turkey("-start", BLOCK_NAME, "-lock", str(minutes))
    # Starting a block that is already running and locked is reported as an
    # error, but the lock the extension asked for is in place either way.
    running = block_is_running()
    return {
        "ok": running,
        "minutes": minutes,
        "running": running,
        "output": output,
    }


def handle(message):
    kind = (message or {}).get("type")
    if kind == "lock":
        return lock_until(float(message["until"]))
    if kind == "status":
        return {"ok": True, "running": block_is_running()}
    return {"ok": False, "error": "unknown message type: %s" % kind}


def main():
    try:
        send_message(handle(read_message()))
    except Exception as error:  # report every failure back to the extension
        send_message({"ok": False, "error": str(error)})


if __name__ == "__main__":
    main()
