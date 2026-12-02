"""Business invariants for the one-way Besmir transfer; all examples are invented."""

import copy
import unittest

from mapping import build_plan, need_evidence, need_key, source_hash

CUT = "2026-12-02"


def record(entity, source_id, data, deleted=None):
    return {
        "entity": entity,
        "id": source_id,
        "data": data,
        "deleted_at": deleted,
        "updated_at": "2026-11-23T14:00:00+01:00",
    }


def client(cid="p", name="Frau Beispiel", need_id="n", deleted=None, **overrides):
    data = {"name": name, "weekdays": ["mi", "do"], "visitNeeds": [{"id": need_id, "durationMinutes": 30}]}
    return record("client", cid, {**data, **overrides}, deleted)


def visit(name="Frau Beispiel", **overrides):
    data = {
        "clientName": name,
        "visitNeedId": "n",
        "date": CUT,
        "start": "08:20",
        "end": "08:50",
        "employeeId": "e",
    }
    return record("appointment", "v", {**data, **overrides})


def staff(name="Ausgedachte Fachperson"):
    return record("employee", "e", {"name": name})


def plan(*rows, **decisions):
    return build_plan(rows, cutoff=CUT, decisions=decisions)


def review(row, **values):
    return {"source_id": row["id"], "expected_hash": source_hash(row["data"]), **values}


