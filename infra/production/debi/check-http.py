"""Probe debi's public routes without following redirects or logging responses."""

import argparse
import json
import subprocess
import time
from pathlib import Path


def fetch(url, expected):
    result = subprocess.run(
        [
            "curl",
            "--disable",
            "--silent",
            "--max-time",
            "10",
            "--max-filesize",
            "4194304",
            "--write-out",
            "\\n%{http_code}",
            "--url",
            url,
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        check=True,
    )
    body, _, status = result.stdout.rpartition(b"\n")
    if status != str(expected).encode():
        raise ValueError("HTTP status")
    return body


def signing_keys(body):
    data = json.loads(body)
    keys = data.get("keys") if isinstance(data, dict) else None
    return (
        isinstance(keys, list)
        and bool(keys)
        and all(
            isinstance(key, dict)
            and isinstance(key.get("kid"), str)
            and key["kid"]
            and key.get("kty") == "OKP"
            and key.get("crv") == "Ed25519"
            and isinstance(key.get("x"), str)
            and len(key["x"]) == 43
            and "d" not in key
            for key in keys
        )
    )


def check(url, validate=None, *, expected=200, attempts=1):
    for attempt in range(attempts):
        if attempt:
            time.sleep(2 ** (attempt - 1))
        try:
            body = fetch(url, expected)
            if validate is None or validate(body):
                return
        except (ValueError, OSError, subprocess.CalledProcessError):
            pass
    raise SystemExit(f"CLinks HTTP check failed: {url}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--wait-for-jwks", action="store_true")
    wait = parser.parse_args().wait_for_jwks
    check(
        "https://api.clinks.ch/.well-known/jwks.json",
        signing_keys,
        attempts=6 if wait else 1,
    )
    if wait:
        return
    check(
        "https://api.clinks.ch/health",
        lambda body: json.loads(body) == {"status": "ok"},
    )
    check(
        "https://codelinks.clinks.ch/",
        lambda body: body == Path("www/current/index.html").read_bytes(),
    )
    check(
        "https://www.clinks.ch/besmir/login", lambda body: b"Login | PlanerLink" in body
    )
    check("https://www.clinks.ch/workspace", expected=410)


if __name__ == "__main__":
    main()
