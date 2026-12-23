# Tide Receipt

By Jeffrey Dyer

Compare saved astronomical tide predictions with later Canadian Hydrographic Service readings at seven Canadian gauges. [NOAA replay](https://coolcode.ca/tidereceipt/us/) adds an independent, on-demand view of coastal water levels in the US and at participating stations.

Open https://coolcode.ca/tidereceipt/. To share a gauge, select it and copy the address. For example, [Halifax station 00490](https://coolcode.ca/tidereceipt/?station=00490) opens that station’s recent receipts. [Browse station summaries](https://coolcode.ca/tidereceipt/stations/) for the latest saved reading, recent comparisons and direct evidence. The method section links to the historical storm records for nearby Bedford Institute, which uses a separate gauge.

<!-- coolcode:guide -->
Choose a Canadian harbour to check its saved forecast. A prediction of 3.2 m followed by a 3.5 m gauge reading gives a −0.3 m signed difference. In Canada & the Netherlands, find the Dutch gauge with the closest daily range to Vancouver and see whether the highs occurred together. Open US · NOAA replay to explore six-minute readings at The Battery in New York or pick your own station and dates.
<!-- /coolcode:guide -->

## Canada and the Netherlands

[Compare measured water levels](https://coolcode.ca/tidereceipt/coasts/) at Canadian and Dutch coastal stations. On [December 12, 2026](https://coolcode.ca/tidereceipt/coasts/#ca=07735&nl=hoekvanholland&day=2026-12-12&hour=12&view=hours), Vancouver’s highest and lowest hourly readings differed by 4.052 m. Hoek van Holland’s differed by 1.93 m. Try a different day or select the Dutch gauge whose range came closest. The lines start from each gauge’s own midnight reading because the two countries use different vertical references. A matching range does not imply simultaneous highs.

- Select a complete UTC day and step through hours, or choose **Daily ranges** to compare all shared days. The chart uses 24 observed hourly values per date. It leaves gaps over missing dates. The range can underestimate the distance between the actual extremes. Wind, pressure and river flow can affect the observed changes.
- The Canadian side uses the most recently saved CHS observation at each hour with quality flag 1. A later flag change can remove an hour. The Dutch side samples [Rijkswaterstaat WaterWebservices](https://rijkswaterstaatdata.nl/ondersteuning-extern/waterwebservices/) on the same hours from ten-minute surface water levels. It accepts quality code 00 and converts centimetres relative to NAP into metres. Readings can be provisional. See the [CC0 notice and fair use guidance](https://rijkswaterstaatdata.nl/ondersteuning-extern/waterwebservices/#h87bbc5ae-4ddf-4b53-987d-880b76a9d0b4).
- The regular collector checks for closed Dutch days after 01:00 UTC. Each of eight gauges needs one anonymous JSON POST per successful daily update to [OphalenWaarnemingen](https://ddapi20-waterwebservices.rijkswaterstaat.nl/ONLINEWAARNEMINGENSERVICES/OphalenWaarnemingen). See `scripts/coasts.py` for the exact body, selecting measured surface water heights (OW, WATHTE, meting). An unavailable feed keeps its receipts and retries on the next scheduled collection, catching up to 35 days. The immutable compressed files in `archive/coasts/` preserve the request, response hash, capture timestamp and hourly readings. They stay separate from the Canadian forecast receipts and scores.
- The browser fetches `coasts/days.json` from CoolCode. The CSV follows the view, using metres of change from midnight or daily ranges. The readings table links to original receipts from each provider. Shared links include the selected stations, date, hour and view in the fragment. No search terms go to third parties.

## US · NOAA replay

[The Battery, 29–30 October 2012](https://coolcode.ca/tidereceipt/us/) opens at the largest matched difference. At 01:24 UTC on 30 October, the gauge recorded 4.284 m against a 1.441 m astronomical tide, giving a signed difference of −2.843 m. The two-day window includes 474 matched pairs and six inferred readings that are omitted. Try the [Seattle replay](https://coolcode.ca/tidereceipt/us/#id=9447130&from=2022-12-27&to=2022-12-27&at=2022-12-27+16%3A36&view=gap) to see how the highest level and the largest difference can occur at different times.

Search by gauge name, state abbreviation or station number. The dated local directory includes all tidal gauges in NOAA’s active water-level list, including territories and partner stations. **Refresh gauge list** checks for changes for this visit. You can also enter a seven-digit ID outside the directory. Coverage depends on dates, station and products. Use **Load NOAA data** to request the selected period, then click the chart, drag the slider or step through six-minute intervals with the arrow keys. Change to Difference for prediction minus gauge. Open the day table for individual quality flags. CSV export covers every six-minute slot, including gaps. A link to a saved replay opens locally. A shared custom selection asks the recipient to request data before showing any observations.

### Sources, interpretation and reuse

Both services are anonymous HTTPS GET requests from the browser. No key or proxy is involved.

| Source | Request and fields |
| --- | --- |
| [NOAA CO-OPS Metadata API](https://api.tidesandcurrents.noaa.gov/mdapi/prod/) | [Active water levels](https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=waterlevels), filtered by `tidal=true`. Keep station `id` as a string, plus name and state. |
| [NOAA CO-OPS Data API](https://api.tidesandcurrents.noaa.gov/api/prod/) | `/api/prod/datagetter` with `product=water_level` then `product=predictions`. Both specify the same station and inclusive UTC dates, metric units, `datum=MLLW`, `time_zone=gmt`, JSON and application name CoolCode_TideReceipt. Use the default six-minute interval and one month or less per request. |

- The data adapter in [web/us/model.mjs](web/us/model.mjs) verifies the gauge ID, then pairs exact UTC `t` fields with numeric `v` heights. It rejects duplicate timestamps. It keeps zeroes and leaves gaps for missing values, unknown quality, or verified values NOAA marked as inferred. Preliminary values may change. Other flags are retained, including as a quoted field in CSV. Consult NOAA’s [quality definitions](https://api.tidesandcurrents.noaa.gov/api/prod/responseHelp.html) and [limitations](https://tidesandcurrents.noaa.gov/disclaimers.html).
- A positive difference means the prediction was higher. The highest matched water is the largest gauge value with a prediction at the same time. Largest difference uses the greatest absolute departure in either direction. Each summary uses only matched intervals, and no line crosses a missing slot.
- MLLW means Mean Lower Low Water. It is a local reference level. Absolute heights from different stations and CHS chart datums are not directly comparable. NOAA supplies the tide series available at lookup. Only the Canadian archive proves a prediction was saved before its target. The replays cannot attribute a discrepancy to a storm or measure forecast lead time. For exploration only. Do not use this tool for navigation or flood decisions.

### Expand or customize

The examples and station directory in `web/us/history.json` are dated historical records. New searches and directory checks run on demand. The Canadian schedule is unchanged. Add an example with a seven-digit station ID, ISO start and end dates and a label to [web/us/examples.mjs](web/us/examples.mjs). To regenerate the examples and directory with a new checked time, run `node scripts/noaa-examples.mjs` from the repository root using Node 24. This one-off editorial task validates each pair and requires verified observations before replacing the bundled file. It does not run at build time. The generator can also use a folder of previously downloaded responses and their actual UTC retrieval timestamp as two arguments. Name these `stations.json` and `ID_START_END-water_level.json` / `ID_START_END-predictions.json`.

Run the tests and offline build below. For the browser checks install `tests/browser-requirements.txt` and Playwright Chromium, or set `CHROME_BIN` to a compatible Chromium executable. Run `python3 tests/browser_smoke.py`. Review any changed source data, commit it alongside the updated examples and push to `main` to run the normal Pages checks and deployment. Verify the published replays and a fresh gauge outside the examples.

## Canadian collection

No API key is required. Collection uses seven CHS IWLS stations (Charlottetown 01700, Churchill 05010, Halifax 00490, Port aux Basques 00665, Rimouski 02985, Saint John 00065 and Vancouver 07735), `wlp` predictions and `wlo` observations at hourly UTC timestamps. Both use local chart datum. Newly added gauges begin prospective comparison at their first saved prediction. Earlier observed levels can provide context but cannot produce a retrospective forecast score. If CHS returns no Halifax gauge readings, the site explicitly marks them unavailable and keeps its predictions pending; Vancouver is never substituted for Halifax. Future predictions span 72 hours; observations cover the preceding 14 days. Only observation QC flag `1` is scored. Forecast QC flag `2` is retained as metadata and does not imply an observed measurement.

Schedule: **Every six hours at minute 29 (UTC)**. GitHub schedules are best effort, not a precise timer. Scheduled and manual runs collect; code pushes and pull requests only validate/build the saved archive.

```sh
python3 scripts/collect.py
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
python3 scripts/build.py
```

The default build is offline. Collectors validate before saving; failed collection does not replace the good deployment. All dated normalized receipts are permanent tracked files under `archive/YYYY-MM/*.json.gz`. Each includes the capture time, source URL, SHA-256 of the downloaded response, selected values and provenance. These files preserve the selected data, not necessarily the full upstream response. Identical receipts deduplicate; old receipts are never overwritten. No Zenodo configuration is needed.

The dashboard loads the most recent 14 days of captures. Older receipts remain downloadable through `data/archive.json` and retained in Git history. Every build regenerates the station directory, one HTML summary for each archived station and sitemap.xml. Each hourly comparison uses the latest prediction saved before its target. A recent range uses quality-flag-1 hourly readings in the 24 hours ending at the latest such reading. The archive is the durable record; Actions artifact retention is unrelated. Observation revisions remain in their dated source receipts; the dashboard uses the latest reading (or earliest stop encounter for transit). CSV export covers the selected receipt and filter. JSON and individual compressed receipt downloads preserve source links.

## Interpretation

A blank score means outcomes are missing, not zero error. A selected receipt's mean absolute difference is the mean of absolute matched differences; signed bias retains direction. Different receipts can refer to the same outcome, so points across receipts are not independent events. Live lead time is measured from capture to target.

## Publishing and monitoring

The main workflow checks models, collection logic, the static builder and browser behaviour, then commits new source receipts before deploying. Set repository Pages source to **GitHub Actions**. PRs cannot collect, commit or deploy. No Cloudflare Worker changes are required.

Optionally add an Actions secret **HEALTHCHECKS_PING_URL**. Scheduled/manual collection sends start/success/failure pings; the collector itself does not send email or accuracy reports. Match the Healthchecks schedule to the cron above and allow enough grace for GitHub queue delays (90 minutes is reasonable). A success ping confirms archive collection and commit; it does not certify forecast accuracy or Pages deployment.

Optional monitoring is inactive without the secret. The site reports the last successful collection and marks it overdue when stale.

## Privacy

Canadian receipts and the opening NOAA examples load from this site. Search filters and CSV generation stay on the device. An explicit NOAA lookup sends the selected dates and station ID to NOAA. A directory refresh requests only the public station list. Both requests omit credentials and the referrer. No location permission is needed. Shared links carry the selected NOAA ID, dates, reading and display mode in the URL fragment. The shared CoolCode counter records aggregate page opens without filter values. GitHub Actions collects the Canadian data.

## Sources and attribution

CHS data: https://tides.gc.ca/en/web-services-offered-canadian-hydrographic-service

Licence: https://tides.gc.ca/en/licence-agreement

Contains information from the Canadian Hydrographic Service. This independent product is not an official navigational product. Predictions and observations retain source checksums and station identifiers.

## Software

Application code is MIT licensed. Upstream datasets retain their original licences. Browser screenshots are saved as seven-day CI artifacts; all data receipts remain in the repository.

<!-- schedule-reliability -->
## Schedule reliability

GitHub Actions schedules refreshes through [pages.yml](.github/workflows/pages.yml). GitHub can disable public schedules after 60 days of inactivity. The weekly [schedule guard](.github/workflows/schedule-guard.yml) asks GitHub to keep the listed workflows and the guard itself enabled. It can restore workflows disabled for inactivity, respects manual disables and never collects data.

The [CoolCode VPS watchdog](https://github.com/jsdyer/jsdyer.github.io/tree/main/services/refresh-watchdog) checks the central registry every five minutes. With GitHub App access, it can request an overdue run through GitHub Actions after a grace period. A dispatch alone does not confirm publication. Compare the [run history](https://github.com/jsdyer/tidereceipt/actions) with the [published freshness data](https://coolcode.ca/tidereceipt/data/index.json).
<!-- /schedule-reliability -->
