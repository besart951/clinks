"""Prepare release-specific origins and PowerSync mounts under the receiver's release lock."""
import hashlib
import os
from pathlib import Path
from tempfile import TemporaryDirectory

directory = Path(os.environ["CONFIG_DIR"])
api = "https://" + os.environ["API_HOST"]
jwks = api + "/.well-known/jwks.json"
origins = {
    "api.env": {"WEB_ORIGIN": "https://" + os.environ["WEB_HOST"], "API_ORIGIN": api, "TOKEN_ISSUER": api},
    "collab.env": {"TOKEN_ISSUER": api, "JWKS_URL": jwks},
    "powersync.env": {"PS_JWKS_URI": jwks},
}
for filename, values in origins.items():
    target = directory / filename
    lines = [line for line in target.read_text().splitlines() if line.partition("=")[0] not in values]
    lines.extend(f"{name}={value}" for name, value in values.items())
    staging = target.with_suffix(".env.next")
    staging.write_text("\n".join(lines) + "\n")
    staging.replace(target)

# Compose compares mount sources when deciding whether to recreate a container. Keep the
# effective service config and its sync rules together, including for a retry or rollback.
service = Path("powersync.yaml").read_bytes().replace(b"sslmode: verify-full", b"sslmode: disable")
rules = Path("sync-config.yaml").read_bytes()
version = hashlib.sha256(service + b"\0" + rules).hexdigest()
store = Path("/srv/clinks/config/powersync")
snapshot = store / version
if not snapshot.is_dir():
    store.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=store) as staging:
        for name, contents in (("service.yaml", service), ("sync-config.yaml", rules)):
            target = Path(staging, name)
            target.write_bytes(contents)
            # Bind-mounted files need to be readable by PowerSync's unprivileged container user.
            target.chmod(0o644)
        Path(staging).rename(snapshot)

print(version)
