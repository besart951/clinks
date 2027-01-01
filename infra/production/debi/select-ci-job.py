"""Select the oldest eligible queued CLinks CI job for an ephemeral zep KVM runner."""

import json
import re
import sys

REPO = "besart951/clinks"
WORKFLOW_PATH = ".github/workflows/quality.yml"
ALLOWED_EVENTS = {"push", "pull_request", "schedule", "workflow_dispatch"}
LABEL_PATTERN = re.compile(
    r"^clinks-ci-([0-9]+)-([0-9]+)-(ui-plan|verify|integration|e2e|e2e-remote)$"
)
SIZING = {
    "ui-plan": (2, 2048),
    "verify": (4, 6144),
    "integration": (4, 6144),
    "e2e": (4, 6144),
    "e2e-remote": (4, 6144),
}


def select_job(payload):
    runs = payload.get("runs") or []
    jobs_by_run = payload.get("jobs_by_run") or {}
    claimed = {str(item) for item in (payload.get("claimed") or [])}

    candidates = []
    for run in runs:
        if run.get("path") != WORKFLOW_PATH:
            continue
        if run.get("status") == "completed":
            continue
        event = run.get("event")
        if event not in ALLOWED_EVENTS:
            continue
        if event == "pull_request":
            head_repo = run.get("head_repository")
            if not isinstance(head_repo, dict) or head_repo.get("full_name") != REPO:
                continue

        run_id = run.get("id")
        if run_id is None:
            continue
        run_id_str = str(run_id)
        run_attempt = run.get("run_attempt")

        for job in jobs_by_run.get(run_id_str) or []:
            if job.get("status") != "queued":
                continue
            if job.get("name") == "Deploy to debi":
                continue
            job_id = job.get("id")
            if not isinstance(job_id, int) or str(job_id) in claimed:
                continue

            labels = job.get("labels") or []
            matches = [
                m
                for label in labels
                if isinstance(label, str) and (m := LABEL_PATTERN.match(label))
            ]
            if len(matches) != 1:
                continue
            match = matches[0]
            label_run_id, label_attempt, slug = match.groups()
            if label_run_id != run_id_str:
                continue
            if run_attempt is not None and label_attempt != str(run_attempt):
                continue

            vcpus, ram_mb = SIZING[slug]
            candidates.append((job_id, run_id_str, match.group(0), vcpus, ram_mb))

    if not candidates:
        return None
    job_id, run_id_str, label, vcpus, ram_mb = min(candidates, key=lambda item: item[0])
    return f"{run_id_str} {job_id} {label} {vcpus} {ram_mb}"


def main():
    payload = json.load(sys.stdin)
    selected = select_job(payload)
    if selected:
        print(selected)


if __name__ == "__main__":
    main()
