# Setu — Government Scheme AI Recommendation Platform

A full-stack project: a citizen portal that scores government welfare
schemes against a person's profile, an admin panel to manage the scheme
database, OCR-assisted form filling, and a real backend with a database
behind all of it.

## Stack

| Layer     | Tech                                                          |
|-----------|----------------------------------------------------------------|
| Frontend  | Plain HTML/CSS/JS (no build step, no framework)                |
| Backend   | Python 3 + Flask                                               |
| Database  | Plain JSON files on disk — zero native dependencies, `pip install` never compiles anything |
| Auth      | JWT (PyJWT) + hashed passwords for the admin panel              |
| ML        | scikit-learn random forest + TF-IDF/LSA semantic search (backend API) |
| OCR       | Tesseract.js, runs entirely in the browser                      |

The Flask server serves **both** the REST API (`/api/...`) and the static
frontend files from one process, on one port — so there's no CORS
configuration to fight with in normal use.

## Running it

```bash
cd server
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

You should see:

```
Setu server running -> http://localhost:4000
Citizen portal      -> http://localhost:4000/user/index.html
Admin panel         -> http://localhost:4000/admin/login.html
API base            -> http://localhost:4000/api
```

Open `http://localhost:4000` in a browser. The database file is created
automatically at `server/db/data/` on first run, seeded with 18 schemes
and one admin account.

**Admin login:** username `admin`, password `setu2026`
(set in `server/.env` — change it before deploying anywhere real).

## Project structure

```
govscheme-ai/
├── index.html              Gateway page (citizen portal / admin panel)
├── user/                   Citizen-facing pages
│   ├── index.html
│   ├── ocr-scan.html        Scan a document, extract fields via OCR
│   ├── eligibility.html     Multi-step profile questionnaire
│   ├── recommendations.html Scored, ranked scheme list
│   ├── scheme-detail.html
│   ├── assistant.html       Keyword-matching Q&A over the scheme data
│   ├── dashboard.html       Saved / applied schemes
│   └── about.html
├── admin/                  Admin panel
│   ├── login.html
│   ├── index.html           Dashboard (live stats from the API)
│   ├── schemes.html         Manage schemes (search, edit, delete)
│   ├── scheme-form.html     Add / edit a scheme (+ OCR import assist)
│   └── analytics.html       Coverage breakdowns
├── css/style.css           Shared design system
├── js/
│   ├── schemes-data.js      Bundled fallback data (offline mode only)
│   ├── api.js               Fetch wrapper for the backend
│   ├── store.js             Live scheme cache, backed by the API
│   ├── engine.js             The recommendation/scoring algorithm
│   ├── ocr.js                Tesseract.js wrapper + field-extraction regex
│   ├── admin.js              JWT auth guard for the admin panel
│   ├── app.js                Shared nav/profile/localStorage helpers
│   └── assistant.js          Chat assistant logic
└── server/                 Backend (Python / Flask)
    ├── app.py                Flask entry point (API + static frontend)
    ├── requirements.txt
    ├── middleware.py         JWT verification decorator
    ├── ml/
    │   ├── rule_engine.py     Python port of js/engine.js (identical scores) + feature extraction
    │   ├── random_forest.py   Random forest eligibility model (train / load / predict)
    │   ├── semantic_search.py TF-IDF + LSA semantic search with Tamil/Hindi/English synonyms
    │   └── train.py           CLI to retrain (optionally on real outcomes)
    ├── db/
    │   ├── database.py        JSON-file store: init, seeding, atomic read/write helpers
    │   ├── schemes-seed.json  The original 18 schemes
    │   └── data/              Created on first run (git-ignored) — schemes.json, admin.json
    └── routes/
        ├── auth_routes.py      POST /api/auth/login, GET /api/auth/verify
        ├── schemes_routes.py   CRUD for schemes
        ├── recommend_routes.py /api/recommend, /api/search
        └── analytics_routes.py Aggregated stats for the admin dashboard
```

## How the pieces connect

### Schemes: one database, two panels
`js/store.js` fetches the scheme list from `GET /api/schemes` and caches it
in a `SCHEMES` global that every page already reads from (the
recommendation engine, the assistant, the admin table). When an admin
creates, edits, deletes, or resets schemes, the change goes straight to
the shared JSON files through the API — every citizen browsing the site sees it
immediately, because they're all reading the same database, not a
per-browser `localStorage` copy.

If the backend isn't reachable (e.g. you open the frontend as static files
with no server running), `store.js` falls back to the bundled
`DEFAULT_SCHEMES` in `schemes-data.js` so the demo still works offline —
just without shared/persistent admin edits.

### The recommendation algorithm
`js/engine.js` is a transparent, weighted rules engine — not a black box.
Each scheme carries structured eligibility criteria (income ceiling, age
range, occupation, social category, gender, location, education,
disability). A citizen's profile is compared field-by-field against every
scheme; each matching criterion earns weighted points; the total is
normalised to a 0–100 score with plain-language reasons attached. This
runs client-side once the schemes are fetched, so it works identically
whether the data came from the API or the offline fallback.

### Authentication
`POST /api/auth/login` checks the submitted credentials against the
hashed password (Werkzeug PBKDF2) stored in `server/db/data/admin.json` and returns a JWT (8-hour expiry).
The frontend stores it in `sessionStorage` and attaches it as
`Authorization: Bearer <token>` on every subsequent admin API call
(`js/api.js` does this automatically). `GET /api/auth/verify` lets a page
confirm on load that a stored token is still valid, and logs the admin
out automatically if it's expired or invalid.

