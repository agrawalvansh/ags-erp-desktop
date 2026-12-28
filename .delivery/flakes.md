# Flaky test log

A suite that fails once and passes when re-run alone is recorded here (date, suite, symptom, change). Three entries for the same suite = a hardening item in the tracker. A flake is tracked, never tolerated silently.

| Date | Suite | Symptom | Change | Follow-up |
|---|---|---|---|---|
| 2026-12-28 | window: dialog-focus | focus assertion failed on first run, passed twice on re-run | baseline (2.8.0) | monitor |
| 2026-12-28 | window: paper-dialog | "Current display surface not available for capture" at the screenshot step; all 7 functional checks passed; green on re-run | baseline (2.8.0) | monitor |
