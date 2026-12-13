import copy
import gzip
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from coasts import date, full_days, observations, refresh, store

START, END = map(date, ("2026-12-11T00:00:00Z", "2026-12-12T00:00:00Z"))


class CoastTests(unittest.TestCase):
    def sample(self, stamp, value=147, quality="00"):
        return {"Tijdstip": stamp, "Meetwaarde": {"Waarde_Numeriek": value},
                "WaarnemingMetadata": {"Kwaliteitswaardecode": quality}}

    def setUp(self):
        self.series = {
            "AquoMetadata": {"Grootheid": {"Code": "WATHTE"}, "Compartiment": {"Code": "OW"},
                             "Hoedanigheid": {"Code": "NAP"}, "Eenheid": {"Code": "cm"}, "ProcesType": "meting"},
            "Locatie": {"Code": "delfzijl"},
            "MetingenLijst": [self.sample("2026-12-11T01:00:00.000+01:00")],
        }

    def raw(self):
        return json.dumps({"Succesvol": True, "WaarnemingenLijst": [self.series]}).encode()

    def test_utc_quality_and_exclusive_stop(self):
        self.series["MetingenLijst"] += [
            self.sample("2026-12-11T01:10:00.000+01:00"),
            self.sample("2026-12-11T02:00:00.000+01:00", quality="25"),
            self.sample("2026-12-12T00:00:00.000+01:00", value=-90),
            self.sample("2026-12-12T01:00:00.000+01:00"),
        ]
        self.assertEqual(observations(self.raw(), "delfzijl", START, END),
                         {"2026-12-11T00:00:00Z": 1.47, "2026-12-11T23:00:00Z": -0.9})

    def test_bad_series_and_duplicate_times_rejected(self):
        original = self.series
        for key, value in [("ProcesType", "verwachting"), ("Eenheid", {"Code": "m"}), ("Hoedanigheid", {"Code": "LAT"})]:
            self.series = copy.deepcopy(original)
            self.series["AquoMetadata"][key] = value
            with self.assertRaises(ValueError):
                observations(self.raw(), "delfzijl", START, END)
        self.series = original
        with self.assertRaises(ValueError):
            observations(self.raw(), "vlissingen", START, END)
        self.series["MetingenLijst"] *= 2
        with self.assertRaises(ValueError):
            observations(self.raw(), "delfzijl", START, END)

    def test_missing_one_hour_excludes_date(self):
        levels = {f"2026-08-01T{h:02}:00:00Z": (h, "receipt") for h in range(24)}
        self.assertEqual(full_days(levels)["2026-08-01"]["values"], list(range(24)))
        levels.pop("2026-08-01T10:00:00Z")
        self.assertEqual(full_days(levels), {})

    def test_incremental_once_per_day_and_preserve_on_outage(self):
        with tempfile.TemporaryDirectory() as directory, patch("coasts.GAUGES", {"delfzijl": "Delfzijl"}), \
                patch("coasts.urlopen", side_effect=OSError("No response")) as download, patch("coasts.time.sleep"):
            root = Path(directory)
            store(self.raw(), "delfzijl", START, END, root)
            path = next(root.glob("archive/coasts/*/*.json.gz"))
            saved = path.read_bytes()
            self.assertEqual(json.loads(gzip.decompress(saved))["metresNAP"]["2026-12-11T00:00:00Z"], 1.47)
            with patch("coasts.now", return_value=date("2026-12-12T13:30:00Z")):
                refresh(root)
            download.assert_not_called()
            with patch("coasts.now", return_value=date("2026-12-13T01:30:00Z")), patch("builtins.print") as warning:
                refresh(root)
            warning.assert_called_once_with("::warning::Keeping previous Dutch gauge history for delfzijl (OSError)")
            download.assert_called_once()
            self.assertEqual(json.loads(download.call_args.args[0].data)["Periode"]["Begindatumtijd"],
                             "2026-12-12T00:00:00.000+00:00")
            self.assertEqual(path.read_bytes(), saved)
