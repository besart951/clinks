"""Only prune successful project releases, with both live pointers protected."""
from pathlib import Path
import re
import shutil
import subprocess

keep = {p.resolve(strict=True) for p in (Path("current"), Path("previous")) if p.is_symlink()}
if not keep or not Path("current").is_symlink():
    raise RuntimeError("Missing current release")
backends, sites = map(set, zip(*[(p / "version").read_text().splitlines() for p in keep]))
for directory in Path("releases").iterdir():
    if not re.fullmatch("[0-9a-f]{40}", directory.name) or directory.is_symlink() or directory.resolve() in keep:
        continue
    backend, web = (directory / "version").read_text().splitlines()
    if not all(re.fullmatch("[0-9a-f]{64}", key) for key in (backend, web)):
        continue
    if web not in sites:
        path = Path("www") / web
        if path.is_dir() and not path.is_symlink():
            shutil.rmtree(path)
    if backend not in backends:
        subprocess.run(["docker", "image", "rm", "clinks-workspace:" + backend], check=False)
    shutil.rmtree(directory)
