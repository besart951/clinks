"""Offline unit tests for audit_snapshot.py using invented synthetic fixtures only."""

import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from audit_snapshot import analyze_records, main


class AuditSnapshotTests(unittest.TestCase):
    def setUp(self):
        self.records = [
            {
                "entity": "client",
                "id": "c1",
                "deleted_at": None,
                "updated_at": "2027-01-01T08:00:00+01:00",
                "data": {
                    "name": "Frau Muster 12 (Medis)",
                    "address": "",
                    "notes": "Privatnotiz",
                    "weekdays": [],
                    "visitNeeds": [
                        {"id": "n1", "label": "Morgeneinsatz", "durationMinutes": 30},
                        {"id": "n2", "label": "", "durationMinutes": 15},
                    ],
                },
            },
            {
                "entity": "client",
                "id": "c2",
                "deleted_at": "2026-12-20T10:00:00+01:00",
                "updated_at": "2026-12-20T10:00:00+01:00",
                "data": {
                    "name": "Herr Alt",
                    "weekdays": ["mo"],
                    "visitNeeds": [{"id": "n_old", "label": "Abendeinsatz", "durationMinutes": 20}],
                },
            },
            {
                "entity": "employee",
                "id": "e1",
                "deleted_at": None,
                "data": {"name": "Test Person", "role": "Pflege"},
            },
            {
                "entity": "employee",
                "id": "e2",
                "deleted_at": None,
                "data": {"name": "Springer", "role": ""},
            },
            {
                "entity": "appointment",
                "id": "a_old",
                "deleted_at": None,
                "data": {
                    "clientName": "Frau Muster 12 (Medis)",
                    "visitNeedId": "n1",
                    "date": "2026-12-31",
                    "day": "do",
                    "start": "08:00",
                    "end": "08:30",
                    "employeeId": "e1",
                },
            },
            {
                "entity": "appointment",
                "id": "a_ok",
                "deleted_at": None,
                "data": {
                    "clientName": "Frau Muster 12 (Medis)",
                    "visitNeedId": "n1",
                    "date": "2027-01-02",
                    "day": "sa",
                    "start": "08:00",
                    "end": "08:30",
                    "employeeId": "e1",
                },
            },
            {
                "entity": "appointment",
                "id": "a_arch",
                "deleted_at": None,
                "data": {
                    "clientName": "Herr Alt",
                    "visitNeedId": "n_old",
                    "date": "2027-01-03",
                    "day": "so",
                    "start": "18:00",
                    "end": "18:20",
                    "employeeId": "e2",
                },
            },
        ]

    def test_analyze_records_classifies_dirty_data_without_leaking_pii_in_summary(self):
        summary, report, draft, staff_doc = analyze_records(self.records, "2027-01-01")
        self.assertEqual(summary["active_clients"], 1)
        self.assertEqual(summary["regular_staff"], 1)
        self.assertEqual(summary["reserve_staff"], 1)
        self.assertEqual(summary["client_flags"]["salutation_in_name"], 1)
        self.assertEqual(summary["client_flags"]["digits_in_name"], 1)
        self.assertEqual(summary["client_flags"]["punctuation_in_name"], 1)
        self.assertEqual(summary["client_flags"]["four_or_more_words_in_name"], 1)
        self.assertEqual(summary["client_flags"]["keyword_in_name"], 1)
        self.assertEqual(summary["client_flags"]["missing_address"], 1)
        self.assertEqual(summary["client_flags"]["notes_need_classification"], 1)
        self.assertEqual(summary["client_flags"]["empty_weekdays"], 1)
        self.assertEqual(summary["need_summary"], {"approved_label": 1, "empty_label": 1})
        self.assertEqual(summary["appointments"]["before_from_date"], 1)
        self.assertEqual(summary["appointments"]["in_window"], 2)
        self.assertEqual(summary["appointments"]["archived_client"], 1)
        self.assertNotIn("Muster", json.dumps(summary))
        self.assertNotIn("Privatnotiz", json.dumps(summary))
        self.assertNotIn("Test Person", json.dumps(summary))
        self.assertEqual(draft["clients"][0]["salutation"], "Frau")
        self.assertFalse(draft["clients"][0]["_approved"])
        self.assertEqual(len(report["appointments"]), 1)
        self.assertEqual(len(staff_doc["reserves"]), 1)

    def test_offline_cli_writes_private_files_and_prints_only_summary(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            snap = root / "snap.json"
            out = root / "out"
            snap.write_text(json.dumps(self.records), encoding="utf-8")
            buf = io.StringIO()
            with patch(
                "sys.argv",
                ["audit_snapshot.py", "--snapshot", str(snap), "--out", str(out), "--from-date", "2027-01-01"],
            ):
                with redirect_stdout(buf):
                    main()
            printed = json.loads(buf.getvalue())
            self.assertEqual(printed["active_clients"], 1)
            self.assertTrue((out / "cleanup-report.json").is_file())
            self.assertTrue((out / "reviews.draft.json").is_file())
            self.assertTrue((out / "staff.template.json").is_file())
            self.assertNotIn("Muster", buf.getvalue())
