"""Self-tests for the TALOS test harness (T-022). Decision IDs: ADR-0001, ADR-0018.

Written before runner.py (TDD): the harness must pass against the real catalog and
fail with a *specific* check when the catalog drifts. Stdlib `unittest` only -- no
external deps beyond PyYAML (which runner.py already requires).

Run: python3 -m unittest tests.test_harness.test_runner    (from repo root)
  or: python3 tests/test_harness/test_runner.py
"""
from __future__ import annotations

import copy
import sys
import unittest
from pathlib import Path

# Make `runner` importable whether run as a script or via `-m unittest` from repo root.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import runner  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]
CATALOG_PATH = REPO_ROOT / "tests" / "tests.yaml"


def _failed_check_names(results: list[runner.CheckResult]) -> set[str]:
    return {r.check for r in results if not r.passed}


class RealCatalogTest(unittest.TestCase):
    """The shipped catalog + fixtures must be fully green."""

    def test_real_catalog_passes(self) -> None:
        catalog = runner.load_catalog(CATALOG_PATH)
        results = runner.run_checks(catalog, REPO_ROOT)
        failures = [r for r in results if not r.passed]
        self.assertEqual(
            failures, [], msg="unexpected harness failures:\n" + "\n".join(str(f) for f in failures)
        )
        # sanity: it actually ran a meaningful number of checks
        self.assertGreater(len(results), 10)

    def test_every_result_carries_decision_ids(self) -> None:
        catalog = runner.load_catalog(CATALOG_PATH)
        for r in runner.run_checks(catalog, REPO_ROOT):
            self.assertTrue(r.decision_ids, msg=f"{r.check} has no decision_ids")


