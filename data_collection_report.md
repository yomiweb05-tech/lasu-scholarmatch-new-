# Data collection report

## Scope and outcome

- Verification date: 2026-11-27
- Unique opportunities included: **20**.
- Target: 500. The verified collection in this delivery is **20**, so the target was not met. No unverified rows were added to inflate the count.
- Source discovery used official provider/government/university pages surfaced by web research. Official pages were preferred; listing aggregators were not used as evidence in this batch.
- A record represents a distinct named scholarship or distinct application track. The MTN medical eligibility route was merged into the Science and Technology Scholarship record because the provider lists it as an STS eligibility group rather than a separate scholarship.

## Counts

- Nigeria-administered / Nigeria-based schemes: 11
- Africa-focused schemes outside the Nigeria-administered group: 2
- Other international schemes: 7
- Undergraduate eligible: 8
- Postgraduate eligible: 12
- Fully funded or explicitly full-sponsorship opportunities: 8
- Explicitly partial awards: 0
- Currently open, as explicitly shown by the provider: 1
- Closed cycles: 5
- Records with one or more unknown fields in the completeness check: 20 of 20
- Duplicate records removed: 1 overlapping listing merged into its provider-defined scholarship.

Geographic counts use mutually exclusive primary programme scope labels in the dataset. Academic-level counts may overlap because some awards allow multiple levels.

## Sources used

MTN Nigeria; TotalEnergies Scholarship Portal; Shell Nigeria; Nigeria LNG Limited; Federal Ministry of Education Nigeria and its scholarship portal; Petroleum Technology Development Fund; Chevening; DAAD; European Commission Erasmus+; Australian Government DFAT; Fulbright Foreign Student Program; University of Oxford; Rhodes Trust; Stanford Knight-Hennessy Scholars; University of Toronto. See `source_references.csv` for URL-level attribution.

## Files

- `scholarships_dataset.csv` — master machine-readable dataset, UTF-8 with BOM, JSON-encoded list cells, blank cells for null/unavailable values.
- `scholarships_dataset.xlsx` — spreadsheet export of the same rows.
- `batch_001.csv` — saved first research batch.
- `source_references.csv` — source URLs and verification notes.
- `duplicate_records.csv` — log of the overlapping MTN medical eligibility track merged into STS.
- `data_quality_report.md` — quality checks and limitations.

## Important limitations

This is a researched first batch, not a 500-record dataset. Of 29 unique source and application URLs checked, 24 returned HTTP 200, two returned HTTP 403 (Oxford), and three DFAT pages timed out. The timed-out/denied pages were checked using official indexed results. Application availability is marked open only for the TotalEnergies portal result that explicitly showed applications open; all other current-cycle statuses are conservative. Re-check each provider before a student applies.
