# DUO Personal

A private, offline-first training workspace. Open it, see today's plan, log the
work you actually did, and review evidence before changing a load.

- **Today first.** One prescribed session, adjusted by an explicit check-in.
- **Fast logging.** Weight and reps, sprint time, or recovery duration. Drafts
  survive reloads; the rest timer survives closing the app.
- **Honest progress.** Partial work stays partial. Pain and technique holds
  cannot be cleared by a rest timer. Load review cites the exact comparable
  session and never raises a weight automatically.
- **Local by default.** Records live in this browser's IndexedDB. No account,
  cloud sync, analytics, or third-party runtime requests.
- **Installable.** A service worker keeps the shell working offline after the
  first successful load.

## Start

Open `index.html`, or serve the folder locally:

```powershell
python -m http.server 8080
```

Then open <http://localhost:8080>. Serving is required for service-worker
installation and for reliable `crypto.subtle` backup checks; `file://` is not a
supported release target.

## Keep your data

Use **Settings → Export backup** before clearing browser storage or moving to a
new device. Browser storage is not encrypted. The export is a single JSON file
with a SHA-256 integrity digest and a 32 MiB limit shared by export and import.
Importing into a configured record merges only new IDs and reports conflicts
rather than overwriting history.

Existing `d1os` origin data in the same browser is left untouched. DUO uses its
own database name and cache namespace, and does not reinterpret old D1OS data as
completed training.

## Tests

```powershell
# Training rules (54 checks)
node --test tests/core.test.cjs

# Browser storage (31 checks) and end-to-end walkthrough (19 checks)
python tests/e2e.py
```

The browser suites use synthetic data in a fresh Chromium context. They do not
read a personal browser profile or real athlete records.

## Scope

This is a training-plan and workout-record tool, not a prediction engine. It
contains no academics, recruiting, eligibility, or scholarship features, and it
does not calculate a D1 probability. Its job is to make controllable training
decisions visible and repeatable.

## Assets

Bundled fonts, licenses, icon sources, and checksums are documented in
[`assets-provenance.md`](assets-provenance.md).
