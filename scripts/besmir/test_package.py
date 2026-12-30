"""Build a complete package with invented fixtures and a deterministic ID source."""

import ast
import unittest
from pathlib import Path
from unittest.mock import Mock

from test_mapping import CUT, client, staff, visit
from transfer import TOOL_FILES, tool_version
from transfer_package import prepare_package


class PackageTests(unittest.TestCase):
    def setUp(self):
        self.ids = Mock(side_effect=lambda count: [f"mapped-{i}" for i in range(count)])
        self.params = {
            "tenant": "demo",
            "version": "test",
            "cutoff": CUT,
            "records": [client(), staff(), visit()],
            "decisions": {},
            "state": {
                "members": [
                    {
                        "email": "care@example.invalid",
                        "kind": "administrator",
                        "user_id": "u",
                        "verified": True,
                        "status": "active",
                        "platform_access": False,
                    }
                ],
                "parties": ["old"],
                "appointments": [],
            },
            "staff_config": {
                "e": {
                    "email": "care@example.invalid",
                    "role": "administrator",
                    "name": "Ausgedachte Fachperson",
                },
                "unused": {"email": "care@example.invalid", "role": "spitex.care", "name": "Other"},
            },
            "manifest": {"tenant": "demo", "rows": [["client", "p", "old"]]},
            "registry": {"past": "previous"},
            "new_ids": self.ids,
            "activity_candidates": {},
        }

    def test_repeated_build_uses_same_identities_and_roles_of_the_bound_staff(self):
        package, review, registry = prepare_package(**self.params)
        self.assertEqual(self.params["registry"], {"past": "previous"})
        self.assertEqual(package["blockers"], 0)
        self.assertEqual(package["counts"]["import_visits"], 1)
        self.assertEqual(package["counts"]["draft_needs"], 1)
        self.assertEqual(
            package["staff_checks"],
            [{"user_id": "u", "role": "administrator", "email": "care@example.invalid"}],
        )
        self.assertEqual(package["preview"], {"parties": ["old"], "appointments": []})
        self.assertEqual(review["needs"], package["need_drafts"])
        self.assertEqual(
            prepare_package(**{**self.params, "registry": registry}), (package, review, registry)
        )
        self.ids.assert_called_once()

    def test_wrong_preview_stops_before_allocating(self):
        self.params["manifest"]["tenant"] = "foreign"
        with self.assertRaisesRegex(ValueError, "different tenant"):
            prepare_package(**self.params)
        self.ids.assert_not_called()

    def test_reused_registry_id_is_rejected_without_changes(self):
        self.ids.side_effect = lambda count: ["previous", *[str(i) for i in range(count - 1)]]
        with self.assertRaisesRegex(ValueError, "Reused target ID"):
            prepare_package(**self.params)
        self.assertEqual(self.params["registry"], {"past": "previous"})

    def test_every_runtime_dependency_is_bound_to_the_rehearsal(self):
        folder = Path(__file__).parent
        scripts = {f.stem: f for f in folder.glob("*.py")}
        dependencies = {"load.sql"}
        remaining = ["transfer"]
        while remaining:
            module = scripts[remaining.pop()]
            if module.name in dependencies:
                continue
            dependencies.add(module.name)
            for node in ast.walk(ast.parse(module.read_text(encoding="utf-8"))):
                if isinstance(node, ast.ImportFrom) and node.module in scripts:
                    remaining.append(node.module)
                if isinstance(node, ast.Import):
                    remaining.extend(item.name for item in node.names if item.name in scripts)
        self.assertSetEqual(dependencies, set(TOOL_FILES))
        self.assertEqual(len(tool_version()), 64)
