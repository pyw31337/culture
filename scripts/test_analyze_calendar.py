"""컬처플로우 분석 단계 자체 점검.  python3 scripts/test_analyze_calendar.py"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import analyze_calendar  # noqa: E402


class AnalyzeCalendarTests(unittest.TestCase):
    def test_parse_end_reads_korean_period_strings(self):
        self.assertEqual(str(analyze_calendar.parse_end("2026.12.07 (월) ~ 2026.12.13 (일)")), "2026-12-13")
        self.assertEqual(str(analyze_calendar.parse_end("2026.12.06 (일)")), "2026-12-06")
        self.assertIsNone(analyze_calendar.parse_end("상시"))
        self.assertIsNone(analyze_calendar.parse_end(""))

    def test_build_returns_every_section(self):
        result = analyze_calendar.build()
        self.assertEqual(result["schema"], "lets_culture_analysis_v1")
        for name in ("inventory", "quality_report", "sources", "pipeline"):
            self.assertIn(name, result["sections"])
            self.assertNotIn("error", result["sections"][name])
        self.assertGreater(result["sections"]["inventory"]["records"], 0)
        self.assertIsInstance(result["quality"]["issue_count"], int)

    def test_status_matches_hub_schema(self):
        analysis = analyze_calendar.build()
        status = analyze_calendar.build_status(analysis, {"schema": "lets_observability_v1", "run_id": "test"})
        self.assertEqual(status["schema"], "lets_service_admin_status_v1")
        self.assertIn(status["overall"]["level"], ("ok", "attn"))
        self.assertTrue(status["kpis"])
        self.assertTrue(status["datasets"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
