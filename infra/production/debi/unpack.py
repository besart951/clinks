"""Unpack a release from the forced SSH command. Only plain files may enter a release."""
from pathlib import Path
import shutil
import sys
import tarfile

site = sys.argv[1] == "site"
limit = (160 if site else 900) * 1024**2
allowed = {"SHA256SUMS", "version", "backend.zst", "site.zst", "powersync.yaml", "sync-config.yaml", "vps.yml"}
with tarfile.open(fileobj=sys.stdin.buffer, mode="r|") as tar:
    for index, entry in enumerate(tar):
        path = Path(entry.name)
        if index > 8000 or path.is_absolute() or ".." in path.parts:
            raise ValueError("Invalid path")
        if entry.isdir():
            continue
        if not entry.isfile() or (not site and str(path) not in allowed):
            raise ValueError("Unexpected release entry")
        limit -= entry.size
        if limit < 0:
            raise ValueError("Oversized release")
        path.parent.mkdir(parents=True, exist_ok=True)
        with tar.extractfile(entry) as source, path.open("xb") as target:
            shutil.copyfileobj(source, target)
