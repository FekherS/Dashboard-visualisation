# Decisions

## Model hierarchy

- Each component belongs to one project.
- Components with the same name in different projects are distinct.

## Historic data

- Imported revision measurements may change when a source CSV changes.
- Demand history records are snapshots. Ingestion does not silently rewrite
  existing snapshots; the detail page identifies differences from current data
  and provides an explicit history refresh action.

## Ingestion and data ownership

- Ingestion runs on request through the **Ingest / refresh** action.
- Project and simulation data is read-only in the frontend apart from the
  project archive flag. Demands are created from a revision page and updated
  in the Demands register.
- A demand belongs to a project and component. Failure-trigger details are
  derived by the server from a failing component result; manual demands have no
  failure measurement.
- New component results add history snapshots for matching non-resolved
  demands. Creating a demand from a revision seeds results from that revision
  onward.
- New and changed CSV files are validated before database writes. A per-file
  Hash identifies changed input; result data and sample rows are updated in
  one transaction. Revision hashes are manifests of component file hashes.
- CSV validation requires UTF-8, the exact expected headers, finite
  non-negative numbers, unique frequencies, and at least one sample at or
  below 50 Hz. Assessment uses the peak magnitude in that range and the 15 mm
  limit.
- Invalid files are reported without creating project, revision, or component
  records. A database failure rolls back the file's updates.
- Deleting a source file does not delete its imported database data.
- Component comparisons list only revisions containing that component.
  Revision comparisons are scoped to revisions in the same project.

## Input layout and assumptions

The configured input directory contains project folders. Each CSV must follow
this layout:

```text
backend/data/projects/
  <projectName>/
    rev<number>/
      <componentName>.csv
```

- Revision folder names contain a positive integer; gaps are allowed.
- Project and component names are stable across imports.
- A revision may omit components, and frequency samples may differ by revision.
- The default input directory is `backend/data/projects`; `INPUT_DIR` can
  select another root with the same structure.

## Other decisions

### Charts

- Recharts is used for the current responsive line charts, axes, tooltips, and
  threshold reference lines. Its declarative React API is sufficient for these
  conventional plots without maintaining custom SVG rendering code.
- Frequency-response data is sampled data. A drawn line is only a visual guide
  between samples; it is not an additional measurement. Assessment and peak
  values come from the stored CSV samples.
- D3 would be considered if the product needs specialized scales,
  domain-specific interactions, or visualization types that Recharts cannot
  express clearly.

### Database

- SQLite is appropriate for this local, single-user prototype: it requires no
  separate database service, supports relational constraints and transactions,
  and is simple to back up as a file.
- SQLAlchemy separates application queries from the database engine. A move to
  PostgreSQL should be evaluated if concurrent writers, multi-user access,
  availability, or data volume exceed SQLite's needs.

## Future improvements

- Move remaining client-side filtering and pagination to the backend as list
  sizes grow.
- Review caching and indexes against observed query patterns.
- Add database migrations before evolving persisted schemas.
- Expand the rule system and supported measurements with engineering-domain
  input.
- Add roles, team-based access, and scheduled ingestion if multi-user operation
  is introduced.

## Open domain questions

- Which additional measurements and engineering rules should be supported?
- What chart interpolation and gap treatment best communicates the sampled
  data without implying unmeasured values?
- Which informations if any should be extracted (averages, difference between most and least, average delta per frequency between )
