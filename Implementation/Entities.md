# Entities

The database stores imported project measurements and engineering follow-up
demands. Project and simulation data is updated through CSV ingestion; the
frontend can archive projects but otherwise treats it as read-only.

## Project

- `id` primary key
- `name`
- `archived` (defaults to `false`)
- Projects are created by ingestion and can be listed, read, and archived.

## Component

- `id` primary key
- `project_id` foreign key to `Project`
- `name`
- `(project_id, name)` is unique; a component belongs to one project.
- Components are created by ingestion and are read-only in the application.

## Revision

- `id` primary key
- `project_id` foreign key to `Project`
- `seq_number` positive integer; `(project_id, seq_number)` is unique.
- `hash` manifest of the revision's component file hashes.
- Revisions are created and updated by ingestion and are read-only in the
  application.

## SimulationResult

- `id` primary key
- `revision_id` foreign key to `Revision`
- `component_id` foreign key to `Component`
- `result` (`pass` or `fail`)
- `source_hash` SHA-256 of the source CSV
- `peak_magnitude` and `peak_freq` within the assessed 0-50 Hz range
- `(revision_id, component_id)` is unique.

## DataPoint

- `id` primary key
- `simulation_result_id` foreign key to `SimulationResult`
- `freq` and `magnitude`, both non-negative
- `(simulation_result_id, freq)` is unique.

## Demand

- `id` primary key
- `project_id` and `component_id` foreign keys
- `short_description` and `long_description`
- `origin_type` (`finding` or `manual`)
- `started_revision_id` foreign key to `Revision`, optional for legacy records
- `status` (`Open`, `In Progress`, or `Resolved`)
- A finding demand stores `trigger_metric`, `trigger_value`, `trigger_freq`,
  and `trigger_limit`, derived by the server from its source result. Manual
  demands have no failure trigger values.
- Demands can be created, listed, filtered, and updated; they are not deleted.
- Latest component result fields in demand API responses are derived from
  `SimulationResult` and are not stored on the demand.

## DemandHistory

- `id` primary key
- `demand_id` and `revision_id` foreign keys
- `(demand_id, revision_id)` is unique.
- Stores the result, peak magnitude, and associated peak frequency observed
  for that demand and revision.
- Ingestion adds history for new results on non-resolved demands. Existing
  entries are reconciled only through the explicit history refresh action.

## ApiLog

- `id` primary key
- `timestamp` in UTC
- `api`, `action`, `level`, and `message`
- Append-only operational log, read through the Activity log page and
  filterable by API and action.
