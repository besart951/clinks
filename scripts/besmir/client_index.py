"""Resolve a visit identity separately from evidence of a client's last activity."""

import re
from collections import defaultdict

from source_evidence import digest, key, need_key
from transfer_dates import local_date, three_months_before


class ClientIndex:
    def __init__(self, clients):
        self.identities = defaultdict(set)
        self.named = defaultdict(set)
        self.last_evidence = defaultdict(list)
        self.clients = clients
        for source_id, r in clients.items():
            name = key(r["data"].get("name"))
            if name:
                self.named[name].add(source_id)
            self.last_evidence[source_id].extend(
                d for d in (local_date(r.get("updated_at")), local_date(r.get("deleted_at"))) if d
            )
            for n in r["data"].get("visitNeeds") or []:
                if n.get("id"):
                    self.identities[n["id"]].add(source_id)

    def resolve_client(self, data, decision):
        if decision and "client_id" in decision:
            cid = decision["client_id"]
            client = self.clients.get(cid)
            if not client or decision.get("client_hash") != digest(client["data"]):
                raise ValueError("stale_client_review")
            return cid
        candidates = self.identities.get(data.get("visitNeedId"), set())
        if not candidates:
            # A reused name can point to an archived namesake. Require one name
            # across all source records and an independently matching civic address.
            named = self.named.get(key(data.get("clientName")), set())
            address = key(data.get("clientAddress"))
            if len(named) == 1 and re.search(r"[^\W\d_]{2,}", address) and re.search(r"\d", address):
                cid = next(iter(named))
                if address == key(self.clients[cid]["data"].get("address")):
                    return cid
            raise ValueError("no_unique_need")
        if len(candidates) != 1:
            raise ValueError("ambiguous_need")
        cid = next(iter(candidates))
        if cid not in self.named.get(key(data.get("clientName")), set()):
            raise ValueError("need_and_name_disagree")
        return cid

    def record_activity(self, row, day):
        # Activity of a namesake can only make our inactivity classification
        # more conservative. It never authorises an identity association.
        for cid in self.named.get(key(row["data"].get("clientName")), ()):
            self.last_evidence[cid].append(day)
            changed = local_date(row.get("updated_at"))
            if changed:
                self.last_evidence[cid].append(changed)

    def current_needs(self):
        return {
            need_key(cid, raw_id)
            for raw_id, cids in self.identities.items()
            for cid in cids
            if not self.clients[cid].get("deleted_at")
        }

    def included_clients(self, resolved, used_clients, cutoff):
        for cid, client in sorted(resolved.items()):
            if client["archived"] and cid not in used_clients:
                continue
            latest = max(self.last_evidence[cid], default=None)
            client["last_activity_on"] = latest.isoformat() if latest else None
            client["inactive_three_months"] = bool(latest and latest <= three_months_before(cutoff))
            yield client
