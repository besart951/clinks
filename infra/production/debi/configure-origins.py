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
rules = Path("../powersync/sync-config.yaml").read_bytes()
# The installed cutover receiver substitutes this one historical ruleset on debi.
override = Path("/srv/clinks/admin/platform-directory/directory.yaml")
legacy_rules_digest = "93e8da69cd3c102c1d7031dbcdd2a2b601e57858ffccfadebd8dfb6dfeeaa4d8"
if hashlib.sha256(rules).hexdigest() == legacy_rules_digest and override.is_file():
    rules = override.read_bytes()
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

# Compose automatically reads this release's .env alongside compose.yml.
staging = Path(".env.next")
staging.write_text(f"CLINKS_POWERSYNC_VERSION={version}\n")
staging.replace(".env")