### OCR
`user/ocr-scan.html` loads Tesseract.js from a CDN and runs OCR entirely
in the browser — the photographed document never leaves the device. After
recognition, `js/ocr.js` extracts name, age (from date of birth, birthday-aware), gender, income, ID number, and social category with context-aware rules: it skips Father's/Mother's names, reads Aadhaar's unlabelled name line, ignores years/certificate numbers when looking for income, validates Aadhaar numbers with the Verhoeff checksum (and skips the 16-digit VID), refuses to guess gender from a "Male / Female" form, and maps community phrases/codes (Scheduled Caste, BC/MBC → OBC, ...) without being fooled by "St." in addresses. Photos are greyscaled, contrast-stretched and resized before OCR. Every extracted field is shown as an **editable** input with a confidence
tag before anything is used, since OCR is never fully reliable. Clicking
"Use these details" passes the reviewed fields to `eligibility.html` as
URL query parameters (not `localStorage`), which works reliably regardless
of how the page is opened or hosted.

The admin scheme form has a lighter OCR assist too — scan a printed
notification and get the raw text back to copy relevant details from,
rather than auto-filling (scheme criteria should always be verified
against the actual notice).

## API reference

| Method | Route                        | Auth  | Description                          |
|--------|-------------------------------|-------|---------------------------------------|
| GET    | `/api/health`                  | —     | Health check                          |
| GET    | `/api/schemes`                 | —     | List all schemes                      |
| GET    | `/api/schemes/:id`              | —     | Get one scheme                        |
| POST   | `/api/schemes`                  | admin | Create a scheme                       |
| PUT    | `/api/schemes/:id`               | admin | Update a scheme                       |
| DELETE | `/api/schemes/:id`               | admin | Delete a scheme                       |
| POST   | `/api/schemes/reset/default`     | admin | Wipe and re-seed the original 18      |
| GET    | `/api/analytics/summary`         | —     | Category/ministry/criteria breakdowns |
| POST   | `/api/recommend`                 | —     | `{ profile, query? }` → ranked schemes (rule + random forest [+ semantic]) |
| POST/GET | `/api/search`                  | —     | `{ query }` / `?q=` → semantic search results |
| GET    | `/api/recommend/model`           | —     | Random forest info: accuracy, feature importance |
| POST   | `/api/recommend/retrain`         | admin | Retrain the forest (uses `db/data/feedback.json` if present) |
| POST   | `/api/auth/login`                | —     | `{ username, password }` → JWT        |
| GET    | `/api/auth/verify`                | admin | Confirm the current token is valid    |

## ML layer (Python backend)

Three methods, each with a different job:

| Method | Job | Where |
|---|---|---|
| Rule engine | Eligibility + plain-language reasons | `ml/rule_engine.py` (verified identical to `js/engine.js` on 5,400 profile/scheme pairs) |
| Random forest | Ranking probability P(eligible), learned from the match features | `ml/random_forest.py` |
| Semantic search | Understands the query's meaning ("vivasayi kadan" → Kisan Credit Card) | `ml/semantic_search.py` |

`POST /api/recommend` blends them: `0.5·rule + 0.3·forest + 0.2·semantic`
(semantic is only used when a `query` is sent; otherwise `0.6·rule + 0.4·forest`).
A scheme that fails a hard rule (income / age / gender / disability) is capped
at 22, exactly like the browser engine. Each result keeps the frontend's
`{ scheme, score, reasons, eligible }` shape plus `label` and `breakdown`.

**Honest limits**
- The random forest is trained on **synthetic** citizens whose labels are sampled
  from a noisy version of the rules, because the project has no real approval
  data. Its holdout accuracy measures how well it reproduces the rules, not real
  outcomes. To learn from reality, put real outcomes in a JSON file
  (`[{"profile": {...}, "schemeId": "pm-kisan", "approved": true}]`) and run
  `python -m ml.train --feedback outcomes.json`.
- Semantic search is TF-IDF + LSA + a synonym lexicon (works offline, no
  downloads). For neural embeddings (multilingual, understands Tamil),
  `pip install sentence-transformers` and start with `SETU_EMBEDDINGS=1`.
- The model trains automatically on first start (~5 s) and is cached in
  `server/ml/model.joblib`. The features are scheme-independent, so adding or
  editing schemes needs no retraining; the search index rebuilds itself.
- The frontend was left untouched, so it still scores in the browser. To use
  these endpoints it needs a small JS change (e.g. `fetch("/api/recommend")`
  in `recommendations.html`).

## Configuration

`server/.env`:

```
PORT=4000
JWT_SECRET=change-this-to-a-long-random-string
ADMIN_USERNAME=admin
ADMIN_PASSWORD=setu2026
```

Change `JWT_SECRET`, `ADMIN_USERNAME`, and `ADMIN_PASSWORD` before this
goes anywhere beyond a local demo. The admin account is only (re-)seeded
if `server/db/data/admin.json` doesn't exist yet, so changing `.env` after
first run won't retroactively change an existing password — delete
`server/db/data/admin.json` to force a fresh seed (this only resets the
admin login; your schemes in `server/db/data/schemes.json` are untouched).

## Demo project note

Scheme names, benefits, and eligibility rules are simplified for
illustration. Always confirm current details on official government
portals before applying to anything for real.
