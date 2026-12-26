"""Offline regression checks. Run with python3 -B scripts/test_context.py."""
import contextlib
import io
import unittest
from unittest.mock import patch

import context


def run(*args):
    out = io.StringIO()
    with patch("sys.argv", ["context", *args]), contextlib.redirect_stdout(out):
        context.main()
    return out.getvalue()


class ContextTest(unittest.TestCase):
    def test_ac_and_rules(self):
        result = run("AC-RES-001")
        spec = (context.spec.SPECS / "features/results-interface.md").read_text()
        start = spec.index("### `AC-RES-001`")
        self.assertIn(spec[start:spec.index("### ", start+4)].strip(), result)
        for key in ["BR-RES-001", "BR-RES-002"]:
            row = next(line for line in spec.splitlines() if line.startswith(f"| `{key}`"))
            self.assertIn(row, result)
            self.assertIn(row, run(key))
        for link in ("Slice 7", "results-tab.test", "listCompetitionResults", "competition.view_public"):
            self.assertIn(link, result)

    def test_issue_uses_only_explicit_ids_and_deduplicates(self):
        body = "AC-RES-001, AC-RES-001, BR-RES-001. See #656."
        with patch("subprocess.check_output", return_value=body):
            self.assertEqual(run("--issue", "657"), run("AC-RES-001"))

    def test_operation_and_transitive_refs(self):
        args = ["--operation", "listCompetitionResults"]
        result = run(*args)
        self.assertIn("/competitions/{competitionId}/results:", result)
        self.assertIn("- id: competition.view_public", result)
        self.assertNotIn("    CompetitionResults:", result)
        expanded = run(*args, "--refs")
        self.assertIn("    CompetitionResults:", expanded)
        self.assertEqual(expanded.count("\n    Uuid:"), 1)
        self.assertNotIn("operationId: getClassResults", expanded)

    def test_bad_links_fail(self):
        for args in [("AC-RES-999",), ("--operation", "missing"), ("--issue", "123")]:
            with patch("subprocess.check_output", return_value="no IDs"), self.assertRaises(
                    SystemExit), contextlib.redirect_stderr(io.StringIO()):
                run(*args)
        with self.assertRaisesRegex(ValueError, "found 2"):
            context.unique([1, 2], "duplicate")
        with self.assertRaisesRegex(ValueError, "found 0"):
            context.show_refs("$ref: '#/components/schemas/Missing'")


if __name__ == "__main__":
    unittest.main()
