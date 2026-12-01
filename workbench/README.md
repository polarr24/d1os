# D1 Workbench — phone build

Published URL: https://polarr24.github.io/d1os/workbench/

This is the self-contained build of `Projects/duo-2030-app/workbench/workbench-single.html`,
plus a web manifest and an offline service worker. Open the URL on a phone and choose
"Add to Home Screen" to install it. Planning, rep log, safety hold, comparability gate,
summary and local backup all work offline after the first load.

The library reader and brain search need the local server; the health line says so.

## Proof
`node --test tests/*.test.mjs` — 19 pass, 0 fail.
`python -m unittest discover -s tests -p "test_*.py" -v` — 11 pass, 0 fail.
`node build-single.mjs` — self-contained file, no external URL.

## Boundaries
No D1 probability, grade, ranking or projection. No recruiting, scholarship, eligibility
or schedule features. No population-average targets. No calorie counting, weight cuts,
supplements, hormones or peptides. No unsupervised Olympic lifting. No load number.
Local data is stored in the browser and is not encrypted; export before clearing storage.