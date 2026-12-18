# Engineering Dashboard Starter

This application connects a React/Vite frontend to a FastAPI backend with
SQLite persistence. SQLite keeps the MVP simple to run locally without a
separate database server. SQLAlchemy keeps the persistence layer decoupled so a
server database can be considered if concurrent use or scale requirements grow.
The domain model includes projects, components, revisions, simulation results
and measurements, and engineering demands with revision history.
See [Entities.md](./Entities.md) for the persisted records and
[DECISIONS.md](./DECISIONS.md) for assumptions and technology choices.

## Requirements

- Python 3.10+
- Node.js 20.19+ or 22.12+

## Run the backend

From `Implementation\backend` in PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```

The API is available at <http://127.0.0.1:8000>. Interactive API docs are at
<http://127.0.0.1:8000/docs>. SQLite creates `data\app.db` in the backend
folder on first run. Set the `DATABASE_URL` environment variable before
starting Uvicorn to use a different SQLite file.

The importer reads from `backend\data\projects` by default. The input directory
must contain one folder per project, with revision folders and component CSVs
inside:

```text
backend/data/projects/
  <projectName>/
    rev<number>/
      <componentName>.csv
```

Only this three-level CSV layout is accepted. A project and revision are
created only after a CSV at that location passes validation and is imported;
empty folders and invalid CSVs do not create database records. Invalid CSVs
are reported in the ingestion result.

Set `INPUT_DIR` before starting Uvicorn to scan a different folder containing
project folders in the same layout:

```powershell
$env:INPUT_DIR = 'C:\path\to\simulation-data'
```

## Run the frontend

In another terminal, from `Implementation\frontend`:

```powershell
npm install
npm run dev
```

Open the local URL printed by Vite. Its `/api` requests are proxied to the
backend at `http://127.0.0.1:8000`.

## Frontend layout

```text
frontend/
  src/
    api/          HTTP client and backend endpoint functions
    components/   Shared layout and reusable UI
    pages/        Project, component, revision, demand, and not-found views
    utils/        Shared formatting helpers
  tests/          API client, ingestion grouping, analysis, and pagination tests
```

The app uses React Router. The root route redirects to the project register.
Project, component, and revision detail pages are nested under `/projects`;
`/demands` is the follow-up register, and `/logs` is the filterable activity
log. Unknown paths show a not-found page.
Run the frontend checks from `Implementation\frontend`:

```powershell
npm test
npm run lint
npm run build
```

## Domain API

- `GET /api/health` checks that the API can query SQLite.
- `POST /api/ingest` scans the configured input directory and returns a
  per-file summary with `new`, `changed`, `unchanged`, and `failed` counts.
  Per-file results and the run summary are recorded in the `api_logs` table.
- `GET /api/logs` returns paginated activity records and supports `api` and
  `action` filters.
- `GET /api/dashboard` returns projects, components, revisions, calculated
  results, and frequency samples for the read-only project workspace.
- `GET /api/projects?include_archived=true` lists active projects first, sorted
  by name, followed by archived projects sorted by name.
  `PATCH /api/projects/{id}/archive` changes only the archive flag.
- `GET /api/components/{id}/analysis` returns component results across its
  project's revisions and its unresolved-demand count (`Open` and
  `In Progress`).
- `GET /api/revisions/{id}/analysis?compare_to={id}` returns revision data;
  comparisons across different projects are rejected.
- CSV files remain the only source for creating or updating imported project,
  component, revision, result, and measurement data. Projects may be archived;
  components are not independently archived. Deleting a source file does not
  delete database data.
- `/api/demands` manages component-linked manual and finding-based demands.
  Failure triggers are accepted only when the selected component fails; the
  server derives the trigger measurement from its data points. A demand has a
  short and a detailed description, and its detail page displays its history.
- `/api/demands/{id}/history` is read-only. Ingestion adds history for new
  component results on non-resolved demands. Changed existing CSV data is
  compared with saved history, and only the explicit
  `POST /api/demands/{id}/history/refresh` action reconciles saved entries.
  Creating a demand from a revision seeds its history from that revision and
  all later component results in the same project.

Each simulation-result row stores its source CSV SHA-256, pass/fail assessment,
and peak magnitude/frequency at or below 50 Hz. Its data points are replaced
in the same database transaction when a changed CSV validates. A revision
hash is a stable manifest hash of its component file hashes.

The project register has one Ingest / refresh action; projects contain
collapsible component lists and revision accordions. Component and revision
pages provide within-project analysis and comparisons. Demands are created
from a revision page and reviewed in the Demands register and per-demand
detail page.