class MappingTests(unittest.TestCase):
    def test_surname_salutation_idempotency_and_uuid_independent_source_refs(self):
        rows = [client(), staff(), visit()]
        unchanged = copy.deepcopy(rows)
        p = plan(*rows)
        self.assertEqual(rows, unchanged)
        self.assertEqual(p, plan(*reversed(rows)))
        (person,) = p["clients"]
        self.assertEqual(
            (person["salutation"], person["first_name"], person["last_name"]), ("Frau", "", "Beispiel")
        )
        (appt,) = p["appointments"]
        self.assertEqual(
            (appt["client_id"], appt["employee_id"], appt["starts_at"]),
            ("p", "e", "2026-12-02T08:20:00+01:00"),
        )
        self.assertEqual(appt["title"], "Spitex-Einsatz")
        self.assertFalse(p["exceptions"])

    def test_review_binds_original_and_preserves_unicode_names_and_salutation(self):
        c = client(name="Frau Anne-Marie D’Exemple")
        old = {
            "source_id": "p",
            "original": c["data"]["name"],
            "first_name": "Anne-Marie",
            "last_name": "D’Exemple",
        }
        self.assertFalse(plan(c, names=[old])["clients"])
        self.assertFalse(plan(c, names=[{**old, "approved": True, "original": "andere Quelle"}])["clients"])
        result = plan(c, names=[{**old, "approved": True}])["clients"][0]
        self.assertEqual((result["first_name"], result["last_name"]), ("Anne-Marie", "D’Exemple"))
        current = review(c, first_name="Anne-Marie", last_name="D’Exemple")
        changed = client(name=c["data"]["name"], notes="new")
        self.assertEqual(plan(changed, clients=[current])["exceptions"][0]["reason"], "stale_review")

    def test_unknown_historical_identities_only_logged_unknown_future_blocks(self):
        for dt, blocking in [("2026-11-24", False), (CUT, True)]:
            p = plan(client(), staff(), visit(visitNeedId="absent", date=dt))
            self.assertFalse(p["appointments"])
            self.assertEqual(
                p["exceptions"],
                [
                    {
                        "entity": "appointment",
                        "source_id": "v",
                        "date": dt,
                        "reason": "no_unique_need",
                        "blocking": blocking,
                    }
                ],
            )

    def test_archived_history_and_corroboration_guard(self):
        archived = client(deleted="2026-12-01T10:00:00+01:00")
        p = plan(archived, staff(), visit(date="2026-11-25"))
        self.assertTrue(p["clients"][0]["archived"])
        self.assertEqual(len(p["appointments"]), 1)
        self.assertFalse(plan(archived, staff(), visit())["clients"])
        self.assertEqual(
            plan(archived, staff(), visit())["exceptions"][0]["reason"], "client_archived_on_service_date"
        )
        p = plan(archived, client("other", "Frau Andere"), staff(), visit())
        self.assertEqual(p["exceptions"][-1]["reason"], "ambiguous_need")
        p = plan(client(), staff(), visit("Frau Andere"))
        self.assertEqual(p["exceptions"][-1]["reason"], "need_and_name_disagree")

    def test_reviewing_a_visit_requires_current_source_visit_and_client(self):
        c = client()
        v = visit(name="Kurzbezeichnung", visitNeedId=None)
        choice = review(v, client_id="p", client_hash=source_hash(c["data"]))
        self.assertEqual(plan(c, v, staff(), appointments=[choice])["appointments"][0]["client_id"], "p")
        bad = {**choice, "client_hash": "outdated"}
        self.assertEqual(
            plan(c, v, staff(), appointments=[bad])["exceptions"][-1]["reason"], "stale_client_review"
        )

    def test_relatives_phone_and_visit_address_do_not_become_patient_fields(self):
        c = client(name="Frau Beispiel c/o Angehörige")
        r = review(
            c,
            first_name="",
            last_name="Beispiel",
            notes="",
            relations=[
                {
                    "source_id": "gr",
                    "first_name": "Jo",
                    "last_name": "Beispiel",
                    "kind": "relative",
                    "contact_points": [{"channel": "phone", "value": "+41 00 000 00 00"}],
                }
            ],
        )
        p = plan(c, staff(), visit(c["data"]["name"], clientAddress="Besuchsort 9"), clients=[r])
        self.assertIsNone(p["clients"][0]["address"])
        self.assertEqual(p["clients"][0]["contact_points"], [])
        self.assertEqual(p["clients"][0]["relations"][0]["contact_points"][0]["channel"], "phone")
        self.assertEqual(p["appointments"][0]["location"], "Besuchsort 9")

    def test_no_clinical_inference_from_name_or_legacy_annotations(self):
        c = client(name="Frau Beispiel Medis richten")
        manual = [{"source_id": "p", "original": c["data"]["name"], "note": "Medis richten"}]
        p = plan(
            c,
            staff(),
            visit(c["data"]["name"], visitNeedLabel="Frau Beispiel"),
            clients=[review(c, first_name="", last_name="Beispiel")],
            manual=manual,
        )
        self.assertEqual(p["appointments"][0]["title"], "Spitex-Einsatz")
        self.assertEqual(p["clients"][0]["notes"], "")
        self.assertIn("classify_notes", [x["reason"] for x in p["exceptions"]])
        self.assertFalse(p["needs"])
        self.assertEqual(
            plan(client(), staff(), visit(visitNeedLabel="Medis richten"))["appointments"][0]["title"],
            "Medis richten",
        )

    def test_unknown_dst_times_and_negative_duration_remain_exceptions(self):
        for dt, start, end, code in [
            ("2026-03-29", "02:10", "03:10", "ambiguous_or_missing_local_time"),
            ("2026-10-25", "02:15", "03:15", "ambiguous_or_missing_local_time"),
            ("2026-06-16", "09:00", "08:00", "end_before_or_at_start"),
        ]:
            p = plan(client(), staff(), visit(date=dt, start=start, end=end))
            self.assertEqual(p["exceptions"][-1]["reason"], code)
        self.assertTrue(plan(client(), staff(), visit(date="unknown"))["exceptions"][0]["blocking"])

    def test_reserves_are_not_inferred_from_surnames_and_needs_require_explicit_window(self):
        c = client(
            visitNeeds=[{"id": "n", "durationMinutes": 30, "earliestStart": "08:00", "latestStart": "09:00"}]
        )
        p = plan(c, visit(), staff("Springer 2"))
        self.assertTrue(p["staff"][0]["reserve"])
        self.assertIsNone(p["appointments"][0]["need_id"])
        self.assertEqual(p["need_drafts"][0]["arrival_window"], {"from": "08:00", "to": "09:00"})
        n = {
            "source_id": need_key("p", "n"),
            "expected_hash": source_hash(need_evidence(c["data"], c["data"]["visitNeeds"][0])),
            "starts_on": CUT,
            "ends_on": "2026-12-06",
            "start_time": "08:20",
        }
        p = plan(c, staff("Person Springer"), visit(), needs=[n])
        self.assertFalse(p["staff"][0]["reserve"])
        self.assertEqual(p["appointments"][0]["need_id"], p["needs"][0]["source_id"])
        v = visit(date="2026-12-01")
        self.assertIsNone(plan(c, staff(), v, needs=[n])["appointments"][0]["need_id"])
        self.assertEqual(
            plan(c, needs=[{**n, "start_time": "10:10"}])["exceptions"][-1]["reason"],
            "invalid_reviewed_need_period",
        )

    def test_oldness_uses_calendar_months_and_includes_resaved_or_future_visits(self):
        c = {**client(), "updated_at": "2026-09-02T06:00:00Z"}
        self.assertTrue(plan(c)["clients"][0]["inactive_three_months"])
        self.assertFalse(plan(c, staff(), visit())["clients"][0]["inactive_three_months"])
        v = {**visit(date="2026-05-05"), "updated_at": "2026-11-15T06:00:00Z"}
        self.assertFalse(plan(c, staff(), v)["clients"][0]["inactive_three_months"])

    def test_no_import_from_duplicated_ids_or_unexpected_source_type(self):
        with self.assertRaisesRegex(ValueError, "duplicate"):
            plan(client(), client())
        with self.assertRaisesRegex(ValueError, "unknown_source_entity"):
            plan(record("new_table", "x", {}))
        p = plan(client(), appointments=[{"source_id": "missing", "expected_hash": "unused"}])
        self.assertTrue(p["exceptions"][-1]["blocking"])


if __name__ == "__main__":
    unittest.main()
