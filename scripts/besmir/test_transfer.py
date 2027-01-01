import unittest
from unittest.mock import Mock

from operations import SOURCE, psql
from package_rows import allocate, materialize, ref, stage
from transfer import review_queue, source_version


class TransferTests(unittest.TestCase):
    def setUp(self):
        self.bounds = {
            "s": {
                "email": "planner@example.invalid",
                "name": "Test Person",
                "role": "administrator",
            }
        }
        self.member = {
            "user_id": "u",
            "status": "active",
            "verified": True,
            "platform_access": False,
            "email": "planner@example.invalid",
            "kind": "administrator",
            "template": None,
        }
        self.person = {
            "source_id": "c",
            "first_name": "Test",
            "last_name": "Klient",
            "relations": [],
            "archived": False,
        }
        self.visit = {
            "source_id": "v",
            "client_id": "c",
            "employee_id": "s",
            "need_id": None,
            "source_date": "2026-12-02",
            "starts_at": "2026-12-02T09:00:00+01:00",
            "ends_at": "2026-12-02T09:20:00+01:00",
            "title": "Spitex-Einsatz",
            "notes": "",
            "location": "",
        }
        self.plan = {
            "clients": [self.person],
            "staff": [
                {"source_id": "s", "name": "Test Person", "reserve": False},
                {"source_id": "r", "name": "Springer", "reserve": True},
            ],
            "needs": [],
            "exceptions": [],
            "appointments": [
                self.visit,
                {**self.visit, "source_id": "reserve", "employee_id": "r"},
            ],
        }

    def test_reserve_retains_origin_and_staff_never_leaks_into_visit_title(self):
        rows, errors = stage(self.plan, self.bounds, [self.member], "2026-12-02")
        self.assertEqual(errors, [])
        regular, reserve = rows.tables["appointments"]
        self.assertEqual(regular["assignee_id"], "u")
        self.assertIsNone(reserve["assignee_id"])
        self.assertEqual(reserve["reserve_state"], "open")
        self.assertEqual(reserve["party_id"], ref("client", "c"))
        self.assertEqual(reserve["title"], "Spitex-Einsatz")
        self.assertEqual(rows.tables["spitex_visit_reserves"][0]["source_label"], "Springer")

    def test_ambiguous_verified_email_never_chooses_the_last_member(self):
        rows, issues = stage(
            self.plan, self.bounds, [self.member, {**self.member, "user_id": "second"}], "2026-12-02"
        )
        self.assertNotIn("s", rows.assignees)
        self.assertTrue(any(e["reason"] == "verified_membership_required" for e in issues))

    def test_incomplete_id_batch_never_partly_updates_the_registry(self):
        rows, _ = stage(self.plan, self.bounds, [self.member], "2026-12-02")
        registry = {"existing": "first"}
        with self.assertRaises(ValueError):
            allocate(rows, registry, lambda count: ["only-one"])
        self.assertEqual(registry, {"existing": "first"})

    def test_platform_or_unverified_user_never_counts_as_assignee(self):
        for edit in (
            {"platform_access": True},
            {"verified": False},
            {"kind": "custom", "template": "spitex.planning"},
        ):
            rows, exceptions = stage(self.plan, self.bounds, [{**self.member, **edit}], "2026-12-02")
            self.assertEqual(len(rows.tables["appointments"]), 1)
            self.assertEqual(
                {e["reason"] for e in exceptions if e["blocking"]},
                {"assignee_membership_missing", "verified_membership_required"},
            )

    def test_archived_client_only_follows_a_staged_historical_visit(self):
        self.person["archived"] = True
        self.visit["source_date"] = "2026-11-01"
        self.plan["appointments"] = [self.visit]
        rows, _ = stage(self.plan, self.bounds, [], "2026-12-02")
        self.assertEqual(rows.tables["parties"], [])
        rows, _ = stage(self.plan, self.bounds, [self.member], "2026-12-02")
        self.assertTrue(rows.tables["parties"][0]["archived"])
        self.assertEqual(rows.tables["appointments"][0]["party_id"], rows.tables["parties"][0]["id"])

    def test_each_registered_source_has_same_target_on_repeat(self):
        rows, _ = stage(self.plan, self.bounds, [self.member], "2026-12-02")
        registry = {}
        new_ids = Mock(return_value=[f"id-{i}" for i in range(len(rows.keys))])
        first = allocate(rows, registry, new_ids)
        second = allocate(rows, registry, new_ids)
        self.assertEqual(first, second)
        new_ids.assert_called_once_with(len(rows.keys))
        result = materialize(rows, first, "tenant")
        self.assertTrue(all(r["tenant_id"] == "tenant" for batch in result.values() for r in batch))
        self.assertEqual(result["appointments"][0]["party_id"], result["parties"][0]["id"])
        self.assertEqual(result["spitex_visit_reserves"][0]["id"], result["appointments"][1]["id"])

    def test_source_client_can_only_open_a_read_only_connection(self):
        self.assertIn("default_transaction_read_only=on", " ".join(psql(SOURCE)))
        with self.assertRaises(ValueError):
            psql(SOURCE, False)

    def test_source_drift_uses_tombstones_but_ignores_planner_layout(self):
        row = {"id": "x", "entity": "appointment", "data": {}, "deleted_at": None}
        self.assertNotEqual(source_version([row]), source_version([{**row, "deleted_at": "2026-12-01"}]))
        self.assertEqual(source_version([row]), source_version([row, {"entity": "planner_settings"}]))

    def test_historical_unresolved_visits_only_leave_an_exception_code(self):
        row = {
            "entity": "appointment",
            "id": "a",
            "data": {"date": "2026-05-01", "clientName": "Test"},
            "deleted_at": None,
        }
        log = [{"entity": "appointment", "source_id": "a", "blocking": False}]
        self.assertEqual(review_queue([row], log, "2026-12-02"), [])

    def test_supports_spitex_lead_and_planning_roles(self):
        for role in ("spitex.lead", "spitex.planning", "spitex.care"):
            bindings = {"s": {"email": "planner@example.invalid", "name": "Test Person", "role": role}}
            member = {**self.member, "kind": "custom", "template": role}
            rows, errors = stage(self.plan, bindings, [member], "2026-12-02")
            self.assertEqual(errors, [])
            self.assertEqual(rows.assignees["s"], "u")

    def test_from_date_excludes_older_visits_and_reconciles_100_percent(self):
        from mapping import build_plan
        from transfer_package import package_counts

        records = [
            {
                "entity": "client",
                "id": "c",
                "deleted_at": None,
                "data": {
                    "name": "Frau Beispiel",
                    "weekdays": ["fr", "sa"],
                    "visitNeeds": [{"id": "n", "label": "Morgeneinsatz", "durationMinutes": 30}],
                },
            },
            {"entity": "employee", "id": "s", "deleted_at": None, "data": {"name": "Test Person"}},
            {
                "entity": "appointment",
                "id": "old",
                "deleted_at": None,
                "data": {
                    "clientName": "Frau Beispiel",
                    "visitNeedId": "n",
                    "visitNeedLabel": "Morgeneinsatz",
                    "date": "2026-12-31",
                    "day": "do",
                    "start": "08:00",
                    "end": "08:30",
                    "employeeId": "s",
                },
            },
            {
                "entity": "appointment",
                "id": "new",
                "deleted_at": None,
                "data": {
                    "clientName": "Frau Beispiel",
                    "visitNeedId": "n",
                    "visitNeedLabel": "Morgeneinsatz",
                    "date": "2027-01-02",
                    "day": "sa",
                    "start": "08:00",
                    "end": "08:30",
                    "employeeId": "s",
                },
            },
        ]
        mapping = build_plan(records, cutoff="2027-01-01", from_date="2027-01-01")
        rows, exceptions = stage(mapping, self.bounds, [self.member], "2027-01-01")
        counts = package_counts(records, mapping, rows, "2027-01-01", exceptions)
        self.assertEqual(counts["excluded_before_from_date"], 1)
        self.assertEqual(counts["import_visits"], 1)
        self.assertEqual(rows.tables["appointments"][0]["title"], "Morgeneinsatz")
