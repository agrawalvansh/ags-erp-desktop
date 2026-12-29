# Release x.y.z - checklist and record (ags-release; no git tags)

**Build gate**
| Check | Evidence |
|---|---|
| all tracker items Done, no open blocker/major finding | |
| fresh verify-report (harness:check, unit, lint, a11y, build, ALL integration, window suites last) | |
| owner checks (uat.md of each change) passed | |
| migrations rehearsed on a COPY of real data, report:prod-readiness 0 FAIL | |
| release notes written (docs/RELEASE_NOTES_x.y.z.md) | |

**Build record**: vite build / installer / dist-smoke / smoke:packaged (real output, installer file and size)

**For the owner (plain words)**: back up erp.db (+ newest erp.db.backup-*) to a safe place named with today's date; install; first-morning checks (5-10 steps); how to go back (install the previous version, put the backed-up erp.db back).

**G5**: owner installed on (date) - result:
