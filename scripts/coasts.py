"""Collect hour marks from Rijkswaterstaat for comparison with Canadian gauges."""
from datetime import timedelta
import gzip
import json
import math
import time
from urllib.request import Request, urlopen

from common import ROOT, date, digest, iso, now
from stations import STATIONS

API = "https://ddapi20-waterwebservices.rijkswaterstaat.nl/ONLINEWAARNEMINGENSERVICES/OphalenWaarnemingen"
GAUGES = {
    "hoekvanholland": "Hoek van Holland",
    "delfzijl": "Delfzijl",
    "vlissingen": "Vlissingen",
    "scheveningen": "Scheveningen",
    "ameland.nes": "Ameland, Nes",
    "terschelling.west": "Terschelling, west",
    "terneuzen": "Terneuzen",
    "westkapelle": "Westkapelle",
}


def request_body(code, start, end):
    return {
        "Locatie": {"Code": code},
        "AquoPlusWaarnemingMetadata": {"AquoMetadata": {
            "Compartiment": {"Code": "OW"}, "Grootheid": {"Code": "WATHTE"}, "ProcesType": "meting"}},
        "Periode": {"Begindatumtijd": start.isoformat(timespec="milliseconds"),
                    "Einddatumtijd": end.isoformat(timespec="milliseconds")},
    }


def observations(raw, code, start, end):
    doc = json.loads(raw)
    if doc["Succesvol"] is not True or len(doc["WaarnemingenLijst"]) != 1:
        raise ValueError("Expected one successful water level series")
    series = doc["WaarnemingenLijst"][0]
    meta = series["AquoMetadata"]
    if (series["Locatie"]["Code"] != code or meta["Grootheid"]["Code"] != "WATHTE"
            or meta["Compartiment"]["Code"] != "OW" or meta["ProcesType"] != "meting"
            or meta["Hoedanigheid"]["Code"] != "NAP" or meta["Eenheid"]["Code"] != "cm"):
        raise ValueError("Unexpected station, datum or measurement")
    levels = {}
    for sample in series["MetingenLijst"]:
        if sample["WaarnemingMetadata"]["Kwaliteitswaardecode"] != "00":
            continue
        if not sample["Tijdstip"].endswith("Z") and sample["Tijdstip"][-6:-5] not in ("+", "-"):
            raise ValueError("Missing source timezone")
        t = date(sample["Tijdstip"])
        # End of the daily window belongs to the next day. Ignore intervening 10-minute samples.
        if not start <= t < end or t.minute or t.second or t.microsecond:
            continue
        cm = sample["Meetwaarde"]["Waarde_Numeriek"]
        if type(cm) not in (float, int) or not math.isfinite(cm) or abs(cm) > 2500 or iso(t) in levels:
            raise ValueError("Invalid or repeated hourly observation")
        levels[iso(t)] = cm / 100
    if not levels:
        raise ValueError("No eligible Dutch observations")
    return dict(sorted(levels.items()))


def store(raw, code, start, end, root=ROOT):
    values = observations(raw, code, start, end)
    data = {"request": request_body(code, start, end), "endpoint": API, "sha256": digest(raw),
            "captured": iso(now()), "end": iso(end), "metresNAP": values}
    path = root / "archive/coasts" / iso(start)[:7] / f"{iso(end)[:10]}-{code}.json.gz"
    path.parent.mkdir(exist_ok=True, parents=True)
    with path.open("xb") as f:
        f.write(gzip.compress(json.dumps(data, separators=(",", ":")).encode(), mtime=0))


def refresh(root=ROOT):
    # One call per gauge per UTC day. Allow an hour for the final reading to arrive.
    end = (now() - timedelta(hours=1)).replace(hour=0, minute=0, second=0)
    for code in GAUGES:
        prior = sorted((root / "archive/coasts").glob(f"*/*-{code}.json.gz"))
        start = end - timedelta(days=35)
        if prior:
            start = max(start, date(prior[-1].name[:10] + "T00:00:00Z"))
        if start >= end:
            continue
        req = Request(API, data=json.dumps(request_body(code, start, end)).encode(), headers={
            "Content-Type": "application/json", "User-Agent": "CoolCode.ca/1.0 (+https://coolcode.ca/)"})
        try:
            with urlopen(req, timeout=25) as response:
                raw = response.read(4_000_001)
            if len(raw) > 4_000_000:
                raise ValueError("Unexpected response size")
            store(raw, code, start, end, root)
            print(f"Saved Dutch water levels for {code} through {iso(end - timedelta(days=1))[:10]}")
        except (ValueError, KeyError, TypeError, IndexError, OSError) as exc:
            # An independent source outage must never prevent saving Canadian receipts.
            print(f"::warning::Keeping previous Dutch gauge history for {code} ({type(exc).__name__})")
        time.sleep(.6)


def full_days(levels):
    by_day = {}
    for t, (level, path) in sorted(levels.items()):
        d = by_day.setdefault(t[:10], {"values": {}, "files": []})
        d["values"][t[11:13]] = level
        if path not in d["files"]:
            d["files"].append(path)
    return {day: {"values": list(d["values"].values()), "files": d["files"]}
            for day, d in by_day.items() if len(d["values"]) == 24}


def publish(root, output, receipts):
    # Keep the CHS archive independent. A later CHS quality downgrade invalidates that hour.
    ca = {s.code: {"name": s.name, "slug": s.slug, "levels": {}} for s in STATIONS}
    for item in sorted(receipts, key=lambda r: r["captured_at"]):
        if item["kind"] != "observation" or item["entity"] not in ca:
            continue
        levels = ca[item["entity"]]["levels"]
        for point in item["items"]:
            t = point["target"]
            if point["quality"] == "1":
                levels[t] = (point["value"], item["file"])
            else:
                levels.pop(t, None)
    nl = {code: {"name": name, "levels": {}} for code, name in GAUGES.items()}
    for path in sorted((root / "archive/coasts").glob("*/*.json.gz")):
        item = json.loads(gzip.decompress(path.read_bytes()))
        code = item["request"]["Locatie"]["Code"]
        for t, level in item["metresNAP"].items():
            if (not math.isfinite(level) or abs(level) > 25 or not t.endswith(":00:00Z")
                    or t in nl[code]["levels"] or item["endpoint"] != API):
                raise ValueError("Invalid Dutch archive")
            nl[code]["levels"][t] = (level, path.relative_to(root).as_posix())
    for gauge in [*ca.values(), *nl.values()]:
        gauge["days"] = full_days(gauge.pop("levels"))
    if not any(g["days"] for g in nl.values()):
        raise ValueError("No Dutch gauge archive")
    data = {"ca": ca, "nl": nl}
    (output / "coasts/days.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")
