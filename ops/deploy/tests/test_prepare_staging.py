import importlib.util
from pathlib import Path
import unittest

script = Path(__file__).resolve().parents[1] / "prepare_staging.py"
spec = importlib.util.spec_from_file_location("prepare_staging", script)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class StagingQuotaTest(unittest.TestCase):
    def test_real_bundle_changes_only_five_settings(self):
        source = (script.parents[2] / "deploy/docker-compose.prod.yml").read_text(encoding="utf-8")
        prepared = module.prepare(source)
        differences = [(a, b) for a, b in zip(source.splitlines(), prepared.splitlines()) if a != b]
        self.assertEqual(len(differences), 5)
        self.assertIn('ENABLE_LIVE_POLLING: "false"', prepared)
        self.assertIn('ENABLE_TODAY_MATCHES_CRON: "false"', prepared)
        self.assertIn('APP_ENV: "staging"', prepared)
        self.assertIn('API_FOOTBALL_DAILY_BUDGET: "500"', prepared)
        self.assertIn('CHAT_GLOBAL_DAILY_LIMIT: "30"', prepared)
        self.assertIn('ENABLE_LIVE_POLLING: "${ENABLE_LIVE_POLLING:-true}"', source)

    def test_missing_settings_fail_instead_of_silently_shipping_wrong_config(self):
        with self.assertRaises(ValueError):
            module.prepare("services: {}\n")
