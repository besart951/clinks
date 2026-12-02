"""Database boundaries for the one-way Homecare24 transfer. Runs locally on debi."""

import base64
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path
from uuid import UUID

ROOT = Path("/srv/clinks/admin/homecare24-transfer")


def tenant_id():
    """Read the operator-pinned target UUID, independent of the source snapshot."""
    return str(UUID((ROOT / "tenant-id").read_text().strip()))


SOURCE = "besmir-postgres-1"
LIVE = "clinks-storage-postgres-1"
SANDBOX = "clinks-homecare-transfer-rehearsal"
LEGACY = Path("/srv/clinks/admin/homecare24-preview")


def canonical(value):
    return json.dumps(
        value,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False,
    )


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def private_json(path, value):
    """Publish complete, owner-only files, also on interrupted preparations."""
    path = Path(path)
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=path.parent, delete=False
    ) as tmp:
        try:
            json.dump(value, tmp, ensure_ascii=False, indent=2)
            tmp.flush()
            os.fsync(tmp.fileno())
            tmp.close()
            os.replace(tmp.name, path)
        finally:
            Path(tmp.name).unlink(missing_ok=True)


def psql(box, read_only=True):
    if box not in (SOURCE, LIVE, SANDBOX) or (box == SOURCE and not read_only):
        raise ValueError("Forbidden database destination")
    user, db = ("besmir", "besmir") if box == SOURCE else ("postgres", "clinks")
    opts = "-c lock_timeout=3s -c statement_timeout=60s -c timezone=UTC"
    if read_only:
        opts += " -c default_transaction_read_only=on"
    return [
        "docker",
        "exec",
        "-i",
        "-e",
        "PGOPTIONS=" + opts,
        box,
        "psql",
        "-XqAt",
        "-v",
        "ON_ERROR_STOP=1",
        "-v",
        "VERBOSITY=sqlstate",
        "-U",
        user,
        "-d",
        db,
    ]


def read(box, sql):
    data = (
        "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSHOW transaction_read_only;\n"
        + sql
        + "\nCOMMIT;\n"
    )
    res = subprocess.run(
        psql(box), input=data, capture_output=True, text=True, check=False
    )
    if res.returncode:
        raise RuntimeError(
            "Read-only database query failed: " + res.stderr.strip()[-300:]
        )
    rows = res.stdout.splitlines()
    if not rows or rows[0] != "on":
        raise RuntimeError("Database did not confirm read-only mode")
    return rows[1:]


def snapshot():
    sql = """SELECT jsonb_build_object('entity',entity,'id',id,'data',data,'deleted_at',deleted_at,
      'created_at',created_at,'updated_at',updated_at,'version_hlc',version_hlc)::text
      FROM public.sync_records ORDER BY entity COLLATE "C", id COLLATE "C";"""
    return [json.loads(row) for row in read(SOURCE, sql)]


def ensure_sandbox():
    data = json.loads(subprocess.check_output(["docker", "inspect", SANDBOX]))[0]
    if (
        data["HostConfig"]["NetworkMode"] != "none"
        or data["Config"]["Labels"].get("ch.clinks.homecare-rehearsal") != "true"
    ):
        raise RuntimeError("Expected isolated, labelled rehearsal database")


def target_state(box):
    tenant = tenant_id()
    query = f"""WITH t AS (SELECT id,name,time_zone FROM tenants WHERE id='{tenant}'),
    members AS (SELECT m.user_id,m.status,m.platform_access,r.kind,r.template,
      lower(u.email::text) AS email,u.email_verified_at IS NOT NULL AS verified
      FROM memberships m JOIN t ON t.id=m.tenant_id JOIN users u ON u.id=m.user_id
      JOIN roles r ON r.id=m.role_id AND r.tenant_id=m.tenant_id)
    SELECT jsonb_build_object('tenant', (SELECT to_jsonb(t) FROM t),
      'members',coalesce((SELECT jsonb_agg(to_jsonb(members) ORDER BY user_id) FROM members),'[]'),
      'parties',coalesce((SELECT jsonb_agg(jsonb_build_array(p.id,p.revision) ORDER BY p.id)
             FROM parties p JOIN t ON t.id=p.tenant_id),'[]'),
      'appointments',coalesce((SELECT jsonb_agg(jsonb_build_array(a.id,a.revision) ORDER BY a.id)
             FROM appointments a JOIN t ON t.id=a.tenant_id),'[]'),
      'releases',coalesce((SELECT jsonb_agg(week_start ORDER BY week_start) FROM spitex_week_releases
             JOIN t ON t.id=tenant_id),'[]'))::text;"""
    out = json.loads(read(box, query)[0])
    if out["tenant"] != {
        "id": tenant,
        "name": "Homecare24",
        "time_zone": "Europe/Zurich",
    }:
        raise RuntimeError("Wrong target tenant or timezone")
    return out


def encoded(value):
    return base64.b64encode(canonical(value).encode()).decode("ascii")


def transact(box, payload, source_check):
    if box == SANDBOX:
        ensure_sandbox()
    elif box != LIVE:
        raise ValueError("Invalid target")
    script = Path(__file__).with_name("load.sql").read_text()
    # Data travels on STDIN and only base64's alphabet can enter the COPY control stream.
    script = script.replace(
        "-- TRANSFER PAYLOAD",
        "COPY payload_text FROM STDIN;\n" + encoded(payload) + "\n\\.\n",
    )
    with tempfile.TemporaryFile(mode="w+", encoding="utf-8") as errors:
        process = subprocess.Popen(
            psql(box, False),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=errors,
            text=True,
        )
        try:
            process.stdin.write(script + "\n\\echo READY_TO_COMMIT\n")
            process.stdin.flush()
            for line in process.stdout:
                if line.strip() == "READY_TO_COMMIT":
                    break
            else:
                raise RuntimeError("Target rejected the transaction")
            source_check()
            process.stdin.write("COMMIT;\n")
            process.stdin.close()
            if process.wait() != 0:
                raise RuntimeError(
                    "Commit failed; inspect the target receipt before retrying"
                )
        except BaseException as err:
            # Closing a psql session without COMMIT rolls its transaction back.
            if not process.stdin.closed:
                try:
                    process.stdin.close()
                except BrokenPipeError:
                    pass
            process.wait()
            errors.seek(0)
            msg = errors.read().splitlines()
            if msg and process.returncode:
                raise RuntimeError(
                    "Transfer failed, database diagnostic: " + msg[-1][:120]
                ) from err
            raise
