# DUO 2030 — controllable development site

A local, static, synthetic-only demonstration. Open `index.html` in a browser. No build step, no accounts, no network calls.

## What it does
- Blocks set logging and load progression while a pain or technique hold is active.
- Never lets an expired rest timer clear a hold; clearing needs a qualified_adult attestation.
- Stores partial and abandoned sets as context only, excluded from progression and completed counts.
- Snapshots a 13-field protocol on every set and gates comparisons on all of them: exercise, protocol ID/version, unit, load type, rep range, rest prescription, session type, timing method, device, surface, footwear, conditions. Missing fields give `unknown`; known mismatches give `incompatible`.
- Returns one of `hold | unknown | repeat | consider-small-increase | incompatible` with citation, matchedFields, missingFields and mismatchedFields. Never mutates a stored load.
- Shows reference measurements as descriptive context with test, year, cohort, provenance, units, and "not recorded" for missing context.
- Persists state in this browser's localStorage and supports JSON export/import and reset. No network calls.

## What it explicitly does not do
No D1 probability, ranking, projection, recruiting or scholarship features, no calorie counting, weight cuts, supplements, hormones, peptides, no automatic load increase, no automatic hold expiry, no real athlete data, no deployment.

This is a demonstration of process safeguards, not evidence that any outcome improves.

## Publishing to GitHub Pages

This folder is a ready-to-push repository. It contains a GitHub Actions workflow
(`.github/workflows/deploy.yml`) and a `.nojekyll` marker.

Steps (performed by the repository owner, in their own GitHub account):

1. Create a new public repository on GitHub. Do not include a README, license,
   or `.gitignore` during creation — the local repo already has files.
2. In this folder run:
   ```
   git remote add origin https://github.com/<YOUR-USERNAME>/<YOUR-REPO>.git
   git branch -M main
   git push -u origin main
   ```
3. In the repository go to **Settings → Pages → Build and deployment**, and set
   **Source: GitHub Actions**.
4. Watch the Actions run. The site URL will be
   `https://<YOUR-USERNAME>.github.io/<YOUR-REPO>/`.

GitHub Pages sites are publicly available on the internet even when the
repository is private. Nothing here contains credentials, payment handles,
personal data, or real athlete records.

## Honest comparison with ChatGPT Sites

GitHub Pages is not better than a ChatGPT Site in every way. It is better at
some things and worse at others:

- **Better:** anyone can view without signing in; source is version-controlled
  and auditable; no vendor preview/approval flow; no Codex usage cost to edit;
  custom domain supported.
- **Worse:** no built-in database, sign-in, file uploads, secrets, or AI editing
  inside the hosted site; static files only.

The local GitHub Pages version is a transparent demonstration, not a hosted app
with a backend. See the official docs:
https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages
https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
