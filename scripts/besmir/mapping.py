"""Map a Besmir snapshot to source-keyed Homecare24 rows. This module performs no I/O.

All review inputs are private. New decisions live in lists named clients, appointments
and needs. They carry source_id and expected_hash (source_hash of the record data,
for a need, use need_evidence). An appointment identity override also carries
client_id and client_hash. needs decisions supply start_time, starts_on and ends_on.
Legacy names require approved=true and the identical original string. Manual preview
rows and activity suggestions alone never authorise names, clinical notes or scheduling.
"""

from client_index import ClientIndex
from client_mapping import map_client
from source_evidence import digest as source_hash
from source_evidence import index_unique, key, need_evidence, need_key
from transfer_dates import calendar_day
from visit_mapping import map_appointment, map_need

__all__ = ["build_plan", "need_evidence", "need_key", "source_hash"]
RESERVES = {"springer", "springer 2"}


class Mapping:
    def __init__(self, records, cutoff, decisions, from_date=None):
        self.cutoff = calendar_day(cutoff)
        self.from_date = calendar_day(from_date) if from_date else None
        self.decisions = {
            k: index_unique(decisions.get(k, []), "source_id")
            for k in ("names", "manual", "clients", "appointments", "needs")
        }
        unknown = {
            r["entity"]
            for r in records
            if r["entity"] not in ("client", "appointment", "employee", "planner_settings")
        }
        if unknown:
            raise ValueError("unknown_source_entity")
        self.records = {
            kind: index_unique((r for r in records if r["entity"] == kind), "id")
            for kind in ("client", "employee", "appointment")
        }
        self.plan = {
            k: []
            for k in (
                "clients",
                "staff",
                "needs",
                "need_drafts",
                "appointments",
                "exceptions",
                "excluded_before_from_date",
            )
        }
        self.clients = {}
        self.used_clients = set()
        self.active_needs = {}
        self.index = ClientIndex(self.records["client"])

    def exception(self, entity, source_id, reason, blocking=False, day=None):
        self.plan["exceptions"].append(
            {
                "entity": entity,
                "source_id": source_id,
                "date": day,
                "reason": reason,
                "blocking": blocking,
            }
        )

    def prepare_clients(self):
        for eid, row in sorted(self.records["employee"].items()):
            if not row.get("deleted_at"):
                name = row["data"].get("name", "")
                self.plan["staff"].append(
                    {"source_id": eid, "name": name, "reserve": key(name) in RESERVES}
                )
        for cid, row in sorted(self.records["client"].items()):
            try:
                self.clients[cid] = map_client(row, self.decisions, self.exception)
            except ValueError as e:
                if not row.get("deleted_at"):
                    self.exception("client", cid, str(e), True)
            if row.get("deleted_at"):
                continue
            self.prepare_needs(cid, row)

    def prepare_needs(self, cid, row):
        seen = set()
        for raw in row["data"].get("visitNeeds") or []:
            nid = need_key(cid, raw.get("id"))
            if nid in seen or not raw.get("id"):
                self.exception("need", nid, "duplicate_or_empty_need", True)
                continue
            seen.add(nid)
            try:
                result = map_need(row, raw, self.decisions["needs"])
                if result["starts_on"] and cid in self.clients:
                    self.active_needs[nid] = result
                    self.plan["needs"].append(result)
                else:
                    self.plan["need_drafts"].append(result)
            except ValueError as e:
                self.exception("need", nid, str(e), True)

    def prepare_appointments(self):
        for aid, row in sorted(self.records["appointment"].items()):
            if row.get("deleted_at"):
                continue
            day = None
            try:
                day = calendar_day(row["data"].get("date"))
                self.index.record_activity(row, day)
                if self.from_date and day < self.from_date:
                    self.plan["excluded_before_from_date"].append(aid)
                    continue
                item = map_appointment(
                    row,
                    day,
                    reviews=self.decisions["appointments"],
                    index=self.index,
                    clients=self.clients,
                    employees=self.records["employee"],
                    active_needs=self.active_needs,
                    cutoff=self.cutoff,
                )
                self.used_clients.add(item["client_id"])
                self.plan["appointments"].append(item)
            except ValueError as e:
                self.exception(
                    "appointment",
                    aid,
                    str(e),
                    day is None or day >= self.cutoff,
                    day.isoformat() if day else None,
                )

    def report_unknown_reviews(self):
        for kind, entity in (("clients", "client"), ("appointments", "appointment")):
            for source_id in sorted(self.decisions[kind].keys() - self.records[entity].keys()):
                self.exception(entity, source_id, "unknown_reviewed_record", True)
        current_needs = self.index.current_needs()
        for nid in sorted(self.decisions["needs"].keys() - current_needs):
            self.exception("need", nid, "unknown_reviewed_record", True)

    def run(self):
        self.prepare_clients()
        self.prepare_appointments()
        self.plan["clients"] = list(
            self.index.included_clients(self.clients, self.used_clients, self.cutoff)
        )
        self.report_unknown_reviews()
        return self.plan


def build_plan(records, *, cutoff, decisions=None, from_date=None):
    """Return a deterministic private plan. Blocking exceptions prohibit promotion."""
    return Mapping(list(records), cutoff, decisions or {}, from_date=from_date).run()