class AuthoringVersionTest(unittest.TestCase):
    """The golden-data oscal-version comes from src/models/oscalBase.ts (ADR-0007), not a copy."""

    def test_reads_the_authoring_version_from_the_app_constant(self) -> None:
        self.assertEqual(runner.read_authoring_version(REPO_ROOT), "1.2.3")

    def test_missing_constant_is_a_clear_error(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            models = Path(tmp) / "src" / "models"
            models.mkdir(parents=True)
            (models / "oscalBase.ts").write_text("export const SOMETHING_ELSE = '1';\n")
            with self.assertRaisesRegex(RuntimeError, "OSCAL_AUTHORING_VERSION"):
                runner.read_authoring_version(Path(tmp))

    def test_fixture_on_another_version_fails_golden_data(self) -> None:
        cat = copy.deepcopy(runner.load_catalog(CATALOG_PATH))
        cat["golden_data"].append(
            {
                "path": "tests/data/component-definition-v1_1.json",
                "kind": "oscal-document",
                "artifact_type": "component-definition",
            }
        )
        results = runner.run_checks(cat, REPO_ROOT)
        failed = [r for r in results if not r.passed and r.check == "golden-data"]
        self.assertTrue(any("1.1.2 != 1.2.3" in r.message for r in failed), msg=[str(r) for r in failed])


class DriftDetectionTest(unittest.TestCase):
    """Each mutation must be caught by a specific named check."""

    def setUp(self) -> None:
        self.catalog = runner.load_catalog(CATALOG_PATH)

    def test_missing_file_fails_file_exists(self) -> None:
        cat = copy.deepcopy(self.catalog)
        cat["suites"].append(
            {
                "id": "TEST-BOGUS-01",
                "title": "points at a file that does not exist",
                "file": "tests/features/does_not_exist.test.tsx",
                "type": "component",
                "runner": "vitest",
                "status": "implemented",
                "feature": "PLAT-004",
                "adr_refs": ["ADR-0001"],
            }
        )
        results = runner.run_checks(cat, REPO_ROOT)
        self.assertIn("file-exists", _failed_check_names(results))

    def test_unknown_feature_fails_feature_linkage(self) -> None:
        cat = copy.deepcopy(self.catalog)
        cat["suites"][0]["feature"] = "NOPE-999"
        results = runner.run_checks(cat, REPO_ROOT)
        self.assertIn("feature-linkage", _failed_check_names(results))

    def test_uncovered_required_adr_fails_adr_coverage(self) -> None:
        cat = copy.deepcopy(self.catalog)
        cat["adr_coverage_required"].append("ADR-9999")
        results = runner.run_checks(cat, REPO_ROOT)
        self.assertIn("adr-coverage", _failed_check_names(results))

    def test_wrong_wrapper_fails_golden_data(self) -> None:
        cat = copy.deepcopy(self.catalog)
        # claim the SSP fixture is a catalog -> wrapper mismatch
        for gd in cat["golden_data"]:
            if gd["path"].endswith("ssp-minimal.json"):
                gd["artifact_type"] = "catalog"
        results = runner.run_checks(cat, REPO_ROOT)
        self.assertIn("golden-data", _failed_check_names(results))

    def test_planned_suite_without_file_is_ok(self) -> None:
        cat = copy.deepcopy(self.catalog)
        # a planned suite legitimately has no file; must not fail file-exists
        cat["suites"].append(
            {
                "id": "TEST-FUTURE-01",
                "title": "planned, no file yet",
                "type": "component",
                "runner": "vitest",
                "status": "planned",
                "feature": "PLAT-004",
                "adr_refs": ["ADR-0001"],
            }
        )
        results = runner.run_checks(cat, REPO_ROOT)
        self.assertNotIn("file-exists", _failed_check_names(results))


class SchemaSnapshotTest(unittest.TestCase):
    """ADR-0040: the vendored NIST schemas are byte-identical to the recorded release assets."""

    def _copy_repo_bits(self, tmp: Path) -> Path:
        import shutil

        root = Path(tmp)
        (root / "src" / "models").mkdir(parents=True)
        shutil.copy(REPO_ROOT / "src" / "models" / "oscalBase.ts", root / "src" / "models" / "oscalBase.ts")
        shutil.copytree(REPO_ROOT / "schemas", root / "schemas")
        return root

    def test_real_snapshot_passes(self) -> None:
        results = runner._check_schema_snapshot(REPO_ROOT)
        self.assertTrue(results and all(r.passed for r in results), msg=[str(r) for r in results])
        self.assertTrue(all("ADR-0040" in r.decision_ids for r in results))

    def test_tampered_schema_fails(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            root = self._copy_repo_bits(Path(tmp))
            f = root / "schemas" / "oscal" / runner.read_authoring_version(REPO_ROOT) / "oscal_ssp_schema.json"
            f.write_bytes(f.read_bytes() + b" ")
            failed = [r for r in runner._check_schema_snapshot(root) if not r.passed]
            self.assertTrue(any("sha256" in r.message for r in failed), msg=[str(r) for r in failed])

    def test_bsi_rule_schema_is_intact_and_tampering_fails(self) -> None:
        import tempfile

        self.assertTrue(all(r.passed for r in runner._check_bsi_schema_snapshot(REPO_ROOT)))
        with tempfile.TemporaryDirectory() as tmp:
            root = self._copy_repo_bits(Path(tmp))
            f = root / "schemas" / "bsi" / "bsi_oscal_overlay_schema.json"
            f.write_bytes(f.read_bytes() + b" ")
            self.assertEqual([r.passed for r in runner._check_bsi_schema_snapshot(root)], [False, True, True])
            t = next((root / "schemas" / "bsi" / "taxonomy").glob("*.json"))
            t.write_bytes(t.read_bytes() + b" ")
            self.assertEqual([r.passed for r in runner._check_bsi_schema_snapshot(root)].count(False), 2)

    def test_missing_snapshot_for_authoring_version_fails(self) -> None:
        import shutil
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            root = self._copy_repo_bits(Path(tmp))
            shutil.rmtree(root / "schemas")
            failed = [r for r in runner._check_schema_snapshot(root) if not r.passed]
            self.assertTrue(any("MANIFEST.json" in r.message for r in failed), msg=[str(r) for r in failed])

    def test_invalid_golden_fixture_needs_expected_report(self) -> None:
        cat = copy.deepcopy(runner.load_catalog(CATALOG_PATH))
        cat["golden_data"].append(
            {
                "path": "tests/data/ssp-minimal.json",
                "kind": "oscal-document",
                "artifact_type": "system-security-plan",
                "schema_verdict": "invalid",
            }
        )
        failed = [r for r in runner.run_checks(cat, REPO_ROOT) if not r.passed and r.check == "golden-data"]
        self.assertTrue(any("expected.json" in r.message for r in failed), msg=[str(r) for r in failed])

    def test_unknown_schema_verdict_fails_structure(self) -> None:
        cat = copy.deepcopy(runner.load_catalog(CATALOG_PATH))
        cat["golden_data"][0]["schema_verdict"] = "maybe"
        failed = [r for r in runner.run_checks(cat, REPO_ROOT) if not r.passed and r.check == "golden-data"]
        self.assertTrue(any("schema_verdict" in r.message for r in failed), msg=[str(r) for r in failed])


class SettingsGoldenTest(unittest.TestCase):
    """`kind: talos-settings` golden fixtures (ADR-0041): format marker, version vs. the single
    source in src/models/userSettings.ts, and an expected report for invalid ones."""

    def _with(self, entry: dict) -> list[runner.CheckResult]:
        cat = copy.deepcopy(runner.load_catalog(CATALOG_PATH))
        cat["golden_data"].append(entry)
        return [r for r in runner.run_checks(cat, REPO_ROOT) if not r.passed and r.check == "golden-data"]

    def test_reads_current_settings_version_from_source(self) -> None:
        self.assertEqual(runner.read_settings_version(REPO_ROOT), 1)

    def test_valid_settings_fixture_must_be_current_version(self) -> None:
        failed = self._with({"path": "tests/data/settings/user-settings-v0-legacy.json",
                             "kind": "talos-settings", "verdict": "valid"})
        self.assertTrue(any("version" in r.message for r in failed), msg=[str(r) for r in failed])

    def test_older_settings_fixture_must_be_older(self) -> None:
        failed = self._with({"path": "tests/data/settings/user-settings-v1-valid.json",
                             "kind": "talos-settings", "verdict": "older"})
        self.assertTrue(any("older" in r.message for r in failed), msg=[str(r) for r in failed])

    def test_invalid_settings_fixture_needs_expected_report(self) -> None:
        failed = self._with({"path": "tests/data/settings/user-settings-v1-valid.json",
                             "kind": "talos-settings", "verdict": "invalid"})
        self.assertTrue(any("expected.json" in r.message for r in failed), msg=[str(r) for r in failed])

    def test_settings_fixture_needs_format_marker(self) -> None:
        failed = self._with({"path": "tests/data/catalog-minimal.json",
                             "kind": "talos-settings", "verdict": "valid"})
        self.assertTrue(any("format" in r.message for r in failed), msg=[str(r) for r in failed])


class JUnitOutputTest(unittest.TestCase):
    def test_writes_junit_and_jsonl(self) -> None:
        import tempfile

        catalog = runner.load_catalog(CATALOG_PATH)
        results = runner.run_checks(catalog, REPO_ROOT)
        with tempfile.TemporaryDirectory() as d:
            junit = Path(d) / "harness-junit.xml"
            jsonl = Path(d) / "harness-log.jsonl"
            runner.write_junit(results, junit)
            runner.write_jsonl(results, jsonl)
            xml = junit.read_text(encoding="utf-8")
            self.assertIn("<testsuite", xml)
            self.assertIn("tests=", xml)
            self.assertEqual(len(jsonl.read_text(encoding="utf-8").strip().splitlines()), len(results))


if __name__ == "__main__":
    unittest.main(verbosity=2)
