"""Only verified memberships with the requested name and role may be assigned."""

from collections import defaultdict


def resolve_staff(plan, config, members):
    """Require confirmed source ID/name and the actual tenant membership with the expected role."""
    by_mail = defaultdict(list)
    for member in members:
        if member["verified"] and member["status"] == "active" and not member["platform_access"]:
            by_mail[member["email"].casefold()].append(member)
    bound = {}
    reserves = {}
    unresolved = []
    used = set()
    for emp in plan["staff"]:
        key, name = emp["source_id"], emp["name"]
        if emp["reserve"]:
            reserves[key] = name
            continue
        binding = config.get(key, {})
        candidates = by_mail.get(binding.get("email", "").casefold(), [])
        member = candidates[0] if len(candidates) == 1 else None
        role = binding.get("role")
        valid = member and (
            (role == "administrator" and member["kind"] == "administrator")
            or (role in ("spitex.lead", "spitex.planning", "spitex.care") and member["template"] == role)
        )
        if not valid or binding.get("name") != name or member["user_id"] in used:
            unresolved.append(key)
        else:
            bound[key] = member["user_id"]
            used.add(member["user_id"])
    return bound, reserves, unresolved


def staff_checks(assigned, members, bindings):
    held = {m["user_id"]: m for m in members}
    return [
        {
            "user_id": user,
            "email": held[user]["email"],
            "role": bindings[source]["role"],
        }
        for source, user in sorted(assigned.items(), key=lambda item: item[1])
    ]
