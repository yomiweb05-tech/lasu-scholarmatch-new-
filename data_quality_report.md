# Scholarship dataset audit report

## Scope and audit date

Audit date: **2026-11-27**. The audited research dataset contains **20 scholarship records** and the original 33 requested fields. It does not contain 500 records. All 20 records are retained in the clean export; uncertain and incomplete records have been annotated, not deleted.

The separate `backend\scholarmatch.db` application database contains 197 scholarship rows with a different schema. It is not merged into the research dataset or treated as independently verified.

## Summary

| Audit measure | Result |
|---|---:|
| Research records retained | 20 |
| Records with unique IDs | 20/20 (100%) |
| Duplicate records found within the research CSV | 0 |
| Records with an official source URL | 20/20 (100%) |
| Complete records (all 33 original fields known) | 0/20 (0%) |
| Incomplete records | 20/20 (100%) |
| Mean completeness across original fields | 68.9% |
| Mean eligibility-field completeness | 67.9% |
| Primary source URLs directly reachable (HTTP 200) | 17/20 (85%) |
| Source retrieval inconclusive (403 or timeout) | 3/20 (15%) |
| Applications explicitly open on the audit date | 1 |
| Closed records | 5 |
| Recurring, but not thereby open | 11 |
| Current-cycle status unknown | 3 |
| Records with exact deadlines recorded | 3/20 |
| Records with no exact deadline recorded | 17/20 |

### Definitions

- **Complete** means every original schema field is populated with a known value. Blank, `Not specified`, and `Status unknown` are treated as unavailable. This strict measure is 0%; it does not mean the records contain no useful information.
- **Record completeness** is the share of the 33 original fields with known values. **Eligibility completeness** is the share of these 12 fields with known values: eligible nationalities, academic level, eligible academic levels, eligible fields, eligible courses, minimum CGPA, minimum academic requirement, year of study, age, gender, eligibility criteria, and required documents.
- **Directly source-verified** in the percentages above means the record's official source URL returned HTTP 200 in the audit check. A 403 or timeout is **inconclusive**, not proof that the scholarship or source is invalid. The collection used official indexed evidence for these cases. HTTP 200 also does not verify every eligibility detail or prove a current cycle is open.
- **Deadline recorded** means an exact date is present in the dataset. Of the three exact dates, all had passed by the audit date. A missing date is not inferred from a recurring status.

## Findings

### Sources and application links

- Every research record has an attributed official provider, government, or university source URL. The primary-source check yielded 17 HTTP 200 responses, one HTTP 403 (Oxford), and two timeouts (Chevening and the Australian DFAT source). These access limitations remain flagged in `scholarships_dataset_clean.csv`.
- Across all **29 unique source and application URLs**, 24 returned HTTP 200, two returned HTTP 403, and three timed out. A denied or timed-out request should be retried or checked through official provider pages before production use.
- Five records have an application URL, representing four unique URLs; all four returned HTTP 200. Fifteen records have no application URL. An HTTP 200 response confirms endpoint reachability only, not that the application form accepts submissions.
- No confirmed invalid or broken application URL was found in this check. Do not treat missing application URLs as evidence that the official source is invalid.

### Application cycles and deadlines

- **Open:** 1 record (TotalEnergies), based on the provider indication recorded during collection and checked on the audit date.
- **Closed:** 5 records. Three have exact past deadlines (2026-02-27, 2026-04-30, and 2026-06-08); two are marked closed without a precise deadline.
- **Recurring:** 11 records. Recurrence describes the programme, not current availability.
- **Status unknown:** 3 records. No current open/closed state is asserted for these.
- No upcoming opportunities were verified. Seventeen records have no exact application deadline. Recheck the provider before presenting any cycle as open.

### Eligibility and normalization

- All 20 records indicate Nigerian eligibility either explicitly, through all-nationality rules, or conditionally through country/constituency or international-student rules. No record was confirmed inaccessible to Nigerian applicants. Country-specific course rules, nomination, citizenship/residency, and school requirements still need to be checked.
- Standardized academic-level counts are 7 undergraduate-only, 11 postgraduate-only, 1 both undergraduate and postgraduate, and 1 unspecified. Therefore, 8 records include undergraduate eligibility and 12 include postgraduate eligibility.
- Funding labels: 8 fully funded, 11 not specified, 1 variable, and 0 explicitly partial. Missing funding detail was not inferred.
- The clean export preserves original country and academic-level fields and adds standardized country arrays, academic-level labels, and controlled funding labels.

### Duplicates and IDs

- The research CSV has 20 unique IDs and 20 unique scholarship names. No duplicate record pair was found within it.
- The original collection log records one overlapping MTN medical eligibility listing merged into the provider-defined MTN Science and Technology Scholarship; see `duplicate_records.csv`.
- A separate exact normalized-name comparison found three overlaps with the app database: MTN Scholarship for Blind Students, NNPC/SNEPCo National University Scholarship, and Lester B. Pearson International Scholarship. These are annotated in the clean export and were not silently merged or removed.

### Separate application-database inventory

The database contains 197 rows and 197 distinct normalized names. Its existing flags show 19 `verified` and 178 `unverified`, 47 `active` and 150 `closed`, and 147 rows without an application URL. These are application-database values, not the research audit's verification findings; the table lacks an official-source URL field and should not be treated as independently validated.

## Clean export and Pandas validation

- `scholarships_dataset_clean.csv` retains all 20 research records and 33 original fields, and adds audit, standardized, completeness, and deduplication columns.
- `scholarships_dataset_clean.xlsx` is the matching spreadsheet export.
- CSV values are UTF-8 with BOM and standard CSV quoting. Multi-value standardized fields and `missing_fields` are JSON arrays. The CSV was round-tripped through Pandas; the workbook was checked for matching row and column counts. IDs, names, HTTPS source URLs, and application-link response labels were also validated.
- The 20 records are a traceable seed dataset, not enough to claim a robust or unbiased recommendation model. Preserve provider, URL, and ID for attribution and joins; do not use them as student-eligibility features. Eligibility fields remain incomplete and should be enriched from official cycle-specific sources before deployment.
