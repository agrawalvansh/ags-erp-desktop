---
id: CHG-000
title: short title
kind: feature
effort: standard
stage: intake
waiting_for: none
next_action: "ask the owner the G0 check-in question (or fold it into G1)"
updated: 0000-00-00
---
# Status of CHG-000

`kind`: feature | fix | hotfix | refactor | chore | release
`effort`: trivial | small | standard | risky   (why: ...)
`stage` order: intake > analyzed > designed > test-planned > design-reviewed > building > built > verified > qa-done > final-reviewed > closed
(also `parked` and `cancelled`, both terminal). To go back after a finding, set the stage back to the stage that redoes the work and log it in decisions.md.
`waiting_for`: none | owner-G1 | owner-G2 | owner-G3 | owner-G4 | owner-G5   (clearing it asks the owner through a hook prompt)
`updated`: a real date, YYYY-MM-DD. The ACTIVE change is named in `.delivery/ACTIVE`.

## Log (small changes keep their whole history here instead of separate files)
| Date | What happened |
|---|---|

## Metrics (filled by ags-close)
| reviewer runs | fix cycles (code/design/spec/test) | owner questions | owner turns | context resets | slices | notes |
|---|---|---|---|---|---|---|
